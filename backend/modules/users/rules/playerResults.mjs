import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { ownerPlacementXp } from '../../../constants/ownerPlacementXp.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { readStatGain } from './storedStatGains.mjs';

/**
 * Results of shows that have paid every placement (Equoria-54vp8). A show keeps its
 * staged ordering until the last one is paid; until then the reads that show a named
 * show's outcome to other players leave its results out.
 */
export const resultsOfSettledShows = Object.freeze({
  show: { stagedOrdering: { equals: Prisma.DbNull } },
});

/** The other side of the same rule: results of shows that still have placements to pay. */
const resultsOfUnsettledShows = Object.freeze({
  show: { stagedOrdering: { not: Prisma.DbNull } },
});

/**
 * The same rule for raw SQL that reads "competition_results" as r: true for a result whose
 * show has placements left to pay (Equoria-g31m4). Keep the two in step.
 */
export const isResultOfUnsettledShowSql = Prisma.sql`EXISTS (
  SELECT 1 FROM "shows" s WHERE s."id" = r."showId" AND s."stagedOrdering" IS NOT NULL
)`;

/**
 * What a horse's shows that are still paying have already added to its stored lifetime
 * figures (Horse.horseXp and Horse.totalEarnings grow as each placement is paid). A read
 * that leaves those results out takes this off too, or the difference tells the outcome.
 *
 * @param {object} db - Prisma client or transaction client.
 * @param {number} horseId
 * @returns {Promise<{ horsePoints: number, winnings: number }>}
 */
export async function unsettledGainsOfHorse(db, horseId) {
  const { _sum: sum } = await db.competitionResult.aggregate({
    where: { horseId, ...resultsOfUnsettledShows },
    _sum: { horsePointsAwarded: true, prizeWon: true },
  });
  return { horsePoints: sum.horsePointsAwarded ?? 0, winnings: Number(sum.prizeWon ?? 0) };
}

/**
 * These horses with the stat points of shows that are still paying taken off (Equoria-54vp8).
 * A top-three finish can raise a stat as its placement is paid, and the result written in
 * that same transaction records which stat and by how much, so the figure is exact. Every
 * read that shows another player's horse's stats, or anything worked out from them, uses it.
 * Read the horses and call this in one snapshot.
 *
 * @param {object} db - Prisma client or transaction client.
 * @param {Array<{ id: number, userId?: string|null }>} horses - rows with `id` and their stats
 * @param {{ exceptOwnerId?: string }} [options] a player whose own horses are left as stored;
 *   the rows then need `userId`
 * @returns {Promise<object[]>} the horses in the same order
 */
export async function withoutUnsettledStatGains(db, horses, { exceptOwnerId } = {}) {
  const settled = new Map(
    horses
      .filter(horse => exceptOwnerId === undefined || horse.userId !== exceptOwnerId)
      .map(horse => [horse.id, { ...horse }]),
  );
  if (settled.size === 0) {
    return horses;
  }
  const results = await db.competitionResult.findMany({
    where: {
      horseId: { in: [...settled.keys()] },
      statGains: { not: Prisma.DbNull },
      ...resultsOfUnsettledShows,
    },
    select: { horseId: true, statGains: true },
  });
  for (const { horseId, statGains } of results) {
    // Null for a conformation award, which names no stat.
    const { stat, gain } = readStatGain(statGains) ?? {};
    if (horseStatValues.includes(stat)) {
      settled.get(horseId)[stat] -= gain;
    }
  }
  return horses.map(horse => settled.get(horse.id) ?? horse);
}

/**
 * Which competition results belong to a player (Equoria-jea5a): one rule for
 * every surface that lists, counts or marks "this player's results".
 *
 * A result is the player's who entered the show, whoever owns the horse now
 * (owner ruling q256, Equoria-r9q06). A row with no recorded entrant falls back
 * to the horse's owner: the r9q06 backfill took the horse's owner as the entrant
 * where no show entry survived, and the leaderboards read the same
 * COALESCE(entrantUserId, horse.userId). A row WITH an entrant never reaches
 * the horse's current owner.
 *
 * My Results, the hub's check-results nudge and the mark-viewed write all use
 * this filter, so the nudge only ever counts results My Results shows, and
 * opening My Results clears it.
 *
 * Fails closed: Prisma reads an `undefined` filter value as "no filter", so a
 * missing id would otherwise match every player's results.
 *
 * @param {string} userId - The player's id, always from req.user.id.
 * @returns {object} A Prisma `CompetitionResult` where-fragment.
 */
export function resultsOfPlayer(userId) {
  if (typeof userId !== 'string' || userId.length === 0) {
    throw new Error('A player id is required to scope competition results');
  }
  return { OR: [{ entrantUserId: userId }, { entrantUserId: null, horse: { userId } }] };
}

/**
 * What the shows that are still paying have already added to a player's stored XP
 * (Equoria-g31m4), as the Player XP board counts it: see unsettledGainsOfHorse.
 *
 * @param {object} db - Prisma client or transaction client.
 * @param {string} userId
 * @returns {Promise<number>}
 */
export async function unsettledXpOfPlayer(db, userId) {
  const places = await db.competitionResult.groupBy({
    by: ['placement'],
    where: { ...resultsOfPlayer(userId), ...resultsOfUnsettledShows },
    _count: { _all: true },
  });
  return places.reduce(
    (xp, { placement, _count }) => xp + (ownerPlacementXp[placement] ?? 0) * _count._all,
    0,
  );
}

/**
 * The same rule as `resultsOfPlayer`, asked of one row already read: is this
 * result the player's? Used where a result is marked for the viewer (the show
 * results page's highlight and prize card, Equoria-rzuz7, owner ruling
 * Q-DESK-537 A). Keep the two in step. A signed-out viewer owns nothing.
 *
 * @param {{ entrantUserId?: string|null, horse?: { userId?: string|null }|null }} row
 * @param {string|undefined} userId - The viewer's id, from req.user.id.
 * @returns {boolean}
 */
export function isResultOfPlayer(row, userId) {
  if (typeof userId !== 'string' || userId.length === 0) {
    return false;
  }
  if (row.entrantUserId) {
    return row.entrantUserId === userId;
  }
  return row.horse?.userId === userId;
}

/**
 * How many of a player's results My Results lists (newest first). The check-
 * results nudge counts only this same set, so it never offers a result that
 * the page cannot show and so cannot clear (Equoria-jea5a, Codex REVISE).
 */
export const myResultsListLimit = 100;

/**
 * The newest-first order My Results lists and the nudge counts in. The id
 * tiebreak makes the bounded set the same on every read.
 */
export const myResultsOrder = [{ runDate: 'desc' }, { id: 'desc' }];

/**
 * The ids of the results My Results lists for this player: their newest
 * `myResultsListLimit` results. Pass a Prisma client or transaction.
 *
 * @param {object} db - Prisma client or transaction client.
 * @param {string} userId - The player's id, always from req.user.id.
 * @returns {Promise<number[]>}
 */
export async function listedResultIdsOfPlayer(db, userId) {
  const rows = await db.competitionResult.findMany({
    where: resultsOfPlayer(userId),
    orderBy: myResultsOrder,
    take: myResultsListLimit,
    select: { id: true },
  });
  return rows.map(row => row.id);
}
