/**
 * Pay Groom — payday is a player action (Equoria-hc96y).
 *
 * Owner rulings 2026-10-28 (q262/q265 notes): "Users have to pay them. My goal is not
 * to automate work for players." and "payday is handled by players. They click 'pay
 * groom, pay rider'." Owner ruling 2026-10-29 (q268): pay any time during the week;
 * the week ends Sunday midnight Eastern, then the unpaid rules apply.
 *
 * So the game never takes a groom's weekly fee by itself any more. This file owns:
 *   - `getGroomPayStatus`: what each groom on staff costs this week, whether this week
 *     is paid, and what one press of Pay Groom would take;
 *   - `payGroom`: the press itself, one groom, through the same collection the owner's
 *     manual payday uses (groomFeeCollection.mjs), so it is idempotent per groom and
 *     pay week (the advisory lock plus the paid-week partial unique index);
 *   - `settleEndedGroomPayWeek`: the weekly job at the end of a pay week. It takes no
 *     money. Each groom whose week went unpaid gets the existing consequence
 *     (groomFeeArrearsService.handleUnpaidFees): the week is owed and the groom cannot
 *     work until paid; a groom already unpaid for an earlier week leaves for the
 *     grooms-for-hire pool.
 *
 * The hire fee is one week's pay (the star price), so a groom hired during a pay week
 * counts as paid for that week: the week-end job leaves them alone and Pay Groom says
 * the week is paid.
 *
 * Owner rulings 2026-12-22 (Equoria-c7zy5): a groom cannot work until every owed week is paid,
 * even if this week is paid (Q-DESK-1017 B). Short of coins for both, a press takes this week
 * alone and the groom does not leave this Sunday (Q-DESK-1075 A); with this week paid, a press
 * takes the owed weeks, all or nothing.
 *
 * A press takes only the amount its button showed (Equoria-6ylxn.2): the amount follows the star
 * level, the weeks owed and the coins in the wallet, so an open page can show an old one.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { withRetryableTxMapping } from '../../../utils/retryableTransaction.mjs';
import { assertShownPrice, InsufficientFundsError } from '../../economy/index.mjs';
import { lastDayToPay } from '../../staff/index.mjs';
import { collectGroomDebtTx, collectGroomFeesTx, readOwedWeeks } from './groomFeeCollection.mjs';
import { handleUnpaidFees } from './groomFeeArrearsService.mjs';
import { lockGroomsForPayTx } from './groomEngagementService.mjs';
import { arrearsOwedStatuses, calculateWeeklyFee } from './groomFeeBasisService.mjs';
import {
  getPayWeekEnd,
  getPayWeekStart,
  getPreviousPayWeekStart,
  payWeekKey,
} from './groomPayWeek.mjs';
import { groomPayrollFailureRecorder } from './groomPayrollFailures.mjs';

/** A refused press of Pay Groom: the route answers with `status`, `code` and `message`. */
export class GroomPayRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const groomSelect = {
  id: true,
  name: true,
  userId: true,
  starLevel: true,
  feeUnpaidSince: true,
};

function payWeekBounds(now) {
  const payWeekStart = getPayWeekStart(now);
  return {
    payWeekStart,
    payWeekEnd: getPayWeekEnd(payWeekStart),
    weekKey: payWeekKey(payWeekStart),
  };
}

/**
 * The ended pay weeks among `payWeeks` each groom may still have to settle: not paid, and begun
 * after the groom was hired. `lastWeek`, the one just ended, also counts for a groom with no record
 * of an engagement; an older one does not, since nothing says the groom was here then.
 */
async function openWeeksByGroom(userId, groomIds, payWeeks, lastWeek) {
  const [paidRows, engagements] = await Promise.all([
    prisma.groomSalaryPayment.findMany({
      where: {
        userId,
        groomId: { in: groomIds },
        paymentType: 'weeklySalary',
        status: 'paid',
        paymentDate: { gte: payWeeks[0], lt: getPayWeekEnd(payWeeks.at(-1)) },
      },
      select: { groomId: true, paymentDate: true },
    }),
    prisma.groomEngagement.findMany({
      where: { userId, groomId: { in: groomIds }, endedAt: null },
      select: { groomId: true, startedAt: true },
    }),
  ]);
  const weekOf = (groomId, instant) => `${groomId}:${payWeekKey(getPayWeekStart(instant))}`;
  const paid = new Set(paidRows.map(row => weekOf(row.groomId, row.paymentDate)));
  const hiredAt = new Map(engagements.map(row => [row.groomId, row.startedAt]));
  return new Map(
    groomIds.map(groomId => [
      groomId,
      payWeeks.filter(week => {
        const here = hiredAt.has(groomId) ? hiredAt.get(groomId) < week : week >= lastWeek;
        return here && !paid.has(weekOf(groomId, week));
      }),
    ]),
  );
}

/** Groom ids among `groomIds` whose open engagement with `userId` began at or after `since`. */
async function hiredSince(client, userId, groomIds, since) {
  if (groomIds.length === 0) {
    return new Set();
  }
  const rows = await client.groomEngagement.findMany({
    where: { userId, groomId: { in: groomIds }, endedAt: null, startedAt: { gte: since } },
    select: { groomId: true },
  });
  return new Set(rows.map(row => row.groomId));
}

