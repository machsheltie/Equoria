/**
 * A player's shortlist of horses in the Sale Catalog (Equoria-aqxv4.3, Q-DESK-1251 A).
 *
 * The list is the player's own: every read and write here is bound to the userId handed in,
 * which the controller takes from the session. Nothing tells a horse's owner.
 *
 * A starred horse stays on the list when it is sold, withdrawn or bought by the player. One
 * with no owner is left off, as the search never lists it; one that is deleted takes its
 * star with it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { runRetryableTransaction } from '../../../utils/retryableTransaction.mjs';
import { withoutUnsettledStatGains } from '../../users/index.mjs';
import { rowInclude } from './horseSearchQuery.mjs';

export const shortlistPerPage = 30;

export class ShortlistRefusal extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Stars a horse. Starring one already starred changes nothing, so it keeps its place.
 *
 * @throws {ShortlistRefusal} no such horse, or the player's own
 */
export async function addToShortlist(userId, horseId) {
  await runRetryableTransaction(prisma, async tx => {
    const horse = await tx.horse.findUnique({ where: { id: horseId }, select: { userId: true } });
    if (!horse?.userId) {
      throw new ShortlistRefusal(404, 'shortlistHorse', 'That horse could not be found.');
    }
    if (horse.userId === userId) {
      throw new ShortlistRefusal(400, 'shortlistOwnHorse', 'This horse is yours already.');
    }
    // ON CONFLICT DO NOTHING: two presses at once both succeed.
    await tx.horseShortlist.createMany({ data: [{ userId, horseId }], skipDuplicates: true });
  });
}

/** Removes a star; there may be none. */
export async function removeFromShortlist(userId, horseId) {
  await runRetryableTransaction(prisma, tx =>
    tx.horseShortlist.deleteMany({ where: { userId, horseId } }),
  );
}

/**
 * One page of the player's shortlist, newest star first, and how many horses are on it.
 * The horses are read as the search reads them, in one snapshot with the count.
 *
 * @param {string} userId
 * @param {number} page - from 1
 * @returns {Promise<{ horses: object[], total: number }>}
 */
export function findShortlistPage(userId, page) {
  const where = { userId, horse: { userId: { not: null } } };
  return prisma.$transaction(
    async tx => {
      const total = await tx.horseShortlist.count({ where });
      const starred = await tx.horseShortlist.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { horseId: 'desc' }],
        skip: (page - 1) * shortlistPerPage,
        take: shortlistPerPage,
        select: { horse: { include: rowInclude } },
      });
      const horses = await withoutUnsettledStatGains(
        tx,
        starred.map(entry => entry.horse),
        { exceptOwnerId: userId },
      );
      return { horses, total };
    },
    // As the search does: one snapshot, and wait for a free connection as a plain read does.
    { isolationLevel: 'RepeatableRead', maxWait: 10_000 },
  );
}

/** Which of these horses the player has starred: one read for a page of search rows. */
export async function shortlistedAmong(userId, horseIds) {
  const rows = await prisma.horseShortlist.findMany({
    where: { userId, horseId: { in: horseIds } },
    select: { horseId: true },
  });
  return new Set(rows.map(row => row.horseId));
}
