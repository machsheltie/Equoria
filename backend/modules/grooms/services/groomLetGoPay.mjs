/**
 * The pay side of letting a groom go and of hiring one from the pool (Equoria-c7zy5).
 *
 * Letting a groom go does not cancel a missed week for the same player: "Yes. You owe that week
 * and see it on the Staff page after you hire them back. Otherwise letting go and hiring back is
 * a way to skip a week's pay." (Q-DESK-1049 A). Another player who hires the groom owes nothing
 * for it, and the hire fee pays the week of the hire (Q-DESK-1050 A).
 */

import { arrearsOwedStatuses, arrearsSettledStatus } from './groomFeeBasisService.mjs';
import {
  engagementEndReasons,
  lockGroomsForPayTx,
  releaseGroomTx,
} from './groomEngagementService.mjs';
import {
  payWeekGivenBackTx,
  recordUnpaidWeekTx,
  settleGroomWeekTx,
} from './groomFeeArrearsService.mjs';
import { readOwedWeeks } from './groomFeeCollection.mjs';
import { getPayWeekEnd, getPayWeekStart, getPreviousPayWeekStart } from './groomPayWeek.mjs';

const insideWeek = payWeekStart => ({ gte: payWeekStart, lt: getPayWeekEnd(payWeekStart) });

/**
 * The player lets a groom go: back to the pool, assignments ended.
 *
 * The week that ended before `now` is settled first, as the job would, so letting go before the
 * job runs cancels nothing; without a notice, since the player is letting the groom go. A groom
 * already unpaid for an earlier week leaves by that settlement, debts written off; not when a
 * time-back gave the ended week back: it is let go and keeps the older debt.
 *
 * @param {Object} tx - Prisma transaction client; this must be its first statement
 * @param {{groomId: number, userId: string, now?: Date}} params
 * @returns {Promise<boolean>} false when the groom is not on this player's staff
 */
export async function letGroomGoTx(tx, { groomId, userId, now = new Date() }) {
  const endedWeek = getPreviousPayWeekStart(getPayWeekStart(now));
  const [groom] = await lockGroomsForPayTx(tx, {
    userId,
    groomIds: [groomId],
    payWeekStart: endedWeek,
  });
  if (!groom) {
    return false;
  }
  const { outcome } = await settleGroomWeekTx(tx, {
    groom,
    userId,
    payWeekStart: endedWeek,
    lettingGo: true,
    now,
  });
  if (outcome !== 'leftForHirePool') {
    await releaseGroomTx(tx, {
      groomId,
      userId,
      reason: engagementEndReasons.RELEASED,
      notify: false,
      now,
    });
  }
  return true;
}

/**
 * Does this player, hiring the groom back, owe the week that just ended? Only when they let the
 * groom go during or after it, having had it since before it began, and nothing says otherwise:
 * no hire inside the week (that hire paid it), no record of the week already, no time-back that
 * gave the week back, and no older week owed (the groom could not work in it).
 */
async function owesEndedWeekTx(tx, { groom, userId, endedWeek }) {
  const heldIntoIt = await tx.groomEngagement.findFirst({
    where: {
      groomId: groom.id,
      userId,
      endReason: engagementEndReasons.RELEASED,
      startedAt: { lt: endedWeek },
      endedAt: { gt: endedWeek },
    },
    select: { id: true },
  });
  if (!heldIntoIt) {
    return false;
  }
  const hiredInsideIt = await tx.groomEngagement.findFirst({
    where: { groomId: groom.id, startedAt: insideWeek(endedWeek) },
    select: { id: true },
  });
  const recorded = await tx.groomSalaryPayment.findFirst({
    where: {
      groomId: groom.id,
      userId,
      paymentType: 'weeklySalary',
      paymentDate: insideWeek(endedWeek),
    },
    select: { id: true },
  });
  if (hiredInsideIt || recorded || (await payWeekGivenBackTx(tx, endedWeek))) {
    return false;
  }
  const older = await readOwedWeeks(tx, { userId, groomIds: [groom.id], payWeekStart: endedWeek });
  return older.size === 0;
}

/**
 * What a player hiring a groom from the pool still owes that groom: the start of the oldest owed
 * pay week, or null. The caller has claimed the groom in this transaction and marks it with the
 * answer, so the debt comes back with the groom and Pay Groom takes it. The hire's own price does
 * not change.
 *
 * @param {Object} tx
 * @param {{groom: {id: number, starLevel: string}, userId: string, hiredAt: Date}} params
 * @returns {Promise<Date|null>}
 */
export async function groomDebtOnHireTx(tx, { groom, userId, hiredAt }) {
  const hireWeek = getPayWeekStart(hiredAt);
  // The hire pays its own week, so a failed payday earlier in it is no longer a debt.
  await tx.groomSalaryPayment.updateMany({
    where: {
      groomId: groom.id,
      userId,
      paymentType: 'weeklySalary',
      status: { in: [...arrearsOwedStatuses] },
      paymentDate: insideWeek(hireWeek),
    },
    data: { status: arrearsSettledStatus },
  });
  const endedWeek = getPreviousPayWeekStart(hireWeek);
  if (await owesEndedWeekTx(tx, { groom, userId, endedWeek })) {
    await recordUnpaidWeekTx(tx, {
      groom,
      userId,
      payWeekStart: endedWeek,
      status: 'missedInsufficientFunds',
    });
  }
  const owed = await readOwedWeeks(tx, { userId, groomIds: [groom.id], payWeekStart: hireWeek });
  return owed.get(groom.id)?.oldest ?? null;
}
