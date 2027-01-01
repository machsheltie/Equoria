/**
 * Vet Controller (owner ruling 2026-10-26, q78, Equoria-7dmzp).
 *
 * The vet sells exactly two services, each acting on one horse:
 *   - General Health Check: restores the horse to Excellent vet health by
 *     recording today (Eastern game date) as its lastVettedDate (utils/horseHealth).
 *     Owner ruling 2026-10-27: the fee is 100 for each level the horse's VET
 *     health is below Excellent (Very Good 100, Good 200, Fair 300, Bad 400),
 *     computed on the server from the fresh horse row.
 *   - Genetic Testing (500 coins): marks the horse colorGeneticsTested. Revealing
 *     the colour genetics on the Genetics tab is Equoria-8tz7p; this only records
 *     the paid test.
 * A horse that has nothing left to gain is refused with 409 and charged nothing:
 * "already vetted" means its vet health is still Excellent (vetted within the
 * last 7 Eastern game days, the Excellent band of getVetHealth); "already
 * tested" means colorGeneticsTested. Retired horses (21+) are not listed by
 * GET /vet/horses, except a mare still in foal: owner ruling 2026-10-23 keeps her
 * vetted until she foals, because the foal depends on it, so she is listed,
 * priced and vetted on her care as if she were not retired (vetHealthOf). Both services
 * have the same age rule: 409 with the code horseRetired, nothing charged (Equoria-cludh).
 *
 * The booking carries `price`, the fee the pressed button showed. Any other price, or
 * none, is refused with 409 `priceChanged` before anything is charged (Equoria-6ylxn.1):
 * a horse's fee rises as days pass, so an open page can show an old one.
 *
 * Old contract: a flat 100-coin health check whatever the horse's health
 * (before that, four services; 150/350/200/120).
 *
 * Routes:
 *   GET  /api/v1/vet/services          -> the two services
 *   GET  /api/v1/vet/horses            -> the player's horses under 21 (or in foal), with state
 *   POST /api/v1/vet/book-appointment  -> { horseId, serviceId, price }
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { recordWeeklyTaskProgressTx } from '../../../events/index.mjs';
import { gameCalendarDate } from '../../../../utils/gameTime.mjs';
import { liveAgeBelowClauses, liveHorseAgeYears } from '../../../../utils/horseAge.mjs';
import {
  careBeneathRetirement,
  getVetHealth,
  getFeedHealth,
  getDisplayedHealth,
  healthWords,
} from '../../../../utils/horseHealth.mjs';
import { retirementAgeYears } from '../../../../constants/horseAgePolicy.mjs';
import { horseRetiredCode } from '../../../../errors/HorseRetiredError.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../services/financialLedgerService.mjs';
import {
  assertShownPrice,
  PriceChangedError,
  sendPriceChanged,
} from '../../services/shownPrice.mjs';

export const healthCheckId = 'health-check';
export const geneticTestingId = 'genetic-testing';

// The owner-set service list. Prices are the owner's; never change them here
// without a ruling.
export const vetServices = [
  {
    id: healthCheckId,
    name: 'General Health Check',
    description: 'Restores a horse to Excellent health',
    // Base price (a horse one level down). The fee for a horse is healthCheckFee().
    cost: 100,
    costNote: '100 EQ for a horse at Very Good health, and 100 EQ more for each level below',
    actionLabel: 'Vet Horse',
  },
  {
    id: geneticTestingId,
    name: 'Genetic Testing',
    description: 'A color genetics panel that uncovers the color genes a horse carries.',
    cost: 500,
    actionLabel: 'Run Panel',
  },
];

class AlreadyDoneError extends Error {}
class HorseNotFoundError extends Error {}
class RetiredFromVetError extends Error {}

const healthCheckStep = 100;

/**
 * The health check fee for a vet-health word: 100 per level below Excellent.
 * Excellent (and retired) horses have nothing to restore: null.
 */
export function healthCheckFee(vetHealth) {
  const level = healthWords.indexOf(vetHealth);
  return level <= 0 ? null : level * healthCheckStep;
}

/**
 * The vet health the vet works from. A mare of 21 or over still in foal is read on
 * the care underneath her retirement (owner ruling 2026-10-23, Equoria-1re40):
 * getVetHealth would otherwise say 'retired', which has no fee, and the vet
 * refused her as already vetted.
 */
export function vetHealthOf(horse, now = new Date()) {
  return getVetHealth(horse.inFoalSinceDate ? careBeneathRetirement(horse) : horse, now);
}

/** Vet health still Excellent: another health check would change nothing. */
export function isAlreadyVetted(horse, now = new Date()) {
  return vetHealthOf(horse, now) === 'Excellent';
}

/**
 * Prisma where-fragment: horses the vet sees: under 21 on the live Eastern age
 * (Equoria-66qkj: a pending birthday counts), or in foal.
 */
const vetVisibleWhere = (now = new Date()) => ({
  OR: [...liveAgeBelowClauses(retirementAgeYears, now), { inFoalSinceDate: { not: null } }],
});

