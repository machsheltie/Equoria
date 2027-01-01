/**
 * Groom Fee Arrears — the consequence when a groom's week goes unpaid (Equoria-ypb7d.3,
 * Equoria-c7zy5). The collection (groomFeeCollection.mjs) takes the money; this file owns what
 * happens when the money is not there. Not in the grooms barrel: nothing outside the module may
 * send a player's groom away.
 *
 * WHO OWES A WEEK. The player who has had a groom since before a pay week began, and did not pay
 * for it, owes it ("It's owed.", owner 2026-09-14). The hire fee pays the week of the hire
 * (Q-DESK-1050 A). A groom cannot work until every owed week is paid (Q-DESK-1017 B). A groom
 * already unpaid for an earlier week, whose next week also ends unpaid, leaves for the
 * grooms-for-hire pool and its debts are written off; if the player has paid a LATER week
 * meanwhile, it stays (Q-DESK-1075 A).
 *
 * A FULL WEEK TO PAY (Q-DESK-1156 A, Equoria-y4oni). A groom never leaves for a week the player
 * did not have in full after the game's message (unpaidStaffWarning.mjs in the staff module). When
 * the game was late with it (the server missed that Sunday, or the pass failed), every week that
 * ended meanwhile is owed and the groom stays; it leaves only when the whole week after the message
 * ends unpaid too. So one run never both marks a groom and sends it away. And it leaves only when a
 * week ends: a payday the owner runs by hand never sends one away (Q-DESK-1202 A).
 *
 * THE UNPAID MARK, `Groom.feeUnpaidSince`: set means some week is owed and the groom cannot work.
 * What is written here only fills an EMPTY mark, with the week being settled; it never moves a set
 * one. Only a payment that leaves a debt and a hire back set it to the oldest owed week.
 *
 * Every transaction takes its rows with `lockGroomsForPayTx` (the lock order is there) and decides
 * from the groom row that returns. The job and the owner's payday read their list of grooms long
 * before a groom's turn, so that list only says who to look at.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { finalizeNotificationAfterCommit } from '../../../utils/notificationService.mjs';
import {
  arrearsOwedStatuses,
  arrearsSettledStatus,
  arrearsWrittenOffStatus,
  calculateWeeklyFee,
  closedWeekStatuses,
  leftUnpaidStatus,
} from './groomFeeBasisService.mjs';
import { readSettledGrooms } from './groomFeeCollection.mjs';
import {
  appliedTimeBackWindows,
  lastDayToPay,
  unpaidStates,
  weekCosts,
  weekGivenBack,
} from '../../staff/index.mjs';
import {
  engagementEndReasons,
  groomFeeUnpaidNotificationType,
  groomReleasedNotificationType,
  enterFeeGraceTx,
  lockGroomsForPayTx,
  releaseGroomTx,
} from './groomEngagementService.mjs';
import { inPaydayTransaction, PaydayStepNotStartedError } from './groomPaydayTransaction.mjs';
import { createGroomUnpaidNoticeTx } from './groomUnpaidNotice.mjs';
import { getPayWeekEnd, payWeekKey } from './groomPayWeek.mjs';

/** 30s, as for a payment: the settlement may wait for one to finish. */
const inSettlementTransaction = body => prisma.$transaction(body, { timeout: 30000 });

const nothingDone = outcome => ({ outcome, notice: null });

/** This player's weekly pay rows for one groom dated inside `paymentDate`. */
const weeklyRows = (groom, userId, paymentDate) => ({
  groomId: groom.id,
  userId,
  paymentType: 'weeklySalary',
  paymentDate,
});
const insideWeek = payWeekStart => ({ gte: payWeekStart, lt: getPayWeekEnd(payWeekStart) });

/** Was this groom paid by this player for the pay week? */
async function paidForWeekTx(tx, groom, userId, payWeekStart) {
  const row = await tx.groomSalaryPayment.findFirst({
    where: { ...weeklyRows(groom, userId, insideWeek(payWeekStart)), status: 'paid' },
    select: { id: true },
  });
  return row !== null;
}

/** When the groom's present engagement began, or null when it has no record of one. */
async function hiredAtTx(tx, groom) {
  const open = await tx.groomEngagement.findFirst({
    where: { groomId: groom.id, endedAt: null },
    select: { startedAt: true },
  });
  return open?.startedAt ?? null;
}

