/**
 * Collect groom weekly fees inside a caller's transaction (Equoria-hc96y, Equoria-c7zy5).
 *
 * The owner's manual payday (q262), its re-run and the player's Pay Groom button (owner ruling
 * 2026-10-28; q268) take money by ONE definition: the locks first (lockGroomsForPayTx), who is
 * still unpaid for the week, this week and any owed weeks in one debit, else this week alone
 * (Equoria-bgdfb), the paid rows, and the unpaid mark.
 *
 * A groom hired inside the week is never charged for it: the hire fee paid it (Q-DESK-1050 A). A
 * groom that still owes an older week after this one is paid stays marked, and cannot work
 * (Q-DESK-1017 B, Q-DESK-1075 A). When this week is already paid, only Pay Groom goes on to take
 * the older weeks (collectGroomDebtTx).
 *
 * Throws `InsufficientFundsError` when this week's fee itself cannot be paid.
 * `state.unpaid` is set to the entries still unpaid for the week (read under the
 * lock), so a caller can name them after the transaction aborts.
 */

import logger from '../../../utils/logger.mjs';
import {
  debitMoneyOrThrow,
  InsufficientFundsError,
  systemAccountBurn,
} from '../../economy/index.mjs';
import { ensureEngagementsTx, lockGroomsForPayTx } from './groomEngagementService.mjs';
import {
  arrearsOwedStatuses,
  arrearsSettledStatus,
  calculateWeeklyFee,
  closedWeekStatuses,
} from './groomFeeBasisService.mjs';
import { getPayWeekEnd, owedWeeksByGroom } from './groomPayWeek.mjs';

/** What each groom still owes this player for the pay weeks before `payWeekStart`, or for any. */
export async function readOwedWeeks(client, { userId, groomIds, payWeekStart = null }) {
  const rows = await client.groomSalaryPayment.findMany({
    where: {
      userId,
      paymentType: 'weeklySalary',
      status: { in: [...arrearsOwedStatuses] },
      groomId: { in: groomIds },
      // A missed row is dated with its own week, so this is exactly "an EARLIER week": a failure
      // from THIS week is never taken for a debt, which would charge the week twice.
      paymentDate: payWeekStart ? { lt: payWeekStart } : undefined,
    },
    select: { id: true, groomId: true, amount: true, paymentDate: true },
    orderBy: { id: 'asc' },
  });
  return owedWeeksByGroom(rows);
}

const insideWeek = payWeekStart => ({ gte: payWeekStart, lt: getPayWeekEnd(payWeekStart) });

/** These grooms' present engagements, and those begun inside the week, ended since or not. */
const readWeekEngagements = (client, { groomIds, payWeekStart }) =>
  client.groomEngagement.findMany({
    where: {
      groomId: { in: groomIds },
      OR: [{ endedAt: null }, { startedAt: insideWeek(payWeekStart) }],
    },
    select: { groomId: true, startedAt: true, endedAt: true },
  });

/**
 * The grooms whose week was paid by the hire inside it, whoever hired (Q-DESK-1050 A). Never one
 * whose present engagement is older than the week: it was not hired in it.
 */
function hiredInWeek(engagements, payWeekStart) {
  const present = engagements.filter(row => row.endedAt === null);
  const heldBefore = new Set(
    present.filter(row => row.startedAt < payWeekStart).map(row => row.groomId),
  );
  return engagements
    .filter(row => row.startedAt >= payWeekStart && row.startedAt < getPayWeekEnd(payWeekStart))
    .map(row => row.groomId)
    .filter(groomId => !heldBefore.has(groomId));
}

/**
 * The grooms among `groomIds` this player has nothing left to pay for the week, and why:
 *   'alreadyPaid': it was paid, in the week or later as a debt (Equoria-10snx), or the groom left
 *     for it and no debt stands;
 *   'hiredThatWeek': a hire inside the week paid it, also when the groom was let go since. A hire
 *     leaves no pay row, so for a groom hired back only the ended engagement tells of it.
 * The one rule for the collection, a payday's failure, the Staff page and hiring back: work that
 * waited past the week's end may find any of these.
 *
 * @param {Object} client - Prisma, or a transaction client to read under its locks
 * @param {{userId: string, groomIds: number[], payWeekStart: Date, engagements?: Array}} params -
 *   `engagements`: readWeekEngagements of these grooms, when the caller has read them already
 * @returns {Promise<Map<number, 'alreadyPaid'|'hiredThatWeek'>>} by groom id
 */
