/**
 * Pay Rider — payday is a player action (Equoria-hc96y).
 *
 * Owner rulings 2026-10-28 (q262/q265 notes): "payday is handled by players. They click
 * 'pay groom, pay rider'." Owner ruling 2026-10-29 (q268): pay any time during the
 * week; the week ends Sunday midnight Eastern, then the unpaid rules apply.
 *
 * Still true (q131/q142): a missed rider week is OWED, and the rider cannot ride until
 * this week and every owed week are paid — so one press of Pay Rider takes this week's
 * star price plus every owed week, all or nothing. A rider unpaid for a full week leaves
 * (riderUnpaidService). The hire charge is the hire week's pay (q111), so a rider hired
 * this week is already paid for it.
 *
 * A press takes only the amount its button showed (Equoria-6ylxn.2): the amount follows the star
 * level and the weeks owed, so an open page can show an old one.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { assertShownPrice, InsufficientFundsError } from '../../economy/index.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { lastDayToPay, lastStaffPaySettlement } from '../../staff/index.mjs';
import {
  getPreviousRiderPayWeekStart,
  getRiderPayWeekEnd,
  getRiderPayWeekStart,
  riderPayWeekKey,
} from './riderPayWeek.mjs';
import { collectRiderPayTx, lockRidersForPayTx } from './riderSalaryService.mjs';
import {
  handleUnpaidRiders,
  hiredAfterPayWeek,
  readSettledRiders,
  readUnpaidRiderStates,
  riderArrearsOwedStatus,
} from './riderUnpaidService.mjs';
import { riderPayrollFailureRecorder } from './riderPayrollFailures.mjs';

/** A refused press of Pay Rider: the route answers with `status`, `code` and `message`. */
export class RiderPayRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const riderSelect = {
  id: true,
  firstName: true,
  lastName: true,
  starLevel: true,
  userId: true,
  feeUnpaidSince: true,
  hiredAt: true,
  createdAt: true,
};

const riderName = rider => `${rider.firstName} ${rider.lastName}`.trim();

/**
 * Rider ids among `riderIds` with a 'paid' row for the pay week starting `weekStart`,
 * whoever paid it (Equoria-cs5sh.1): the week is paid per rider. A rider let go and hired
 * again in the same week keeps the earlier holder's row, and the new hire adds none.
 */
async function paidRiderIds(riderIds, weekStart) {
  if (riderIds.length === 0) {
    return new Set();
  }
  const rows = await prisma.riderSalaryPayment.findMany({
    where: {
      riderId: { in: riderIds },
      status: 'paid',
      OR: [
        { weekKey: riderPayWeekKey(weekStart) },
        { paymentDate: { gte: weekStart, lt: getRiderPayWeekEnd(weekStart) } },
      ],
    },
    select: { riderId: true },
  });
  return new Set(rows.map(row => row.riderId));
}

/**
 * This week's pay state for every rider on the player's roster. `amountDue` is what
 * one press takes: this week's pay, unless already paid, plus every owed week (q142).
 * `paidThisWeek` means nothing at all is due; `amountDue` is then the weekly pay, for the
 * label. `owedDue` is the part of `amountDue` owed from earlier weeks. `lastDayToPay` is the last
 * day an unpaid rider can be paid before they leave ('YYYY-MM-DD'); only an unpaid one has it.
 *
 * @param {string} userId
 * @param {Date} [now]
 * @param {Object} [client] - a transaction client, to read under its locks
 */
