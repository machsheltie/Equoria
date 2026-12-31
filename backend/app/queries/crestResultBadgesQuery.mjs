/**
 * Crest badges beside show results (application query layer; Equoria-e31ko.2; owner ruling
 * Q-DESK-566; design draft CR-13).
 *
 * The browser never sends result ids. The server derives the rows from the same read the
 * parent screen uses, so a badge can never sit beside a row the caller's screen could not
 * show:
 *
 *   - Show scope: the settled check first (`getSettledShowIds`: `completed` and no staged
 *     placements; stored `completed` alone is not enough, a ridden show is written
 *     `completed` before it pays), then `getShowResultsView` (same rows, order and
 *     100-row cut as GET /competition/show/:showId/results, and the caller's own results
 *     outside the cut), then the entrant of exactly those result ids. A show that is not
 *     settled answers `{}`.
 *   - Owned-horse scope: one page of the horse's show history (`getHorseShowResults`),
 *     the settled check once for that page's shows, then that horse's result per settled
 *     show. The caller proved ownership before this runs. A page with no rows answers `{}`
 *     before any further statement.
 *
 * The crest is the entrant's (`entrantUserId`, owner ruling q256: the entrant keeps the
 * result), never the horse's current owner. `entrantName` is the entrant's username.
 * Neither scope reads `horse.userId` or returns a user id. A result with no recorded
 * entrant, or an entrant with no crest, answers `{ entrantName, crest: null }` (a null
 * crest shows nothing). Crest statements beyond the parent reads and the settled check:
 * two (the entrants, then one `User` read over the unique entrants), the same for 1, 30
 * and 100 rows.
 */

import prisma from '../../../packages/database/prismaClient.mjs';
import {
  getHorseShowResults,
  getSettledShowIds,
  getShowResultsView,
} from '../../modules/competition/index.mjs';
import { getPublicCrestsWithNames, toPublicCrest } from '../../modules/users/index.mjs';

/** `{ entrantName, crest }` for an entrant id read from a result row (null for none). */
async function describeEntrants(entrantIds, client) {
  const unique = [...new Set(entrantIds.filter(id => typeof id === 'string'))];
  const known = unique.length > 0 ? await getPublicCrestsWithNames(unique, { client }) : {};
  return entrantId => {
    const entry = typeof entrantId === 'string' ? known[entrantId] : null;
    return { entrantName: entry?.name ?? null, crest: entry?.crest ?? null };
  };
}

/**
 * @param {number} showId
 * @param {string} viewerId req.user.id (the parent read's own argument; never the client's)
 * @param {{ client?: object }} [options] a Prisma client for the crest statements; tests
 *   pass one that records statements
 * @returns {Promise<Record<string, {entrantName: string|null, crest: object|null}>>}
 *   keyed by the `resultId` the results screen already holds
 */
export async function getShowResultCrests(showId, viewerId, { client = prisma } = {}) {
  const settled = await getSettledShowIds([showId]);
  if (!settled.includes(showId)) {
    return {};
  }
  const view = await getShowResultsView(showId, viewerId);
  const resultIds = [...view.results, ...(view.yourOtherResults?.results ?? [])].map(
    row => row.resultId,
  );
  if (resultIds.length === 0) {
    return {};
  }
  const entrantRows = await client.competitionResult.findMany({
    where: { id: { in: resultIds } },
    select: { id: true, entrantUserId: true },
  });
  const entrantByResult = new Map(entrantRows.map(row => [row.id, row.entrantUserId]));
  const describe = await describeEntrants([...entrantByResult.values()], client);
  return Object.fromEntries(
    resultIds.map(resultId => [resultId, describe(entrantByResult.get(resultId) ?? null)]),
  );
}

/**
 * The club that held a show, for the head of its results (Equoria-0npnn.2; owner ruling
 * Q-DESK-914): its name and its crest as they are now. `null` for a show no club made, a cancelled
 * show, and a show or club that does not exist. Which club made a show is no secret while it is
 * still paying, so the settled check above does not apply. Two statements at most, whatever the
 * number of results.
 *
 * @param {number} showId
 * @param {{ client?: object }} [options]
 * @returns {Promise<{clubName: string, crest: object|null}|null>}
 */
export async function getShowHostClub(showId, { client = prisma } = {}) {
  const show = await client.show.findUnique({
    where: { id: showId },
    select: { createdByClubId: true, status: true },
  });
  if (!show?.createdByClubId || show.status === 'cancelled') {
    return null;
  }
  const club = await client.club.findUnique({
    where: { id: show.createdByClubId },
    select: { name: true, crest: true },
  });
  return club ? { clubName: club.name, crest: toPublicCrest(club.crest) } : null;
}

/**
 * @param {number} horseId a horse the caller owns (proved by the route before this runs)
 * @param {{ skip: number, take: number }} page the same paging as the owner-only history
 * @param {{ client?: object }} [options]
 * @returns {Promise<Record<string, {entrantName: string|null, crest: object|null}>>}
 *   keyed by the `showId` of each row of the page
 */
export async function getHorseHistoryCrests(horseId, page, { client = prisma } = {}) {
  // The owner's own list, so the page holds the same rows in the same order.
  const { rows } = await getHorseShowResults(horseId, page, { includeUnsettled: true });
  const showIds = [...new Set(rows.map(row => row.showId))];
  if (showIds.length === 0) {
    return {};
  }
  const settled = await getSettledShowIds(showIds);
  if (settled.length === 0) {
    return {};
  }
  const resultRows = await client.competitionResult.findMany({
    where: { horseId, showId: { in: settled } },
    orderBy: { id: 'asc' },
    select: { showId: true, entrantUserId: true },
  });
  const entrantByShow = new Map();
  for (const row of resultRows) {
    if (!entrantByShow.has(row.showId)) {
      entrantByShow.set(row.showId, row.entrantUserId);
    }
  }
  const describe = await describeEntrants([...entrantByShow.values()], client);
  return Object.fromEntries(
    [...entrantByShow].map(([showId, entrantId]) => [showId, describe(entrantId)]),
  );
}
