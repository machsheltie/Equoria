/**
 * Rider unpaid-week consequences (owner ruling 2026-10-27, q111; Equoria-gafyt).
 *
 * The groom rule, applied to riders: a rider whose weekly pay is not taken cannot
 * ride that week, and after a full unpaid week the rider leaves. Per unpaid rider,
 * exactly one of three things happens:
 *
 *   already unpaid for a STRICTLY EARLIER pay week, and told in time to have had all of this one
 *     -> LEAVE. The rider leaves the player's stable for the riders-for-hire pool at
 *        its current level with its reveals intact (owner ruling 2026-10-28, q177;
 *        riderFreeAgentPool.mjs), active assignments end, and the player is told, all
 *        in one transaction.
 *   not yet marked unpaid
 *     -> GRACE. `feeUnpaidSince` is stamped with this pay week, the rider stays on
 *        the roster but cannot ride, and the player is told.
 *   marked unpaid for THIS pay week already, or for a later one
 *     -> nothing new: no second notice. The week is still written down, once: owed too, unless a
 *        time-back that moved the mark here gave this week back.
 *
 * A rider unpaid for an earlier week also stays, still unpaid, when the player has paid a LATER
 * week, or when the game's message came too late to leave them all of this week to pay (owner
 * ruling Q-DESK-1156 A, Equoria-y4oni; unpaidStaffWarning.mjs in the staff module): the server
 * missed that Sunday, or the pass failed. Every week that ended meanwhile is owed, and the rider
 * leaves only when the whole week after the message ends unpaid too. So one run never both marks a
 * rider and sends them away. The same rule as for a groom (groomFeeArrearsService).
 *
 * `allowLeave: false` is for a pass that FAILED for a reason that is not the player's
 * (a thrown transaction): the rider is put in grace so nobody rides for free, but
 * never released, because losing a rider is the penalty for not paying.
 *
 * Who owes the week (Equoria-5t2uj): the player holding the rider when it ended, if they
 * hired it before then and nobody paid it. A player who hired later owes nothing for it, and
 * no player inherits another's debt. Letting the rider go does not cancel a missed week for
 * the SAME player (q131, q142): `letRiderGoTx` settles it first, and hiring the rider back
 * brings the debt back (`riderDebtOnHireTx`).
 *
 * LOCK ORDER of everything that touches a rider's pay (Equoria-fxtvl): Pay Rider
 * (riderSalaryService), the settlement and its re-run, letting go, and the pool hire. Each
 * skips what it does not need, and none takes them in another order:
 *   the (player, week) advisory lock (several ended weeks: oldest first) -> the User row -> the burn account (only when paying)
 *   or the horses by ascending id (only when the rider may leave; never both) -> the rider
 *   row -> rider_salary_payments and the rest.
 * A rider's pay rows and its unpaid mark are read and written only under the rider row's lock.
 * The User row is never locked FOR UPDATE here: that would block the foreign-key check of a
 * transaction already holding the rider. Nor is the rider row, by Pay Rider, the settlement or
 * letting go: whoever first reads a rider with no growth profile inserts one and then checks its
 * foreign key, while a rider leaving needs that same profile. FOR NO KEY UPDATE lets the check
 * through and still makes these paths, and every update of the rider, wait for each other.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../utils/notificationService.mjs';
import {
  acquireRiderPayWeekLockTx,
  getPreviousRiderPayWeekStart,
  getRiderPayWeekEnd,
  getRiderPayWeekStart,
  riderPayWeekKey,
} from './riderPayWeek.mjs';
import { returnRiderToPoolTx } from './riderFreeAgentPool.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import {
  appliedTimeBackWindows,
  hadFullWeekToPay,
  lastDayToPay,
  weekGivenBack,
} from '../../staff/index.mjs';

/** The player is told this rider cannot ride until the week's pay is taken. */
export const riderFeeUnpaidNotificationType = 'riderFeeUnpaid';
/** The player is told the rider has left after a full unpaid week. */
export const riderReleasedNotificationType = 'riderReleased';