/**
 * This week's pay state for every groom on the player's staff.
 *
 * `amountDue` is what one press takes: this week's fee plus any owed weeks when the
 * wallet covers both, else this week's fee alone (this week first, then the debt —
 * Equoria-bgdfb); with this week paid, all the owed weeks. `owedDue` is the part of it owed
 * from earlier weeks: 0 unless the press takes the debt. `paidThisWeek` is true only when
 * nothing at all is due; `amountDue` is then the weekly fee, for the label. `lastDayToPay` is the
 * last day an unpaid groom can be paid before it leaves ('YYYY-MM-DD'); only an unpaid one has it.
 *
 * @param {string} userId
 * @param {Date} [now]
 * @param {Object} [client] - a transaction client, to read under its locks
 */
export async function getGroomPayStatus(userId, now = new Date(), client = prisma) {
  const { payWeekStart, payWeekEnd } = payWeekBounds(now);
  const staff = await client.groom.findMany({
    where: { userId, retired: false, isActive: true },
    select: groomSelect,
    orderBy: { id: 'asc' },
  });
  const groomIds = staff.map(groom => groom.id);
  const unpaidIds = staff.filter(groom => groom.feeUnpaidSince !== null).map(groom => groom.id);
  const [user, paidRows, owedWeeks, hired, told] = await Promise.all([
    client.user.findUnique({ where: { id: userId }, select: { money: true } }),
    client.groomSalaryPayment.findMany({
      where: {
        userId,
        groomId: { in: groomIds },
        paymentType: 'weeklySalary',
        status: 'paid',
        paymentDate: { gte: payWeekStart, lt: payWeekEnd },
      },
      select: { groomId: true },
    }),
    readOwedWeeks(client, { userId, groomIds, payWeekStart }),
    hiredSince(client, userId, groomIds, payWeekStart),
    client.groomSalaryPayment.findMany({
      where: {
        userId,
        groomId: { in: unpaidIds },
        paymentType: 'weeklySalary',
        status: { in: [...arrearsOwedStatuses] },
        paymentDate: { lt: payWeekStart },
      },
      select: { groomId: true, paymentDate: true, createdAt: true },
    }),
  ]);
  const money = user?.money ?? 0;
  const paid = new Set(paidRows.map(row => row.groomId));

  const grooms = staff.map(groom => {
    const weeklyFee = calculateWeeklyFee(groom);
    const owed = owedWeeks.get(groom.id)?.total ?? 0;
    const weekPaid = paid.has(groom.id) || hired.has(groom.id);
    const onlyDebtLeft = weekPaid && owed > 0;
    const owedDue = onlyDebtLeft || money >= weeklyFee + owed ? owed : 0;
    const amountDue = onlyDebtLeft ? owed : weeklyFee + owedDue;
    return {
      groomId: groom.id,
      weeklyFee,
      owed,
      owedDue,
      amountDue,
      paidThisWeek: weekPaid && owed === 0,
      canAfford: money >= amountDue,
      feeUnpaid: groom.feeUnpaidSince !== null,
      ...(groom.feeUnpaidSince && {
        lastDayToPay: lastDayToPay({
          owed: told.filter(row => row.groomId === groom.id),
          unpaidSince: groom.feeUnpaidSince,
          thisWeekPaid: weekPaid,
          now,
        }),
      }),
    };
  });

  return { weekEndsAt: payWeekEnd.toISOString(), money, grooms };
}

/**
 * Refuses the press unless `shownAmount` is what it takes now, before anything moves. Takes the
 * press's own locks first, which hold the coins, the groom and the owed weeks still until the end.
 * With nothing due, or the groom gone, the collection that follows says so.
 */
async function assertShownAmountTx(tx, { userId, groomId, payWeekStart, now, shownAmount }) {
  await lockGroomsForPayTx(tx, { userId, groomIds: [groomId], payWeekStart, paying: true });
  const { grooms } = await getGroomPayStatus(userId, now, tx);
  const line = grooms.find(entry => entry.groomId === groomId);
  if (line && !line.paidThisWeek) {
    assertShownPrice(shownAmount, line.amountDue);
  }
}

/**
 * The player presses Pay Groom for one groom on their staff: this week with any owed weeks, or
 * this week alone when the coins cover only that; with this week already paid, the owed weeks.
 * Whether the groom is still theirs and what is due are decided under the locks.
 *
 * @param {string} userId
 * @param {number} groomId
 * @param {Date} [now]
 * @param {number|null} [shownAmount] - the amount on the pressed button. A route must pass null,
 *   never undefined, when the request has none: undefined means "no button", and is not checked.
 * @returns {Promise<{groomId: number, amount: number}>}
 * @throws {GroomPayRefusal} 404 groomNotFound, 409 alreadyPaid, 400 insufficientFunds
 * @throws {import('../../economy/index.mjs').PriceChangedError} the button showed another amount
 */