/**
 * What decides when each of these unpaid grooms of one player leaves, by groom id (unpaidStates in
 * the staff module). One reading for the settlement, the message and the Staff page.
 *
 * @param {Object} client - Prisma, or a transaction client to read under its locks
 * @param {{userId: string, grooms: Array<{id: number, feeUnpaidSince: Date|null}>}} params
 */
export async function readUnpaidGroomStates(client, { userId, grooms }) {
  const unpaid = grooms.filter(groom => groom.feeUnpaidSince !== null);
  if (unpaid.length === 0) {
    return new Map();
  }
  const groomId = { in: unpaid.map(groom => groom.id) };
  const rows = await client.groomSalaryPayment.findMany({
    where: {
      userId,
      groomId,
      paymentType: 'weeklySalary',
      status: { in: ['paid', arrearsSettledStatus, ...arrearsOwedStatuses] },
    },
    select: { groomId: true, status: true, paymentDate: true, createdAt: true, updatedAt: true },
  });
  const engagements = await client.groomEngagement.findMany({
    where: { groomId },
    select: { groomId: true, userId: true, startedAt: true, endedAt: true },
  });
  const present = engagements.filter(row => row.userId === userId && row.endedAt === null);
  const hiredAt = new Map(present.map(row => [row.groomId, row.startedAt]));
  return unpaidStates(client, {
    tableName: 'grooms',
    userId,
    staff: unpaid.map(({ id, feeUnpaidSince }) => ({
      id,
      unpaidSince: feeUnpaidSince,
      hiredAt: hiredAt.get(id),
    })),
    rows: rows.map(({ status, updatedAt, ...row }) => ({
      ...row,
      staffId: row.groomId,
      paid: status === 'paid',
      settledAt: status === arrearsSettledStatus ? updatedAt : null,
    })),
    readHires: async () =>
      engagements.map(row => ({ staffId: row.groomId, userId: row.userId, at: row.startedAt })),
  });
}
const unpaidStateTx = async (tx, groom, userId) =>
  (await readUnpaidGroomStates(tx, { userId, grooms: [groom] })).get(groom.id);

/**
 * Nothing to collect or mark for the week: it was paid, or closed, or the hire inside it paid it. A
 * payday writes its failure down after the transaction that failed, and the player may have paid
 * the week in between, with the next one: written down again, it would be owed twice (Equoria-ws6so).
 */
async function weekIsCoveredTx(tx, groom, userId, payWeekStart) {
  const settled = await readSettledGrooms(tx, { userId, groomIds: [groom.id], payWeekStart });
  return settled.has(groom.id);
}

/**
 * One pay row for a week nobody paid. Dated with the pay week it records, not the moment it was
 * written, so the week can always be read back off it (Equoria-bgdfb). `createdAt` is when the
 * player was told: the message is sent in the same transaction (Equoria-y4oni).
 * Letting go writes it with no message; hiring back sends one (Equoria-w3w36).
 */
export function recordUnpaidWeekTx(tx, { groom, userId, payWeekStart, status, now = new Date() }) {
  return tx.groomSalaryPayment.create({
    data: {
      groomId: groom.id,
      userId,
      amount: calculateWeeklyFee(groom),
      paymentDate: payWeekStart,
      weekKey: payWeekKey(payWeekStart),
      paymentType: 'weeklySalary',
      status,
      createdAt: now,
    },
  });
}

/**
 * Send one groom away for a full unpaid week: back to the pool, the week recorded, and every
 * owed week written off (Equoria-bgdfb). Losing the groom IS the penalty: the debt does not
 * outlive it, and stays on the record rather than being deleted.
 */
async function sendUnpaidGroomAwayTx(tx, { groom, userId, payWeekStart, notify = true, now }) {
  const released = await releaseGroomTx(tx, {
    groomId: groom.id,
    userId,
    reason: engagementEndReasons.feeUnpaid,
    notify,
    now,
    notificationPayloadExtras: {
      weeklyFee: calculateWeeklyFee(groom),
      unpaidSince: new Date(groom.feeUnpaidSince).toISOString(),
      payWeekStart: payWeekStart.toISOString(),
    },
  });
  await recordUnpaidWeekTx(tx, { groom, userId, payWeekStart, status: leftUnpaidStatus });
  await tx.groomSalaryPayment.updateMany({
    where: { ...weeklyRows(groom, userId), status: { in: [...arrearsOwedStatuses] } },
    data: { status: arrearsWrittenOffStatus },
  });
  return {
    outcome: 'leftForHirePool',
    notice: notify
      ? { type: groomReleasedNotificationType, payload: released.notificationPayload }
      : null,
  };
}

