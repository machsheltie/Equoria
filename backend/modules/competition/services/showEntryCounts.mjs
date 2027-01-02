/**
 * The entry counts the show lists send (Equoria-yuey7, Equoria-rpbnq).
 *
 * A relation count (`_count: { select: { entries: true } }`) groups every entry in the game before
 * it is joined to the shows. This counts the entries of the shows already read, and no others.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';

/**
 * These shows, each with `_count.entries` as a relation count would give it, 0 without entries.
 * One statement for any number of shows, none for an empty list.
 *
 * @template {{ id: number }} T
 * @param {T[]} shows
 * @param {object} [client] a Prisma client, or the transaction the shows were read in
 * @returns {Promise<(T & { _count: { entries: number } })[]>}
 */
export async function withEntryCounts(shows, client = prisma) {
  if (shows.length === 0) {
    return [];
  }
  const rows = await client.showEntry.groupBy({
    by: ['showId'],
    where: { showId: { in: shows.map(({ id }) => id) } },
    _count: { _all: true },
  });
  const counts = new Map(rows.map(({ showId, _count }) => [showId, _count._all]));
  return shows.map(show => ({ ...show, _count: { entries: counts.get(show.id) ?? 0 } }));
}