/** The same rule for a horse already read: 21 or over and not in foal. */
function assertVetSees(horse, now) {
  if (!horse.inFoalSinceDate && liveHorseAgeYears(horse, now) >= retirementAgeYears) {
    throw new RetiredFromVetError();
  }
}

/**
 * GET /api/v1/vet/services
 */
export async function getVetServices(_req, res) {
  res.status(200).json({
    success: true,
    message: 'Vet services retrieved successfully',
    data: vetServices,
  });
}

/**
 * GET /api/v1/vet/horses
 * The dropdown list: the player's horses under 21 or in foal, with whether each is
 * already vetted and already genetics-tested.
 */
export async function getVetHorses(req, res) {
  try {
    // One clock for who is listed and for what is said of each (Equoria-7tlt5).
    const now = new Date();
    const rows = await prisma.horse.findMany({
      where: { userId: req.user.id, ...vetVisibleWhere(now) },
      select: {
        id: true,
        name: true,
        age: true,
        healthStatus: true,
        lastVettedDate: true,
        inFoalSinceDate: true,
        colorGeneticsTested: true,
      },
      orderBy: { name: 'asc' },
    });
    res.status(200).json({
      success: true,
      message: 'Vet horses retrieved successfully',
      data: rows.map(horse => ({
        id: horse.id,
        name: horse.name,
        vetted: isAlreadyVetted(horse, now),
        vetHealth: vetHealthOf(horse, now),
        healthCheckFee: healthCheckFee(vetHealthOf(horse, now)),
        geneticsTested: horse.colorGeneticsTested,
      })),
    });
  } catch (error) {
    logger.error(`[vetController] getVetHorses error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to load horses', data: null });
  }
}

/**
 * POST /api/v1/vet/book-appointment
 * Body: { horseId, serviceId, price } (price: the fee the button showed)
 */
export async function bookVetAppointment(req, res) {
  try {
    const userId = req.user.id;
    const { horseId, serviceId, price } = req.body;

    const service = vetServices.find(s => s.id === serviceId);
    if (!service) {
      return res.status(404).json({ success: false, message: 'Service not found', data: null });
    }

    const horse = await prisma.horse.findFirst({ where: { id: horseId, userId } });
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found', data: null });
    }

    // Charge and record the service atomically (Equoria-6g8wm: the shared
    // debitMoneyOrThrow helper is the only correct check-then-debit shape). The
    // horse is locked and read again before it is changed, so two concurrent
    // clicks cannot buy the same service twice: the loser sees the first one's
    // work and its debit rolls back with the thrown error.
    const isPanel = service.id === geneticTestingId;

    // The horse as the booking finds her inside its transaction, refused by the same rules
    // and in the same order whether or not the purse could pay: owned, seen by the vet,
    // something left to gain, and the fee her button showed.
    const checkBookingTx = async (tx, now) => {
      const fresh = await tx.horse.findFirst({ where: { id: horseId, userId } });
      if (!fresh) {
        throw new HorseNotFoundError();
      }
      // A mare who has just foaled is retired, whatever else is true of her.
      assertVetSees(fresh, now);
      if (isPanel ? fresh.colorGeneticsTested : isAlreadyVetted(fresh, now)) {
        throw new AlreadyDoneError();
      }
      if (!isPanel) {
        assertShownPrice(price, healthCheckFee(vetHealthOf(fresh, now)));
      }
    };

    let updatedHorse;
    let updatedUser;
    let charge = service.cost;
    try {
      ({ updatedHorse, updatedUser } = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          // The health check fee depends on the horse's vet health, so the server
          // prices it from the horse row, never from the client: the client's price
          // only has to match. The row is read again after the debit's User lock
          // (below); a fee that moved between the two reads refuses the booking and
          // rolls the debit back.
          const askedAt = new Date();
          assertVetSees(horse, askedAt);
          const fee = isPanel ? service.cost : healthCheckFee(vetHealthOf(horse, askedAt));
          if (fee === null || (isPanel && horse.colorGeneticsTested)) {
            throw new AlreadyDoneError();
          }
          assertShownPrice(price, fee);
          charge = fee;
          // Equoria-6p398.9 lock ordering: the User row is written BEFORE the
          // Horse row. Every UPDATE holds its row write-lock until commit, so
          // the previous Horse-then-User order deadlocked against buyHorse
          // (which holds User(owner) and waits for Horse) whenever an owner
          // booked a vet service on a horse being bought. No data dependency
          // between the two statements; only the order moved.
          // Equoria-kl16c: paired SystemAccount burn credit (money conservation).
          const moneyAfter = await debitMoneyOrThrow(tx, {
            userId,
            amount: fee,
            systemAccount: systemAccountBurn,
            category: 'vetServiceBurn',
            description: `Vet fee — ${service.name} for ${horse.name}`,
            metadata: { horseId, serviceId },
          }).catch(async error => {
            if (!(error instanceof InsufficientFundsError)) {
              throw error;
            }
            // The booking is answered before the purse (Equoria-7tlt5): a press that
            // overlapped one already paid for must say the horse has had the service, not
            // that coins are short. A short purse debited nothing, and a press that waited
            // for the first one's User row reads its work here.
            await checkBookingTx(tx, new Date());
            throw error;
          });
          // The "already done" test reads the horse AFTER the debit's User row lock,
          // so concurrent bookings by one owner serialise and cannot both pass it, and
          // under the horse's own row lock, so nothing the fee depends on (a foaling, her
          // vet date) can change between this read and the write. FOR NO KEY UPDATE, the
          // lock the write takes anyway, at the same place in the order: User, burn
          // account, Horse.
          // Owner ruling 2026-10-26: nothing left to gain means 409 and no charge
          // (the thrown error rolls the debit back).
          await tx.$queryRaw`
            SELECT "id" FROM "horses"
            WHERE "id" = ${horseId} AND "userId" = ${userId} FOR NO KEY UPDATE`;
          // One clock for every rule and date from here, the visit's own included: a booking
          // that waited past Eastern midnight belongs to the new day.
          const now = new Date();
          await checkBookingTx(tx, now);
          const { count } = await tx.horse.updateMany({
            where: { id: horseId, userId, AND: [vetVisibleWhere(now)] },
            // Date-only column: the Eastern calendar date of the visit.
            data: isPanel
              ? { colorGeneticsTested: true }
              : { lastVettedDate: gameCalendarDate(now), healthStatus: 'Excellent' },
          });
          if (count !== 1) {
            throw new AlreadyDoneError();
          }
          // Equoria-m1wpx: the weekly "color genetics test" task counts the panel booking.
          if (isPanel) {
            await recordWeeklyTaskProgressTx(tx, {
              userId,
              kind: 'colorGeneticsTest',
              horseId,
              at: now,
            });
          }
          const horseUpdate = await tx.horse.findUnique({
            where: { id: horseId },
            select: {
              id: true,
              name: true,
              age: true,
              // The response's health words read the live age (Equoria-6pbka).
              dateOfBirth: true,
              healthStatus: true,
              lastVettedDate: true,
              lastFedDate: true,
              hungerSince: true,
              // A retired mare in foal keeps a hunger level (Equoria-0b6hw).
              inFoalSinceDate: true,
              colorGeneticsTested: true,
            },
          });
          // Equoria-2hfss: migrated to recordTransactionTx(tx, opts). tx is
          // structurally required (first arg); the service reads the
          // authoritative balanceAfter inside the same tx, so the caller no
          // longer supplies it. moneyAfter from debitMoneyOrThrow is kept
          // purely as the response-shape value (remainingMoney in the
          // 200 envelope below) — the ledger row's balanceAfter is sourced
          // independently inside the service.
          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: fee,
            category: 'vetService',
            description: `${service.name} for ${horse.name}`,
            metadata: { horseId, serviceId },
          });
          return { updatedHorse: horseUpdate, updatedUser: { money: moneyAfter } };
        }),
        { message: 'The vet office is busy right now, please retry in a moment.' },
      ));
    } catch (txErr) {
      if (txErr instanceof RetiredFromVetError) {
        return res.status(409).json({
          success: false,
          code: horseRetiredCode,
          message: 'The vet sees horses under 21, and mares in foal',
          data: null,
        });
      }
      // Sold or gone since the first read: the answer that read would have given.
      if (txErr instanceof HorseNotFoundError) {
        return res.status(404).json({ success: false, message: 'Horse not found', data: null });
      }
      if (txErr instanceof AlreadyDoneError) {
        return res.status(409).json({
          success: false,
          message: isPanel
            ? `${horse.name} has already been tested`
            : `${horse.name} has already been vetted`,
          data: null,
        });
      }
      if (txErr instanceof PriceChangedError) {
        return sendPriceChanged(res, txErr);
      }
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          message: `Insufficient funds. ${service.name} for ${horse.name} costs ${charge.toLocaleString('en-US')} EQ`,
          data: { required: charge },
        });
      }
      throw txErr;
    }

    logger.info(
      `[vetController] User ${userId} booked "${service.name}" for horse ${horseId} — cost ${charge}`,
    );

    res.status(200).json({
      success: true,
      message: `${service.name} booked successfully`,
      data: {
        horse: {
          id: updatedHorse.id,
          name: updatedHorse.name,
          lastVettedDate: updatedHorse.lastVettedDate,
          colorGeneticsTested: updatedHorse.colorGeneticsTested,
          vetHealth: getVetHealth(updatedHorse),
          feedHealth: getFeedHealth(updatedHorse),
          displayedHealth: getDisplayedHealth(updatedHorse),
        },
        service,
        cost: charge,
        remainingMoney: updatedUser.money,
      },
    });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[vetController] bookAppointment error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to book vet appointment', data: null });
  }
}