/**
 * Mark a groom unpaid since this week, set the player's own pointer and write the notice. Does
 * nothing for a groom already marked: the mark never moves forward, the player is not told
 * twice, and the pointer the salary summary renders is not set for a grace period that began
 * earlier. The caller holds the User and groom rows.
 */
async function markUnpaidTx(tx, { groom, userId, payWeekStart }) {
  if (groom.feeUnpaidSince !== null) {
    return null;
  }
  await tx.user.updateMany({
    where: { id: userId, groomSalaryGracePeriod: null },
    data: { groomSalaryGracePeriod: payWeekStart },
  });
  const { notificationId, notificationPayload } = await enterFeeGraceTx(tx, {
    groomId: groom.id,
    userId,
    payWeekStart,
    fee: calculateWeeklyFee(groom),
  });
  return {
    id: notificationId,
    type: groomFeeUnpaidNotificationType,
    payload: notificationPayload,
  };
}

/**
 * Did an outage time-back give this pay week back? Then nobody owes it (Equoria-xylza).
 * @param {Object} tx
 * @param {Date} payWeekStart
 * @returns {Promise<boolean>}
 */
export async function payWeekGivenBackTx(tx, payWeekStart) {
  const week = { start: payWeekStart, end: getPayWeekEnd(payWeekStart) };
  return weekGivenBack(await appliedTimeBackWindows(week.start, tx), week);
}

/**
 * Settle one ended pay week for one groom: the one definition, used by the weekly job, the
 * owner's re-run and letting go. The caller holds the locks and passes the locked row. Takes no
 * money. A week already paid or settled is left alone, so a late, repeated or overlapping run
 * changes nothing. So is a week an outage time-back gave back: nothing came due in it.
 *
 * @param {Object} tx
 * @param {{groom: Object, userId: string, payWeekStart: Date, lettingGo?: boolean, justTold?: boolean,
 *   now?: Date}} params - `lettingGo`: the player is letting the groom go, so the week is recorded
 *   with no notice, mark or pointer; `justTold`: marked by this very run, so it stays
 * @returns {Promise<{outcome: 'noLongerOnStaff'|'alreadyPaid'|'hiredThatWeek'|'alreadySettled'|
 *   'leftForHirePool'|'cannotWork', notice: {id?: number, type: string, payload: Object}|null}>}
 */
export async function settleGroomWeekTx(
  tx,
  { groom, userId, payWeekStart, lettingGo = false, justTold = false, now = new Date() },
) {
  if (!groom.isActive) {
    return nothingDone('noLongerOnStaff');
  }
  if (await paidForWeekTx(tx, groom, userId, payWeekStart)) {
    return nothingDone('alreadyPaid');
  }
  // No record of an engagement: on staff since before there were any, so held all week.
  const hiredAt = await hiredAtTx(tx, groom);
  if (hiredAt !== null && hiredAt >= payWeekStart) {
    return nothingDone('hiredThatWeek');
  }
  const rows = await tx.groomSalaryPayment.findMany({
    where: weeklyRows(groom, userId, insideWeek(payWeekStart)),
    select: { status: true },
  });
  if (rows.some(row => closedWeekStatuses.includes(row.status))) {
    return nothingDone('alreadySettled');
  }
  if (await payWeekGivenBackTx(tx, payWeekStart)) {
    return nothingDone('alreadySettled');
  }
  // Before the next check: a groom unpaid since an earlier week leaves even when this week's
  // payday also failed. Not for a week settled before, nor when the player has paid a later week
  // (Q-DESK-1075 A) or did not have all of this one to pay (Q-DESK-1156 A).
  if (!justTold && groom.feeUnpaidSince !== null) {
    if (weekCosts(await unpaidStateTx(tx, groom, userId), payWeekStart)) {
      return sendUnpaidGroomAwayTx(tx, { groom, userId, payWeekStart, notify: !lettingGo, now });
    }
  }
  if (rows.length > 0) {
    return nothingDone('alreadySettled');
  }
  const notice = lettingGo ? null : await markUnpaidTx(tx, { groom, userId, payWeekStart });
  await recordUnpaidWeekTx(tx, { groom, userId, payWeekStart, status: 'missedInsufficientFunds' });
  return { outcome: 'cannotWork', notice };
}

