/**
 * The one answer to "is this player Premium now, and at which level?" (Equoria-hoawb.1). Every
 * feature asks here; none reads the membership table or compares its dates itself.
 *
 * Active means startsAt <= now < endsAt. `endedAt` plays no part: ending a run moves `endsAt` too.
 */

import { isDate } from 'node:util/types';

/**
 * A bad moment must never pass as an answer: a comparison with it reads as "not Premium", and
 * Prisma drops an undefined bound, which would list every membership as active.
 */
function requireMoment(now) {
  if (!isMoment(now)) {
    throw new TypeError('Premium status needs the moment to check, as a valid Date.');
  }
}

const isMoment = value => isDate(value) && !Number.isNaN(value.getTime());

/** A row read without one of these would be judged on the others, and answered wrongly. */
function requireWholeRun(row) {
  const whole = isMoment(row?.startsAt) && isMoment(row.endsAt) && Number.isInteger(row.level);
  if (!whole) {
    throw new TypeError('Premium status needs the membership with its startsAt, endsAt and level.');
  }
}

/**
 * @param {{level: number, startsAt: Date, endsAt: Date}|null} row - the player's membership, if any
 * @param {Date} now
 * @returns {{active: boolean, level: number}} level is 0 when not active
 */
export function premiumStatusOf(row, now) {
  requireMoment(now);
  if (row !== null) {
    requireWholeRun(row);
  }
  const active = row !== null && row.startsAt <= now && now < row.endsAt;
  return { active, level: active ? row.level : 0 };
}

/**
 * A plain read with no lock, so a feature that locks a horse may call it. A failed read throws;
 * never catch it as "not Premium", or a member is paid the ordinary weekly amount.
 * @param {object} client - Prisma, or the caller's open transaction
 * @param {string} userId
 * @param {Date} now
 * @returns {Promise<{active: boolean, level: number}>}
 */
export async function readPremiumStatus(client, userId, now) {
  const row = await client.premiumMembership.findUnique({
    where: { userId },
    select: { level: true, startsAt: true, endsAt: true },
  });
  return premiumStatusOf(row, now);
}

/**
 * The same rule as a Prisma filter on `premiumMembership`, for lists of members.
 * @param {Date} now
 */
export function activeMembershipWhere(now) {
  requireMoment(now);
  return { startsAt: { lte: now }, endsAt: { gt: now } };
}
