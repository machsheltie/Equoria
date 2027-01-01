/**
 * Farrier Controller (owner ruling 2026-10-23, Equoria-zmqzf).
 *
 * The farrier has ONE action: once a week the player shoes a horse for
 * shoeingCost coins. The horse's `lastShod` is set to now and, for now, one
 * random stat gains +1. There are no tiers, trims, durations, outcome grades,
 * hoof condition or decay.
 *
 * "Once a week" is game time (US Eastern, utils/gameTime.mjs): a horse can be
 * shod again when seven Eastern calendar days have passed since its last
 * shoeing. The limit is enforced inside the transaction by a guarded
 * conditional updateMany on the horse row, so concurrent clicks cannot shoe
 * (or charge for) the same horse twice.
 *
 * Owner ruling 2026-10-26 (q78, Equoria-zz14s): the farrier's shoe types are a
 * data list (farrierServices; Basic Shoes at 50 for now, more later). The page
 * shows each as a box with a dropdown of the player's horses: a horse shod this
 * week is greyed out and a retired horse (21+) is not listed (GET /horses). Shoeing
 * has the same age rule: 409 with the code horseRetired, nothing charged (Equoria-cludh).
 *
 * Routes:
 *   GET  /api/v1/farrier/shoe-types -> the shoe types
 *   GET  /api/v1/farrier/horses     -> the player's horses under 21, with shod state
 *   POST /api/v1/farrier/shoe-horse -> shoe a horse. Body: { horseId, serviceId? }
 *        (serviceId defaults to basic-shoes, the only type today)
 */