/**
 * The owner's manual payday could not take a RUNNING week's pay: mark the groom. It never sends one
 * away (Q-DESK-1202 A): a groom unpaid for an earlier week owes this one as well and stays until the
 * week ends. The week's own rows say whether it is owed already, never the mark: a time-back may
 * have moved an older week's mark onto it (Equoria-ws6so). A second failure in the same week changes
 * nothing and is recorded as `missedGracePeriod`, which is not a debt.
 */
async function applyUnpaidPaydayTx(tx, { groom, userId, payWeekStart, now }) {
  if (!groom.isActive || (await weekIsCoveredTx(tx, groom, userId, payWeekStart))) {
    return nothingDone('covered');
  }
  const owedAlready = await tx.groomSalaryPayment.findFirst({
    where: {
      ...weeklyRows(groom, userId, insideWeek(payWeekStart)),
      status: { in: [...arrearsOwedStatuses] },
    },
    select: { id: true },
  });
  const notice = await markUnpaidTx(tx, { groom, userId, payWeekStart });
  await recordUnpaidWeekTx(tx, {
    groom,
    userId,
    payWeekStart,
    status: owedAlready ? 'missedGracePeriod' : 'missedInsufficientFunds',
    now,
  });
  if (!notice) {
    return { outcome: 'cannotWork', notice };
  }
  const marked = { ...groom, feeUnpaidSince: payWeekStart };
  return {
    outcome: 'cannotWork',
    notice: await nameLastDayTx(tx, { groom: marked, userId, notice, now }),
  };
}

/**
 * Name the last day to pay in a "not paid" notice just written. It depends on the weeks settled
 * with it, so it is worked out after the last of them.
 */
async function nameLastDayTx(tx, { groom, userId, notice, now = new Date() }) {
  const state = await unpaidStateTx(tx, groom, userId);
  const payload = { ...notice.payload, lastDayToPay: lastDayToPay(state, { now, settledAt: now }) };
  await tx.notification.update({ where: { id: notice.id }, data: { payload } });
  return { ...notice, payload };
}

/**
 * Settle ended pay weeks for one groom, oldest first, in the caller's transaction, stopping once
 * the groom has left (Equoria-82zoc). A groom marked here stays, whatever the weeks after: the
 * player has only now been told (Q-DESK-1156 A).
 *
 * @param {Object} tx
 * @param {{groom: Object, userId: string, payWeeks: Date[]}} params - `groom`: the locked row
 * @param {(payWeekStart: Date) => void} onWeek - told which week is being settled
 */
async function settleGroomWeeksTx(tx, { groom, userId, payWeeks }, onWeek = () => {}) {
  let current = groom;
  let notice = null;
  let outcome = 'alreadySettled';
  for (const payWeekStart of payWeeks) {
    onWeek(payWeekStart);
    const done = await settleGroomWeekTx(tx, {
      groom: current,
      userId,
      payWeekStart,
      justTold: notice !== null,
    });
    if (done.outcome === 'leftForHirePool') {
      return done;
    }
    outcome = done.outcome;
    if (done.notice) {
      notice = done.notice;
      current = { ...current, feeUnpaidSince: payWeekStart };
    }
  }
  if (!notice) {
    return { outcome, notice };
  }
  return {
    outcome: 'cannotWork',
    notice: await nameLastDayTx(tx, { groom: current, userId, notice }),
  };
}

/**
 * Tell a player who has just hired back a groom they still owe (Equoria-w3w36). Letting the groom
 * go wrote the owed week with no message, and the hire itself marks the groom, so no settlement
 * would send one. The caller has claimed the groom in this transaction and saved the mark.
 *
 * @param {Object} tx
 * @param {{groom: {id: number, starLevel: string}, userId: string, unpaidSince: Date}} params
 * @returns {Promise<{type: string, payload: Object}>} for the live nudge after commit
 */