export async function readSettledGrooms(client, params) {
  const { userId, groomIds, payWeekStart } = params;
  const engagements = params.engagements ?? (await readWeekEngagements(client, params));
  const rows = await client.groomSalaryPayment.findMany({
    where: {
      userId,
      groomId: { in: groomIds },
      paymentType: 'weeklySalary',
      paymentDate: insideWeek(payWeekStart),
    },
    select: { groomId: true, status: true },
  });
  const having = statuses =>
    new Set(rows.filter(row => statuses.includes(row.status)).map(row => row.groomId));
  const paid = having(['paid', arrearsSettledStatus]);
  const closed = having(closedWeekStatuses);
  const owed = having(arrearsOwedStatuses);
  const byRows = groomIds.filter(id => paid.has(id) || (closed.has(id) && !owed.has(id)));
  return new Map([
    ...hiredInWeek(engagements, payWeekStart).map(groomId => [groomId, 'hiredThatWeek']),
    ...byRows.map(groomId => [groomId, 'alreadyPaid']),
  ]);
}

/** The owed weeks these rows record are now paid, by a debit in this same transaction. */
async function settleOwedRowsTx(tx, rowIds) {
  if (rowIds.length > 0) {
    await tx.groomSalaryPayment.updateMany({
      where: { id: { in: rowIds } },
      data: { status: arrearsSettledStatus },
    });
  }
}

/**
 * Bring the unpaid mark of these grooms (rows locked by the caller, ascending id) in line with
 * what they still owe after the payment: the oldest owed week, or cleared. Of any week: a press that
 * waited past the week's end may find the new week owed (Equoria-ywieu.6). An outage time-back moves the mark on and
 * leaves the pay rows, so while a week is owed a mark never moves back to an earlier week: the
 * groom would leave sooner than the time-back allows (Equoria-83sgo). Then clear the player's own
 * pointer, which the salary summary renders, once none of their grooms is marked.
 */
async function updateUnpaidMarksTx(tx, { userId, grooms }) {
  const stillOwed = await readOwedWeeks(tx, { userId, groomIds: grooms.map(groom => groom.id) });
  for (const groom of grooms) {
    const oldestOwed = stillOwed.get(groom.id)?.oldest ?? null;
    const movedOn = oldestOwed !== null && groom.feeUnpaidSince > oldestOwed;
    const mark = movedOn ? groom.feeUnpaidSince : oldestOwed;
    if ((groom.feeUnpaidSince?.getTime() ?? null) !== (mark?.getTime() ?? null)) {
      await tx.groom.update({ where: { id: groom.id }, data: { feeUnpaidSince: mark } });
    }
  }
  const stillUnpaid = await tx.groom.count({
    where: { userId, retired: false, feeUnpaidSince: { not: null } },
  });
  if (stillUnpaid === 0) {
    await tx.user.updateMany({
      where: { id: userId, groomSalaryGracePeriod: { not: null } },
      data: { groomSalaryGracePeriod: null },
    });
  }
}

/**
 * The entries still to pay for the week, each with its locked row and that row's price; and why
 * the others are not.
 */
async function chooseUnpaidTx(tx, { userId, entries, payWeekStart }) {
  const groomIds = entries.map(entry => entry.groom.id);
  const locked = await lockGroomsForPayTx(tx, { userId, groomIds, payWeekStart, paying: true });
  const working = locked.filter(groom => groom.isActive);
  const workingIds = working.map(groom => groom.id);

  // Per-groom granularity heals partial-run recovery: a re-run pays ONLY the grooms the crashed
  // run never reached.
  const week = { groomIds: workingIds, payWeekStart };
  const engagements = await readWeekEngagements(tx, week);
  const settled = await readSettledGrooms(tx, { userId, ...week, engagements });

  const unpaid = working
    .filter(groom => !settled.has(groom.id))
    .map(groom => ({ groom, salary: calculateWeeklyFee(groom) }));
  const reasons = [...settled.values()];
  const reason = reasons.includes('alreadyPaid') ? 'alreadyPaid' : reasons[0];
  return {
    unpaid,
    engagements: engagements.filter(row => row.endedAt === null),
    reason: reason ?? 'noLongerOnStaff',
  };
}