import prisma from '../../../../../packages/database/prismaClient.mjs';
import logger from '../../../../utils/logger.mjs';
import { recordWeeklyTaskProgressTx } from '../../../events/index.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { retirementAgeYears } from '../../../../constants/horseAgePolicy.mjs';
import { liveAgeBelowClauses, liveHorseAgeYears } from '../../../../utils/horseAge.mjs';
import { horseStatValues } from '../../../../constants/schema.mjs';
import { horseRetiredCode } from '../../../../errors/HorseRetiredError.mjs';
import {
  recordTransactionTx,
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../services/financialLedgerService.mjs';
import { isShodThisWeek, shoeableWhere } from '../services/shoeingWeek.mjs';

/** The shoe types, as data. Prices are the owner's. */
export const farrierServices = [
  {
    id: 'basic-shoes',
    name: 'Basic Shoes',
    description: 'A standard set of shoes. A shod horse gains +1 in one stat.',
    cost: 50,
    actionLabel: 'Shoe Horse',
  },
];
export const defaultServiceId = 'basic-shoes';
export const shoeingCost = farrierServices[0].cost;

class AlreadyShodThisWeekError extends Error {}
class HorseNotFoundError extends Error {}
class TooOldForShoesError extends Error {}

/**
 * GET /api/v1/farrier/shoe-types
 * (Not /services: that path stays 404, guarded by farrierController.test.mjs.)
 */
export async function getFarrierServices(_req, res) {
  res.status(200).json({
    success: true,
    message: 'Farrier services retrieved successfully',
    data: farrierServices,
  });
}

/**
 * GET /api/v1/farrier/horses
 * The dropdown list: the player's horses under 21 and whether each is shod.
 */
export async function getFarrierHorses(req, res) {
  try {
    const now = new Date();
    const rows = await prisma.horse.findMany({
      where: {
        userId: req.user.id,
        // Equoria-66qkj: under 21 on the live Eastern age (a pending birthday counts).
        OR: liveAgeBelowClauses(retirementAgeYears, now),
      },
      select: { id: true, name: true, lastShod: true },
      orderBy: { name: 'asc' },
    });
    res.status(200).json({
      success: true,
      message: 'Farrier horses retrieved successfully',
      data: rows.map(horse => ({
        id: horse.id,
        name: horse.name,
        shod: isShodThisWeek(horse.lastShod, now),
      })),
    });
  } catch (error) {
    logger.error(`[farrierController] getFarrierHorses error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to load horses', data: null });
  }
}

function pickRandomStat() {
  return horseStatValues[Math.floor(Math.random() * horseStatValues.length)];
}

/** Which rule refuses this horse a shoeing at `now`, as the error to throw; null if none. */
async function horseRefusal(tx, { horseId, userId, now }) {
  const horse = await tx.horse.findFirst({
    where: { id: horseId, userId },
    select: { age: true, dateOfBirth: true, lastShod: true },
  });
  if (!horse) {
    return new HorseNotFoundError();
  }
  if (liveHorseAgeYears(horse, now) >= retirementAgeYears) {
    return new TooOldForShoesError();
  }
  return isShodThisWeek(horse.lastShod, now) ? new AlreadyShodThisWeekError() : null;
}

/**
 * POST /api/v1/farrier/shoe-horse
 * Body: { horseId, serviceId? }
 */
export async function shoeHorse(req, res) {
  try {
    const userId = req.user.id;
    const { horseId, serviceId = defaultServiceId } = req.body;

    const service = farrierServices.find(entry => entry.id === serviceId);
    if (!service) {
      return res.status(404).json({ success: false, message: 'Service not found', data: null });
    }

    const horse = await prisma.horse.findFirst({ where: { id: horseId, userId } });
    if (!horse) {
      return res.status(404).json({ success: false, message: 'Horse not found', data: null });
    }

    const stat = pickRandomStat();

    let updatedHorse;
    let moneyAfter;
    try {
      ({ updatedHorse, moneyAfter } = await withRetryableTxMapping(
        prisma.$transaction(async tx => {
          // Lock order User -> Horse (Equoria-6p398.9): the debit writes the
          // User row first. Equoria-kl16c: paired SystemAccount burn credit.
          const balance = await debitMoneyOrThrow(tx, {
            userId,
            amount: service.cost,
            systemAccount: systemAccountBurn,
            category: 'farrierServiceBurn',
            description: `Farrier fee, shoeing ${horse.name}`,
            metadata: { horseId },
          }).catch(async error => {
            if (!(error instanceof InsufficientFundsError)) {
              throw error;
            }
            // The horse is answered before the purse (Equoria-7tlt5): the same press
            // again, after a lost answer, must say she is shod, not that coins are short.
            // A short purse debited nothing (a press that waited for the first one's User
            // row may hold it until the rollback), and it reads that shoeing here.
            throw (await horseRefusal(tx, { horseId, userId, now: new Date() })) ?? error;
          });
          // One clock for every rule and date from here, read once the horse's row is held too:
          // a shoeing that waited past Eastern midnight belongs to the new day. FOR NO KEY
          // UPDATE, the lock the write takes anyway, at the same place in the order.
          await tx.$queryRaw`
            SELECT "id" FROM "horses"
            WHERE "id" = ${horseId} AND "userId" = ${userId} FOR NO KEY UPDATE`;
          const now = new Date();
          // The weekly limit and the age rule: a guarded conditional update. A
          // second concurrent click, a click inside the week or a horse of 21
          // matches no row and rolls the debit back with the thrown error. Both
          // rules are an OR, so they are joined with AND.
          const { count } = await tx.horse.updateMany({
            where: {
              id: horseId,
              userId,
              AND: [shoeableWhere(now), { OR: liveAgeBelowClauses(retirementAgeYears, now) }],
            },
            data: { lastShod: now, [stat]: { increment: 1 } },
          });
          if (count !== 1) {
            // Which rule refused, by the same clock.
            throw (
              (await horseRefusal(tx, { horseId, userId, now })) ?? new AlreadyShodThisWeekError()
            );
          }
          const shod = await tx.horse.findUnique({
            where: { id: horseId },
            select: { id: true, name: true, lastShod: true },
          });
          // Equoria-m1wpx: the weekly "have a horse shod" task counts this shoeing.
          await recordWeeklyTaskProgressTx(tx, { userId, kind: 'shoeHorse', horseId, at: now });
          await recordTransactionTx(tx, {
            userId,
            type: 'debit',
            amount: service.cost,
            category: 'farrierService',
            description: `Shoeing for ${horse.name}`,
            metadata: { horseId },
          });
          return { updatedHorse: shod, moneyAfter: balance };
        }),
        { message: 'The farrier is busy right now, please retry in a moment.' },
      ));
    } catch (txErr) {
      if (txErr instanceof InsufficientFundsError) {
        return res.status(400).json({
          success: false,
          message: `Insufficient funds. ${service.name} costs ${service.cost.toLocaleString('en-US')} EQ`,
          data: { required: service.cost },
        });
      }
      if (txErr instanceof HorseNotFoundError) {
        return res.status(404).json({ success: false, message: 'Horse not found', data: null });
      }
      if (txErr instanceof TooOldForShoesError) {
        return res.status(409).json({
          success: false,
          code: horseRetiredCode,
          message: 'Shoes are for horses under 21',
          data: null,
        });
      }
      if (txErr instanceof AlreadyShodThisWeekError) {
        return res.status(409).json({
          success: false,
          message: `${horse.name} has already been shod this week`,
          data: null,
        });
      }
      throw txErr;
    }

    logger.info(`[farrierController] User ${userId} shod horse ${horseId}`);

    res.status(200).json({
      success: true,
      message: `${horse.name} has been shod`,
      data: {
        horse: { id: updatedHorse.id, name: updatedHorse.name, lastShod: updatedHorse.lastShod },
        statGained: stat,
        cost: service.cost,
        remainingMoney: moneyAfter,
      },
    });
  } catch (error) {
    // Equoria-7x9po: surface the retryable 503 from withRetryableTxMapping.
    if (error?.status === 503) {
      return res.status(503).json({ success: false, message: error.message, data: null });
    }
    logger.error(`[farrierController] shoeHorse error: ${error.message}`);
    res.status(500).json({ success: false, message: 'Failed to shoe horse', data: null });
  }
}