/** A missed week still owed: collected with the next payday (owner q131). */
export const riderArrearsOwedStatus = 'missed';
/** A missed week collected with a later payday. */
export const riderArrearsSettledStatus = 'arrearsSettled';
/** A missed week forgiven because the rider left; the debt does not outlive the rider. */
export const riderArrearsWrittenOffStatus = 'arrearsWrittenOff';

/**
 * The player let the rider go in a week nobody had paid. A record, not a debt: nothing
 * collects or shows it. It becomes 'missed' only if the same player hires the rider back in
 * the very next week.
 */
const riderLetGoUnpaidStatus = 'letGoUnpaid';

/** Has a FULL pay week gone unpaid? True only for a STRICTLY EARLIER unpaid pay week. */
export function hasFullUnpaidRiderWeek(feeUnpaidSince, payWeekStart) {
  if (!feeUnpaidSince) {
    return false;
  }
  return new Date(feeUnpaidSince).getTime() < payWeekStart.getTime();
}

/**
 * Equoria-hc96y: was this rider paid for `payWeekStart`? Read under the pay-week lock, so
 * a player who pressed Pay Rider while the week-end pass was choosing whom to mark unpaid
 * is never marked unpaid for the week they paid. Old Monday-keyed rows count by date.
 * Whoever paid it counts (Equoria-cs5sh.1): a rider let go and hired again in the same
 * week keeps the earlier holder's row. Owed weeks, unlike paid ones, are per player.
 */
async function paidForWeekTx(tx, riderId, payWeekStart) {
  const row = await tx.riderSalaryPayment.findFirst({
    where: {
      riderId,
      status: 'paid',
      OR: [
        { weekKey: riderPayWeekKey(payWeekStart) },
        { paymentDate: { gte: payWeekStart, lt: getRiderPayWeekEnd(payWeekStart) } },
      ],
    },
    select: { id: true },
  });
  return row !== null;
}

/**
 * Did the holder hire this rider only after the pay week starting `payWeekStart` ended? The
 * hire paid its own week, so the ended one is not theirs. A rider with no hire date was
 * created by its hire (Equoria-cs5sh.3).
 */
export function hiredAfterPayWeek(rider, payWeekStart) {
  return (rider.hiredAt ?? rider.createdAt) >= getRiderPayWeekEnd(payWeekStart);
}

/** The weeks before `payWeekStart` this player owes the rider for, and when each was told. */
function owedBeforeTx(tx, riderId, userId, payWeekStart) {
  return tx.riderSalaryPayment.findMany({
    where: {
      riderId,
      userId,
      status: riderArrearsOwedStatus,
      paymentDate: { lt: payWeekStart },
    },
    select: { paymentDate: true, createdAt: true },
  });
}

/**
 * May this rider, already unpaid for an earlier week, still not be sent away for `payWeekStart`?
 * Yes when this player has paid a later week, and when the message came too late to leave them all
 * of this one to pay (Q-DESK-1156 A).
 */
async function staysUnpaidTx(tx, riderId, userId, payWeekStart) {
  const paidLater = await tx.riderSalaryPayment.findFirst({
    where: {
      riderId,
      userId,
      status: 'paid',
      paymentDate: { gte: getRiderPayWeekEnd(payWeekStart) },
    },
    select: { id: true },
  });
  return (
    paidLater !== null ||
    !hadFullWeekToPay(await owedBeforeTx(tx, riderId, userId, payWeekStart), payWeekStart)
  );
}

/** Did an outage time-back give this pay week back? Then nobody owes it (Equoria-xylza). */
async function weekGivenBackTx(tx, payWeekStart) {
  const week = { start: payWeekStart, end: getRiderPayWeekEnd(payWeekStart) };
  return weekGivenBack(await appliedTimeBackWindows(week.start, tx), week);
}

const riderName = rider => `${rider.firstName} ${rider.lastName}`.trim();

/**
 * Take the settlement's locks for one rider, in the order in this file's header, and read the
 * rider as it now is. The week-end job reads its roster long before a rider's turn, so only
 * this row may decide.
 */