export async function tellGroomHiredBackTx(tx, { groom, userId, unpaidSince }) {
  const written = await createGroomUnpaidNoticeTx(tx, {
    groomId: groom.id,
    userId,
    payWeekStart: unpaidSince,
    fee: calculateWeeklyFee(groom),
  });
  return nameLastDayTx(tx, {
    groom: { ...groom, feeUnpaidSince: unpaidSince },
    userId,
    notice: {
      id: written.notificationId,
      type: groomFeeUnpaidNotificationType,
      payload: written.notificationPayload,
    },
  });
}

/** The live nudge for a stored notice, once its transaction has committed. Never throws. */
function announceAfterCommit(userId, notice) {
  finalizeNotificationAfterCommit(userId, notice.type, notice.payload);
}

/**
 * Apply the non-payment consequence to each unpaid groom of one player, one transaction per
 * groom, so one failure cannot stop the others being handled. Never throws.
 *
 * @param {string} userId
 * @param {Array<{groom: {id: number}, payWeeks?: Date[]}>} unpaid - who to look at; each groom's
 *   locked row decides. `payWeeks` (ended weeks only): the weeks to settle, oldest first, when
 *   the server missed some; else `payWeekStart` alone. All of them are settled or none is.
 * @param {Date} payWeekStart
 * @param {{endedWeek?: boolean, passOverGone?: boolean, now?: Date, onFailure?: (groom: Object, error: Error,
 *   userId: string, payWeek: Date) => Promise<void>, inTransaction?: Function}} [options] -
 *   `endedWeek`: the week is over (the weekly job), so settle it; else it is still running (the owner's payday, run at `now`,
 *   was short of coins). `passOverGone`: the list was read a while ago, so a groom the player has
 *   let go since is passed over; else that is a failure.
 *   `onFailure` records a groom whose consequence could not be applied, for the owner's payroll
 *   diagnostics (Equoria-brh8c). It must not throw.
 *   `inTransaction`: the owner's payday passes inPaydayTransaction (Equoria-8f5wr); the settlement
 *   must not.
 * @returns {Promise<{graced: number, released: number, stoppedBy?: PaydayStepNotStartedError}>}
 *   grooms that newly stopped working, and grooms that left. `stoppedBy` (the payday only): a
 *   groom's transaction could not start, so that groom and the ones after it were not handled
 */
