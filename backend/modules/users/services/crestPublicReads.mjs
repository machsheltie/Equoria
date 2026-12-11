/**
 * Crest reads for other players' screens (Equoria-e31ko.2; design draft CR-14, CR-15).
 *
 * `getPublicCrests` is the one `User` read behind every badge route: one statement over
 * the unique ids, answering with `toPublicCrest` output only. A player who has no crest
 * and an id that names no player both answer `null`, so nothing here says whether an id
 * exists. Only the application layer's crest badge reads call it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { toPublicCrest } from '../rules/crestPublicView.mjs';

/**
 * @param {string[]} userIds player ids the calling page already holds
 * @param {object} [options]
 * @param {object} [options.client] a Prisma client; tests pass one that records statements
 * @param {object} [options.catalog] the crest catalog (for retired-part render data)
 * @returns {Promise<Record<string, object|null>>} one entry per unique requested id
 */
export async function getPublicCrests(userIds, { client = prisma, catalog } = {}) {
  const unique = [...new Set(userIds)];
  const crests = Object.fromEntries(unique.map(id => [id, null]));
  if (unique.length === 0) {
    return crests;
  }
  const rows = await client.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, stableCrest: true },
  });
  for (const row of rows) {
    crests[row.id] = toPublicCrest(row.stableCrest, catalog);
  }
  return crests;
}

/**
 * The same one-statement read for a badge that sits beside a name: each unique id
 * answers `{ name, crest }`, where `name` is the player's `username` (already public on
 * the leaderboard, results and Hall of Fame pages that call this) and `crest` is
 * `toPublicCrest` output. A player who has no crest and an id that names no player both
 * answer `null`, so nothing here says whether an id exists.
 *
 * @param {string[]} userIds player ids the calling page already derived
 * @param {object} [options] see getPublicCrests
 * @returns {Promise<Record<string, {name: string, crest: object|null}|null>>}
 */
export async function getPublicCrestsWithNames(userIds, { client = prisma, catalog } = {}) {
  const unique = [...new Set(userIds)];
  const entries = Object.fromEntries(unique.map(id => [id, null]));
  if (unique.length === 0) {
    return entries;
  }
  const rows = await client.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, username: true, stableCrest: true },
  });
  for (const row of rows) {
    entries[row.id] = { name: row.username, crest: toPublicCrest(row.stableCrest, catalog) };
  }
  return entries;
}