async function lockRiderForWeekEndTx(
  tx,
  { riderId, userId, payWeekStart, earlierWeeks = [], ownHorsesOnly = false },
) {
  for (const week of [...earlierWeeks, payWeekStart]) {
    await acquireRiderPayWeekLockTx(tx, userId, week);
  }
  // The lock the pay rows' foreign key takes, taken in its place in the order.
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR KEY SHARE`;
  const active = await tx.riderAssignment.findMany({
    where: { riderId, isActive: true },
    select: { horseId: true },
  });
  const horseIds = [...new Set(active.map(a => a.horseId))].sort((a, b) => a - b);
  if (horseIds.length > 0 && ownHorsesOnly) {
    await tx.$queryRaw`
      SELECT "id" FROM "horses" WHERE "id" = ANY(${horseIds}) AND "userId" = ${userId} ORDER BY "id" FOR UPDATE`;
  } else if (horseIds.length > 0) {
    await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ANY(${horseIds}) ORDER BY "id" FOR UPDATE`;
  }
  await tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${riderId} FOR NO KEY UPDATE`;
  return tx.rider.findUnique({
    where: { id: riderId },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      starLevel: true,
      userId: true,
      retired: true,
      feeUnpaidSince: true,
      hiredAt: true,
      createdAt: true,
    },
  });
}

/**
 * One pay row for a week nobody paid, dated with that week's start. `createdAt` is when the player
 * was told: the message is sent in the same transaction (Equoria-y4oni).
 */
function recordUnpaidWeekTx(tx, { rider, userId, payWeekStart, status }) {
  return tx.riderSalaryPayment.create({
    data: {
      riderId: rider.id,
      userId,
      // The star level's price, read off the row's starLevel: the row carries no stored rate.
      amount: hiredStaffFee(rider),
      weekKey: riderPayWeekKey(payWeekStart),
      paymentDate: payWeekStart,
      status,
      createdAt: new Date(),
    },
  });
}

/** Back to the pool, assignments ended. */
async function returnToPoolTx(tx, { rider, userId, now }) {
  const left = await returnRiderToPoolTx(tx, { riderId: rider.id, userId, now });
  if (left !== 1) {
    throw new Error(`Rider ${rider.id} was no longer on user ${userId}'s roster when they left`);
  }
  await tx.riderAssignment.updateMany({
    where: { riderId: rider.id, isActive: true },
    data: { isActive: false },
  });
}

async function leaveTx(tx, { rider, userId, payWeekStart, notify, now }) {
  const active = await tx.riderAssignment.findMany({
    where: { riderId: rider.id, isActive: true },
    select: { horse: { select: { id: true, name: true } } },
    orderBy: { horseId: 'asc' },
  });
  await returnToPoolTx(tx, { rider, userId, now });
  await recordUnpaidWeekTx(tx, { rider, userId, payWeekStart, status: 'releasedNonPayment' });
  await tx.riderSalaryPayment.updateMany({
    where: { riderId: rider.id, userId, status: riderArrearsOwedStatus },
    data: { status: riderArrearsWrittenOffStatus },
  });
  if (!notify) {
    return null;
  }
  const payload = {
    riderId: rider.id,
    riderName: riderName(rider),
    weeklyRate: hiredStaffFee(rider),
    horses: active.filter(a => a.horse).map(a => ({ id: a.horse.id, name: a.horse.name })),
  };
  await createNotificationTx(tx, userId, riderReleasedNotificationType, payload);
  return payload;
}

async function graceTx(tx, { rider, userId, payWeekStart, notify }) {
  await tx.rider.update({ where: { id: rider.id }, data: { feeUnpaidSince: payWeekStart } });
  await recordUnpaidWeekTx(tx, { rider, userId, payWeekStart, status: riderArrearsOwedStatus });
  if (!notify) {
    return { payload: null, noticeId: null };
  }
  const payload = {
    riderId: rider.id,
    riderName: riderName(rider),
    weeklyRate: hiredStaffFee(rider),
    payWeekStart: payWeekStart.toISOString(),
    canRide: false,
    graceWeeks: 1,
  };
  const notice = await createNotificationTx(tx, userId, riderFeeUnpaidNotificationType, payload);
  return { payload, noticeId: notice.id };
}