export async function handleUnpaidFees(
  userId,
  unpaid,
  payWeekStart,
  {
    endedWeek = false,
    passOverGone = false,
    now = new Date(),
    onFailure,
    inTransaction = inSettlementTransaction,
  } = {},
) {
  const outcome = { graced: 0, released: 0 };

  for (const { groom: listed, payWeeks = [payWeekStart] } of unpaid) {
    let week = payWeeks[0];
    try {
      const done = await inTransaction(async tx => {
        const [groom] = await lockGroomsForPayTx(tx, {
          userId,
          groomIds: [listed.id],
          payWeekStart: payWeeks.at(-1),
          earlierWeeks: payWeeks.slice(0, -1),
          required: !passOverGone,
        });
        if (!groom) {
          return nothingDone('noLongerOnStaff');
        }
        if (!endedWeek) {
          return applyUnpaidPaydayTx(tx, { groom, userId, payWeekStart, now });
        }
        return settleGroomWeeksTx(tx, { groom, userId, payWeeks }, settling => {
          week = settling;
        });
      });

      if (done.notice) {
        announceAfterCommit(userId, done.notice);
      }
      if (done.outcome === 'leftForHirePool') {
        outcome.released++;
        logger.warn(
          `[groomSalaryService] Groom ${listed.id} left user ${userId} for the grooms-for-hire ` +
            'pool: a full pay week unpaid',
        );
      } else if (done.notice) {
        outcome.graced++;
        logger.warn(
          `[groomSalaryService] Groom ${listed.id} cannot work for user ${userId}: the pay week ` +
            `of ${payWeekKey(week)} is unpaid`,
        );
      }
    } catch (error) {
      if (error instanceof PaydayStepNotStartedError) {
        outcome.stoppedBy = error;
        break;
      }
      logger.error(
        `[groomSalaryService] Failed to apply the non-payment consequence to groom ${listed.id} ` +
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
 * Equoria-2ti1j — THE WEEK WAS NOT COLLECTED, AND THE FAULT WAS OURS.
 *
 * The payday threw for a reason that is not the player's (a dropped connection, a timeout).
 * Fail closed: the week is recorded as uncollected and owed (`missedCollectionError`), and the
 * groom stops working, or an infrastructure fault would give the player a free week. The groom
 * never LEAVES here, even when an earlier week is unpaid too: that is the penalty for a player
 * not paying, not for our fault.
 *
 * Skips a groom that is gone, was paid for the week meanwhile, or was hired inside it. A second failure
 * in the same week adds a second row; the week is still owed once (groomPayWeek.owedWeeksByGroom).
 *
 * @param {string} userId
 * @param {Array<{groom: {id: number}}>} unpaid - the grooms whose fee the transaction failed to
 *   take; each groom's locked row decides
 * @param {Date} payWeekStart
 * @param {Error} cause - the throw that aborted the fee transaction, for the log
 * @param {{onFailure?: () => void}} [options] - `onFailure`: called for each groom whose week could
 *   not be written down
 * @returns {Promise<{recorded: number, graced: number, stoppedBy?: PaydayStepNotStartedError}>}
 *   `recorded` counts grooms whose week was written down; `graced` the subset that newly stopped
 *   working because of it; `stoppedBy` as for handleUnpaidFees
 */
export async function recordUncollectedFees(
  userId,
  unpaid,
  payWeekStart,
  cause,
  { onFailure } = {},
) {
  const outcome = { recorded: 0, graced: 0 };

  for (const { groom: listed } of unpaid) {
    try {
      const done = await inPaydayTransaction(async tx => {
        const [groom] = await lockGroomsForPayTx(tx, {
          userId,
          groomIds: [listed.id],
          payWeekStart,
        });
        if (!groom?.isActive || (await weekIsCoveredTx(tx, groom, userId, payWeekStart))) {
          return null;
        }
        const notice = await markUnpaidTx(tx, { groom, userId, payWeekStart });
        await recordUnpaidWeekTx(tx, {
          groom,
          userId,
          payWeekStart,
          status: 'missedCollectionError',
        });
        const marked = { ...groom, feeUnpaidSince: payWeekStart };
        return { notice: notice && (await nameLastDayTx(tx, { groom: marked, userId, notice })) };
      });

      if (!done) {
        continue;
      }
      outcome.recorded++;
      if (done.notice) {
        announceAfterCommit(userId, done.notice);
        outcome.graced++;
      }
      logger.error(
        `[groomSalaryService] The fee of groom ${listed.id} for user ${userId} could NOT be ` +
          `collected for the pay week of ${payWeekKey(payWeekStart)}: ` +
          `${cause?.message ?? 'unknown error'}. The week is recorded as uncollected and the ` +
          "groom cannot work; not released, because the fault was not the player's.",
      );
    } catch (error) {
      if (error instanceof PaydayStepNotStartedError) {
        outcome.stoppedBy = error;
        break;
      }
      // The caller has already recorded this user as failed; one groom must not stop the rest
      // of the staff being recorded.
      logger.error(
        `[groomSalaryService] Failed to record the uncollected fee for groom ${listed.id} ` +
          `(user ${userId}): ${error.message}`,
      );
      onFailure?.();
    }
  }

  return outcome;
}

/**
 * The owner's re-run of a failed week-end settlement for ONE groom (Equoria-brh8c), inside the
 * caller's transaction (a test run rolls it back; a re-run commits it): exactly what the weekly
 * settlement would do now, idempotent per groom and pay week. Takes no money.
 *
 * @param {Object} tx
 * @param {{groomId: number, userId: string, payWeekStart: Date}} params
 * @returns {Promise<{outcome: string, afterCommit: (() => void)|null}>} `afterCommit` sends the
 *   player's notice once committed
 */
export async function resettleGroomWeekTx(tx, { groomId, userId, payWeekStart }) {
  const [groom] = await lockGroomsForPayTx(tx, { userId, groomIds: [groomId], payWeekStart });
  if (!groom) {
    return { outcome: 'noLongerOnStaff', afterCommit: null };
  }
  const { outcome, notice } = await settleGroomWeeksTx(tx, {
    groom,
    userId,
    payWeeks: [payWeekStart],
  });
  return { outcome, afterCommit: notice ? () => announceAfterCommit(userId, notice) : null };
}

export default { handleUnpaidFees, recordUncollectedFees };