export async function payGroom(userId, groomId, now = new Date(), shownAmount = undefined) {
  const groom = await prisma.groom.findFirst({
    where: { id: groomId, userId, retired: false, isActive: true },
    select: { ...groomSelect, user: { select: { username: true } } },
  });
  const notFound = new GroomPayRefusal(404, 'groomNotFound', 'Groom not found');
  if (!groom) {
    throw notFound;
  }
  const alreadyPaid = new GroomPayRefusal(
    409,
    'alreadyPaid',
    `${groom.name} is already paid for this week.`,
  );
  const { payWeekStart, payWeekEnd, weekKey } = payWeekBounds(now);
  const description = `Groom weekly pay — ${groom.name}`;

  let outcome;
  try {
    outcome = await withRetryableTxMapping(
      prisma.$transaction(
        async tx => {
          const checked = shownAmount !== undefined;
          if (checked) {
            await assertShownAmountTx(tx, { userId, groomId, payWeekStart, now, shownAmount });
          }
          const week = await collectGroomFeesTx(tx, {
            userId,
            username: groom.user?.username ?? userId,
            entries: [{ groom }],
            payWeekStart,
            payWeekEnd,
            weekKey,
            now,
            description,
          });
          let taken = week;
          if (week.skipped && week.reason !== 'noLongerOnStaff') {
            const debt = { userId, groomId: groom.id, payWeekStart, description };
            taken = (await collectGroomDebtTx(tx, debt)) ?? week;
          }
          // What was really taken is the last word: anything else rolls all of it back.
          if (checked && !taken.skipped) {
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
      throw new GroomPayRefusal(
        400,
        'insufficientFunds',
        `You do not have enough EQ to pay ${groom.name}.`,
      );
    }
    throw error;
  }
  if (outcome.reason === 'noLongerOnStaff') {
    throw notFound;
  }
  if (outcome.skipped) {
    throw alreadyPaid;
  }
  return { groomId: groom.id, amount: outcome.amount };
}

/**
 * The end of a pay week: every groom on staff whose week went unpaid gets the unpaid
 * consequence. Takes no money. Run by the weekly job just after Sunday midnight
 * Eastern, for the week that has just ended, or for the ended `payWeeks` it is given, some of which
 * the server may have missed (Equoria-82zoc): oldest first, all of one groom's weeks in one
 * transaction. A week already settled is left alone.
 *
 * @param {Date} [now] - any instant in the pay week AFTER the one to settle
 * @param {{userId?: string|null}} [options] - scope to ONE player (tests must: an
 *   unscoped pass applies the consequence to every player's unpaid grooms). `payWeeks`:
 *   starts of the ended pay weeks to settle, oldest first (default: the last one)
 */
export async function settleEndedGroomPayWeek(
  now = new Date(),
  { userId = null, payWeeks = [getPreviousPayWeekStart(getPayWeekStart(now))] } = {},
) {
  const results = { users: 0, graced: 0, released: 0, errors: [] };
  if (payWeeks.length === 0) {
    return results;
  }
  const weekStart = payWeeks.at(-1);
  const lastWeek = getPreviousPayWeekStart(getPayWeekStart(now));
  // Equoria-brh8c: each groom this pass could not settle is recorded for the owner.
  const recordFailure = (groom, error, ownerId, week) =>
    groomPayrollFailureRecorder('weeklySettlement', week)(groom, error, ownerId);

  const where = { userId: userId ?? { not: null }, retired: false, isActive: true };
  const staff = await prisma.groom.findMany({
    where,
    select: groomSelect,
    orderBy: { id: 'asc' },
  });
  const byUser = new Map();
  for (const groom of staff) {
    if (!byUser.has(groom.userId)) {
      byUser.set(groom.userId, []);
    }
    byUser.get(groom.userId).push(groom);
  }

  for (const [ownerId, grooms] of byUser) {
    try {
      const ids = grooms.map(groom => groom.id);
      const openWeeks = await openWeeksByGroom(ownerId, ids, payWeeks, lastWeek);
      const unpaid = grooms
        .map(groom => ({ groom, payWeeks: openWeeks.get(groom.id) }))
        .filter(entry => entry.payWeeks.length > 0);
      if (unpaid.length === 0) {
        continue;
      }
      results.users++;
      // These reads only shorten the list: each groom's own locked row decides.
      const outcome = await handleUnpaidFees(ownerId, unpaid, weekStart, {
        endedWeek: true,
        passOverGone: true,
        // A groom that could not be settled fails the pass, so the job tries again.
        onFailure: async (groom, error, holderId, week) => {
          results.errors.push(`Groom ${groom.id}: ${error.message}`);
          await recordFailure(groom, error, holderId, week);
        },
      });
      results.graced += outcome.graced;
      results.released += outcome.released;
    } catch (error) {
      results.errors.push(`User ${ownerId}: ${error.message}`);
      logger.error(
        `[groomPlayerPayService] Week-end settlement failed for user ${ownerId}: ${error.message}`,
      );
      // Nobody of this player's staff was settled: the failure is each groom's.
      for (const groom of grooms) {
        await recordFailure(groom, error, ownerId, weekStart);
      }
    }
  }
  return results;
}