/**
 * @param {Object} tx - Prisma transaction client
 * @param {Object} params
 * @param {string} params.userId
 * @param {string} params.username - for the ledger description and logs
 * @param {Array<{groom: {id: number}}>} params.entries - grooms to pay; the price and every
 *   decision come from each groom's locked row
 * @param {Date} params.payWeekStart
 * @param {Date} params.payWeekEnd
 * @param {string} params.weekKey
 * @param {Date} params.now - the paid rows' paymentDate
 * @param {string} params.description - the ledger line
 * @param {{unpaid?: Array}} [params.state]
 * @returns {Promise<{skipped: boolean, amount: number, arrears?: number,
 *   reason?: 'noLongerOnStaff'|'hiredThatWeek'|'alreadyPaid'}>} `reason`: why nothing was due
 */
export async function collectGroomFeesTx(tx, params) {
  const {
    userId,
    username,
    entries,
    payWeekStart,
    payWeekEnd,
    weekKey,
    now,
    description,
    state = {},
  } = params;

  const {
    unpaid: unpaidAssignments,
    engagements,
    reason,
  } = await chooseUnpaidTx(tx, { userId, entries, payWeekStart });
  state.unpaid = unpaidAssignments;
  if (unpaidAssignments.length === 0) {
    // Nothing due for this pay week: a re-run must be a no-op, not a second debit.
    return { skipped: true, reason, amount: 0 };
  }
  const groomIds = unpaidAssignments.map(entry => entry.groom.id);
  const unpaidTotal = unpaidAssignments.reduce((sum, entry) => sum + entry.salary, 0);

  // Equoria-bgdfb: what these grooms still OWE from earlier pay weeks, each week once.
  const owedWeeks = await readOwedWeeks(tx, { userId, groomIds, payWeekStart });
  const owed = [...owedWeeks.values()];
  let arrearsTotal = owed.reduce((sum, groomOwes) => sum + groomOwes.total, 0);

  // Equoria-kl16c: the SystemAccount.burn credit is now PAIRED
  // INTERNALLY by debitMoneyOrThrow (systemAccount/category
  // required). supplying linkedUserId via the helper attributes a
  // paired ledger row to the user (so their transaction history
  // reflects the move) while the SystemAccount.balance is mutated
  // authoritatively in the same tx. A separate creditSystemAccount
  // call here would double-credit the burn.
  //
  // Equoria-95yrv: a player whose whole staff is idle owes nothing this
  // week. `debitMoneyOrThrow` rejects a non-positive amount (by design —
  // an unpaired zero-debit is meaningless), so the move is skipped rather
  // than faked; per-groom rows are still written, at 0, to record the week.
  //
  // Equoria-bgdfb (F2): THIS WEEK FIRST, THEN THE DEBT. Try week + arrears in
  // ONE debit (it cannot half-succeed); if the wallet cannot cover both, fall
  // back to this week alone: the arrears stay owed, and the groom cannot work
  // but does not leave this Sunday (Q-DESK-1075 A). The fallback is legal inside
  // this transaction: debitMoneyOrThrow throws on a zero-row updateMany (a JS
  // decision), so the tx is not aborted.
  const chargeAttempts = [];
  if (unpaidTotal + arrearsTotal > 0) {
    chargeAttempts.push({ amount: unpaidTotal + arrearsTotal, withArrears: true });
  }
  if (arrearsTotal > 0 && unpaidTotal > 0) {
    chargeAttempts.push({ amount: unpaidTotal, withArrears: false });
  }

  let arrearsSettledNow = false;
  for (const [index, attempt] of chargeAttempts.entries()) {
    try {
      await debitMoneyOrThrow(tx, {
        userId,
        amount: attempt.amount,
        systemAccount: systemAccountBurn,
        category: 'groomSalaryBurn',
        description,
        metadata: {
          groomCount: unpaidAssignments.length,
          totalSalary: unpaidTotal,
          // Equoria-bgdfb: the owed weeks settled by THIS debit — 0 when
          // the wallet only covered the current week.
          arrears: attempt.withArrears ? arrearsTotal : 0,
          paymentType: 'weeklySalary',
          payWeekStart: payWeekStart.toISOString(), // Equoria-icqqm audit key
        },
      });
      arrearsSettledNow = attempt.withArrears;
      break;
    } catch (debitError) {
      const isLastAttempt = index === chargeAttempts.length - 1;
      if (!(debitError instanceof InsufficientFundsError) || isLastAttempt) {
        // Nothing left to fall back to: this week itself is unaffordable,
        // which is the grace/release path the caller already handles.
        throw debitError;
      }
    }
  }
  arrearsTotal = arrearsSettledNow ? arrearsTotal : 0;

  // Equoria-bgdfb: the owed weeks are now paid. Marked INSIDE the same
  // transaction as the debit, so a rollback leaves them owed — a week can
  // be settled only by money actually having moved. Skipped entirely when
  // only the current week was affordable: those weeks are still owed.
  if (arrearsSettledNow) {
    await settleOwedRowsTx(
      tx,
      owed.flatMap(groomOwes => groomOwes.rowIds),
    );
  }

  // Equoria-lhoah: a failed payday earlier in THIS week may have recorded the week as
  // owed (missedInsufficientFunds / missedCollectionError, dated this week's start).
  // This debit pays the week, so that row is settled here, in the same transaction:
  // left owed, the next week's collection would read it as arrears and charge the
  // week a second time.
  await tx.groomSalaryPayment.updateMany({
    where: {
      userId,
      paymentType: 'weeklySalary',
      status: { in: [...arrearsOwedStatuses] },
      groomId: { in: groomIds },
      paymentDate: { gte: payWeekStart, lt: payWeekEnd },
    },
    data: { status: arrearsSettledStatus },
  });

  // Per-groom payment rows. INSIDE the tx so a partial failure
  // rolls back the debit + SystemAccount credit together with
  // the payment rows — no orphan ledger drift. paymentDate uses
  // the run's `now` so the row lands inside the pay-week window
  // the idempotency predicate queries.
  //
  // Equoria-cmw85.37: written in two statements for the whole staff
  // (engagement backstop, then one createMany), so the statement count
  // per player does not grow with the number of grooms.
  //
  // Equoria-ypb7d.2 backstop: a groom on staff since before
  // `groom_engagements` existed has no engagement row, and the
  // migration deliberately backfills none. Open one now, inside the
  // fee transaction that proves the engagement is live. Idempotent,
  // and the partial unique index means a concurrent second attempt
  // aborts this transaction rather than creating a second open row.
  await ensureEngagementsTx(tx, groomIds, userId, engagements);

  await tx.groomSalaryPayment.createMany({
    data: unpaidAssignments.map(({ groom, salary }) => ({
      groomId: groom.id,
      userId,
      amount: salary,
      paymentDate: now,
      weekKey,
      paymentType: 'weeklySalary',
      status: 'paid',
    })),
  });

  for (const { groom, salary } of unpaidAssignments) {
    logger.info(
      `[groomSalaryService] Paid $${salary} weekly fee for groom ${groom.name} (user ${username})`,
    );
  }

  // Equoria-ypb7d.3, Q-DESK-1017 B: a groom that owes nothing any more works again; one that
  // still owes an older week stays marked with it.
  await updateUnpaidMarksTx(tx, {
    userId,
    grooms: unpaidAssignments.map(entry => entry.groom),
  });

  return {
    skipped: false,
    amount: unpaidTotal + arrearsTotal,
    arrears: arrearsTotal,
  };
}