export async function getRiderPayStatus(userId, now = new Date(), client = prisma) {
  const payWeekStart = getRiderPayWeekStart(now);
  const roster = await client.rider.findMany({
    where: { userId, retired: false },
    select: riderSelect,
    orderBy: { id: 'asc' },
  });
  const riderIds = roster.map(rider => rider.id);
  const [user, settled, owedRows, unpaidStates] = await Promise.all([
    client.user.findUnique({ where: { id: userId }, select: { money: true } }),
    readSettledRiders(client, { userId, riderIds, payWeekStart }),
    client.riderSalaryPayment.findMany({
      where: {
        userId,
        riderId: { in: riderIds },
        status: riderArrearsOwedStatus,
        paymentDate: { lt: payWeekStart },
      },
      select: { riderId: true, amount: true },
    }),
    readUnpaidRiderStates(client, { userId, riders: roster }),
  ]);
  const settledAt = unpaidStates.size > 0 ? await lastStaffPaySettlement(now, client) : null;
  const money = user?.money ?? 0;
  const owedBy = new Map();
  for (const row of owedRows) {
    owedBy.set(row.riderId, (owedBy.get(row.riderId) ?? 0) + row.amount);
  }
  const riders = roster.map(rider => {
    const weeklyFee = hiredStaffFee(rider);
    const owed = owedBy.get(rider.id) ?? 0;
    const weekPaid = settled.has(rider.id);
    const paidThisWeek = weekPaid && owed === 0;
    const amountDue = weekPaid && owed > 0 ? owed : weeklyFee + owed;
    return {
      riderId: rider.id,
      weeklyFee,
      owed,
      owedDue: owed,
      amountDue,
      paidThisWeek,
      canAfford: money >= amountDue,
      feeUnpaid: rider.feeUnpaidSince !== null,
      ...(unpaidStates.has(rider.id) && {
        lastDayToPay: lastDayToPay(unpaidStates.get(rider.id), { now, settledAt }),
      }),
    };
  });
  return {
    weekEndsAt: getRiderPayWeekEnd(payWeekStart).toISOString(),
    money,
    riders,
  };
}

/**
 * Refuses the press unless `shownAmount` is what it takes now, before anything moves. Takes the
 * press's own locks first, which hold the coins, the rider and the owed weeks still until the end.
 * With nothing due, or the rider gone, the collection that follows says so.
 *
 * @returns {Promise<Object|undefined>} the rider's pay line, read under the locks
 */
async function assertShownAmountTx(tx, { userId, riderId, payWeekStart, now, shownAmount }) {
  await lockRidersForPayTx(tx, { userId, riderIds: [riderId], payWeekStart });
  const { riders } = await getRiderPayStatus(userId, now, tx);
  const line = riders.find(entry => entry.riderId === riderId);
  if (line && !line.paidThisWeek) {
    assertShownPrice(shownAmount, line.amountDue);
  }
  return line;
}

/**
 * The player presses Pay Rider for one rider on their roster.
 *
 * @param {string} userId
 * @param {number} riderId
 * @param {Date} [now]
 * @param {number|null} [shownAmount] - the amount on the pressed button. A route must pass null,
 *   never undefined, when the request has none: undefined means "no button", and is not checked.
 * @returns {Promise<{riderId: number, amount: number}>}
 * @throws {RiderPayRefusal} 404 riderNotFound, 409 alreadyPaid, 400 insufficientFunds
 * @throws {import('../../economy/index.mjs').PriceChangedError} the button showed another amount
 */
export async function payRider(userId, riderId, now = new Date(), shownAmount = undefined) {
  const notFound = new RiderPayRefusal(404, 'riderNotFound', 'Rider not found');
  const row = await prisma.rider.findFirst({
    where: { id: riderId, userId, retired: false },
    select: { ...riderSelect, user: { select: { username: true } } },
  });
  if (!row) {
    throw notFound;
  }
  const rider = { ...row, weeklyRate: hiredStaffFee(row) };
  const alreadyPaid = new RiderPayRefusal(
    409,
    'alreadyPaid',
    `${riderName(rider)} is already paid for this week.`,
  );
  // The week of the press, on purpose: one that waits for its locks past the week's end still pays
  // the week the player pressed for (Equoria-10snx).
  const payWeekStart = getRiderPayWeekStart(now);
  let outcome;
  try {
    outcome = await withRetryableTxMapping(
      prisma.$transaction(
        async tx => {
          const checked = shownAmount !== undefined;
          let { weeklyRate } = rider;
          if (checked) {
            const press = { userId, riderId, payWeekStart, now, shownAmount };
            // The star price read under the locks: the rider may have gained a star since.
            weeklyRate = (await assertShownAmountTx(tx, press))?.weeklyFee ?? weeklyRate;
          }
          const taken = await collectRiderPayTx(tx, {
            userId,
            username: row.user?.username ?? userId,
            riders: [{ ...rider, weeklyRate }],
            payWeekStart,
            now,
          });
          // What was really taken is the last word: anything else rolls all of it back.
          if (checked && !taken.skipped && !taken.notHeld) {
            assertShownPrice(shownAmount, taken.amount);
          }
          return taken;
        },
        { timeout: 30000 },
      ),
    );
  } catch (error) {
    if (error?.code === 'P2002') {
      throw alreadyPaid;
    }
    if (error instanceof InsufficientFundsError) {
      throw new RiderPayRefusal(
        400,
        'insufficientFunds',
        `You do not have enough EQ to pay ${riderName(rider)}.`,
      );
    }
    throw error;
  }
  if (outcome.notHeld) {
    throw notFound;
  }
  if (outcome.skipped) {
    throw alreadyPaid;
  }
  return { riderId: rider.id, amount: outcome.amount };
}