/**
 * Settle one ended pay week for one rider: the one definition, used by the weekly job, the
 * owner's re-run and letting go. The caller holds the locks (lockRiderForWeekEndTx) and passes
 * the locked row. Takes no money. A week already paid or already recorded is left alone, so a
 * late, repeated or overlapping run changes nothing. So is a week a time-back gave back.
 *
 * @param {Object} tx
 * @param {{ rider: Object|null, riderId: number, userId: string, payWeekStart: Date,
 *   allowLeave?: boolean, notify?: boolean, now?: Date }} params
 * @returns {Promise<{ outcome: 'alreadyPaid'|'alreadySettled'|'noLongerOnStaff'|'hiredThatWeek'|
 *   'leftRoster'|'cannotRide'|'stillUnpaid', payload: Object|null, noticeId?: number|null }>}
 *   `payload`: the notice sent; `noticeId`: the row of a "cannot ride" notice
 */
async function settleLockedRiderTx(
  tx,
  { rider, riderId, userId, payWeekStart, allowLeave = true, notify = true, now = new Date() },
) {
  if (await paidForWeekTx(tx, riderId, payWeekStart)) {
    return { outcome: 'alreadyPaid', payload: null };
  }
  const recorded = await tx.riderSalaryPayment.findFirst({
    where: {
      riderId,
      userId,
      status: { not: 'paid' },
      OR: [{ weekKey: riderPayWeekKey(payWeekStart) }, { paymentDate: payWeekStart }],
    },
    select: { id: true },
  });
  if (recorded) {
    return { outcome: 'alreadySettled', payload: null };
  }
  if (rider?.userId !== userId) {
    throw new Error(`Rider ${riderId} was no longer on user ${userId}'s roster`);
  }
  if (rider.retired) {
    return { outcome: 'noLongerOnStaff', payload: null };
  }
  if (hiredAfterPayWeek(rider, payWeekStart)) {
    return { outcome: 'hiredThatWeek', payload: null };
  }
  if (await weekGivenBackTx(tx, payWeekStart)) {
    // Nothing is owed for it. A mark a time-back moved onto this very week keeps its record.
    if (rider.feeUnpaidSince?.getTime() === payWeekStart.getTime()) {
      const status = riderArrearsWrittenOffStatus;
      await recordUnpaidWeekTx(tx, { rider, userId, payWeekStart, status });
    }
    return { outcome: 'alreadySettled', payload: null };
  }
  if (rider.feeUnpaidSince === null) {
    const { payload, noticeId } = await graceTx(tx, { rider, userId, payWeekStart, notify });
    return { outcome: 'cannotRide', payload, noticeId };
  }
  // Marked for this very week with no row for it (a time-back moved an older week's mark here): it
  // went unpaid as well, so it is owed too, as for a groom. The rider stays: the mark is not from
  // an earlier week.
  const mayLeave = allowLeave && hasFullUnpaidRiderWeek(rider.feeUnpaidSince, payWeekStart);
  if (mayLeave && !(await staysUnpaidTx(tx, riderId, userId, payWeekStart))) {
    const payload = await leaveTx(tx, { rider, userId, payWeekStart, notify, now });
    return { outcome: 'leftRoster', payload };
  }
  // The rider stays, unpaid since the week it is marked with, and this one is owed too. No second
  // notice. A failed pass (not the player's fault) never releases.
  await recordUnpaidWeekTx(tx, { rider, userId, payWeekStart, status: riderArrearsOwedStatus });
  return { outcome: 'stillUnpaid', payload: null };
}

/**
 * Name the last day to pay in a "not paid" notice just written. It depends on the weeks settled
 * with it, so it is worked out after the last of them.
 */
async function nameLastDayTx(tx, { rider, userId, marked }) {
  const thisWeek = getRiderPayWeekStart(new Date());
  const lastDay = lastDayToPay({
    owed: await owedBeforeTx(tx, rider.id, userId, thisWeek),
    unpaidSince: rider.feeUnpaidSince,
    thisWeekPaid: await paidForWeekTx(tx, rider.id, thisWeek),
  });
  const payload = { ...marked.payload, lastDayToPay: lastDay };
  await tx.notification.update({ where: { id: marked.noticeId }, data: { payload } });
  return { ...marked, payload };
}

/**
 * Settle ended pay weeks for one rider, oldest first, in the caller's transaction, stopping once
 * the rider has left (Equoria-82zoc). A rider marked here stays, whatever the weeks after: the
 * player has only now been told (Q-DESK-1156 A).
 */
