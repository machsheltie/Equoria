/**
 * Crest badges beside Hall of Fame horses (application query layer; Equoria-e31ko.2; owner
 * ruling Q-DESK-566; design draft CR-15).
 *
 * The `community` module owns Hall of Fame eligibility and never sees a crest, so the
 * badges are attached from here. The page's rows carry a `horseId` and an `ownerName` but
 * no owner id, so this read is scoped to the page: it calls the page's own read
 * (`getHallOfFame`), takes the horse id of every nominee and inductee it returns, and
 * reads each horse's current owner and that owner's crest over exactly those ids.
 *
 *   `{ [horseId]: { ownerName, crest } }`
 *
 * The page draws a badge only when `ownerName` equals the row's own `ownerName`, so a
 * horse sold between the two calls shows no badge until the next fetch, never a crest
 * beside the wrong name. A horse with no owner, or an owner with no crest, answers
 * `{ ownerName, crest: null }`. No user id leaves this read. Crest statements beyond
 * `getHallOfFame`'s own: two (horses to owners, then one `User` read over the unique
 * owners), the same for 1 and 100 rows.
 */

import prisma from '../../../packages/database/prismaClient.mjs';
import { getHallOfFame } from '../../modules/community/index.mjs';
import { getPublicCrestsWithNames } from '../../modules/users/index.mjs';

/**
 * @param {string} viewerId req.user.id (the page read's own argument; never the client's)
 * @param {{ client?: object }} [options] a Prisma client for the crest statements
 * @returns {Promise<Record<string, {ownerName: string|null, crest: object|null}>>}
 */
export async function getHallOfFameCrests(viewerId, { client = prisma } = {}) {
  const page = await getHallOfFame(viewerId);
  const horseIds = [
    ...new Set([
      ...page.rounds.flatMap(round => round.nominees.map(nominee => nominee.horseId)),
      ...page.inductees.map(inductee => inductee.horseId),
    ]),
  ];
  if (horseIds.length === 0) {
    return {};
  }
  const horses = await client.horse.findMany({
    where: { id: { in: horseIds } },
    select: { id: true, userId: true },
  });
  const ownerByHorse = new Map(horses.map(horse => [horse.id, horse.userId]));
  const ownerIds = [...new Set([...ownerByHorse.values()].filter(id => typeof id === 'string'))];
  const known = ownerIds.length > 0 ? await getPublicCrestsWithNames(ownerIds, { client }) : {};
  return Object.fromEntries(
    horseIds.map(horseId => {
      const entry = known[ownerByHorse.get(horseId)] ?? null;
      return [horseId, { ownerName: entry?.name ?? null, crest: entry?.crest ?? null }];
    }),
  );
}
