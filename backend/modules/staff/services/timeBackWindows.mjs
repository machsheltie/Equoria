/**
 * The outages players were given time back for (Equoria-82zoc). A job that makes up work the
 * server missed asks here first: a time-back says the game stood still, so nothing came due.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/**
 * Time-backs applied and not undone whose outage ended after `since`.
 * @param {Date} since
 * @returns {Promise<Array<{windowStart: Date, windowEnd: Date}>>}
 */
export function appliedTimeBackWindows(since) {
  return prisma.timeBack.findMany({
    where: { reversedAt: null, windowEnd: { gt: since } },
    select: { windowStart: true, windowEnd: true },
  });
}
