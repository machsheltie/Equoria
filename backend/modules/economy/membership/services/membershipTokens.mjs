/**
 * A Premium member's monthly tokens (Equoria-hoawb.2; owner rulings Q-DESK-980 A, Q-DESK-622).
 *
 * The first tokens come when Premium starts, the next on the same Eastern day each month after, as
 * many times as months were given. Each token day has its own ledger key, so a day is paid once
 * however late, and however often this runs.
 *
 * Lock order: the User row, the membership row, the token rows, then the notice. Never lock a horse
 * in the same transaction: undoing an outage repair takes horses before memberships.
 */

import { isDate } from 'node:util/types';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { gameDateKey, gameMonthsLater } from '../../../../utils/gameTime.mjs';
import logger from '../../../../utils/logger.mjs';
import {
  createNotificationTx,
  finalizeNotificationAfterCommit,
} from '../../../../utils/notificationService.mjs';
import { withRetryableTxMapping } from '../../../../utils/retryableTransaction.mjs';
import { isStaffRole } from '../../../staff/index.mjs';
import {
  findPremiumTokenEntry,
  grantPremiumTokensTx,
} from '../../services/premiumTokenLedgerService.mjs';
import { premiumLevels } from '../premiumLevels.mjs';

const isMoment = value => isDate(value) && !Number.isNaN(value.getTime());

/** Token day `month` of a run: the start itself, then the same Eastern day each month after. */
const tokenDayOf = (row, month) =>
  month === 0 ? row.startsAt : gameMonthsLater(row.startsAt, month);

/** A missing value would otherwise read as "no token day". */
function requireWholeRow(row, now) {
  const complete =
    isMoment(now) &&
    isMoment(row?.startsAt) &&
    Number.isInteger(row.monthsGiven) &&
    Number.isInteger(row.tokenPaymentsMade) &&
    row.endedAt !== undefined;
  if (!complete) {
    throw new TypeError('Token days need the whole membership row and a valid moment.');
  }
}

/**
 * The token days that have come and are not paid yet, oldest first. None once the Owner has ended
 * the run: ending it pays what is due first.
 * @param {{startsAt: Date, monthsGiven: number, tokenPaymentsMade: number, endedAt: Date|null}} row
 * @param {Date} now
 * @returns {Date[]}
 * @throws {TypeError} on a missing value, which would otherwise read as "nothing due"
 */
export function dueTokenDays(row, now) {
  requireWholeRow(row, now);
  const days = [];
  if (row.endedAt !== null) {
    return days;
  }
  for (let month = row.tokenPaymentsMade; month < row.monthsGiven; month += 1) {
    const day = tokenDayOf(row, month);
    if (day > now) {
      break;
    }
    days.push(day);
  }
  return days;
}

/**
 * The first token day later than `now`, paid or not: a day that has come is no longer "next", even
 * before the nightly job pays it. Null when none is left or the Owner has ended the run.
 * @param {{startsAt: Date, monthsGiven: number, tokenPaymentsMade: number, endedAt: Date|null}} row
 * @param {Date} now
 * @returns {Date|null}
 * @throws {TypeError} as dueTokenDays
 */
export function nextTokenDay(row, now) {
  requireWholeRow(row, now);
  const months = row.endedAt === null ? row.monthsGiven : 0;
  for (let month = 0; month < months; month += 1) {
    const day = tokenDayOf(row, month);
    if (day > now) {
      return day;
    }
  }
  return null;
}

/**
 * Pay one member every token day that is due, each once. The caller must pass each of `notices` to
 * `finalizeNotificationAfterCommit` once its transaction is saved.
 * @param {object} tx - REQUIRED interactive transaction client; the root client is refused
 * @param {object} payment
 * @param {string} payment.userId
 * @param {Date} [payment.now] - the moment to judge by; without it, the clock is read once the rows
 *   are locked
 * @returns {Promise<{granted: number, notices: {userId: string, type: string, payload: object}[]}>}
 */
export async function payDueMembershipTokensTx(tx, { userId, now }) {
  if (typeof tx?.premiumMembership?.update !== 'function' || tx.$transaction !== undefined) {
    throw new Error('Monthly tokens need an interactive transaction client.');
  }
  const nothing = { granted: 0, notices: [] };

  const [player] = await tx.$queryRaw`
    SELECT "role" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  const [locked] = await tx.$queryRaw`
    SELECT "userId" FROM "premium_memberships" WHERE "userId" = ${userId} FOR NO KEY UPDATE`;
  // Staff cannot hold tokens. Their days stay unpaid, and are paid if they are a player again.
  if (!locked || isStaffRole(player.role)) {
    return nothing;
  }

  const membership = await tx.premiumMembership.findUniqueOrThrow({ where: { userId } });
  const days = dueTokenDays(membership, now === undefined ? new Date() : now);
  if (days.length === 0) {
    return nothing;
  }

  let granted = 0;
  for (const day of days) {
    const tokenDay = gameDateKey(day);
    const operationKey = `membershipTokens:${tokenDay}`;
    // Look first: Premium ended and given again the same day may come at another level, which the
    // wallet would refuse as a reused key. The day is paid, so it is only counted.
    if (await findPremiumTokenEntry(tx, { userId, operationKey })) {
      continue;
    }
    const { level } = membership;
    const amount = premiumLevels[level].monthlyTokens;
    const details = { level, tokenDay };
    await grantPremiumTokensTx(tx, { userId, amount, source: 'membership', operationKey, details });
    granted += amount;
  }
  await tx.premiumMembership.update({
    where: { userId },
    data: { tokenPaymentsMade: { increment: days.length } },
  });
  if (granted === 0) {
    return nothing;
  }

  const notice = {
    userId,
    type: 'premiumTokens',
    payload: { tokens: granted, from: 'membership' },
  };
  await createNotificationTx(tx, notice.userId, notice.type, notice.payload);
  return { granted, notices: [notice] };
}

/**
 * Pay every member who is owed tokens, also one whose Premium has run out since. One transaction
 * for each member: one that fails is logged and counted, and the next run tries it again.
 * @param {{ now?: Date, userIds?: string[] }} [input] `userIds` limits the run to those players
 *   (a test owning its fixtures); the nightly job passes none
 * @returns {Promise<{ paid: number, errors: number }>}
 */
export async function payMembershipTokens({ now, userIds } = {}) {
  const memberships = await prisma.premiumMembership.findMany({
    where: {
      endedAt: null,
      tokenPaymentsMade: { lt: prisma.premiumMembership.fields.monthsGiven },
      ...(userIds ? { userId: { in: userIds } } : {}),
    },
    orderBy: { userId: 'asc' },
  });
  let paid = 0;
  let errors = 0;
  for (const membership of memberships) {
    const { userId } = membership;
    try {
      // Inside the try: a row that cannot be worked out must not stop the others.
      if (dueTokenDays(membership, now ?? new Date()).length === 0) {
        continue;
      }
      const { granted, notices } = await withRetryableTxMapping(
        prisma.$transaction(tx => payDueMembershipTokensTx(tx, { userId, now })),
        { message: 'Giving monthly tokens is busy right now.' },
      );
      for (const notice of notices) {
        finalizeNotificationAfterCommit(notice.userId, notice.type, notice.payload);
      }
      if (granted > 0) {
        paid += 1;
      }
    } catch (error) {
      errors += 1;
      logger.error(`[membershipTokens] member ${userId} not paid: ${error.message}`);
    }
  }
  return { paid, errors };
}