async function settleRiderWeeksTx(
  tx,
  { rider, riderId, userId, payWeeks, allowLeave = true },
  onWeek = () => {},
) {
  let current = rider;
  let marked = null;
  let last = null;
  for (const payWeekStart of payWeeks) {
    onWeek(payWeekStart);
    last = await settleLockedRiderTx(tx, {
      rider: current,
      riderId,
      userId,
      payWeekStart,
      allowLeave: allowLeave && marked === null,
    });
    if (last.outcome === 'leftRoster') {
      return last;
    }
    if (last.outcome === 'cannotRide') {
      marked = last;
      current = { ...current, feeUnpaidSince: payWeekStart };
    }
  }
  return marked ? nameLastDayTx(tx, { rider: current, userId, marked }) : last;
}

/** The live nudge for a settlement's notice, once its transaction has committed. */
function announceAfterCommit(userId, { outcome, payload }) {
  const type =
    outcome === 'leftRoster' ? riderReleasedNotificationType : riderFeeUnpaidNotificationType;
  finalizeNotificationAfterCommit(userId, type, payload);
}

/**
 * Apply the non-payment consequence to each unpaid rider, one transaction per rider
 * so one failure cannot stop the rest. Never throws.
 *
 * @param {string} userId
 * @param {Array<{id: number, payWeeks?: Date[]}>} unpaid - who to look at; each rider's locked row
 *   decides. `payWeeks`: the ended weeks to settle, oldest first, when the server missed some;
 *   else `payWeekStart` alone. All of them are settled or none is.
 * @param {Date} payWeekStart
 * @param {{allowLeave?: boolean, passOverGone?: boolean, onFailure?: (rider: Object, error: Error,
 *   userId: string, payWeek: Date) => Promise<void>}} [options]
 *   `passOverGone`: the list was read a while ago, so a rider the player has let go since is
 *   passed over; else that is a failure.
 *   `onFailure` records a rider whose consequence could not be applied, for the
 *   owner's payroll diagnostics (Equoria-brh8c). It must not throw.
 * @returns {Promise<{graced: number, released: number}>}
 */
export async function handleUnpaidRiders(
  userId,
  unpaid,
  payWeekStart,
  { allowLeave = true, passOverGone = false, onFailure } = {},
) {
  const outcome = { graced: 0, released: 0 };
  const ordered = [...unpaid].sort((a, b) => a.id - b.id);
  for (const listed of ordered) {
    const riderId = listed.id;
    const payWeeks = listed.payWeeks ?? [payWeekStart];
    let week = payWeeks[0];
    try {
      const settled = await prisma.$transaction(
        async tx => {
          const rider = await lockRiderForWeekEndTx(tx, {
            riderId,
            userId,
            payWeekStart: payWeeks.at(-1),
            earlierWeeks: payWeeks.slice(0, -1),
          });
          if (passOverGone && rider?.userId !== userId) {
            return { outcome: 'noLongerOnStaff', payload: null };
          }
          const settling = { rider, riderId, userId, payWeeks, allowLeave };
          return settleRiderWeeksTx(tx, settling, current => {
            week = current;
          });
        },
        // As for a groom: the settlement may wait for a payment to finish.
        { timeout: 30000 },
      );
      if (settled.payload) {
        announceAfterCommit(userId, settled);
      }
      if (settled.outcome === 'cannotRide') {
        outcome.graced++;
      }
      if (settled.outcome === 'leftRoster') {
        outcome.released++;
        logger.warn(
          `[riderUnpaidService] Rider ${riderId} left user ${userId}: a full pay week unpaid`,
        );
      }
    } catch (error) {
      logger.error(
        `[riderUnpaidService] Could not apply the non-payment consequence to rider ${riderId} ` +
          `for user ${userId}: ${error.message}`,
      );
      if (onFailure) {
        await onFailure(listed, error, userId, week);
      }
    }
  }
  return outcome;
}