/**
 * Pay Groom when this week is already paid: every older owed week in one debit, all or nothing
 * (Q-DESK-1017 B: the groom cannot work until they are). Runs after `collectGroomFeesTx` in the
 * same transaction, which holds every lock this needs. Never called by a payday: older weeks
 * alone are the player's to pay.
 *
 * @param {Object} tx
 * @param {{userId: string, groomId: number, payWeekStart: Date, description: string}} params
 * @returns {Promise<{amount: number}|null>} null when nothing is owed
 * @throws {InsufficientFundsError}
 */
export async function collectGroomDebtTx(tx, { userId, groomId, payWeekStart, description }) {
  const owedWeeks = await readOwedWeeks(tx, { userId, groomIds: [groomId], payWeekStart });
  const owed = owedWeeks.get(groomId);
  if (!owed) {
    return null;
  }
  await debitMoneyOrThrow(tx, {
    userId,
    amount: owed.total,
    systemAccount: systemAccountBurn,
    category: 'groomSalaryBurn',
    description,
    metadata: {
      groomCount: 1,
      totalSalary: 0,
      arrears: owed.total,
      paymentType: 'weeklySalary',
      payWeekStart: payWeekStart.toISOString(),
    },
  });
  await settleOwedRowsTx(tx, owed.rowIds);
  const groom = await tx.groom.findUnique({
    where: { id: groomId },
    select: { id: true, feeUnpaidSince: true },
  });
  await updateUnpaidMarksTx(tx, { userId, grooms: [groom] });
  return { amount: owed.total };
}