/**
 * The end of a pay week: every rider on a roster whose week went unpaid gets the unpaid
 * consequence. A rider hired after that week ended is passed over: its holder never had it then.
 * Takes no money. Run by the weekly job just after Sunday midnight Eastern, for the week
 * that has just ended, or for the ended `payWeeks` it is given, some of which the server may have
 * missed (Equoria-82zoc): oldest first, all of one rider's weeks in one transaction.
 *
 * @param {Date} [now] - any instant in the pay week AFTER the one to settle
 * @param {{userId?: string|null, payWeeks?: Date[]}} [options] - scope to ONE player (tests must);
 *   `payWeeks`: starts of the ended pay weeks to settle, oldest first (default: the last one)
 */
export async function settleEndedRiderPayWeek(
  now = new Date(),
  { userId = null, payWeeks = [getPreviousRiderPayWeekStart(getRiderPayWeekStart(now))] } = {},
) {
  const results = { users: 0, graced: 0, released: 0, errors: [] };
  if (payWeeks.length === 0) {
    return results;
  }
  const weekStart = payWeeks.at(-1);
  const lastWeek = getPreviousRiderPayWeekStart(getRiderPayWeekStart(now));
  // Equoria-brh8c: each rider this pass could not settle is recorded for the owner.
  const recordFailure = (rider, error, ownerId, week) =>
    riderPayrollFailureRecorder('weeklySettlement', week)(rider, error, ownerId);
  const roster = await prisma.rider.findMany({
    where: { userId: userId ?? { not: null }, retired: false },
    select: riderSelect,
    orderBy: { id: 'asc' },
  });
  const byUser = new Map();
  for (const row of roster) {
    if (!byUser.has(row.userId)) {
      byUser.set(row.userId, []);
    }
    byUser.get(row.userId).push({ ...row, weeklyRate: hiredStaffFee(row) });
  }
  for (const [ownerId, riders] of byUser) {
    try {
      const riderIds = riders.map(rider => rider.id);
      const openWeeks = new Map(riderIds.map(riderId => [riderId, []]));
      for (const week of payWeeks) {
        const paid = await paidRiderIds(riderIds, week);
        for (const rider of riders) {
          // The hire paid its own week. An old one may have no row that says so, and a missed
          // week must not charge it.
          const hiredThen = week < lastWeek && (rider.hiredAt ?? rider.createdAt) >= week;
          if (!paid.has(rider.id) && !hiredThen && !hiredAfterPayWeek(rider, week)) {
            openWeeks.get(rider.id).push(week);
          }
        }
      }
      const unpaid = riders
        .map(rider => ({ ...rider, payWeeks: openWeeks.get(rider.id) }))
        .filter(rider => rider.payWeeks.length > 0);
      if (unpaid.length === 0) {
        continue;
      }
      results.users++;
      // Decides each rider again on its locked row before marking it.
      const outcome = await handleUnpaidRiders(ownerId, unpaid, weekStart, {
        passOverGone: true,
        // A rider that could not be settled fails the pass, so the job tries again.
        onFailure: async (rider, error, holderId, week) => {
          results.errors.push(`Rider ${rider.id}: ${error.message}`);
          await recordFailure(rider, error, holderId, week);
        },
      });
      results.graced += outcome.graced;
      results.released += outcome.released;
    } catch (error) {
      results.errors.push(`User ${ownerId}: ${error.message}`);
      logger.error(
        `[riderPlayerPayService] Week-end settlement failed for user ${ownerId}: ${error.message}`,
      );
      // Nobody on this player's roster was settled: the failure is each rider's.
      for (const rider of riders) {
        await recordFailure(rider, error, ownerId, weekStart);
      }
    }
  }
  return results;
}