/**
 * The owner's re-run of a failed week-end settlement for ONE rider (Equoria-brh8c),
 * inside the caller's transaction (a test run rolls it back; a re-run commits it): exactly
 * what the weekly settlement would do now, idempotent per rider and pay week.
 *
 * @param {Object} tx
 * @param {{riderId: number, userId: string, payWeekStart: Date}} params
 * @returns {Promise<{outcome: string, afterCommit: (() => void)|null}>}
 */
export async function resettleRiderWeekTx(tx, { riderId, userId, payWeekStart }) {
  const rider = await lockRiderForWeekEndTx(tx, { riderId, userId, payWeekStart });
  const settled = await settleRiderWeeksTx(tx, {
    rider,
    riderId,
    userId,
    payWeeks: [payWeekStart],
  });
  return {
    outcome: settled.outcome,
    afterCommit: settled.payload ? () => announceAfterCommit(userId, settled) : null,
  };
}

/**
 * The player lets a rider go: back to the pool, assignments ended (Equoria-5t2uj).
 *
 * The week that ended before `now` is settled first, as the job would, so letting go before
 * the job runs cancels nothing; without a notice, since the player is letting the rider go. A
 * week still running that nobody paid is recorded, not owed (riderLetGoUnpaidStatus).
 *
 * @param {Object} tx
 * @param {{riderId: number, userId: string, now?: Date}} params
 * @returns {Promise<'letGo'|'notFound'|'retired'>}
 */
export async function letRiderGoTx(tx, { riderId, userId, now = new Date() }) {
  const thisWeek = getRiderPayWeekStart(now);
  const endedWeek = getPreviousRiderPayWeekStart(thisWeek);
  // Only the caller's own horses are locked (Equoria-6p398.6).
  const rider = await lockRiderForWeekEndTx(tx, {
    riderId,
    userId,
    payWeekStart: endedWeek,
    ownHorsesOnly: true,
  });
  if (rider?.userId !== userId) {
    return 'notFound';
  }
  if (rider.retired) {
    return 'retired';
  }
  const { outcome } = await settleLockedRiderTx(tx, {
    rider,
    riderId,
    userId,
    payWeekStart: endedWeek,
    notify: false,
    now,
  });
  if (outcome === 'leftRoster') {
    return 'letGo';
  }
  const markedUnpaid = outcome === 'cannotRide' || rider.feeUnpaidSince !== null;
  if (!markedUnpaid && !(await paidForWeekTx(tx, riderId, thisWeek))) {
    await recordUnpaidWeekTx(tx, {
      rider,
      userId,
      payWeekStart: thisWeek,
      status: riderLetGoUnpaidStatus,
    });
  }
  await returnToPoolTx(tx, { rider, userId, now });
  return 'letGo';
}

/**
 * What a player hiring a rider from the pool still owes that rider: since when, or null. The
 * caller holds the rider row's lock and marks the rider with it, so a debt comes back with the
 * rider (q142) and Pay Rider takes it. The hire's own price does not change.
 *
 * A week the player let the rider go in, unpaid, becomes owed only when they hire it back in
 * the very next week and nobody paid the rider for it: they gave nothing up. After longer they
 * did, and owe nothing for it. Nor do they for a week a time-back gave back.
 *
 * @param {Object} tx
 * @param {{riderId: number, userId: string, payWeekStart: Date}} params - the hire's pay week
 * @returns {Promise<Date|null>}
 */
export async function riderDebtOnHireTx(tx, { riderId, userId, payWeekStart }) {
  const weekBefore = getPreviousRiderPayWeekStart(payWeekStart);
  const free =
    (await paidForWeekTx(tx, riderId, weekBefore)) || (await weekGivenBackTx(tx, weekBefore));
  if (!free) {
    await tx.riderSalaryPayment.updateMany({
      where: {
        riderId,
        userId,
        status: riderLetGoUnpaidStatus,
        weekKey: riderPayWeekKey(weekBefore),
      },
      data: { status: riderArrearsOwedStatus },
    });
  }
  const oldest = await tx.riderSalaryPayment.findFirst({
    where: {
      riderId,
      userId,
      status: riderArrearsOwedStatus,
      paymentDate: { lt: payWeekStart },
    },
    orderBy: { paymentDate: 'asc' },
    select: { paymentDate: true },
  });
  return oldest?.paymentDate ?? null;
}
