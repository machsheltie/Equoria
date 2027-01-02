/**
 * Gives horses the Prestige ranks they reach (Equoria-jyf8c.5), once each and for good. Which
 * rank a career has earned is decided by rules/horsePrestigeRankRules.mjs alone.
 *
 * - judgeHorsePrestigeRanksTx runs inside the settlement, right after a result and its title are
 *   written, so a result and the ranks it completes are stored together or not at all.
 * - catchUpHorsePrestigeRanks does the same for horses that were missed: the nightly job. It
 *   looks at every horse every time, so a missed night needs no care. Never add a date filter.
 * - shownPrestigeRanks reads the ranks players see (Equoria-jyf8c.6).
 * - loadPrestigeRanks reads every rank held, for the rules of show entry (Equoria-3siaj.3).
 *
 * The first two hold the horse's row while they judge it, so two shows of one horse, or a show
 * and the catch-up, are judged one after the other. Ranks are only ever inserted: never updated, never
 * deleted, whatever happens to the horse's points, age or owner. A record that cannot be judged
 * throws: hiding it would hide a rank that is owed.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import {
  overallPrestigeScope,
  prestigeRankAtLeast,
  prestigeRanks,
  prestigeScopeOf,
} from '../../../constants/prestigeRanks.mjs';
import logger from '../../../utils/logger.mjs';
import {
  isPrestigeCredential,
  prestigeRankPointsFor,
  prestigeRankRulesVersion,
  replayPrestigeRanks,
} from '../rules/horsePrestigeRankRules.mjs';

/** How many horses the catch-up reads at once. */
const catchUpPageSize = 500;

const rankKey = (scopeKey, rank) => `${scopeKey} ${rank}`;

/**
 * What decides whether these horses can have a rank due, in two short reads: their results and
 * titles added up in small groups, and the ranks they hold.
 *
 * @returns {Promise<Map<number, { groups: Array<object>, held: Set<string> }>>} by horse id
 */
async function readStandings(db, horseIds) {
  const standings = new Map(horseIds.map(id => [id, { groups: [], held: new Set() }]));
  // A title has no placing of its own, so it comes without a class and is never a credential.
  const groups = await db.$queryRaw`
    SELECT "horseId", "showType", "discipline", "eventClass",
           SUM("prestigeAwarded")::int AS "points",
           MIN("placement") FILTER (WHERE "prestigeValid") AS "bestPlacement"
    FROM (
      SELECT "horseId", "showType", "discipline", "eventClass", "prestigeAwarded", "placement",
             "prestigeValid"
      FROM "horse_prestige_events" WHERE "horseId" = ANY(${horseIds}::int[])
      UNION ALL
      SELECT "horseId", "showType", "discipline", NULL, "prestigeAwarded", NULL, false
      FROM "horse_prestige_awards" WHERE "horseId" = ANY(${horseIds}::int[])
    ) results
    GROUP BY "horseId", "showType", "discipline", "eventClass"`;
  const ranks = await db.$queryRaw`
    SELECT "horseId", "scopeKey", "rank"
    FROM "horse_prestige_ranks" WHERE "horseId" = ANY(${horseIds}::int[])`;
  for (const group of groups) {
    standings.get(group.horseId).groups.push(group);
  }
  for (const { horseId, scopeKey, rank } of ranks) {
    standings.get(horseId).held.add(rankKey(scopeKey, rank));
  }
  return standings;
}

/**
 * One horse's points in each kind of competition and overall, with whether it has a credential
 * there, and the ranks it does not hold yet, lowest first.
 *
 * @returns {Map<string, { points: number, hasCredential: boolean, missing: string[],
 *   needed: Record<string, number> }>} by scope key
 */
function scopesOf({ groups, held }) {
  const scopes = new Map();
  for (const group of groups) {
    const hasCredential =
      group.eventClass !== null &&
      group.bestPlacement !== null &&
      isPrestigeCredential({
        eventClass: group.eventClass,
        placement: group.bestPlacement,
        prestigeValid: true,
      });
    for (const { scopeKey, showType } of [prestigeScopeOf(group), overallPrestigeScope]) {
      const scope = scopes.get(scopeKey) ?? {
        points: 0,
        hasCredential: false,
        missing: prestigeRanks.filter(rank => !held.has(rankKey(scopeKey, rank))),
        needed: prestigeRankPointsFor(showType),
      };
      scope.points += group.points;
      scope.hasCredential ||= hasCredential;
      scopes.set(scopeKey, scope);
    }
  }
  return scopes;
}

/** The lowest rank the horse does not hold, when it has the points for it; otherwise null. */
function nextRankInReach({ points, missing, needed }) {
  const [next = null] = missing;
  return next !== null && points >= needed[next] ? next : null;
}

/**
 * Whether this new result can have completed a rank in one of its two scopes. Without a
 * credential or enough new points a higher rank is where it was, so most results stop here.
 */
function canCompleteRank(row, scope) {
  const next = nextRankInReach(scope);
  if (next === null) {
    return false;
  }
  const pointsBefore = scope.points - row.points;
  return (
    next === 'recognized' ||
    isPrestigeCredential(row) ||
    scope.missing.some(
      rank => scope.points >= scope.needed[rank] && pointsBefore < scope.needed[rank],
    )
  );
}

/** Whether the catch-up has to judge a horse: it may have a rank due in some scope. */
function mayHaveRankDue(standing) {
  return [...scopesOf(standing).values()].some(scope => {
    const next = nextRankInReach(scope);
    return next !== null && (next === 'recognized' || scope.hasCredential);
  });
}

/**
 * Judge the horse's whole career and store every rank it has earned and does not hold. The
 * caller holds the horse's row. Reads ALL its results: the rules cannot tell when some are left
 * out.
 *
 * @returns {Promise<Array<{ id: number, horseId: number, scopeKey: string, rank: string,
 *   prestigeEventId: number }>>} the ranks written now
 */
async function awardMissingRanksTx(tx, horseId) {
  // In the order they were written: the shows of one night can share a time.
  const rows = await tx.$queryRaw`
    SELECT e."id", e."showType", e."discipline", e."eventClass", e."prestigeOccurrenceKey",
           e."placement", e."prestigeValid", e."settledAt",
           (e."prestigeAwarded" + COALESCE(a."points", 0))::int AS "points"
    FROM "horse_prestige_events" e
    LEFT JOIN (
      SELECT "prestigeEventId", SUM("prestigeAwarded") AS "points"
      FROM "horse_prestige_awards" WHERE "horseId" = ${horseId}
      GROUP BY "prestigeEventId"
    ) a ON a."prestigeEventId" = e."id"
    WHERE e."horseId" = ${horseId}
    ORDER BY e."id"`;
  const held = await tx.$queryRaw`
    SELECT "scopeKey", "rank", "prestigeEventId", "reachedAt"
    FROM "horse_prestige_ranks" WHERE "horseId" = ${horseId}`;

  const written = [];
  for (const found of replayPrestigeRanks(rows, { held })) {
    // The horse and the date are the ledger row's own. Only a rank the horse already holds is
    // ignored; any other clash is a fault and must fail the settlement.
    const inserted = await tx.$queryRaw`
      INSERT INTO "horse_prestige_ranks" (
        "horseId", "scopeKey", "showType", "discipline", "rank", "prestigeEventId",
        "prestigeTotal", "evidence", "legendaryPath", "rulesVersion", "reachedAt")
      SELECT e."horseId", ${found.scopeKey}::text, ${found.showType}::text,
             ${found.discipline}::text, ${found.rank}::text, e."id",
             ${found.prestigeTotal}::integer, ${JSON.stringify(found.evidence)}::jsonb,
             ${found.legendaryPath}::text, ${prestigeRankRulesVersion}::text, e."settledAt"
      FROM "horse_prestige_events" e
      WHERE e."id" = ${found.prestigeEventId} AND e."horseId" = ${horseId}
      ON CONFLICT ("horseId", "scopeKey", "rank") DO NOTHING
      RETURNING "id", "horseId", "scopeKey", "rank", "prestigeEventId"`;
    written.push(...inserted);
  }
  return written;
}

/**
 * Give the horse of one new ledger row every rank that result completes. The caller holds the
 * horse's row and has written the row's title, if it earned one: title points count.
 *
 * @param {object} tx - Prisma transaction client
 * @param {{ prestigeEventId: number }} input - the horse is the ledger row's, never passed
 * @returns {Promise<Array<{ id: number, horseId: number, scopeKey: string, rank: string,
 *   prestigeEventId: number }>>} the ranks written, mostly none
 */
export async function judgeHorsePrestigeRanksTx(tx, { prestigeEventId }) {
  const [row] = await tx.$queryRaw`
    SELECT e."horseId", e."showType", e."discipline", e."eventClass", e."placement",
           e."prestigeValid",
           (e."prestigeAwarded" + COALESCE((
             SELECT SUM(a."prestigeAwarded") FROM "horse_prestige_awards" a
             WHERE a."prestigeEventId" = e."id"), 0))::int AS "points"
    FROM "horse_prestige_events" e WHERE e."id" = ${prestigeEventId}`;
  if (!row) {
    throw new Error(`There is no Prestige ledger row ${prestigeEventId} to judge`);
  }
  const standings = await readStandings(tx, [row.horseId]);
  const scopes = scopesOf(standings.get(row.horseId));
  const due = [prestigeScopeOf(row), overallPrestigeScope].some(({ scopeKey }) =>
    canCompleteRank(row, scopes.get(scopeKey)),
  );
  // One scope due judges them all: a third kind of competition can complete an overall Legendary.
  return due ? awardMissingRanksTx(tx, row.horseId) : [];
}

/** The next horses with results, by ascending id, after `afterId`. */
async function nextHorseIds(horseIds, afterId, pageSize) {
  const rows = await prisma.$queryRaw`
    SELECT DISTINCT "horseId" FROM "horse_prestige_events"
    WHERE "horseId" > ${afterId}
      ${horseIds ? Prisma.sql`AND "horseId" = ANY(${horseIds}::int[])` : Prisma.empty}
    ORDER BY "horseId" LIMIT ${pageSize}`;
  return rows.map(({ horseId }) => horseId);
}

/** Judge one horse in a transaction of its own, by what is there once its row is held. */
function catchUpOneHorse(horseId) {
  return prisma.$transaction(
    async tx => {
      const [horse] = await tx.$queryRaw`
        SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR NO KEY UPDATE`;
      return horse ? awardMissingRanksTx(tx, horseId) : [];
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}

/**
 * Give every horse the ranks it had already earned and was not given. Repeat-safe: a run that
 * stopped halfway loses nothing, and the next one finds the rest.
 *
 * One horse at a time, never two at once: the live game has three database connections and the
 * job's lock holds one of them. A horse that cannot be judged is logged and reported in `failed`,
 * and the others go on; the scheduled job then ends as a failed run
 * (services/jobs/prestigeRankCatchUpJob.mjs).
 *
 * @param {{ horseIds?: number[], pageSize?: number }} [options] only these horses. An empty list
 *   is nobody; only leaving `horseIds` out means every horse in the game.
 * @returns {Promise<{ horsesScanned: number, horsesUpdated: number, ranksReached: number,
 *   failed: Array<{ horseId: number, message: string }> }>}
 */
export async function catchUpHorsePrestigeRanks(options = {}) {
  const { horseIds, pageSize = catchUpPageSize } = options;
  if (Object.hasOwn(options, 'horseIds') && !Array.isArray(horseIds)) {
    throw new TypeError('horseIds must be a list of horse ids; leave it out for every horse');
  }
  const report = { horsesScanned: 0, horsesUpdated: 0, ranksReached: 0, failed: [] };
  let page = await nextHorseIds(horseIds, 0, pageSize);
  while (page.length > 0) {
    const standings = await readStandings(prisma, page);
    for (const horseId of page) {
      report.horsesScanned += 1;
      try {
        const written = mayHaveRankDue(standings.get(horseId))
          ? await catchUpOneHorse(horseId)
          : [];
        report.ranksReached += written.length;
        report.horsesUpdated += written.length > 0 ? 1 : 0;
      } catch (error) {
        logger.error(`[prestigeRanks] Horse ${horseId} could not be judged: ${error.message}`);
        report.failed.push({ horseId, message: error.message });
      }
    }
    page = await nextHorseIds(horseIds, page.at(-1), pageSize);
  }
  return report;
}

/**
 * The ranks players see: for each horse the highest one of every scope, always in the same
 * order. A horse without any is not in the map.
 *
 * A show still paying its placings is not public yet. A rank completed by its result, or by any
 * later one, counted its points, so it is held back until the last placing is paid; the rank
 * reached before it is shown instead. Only the horse's own owner, already paid and told, sees it
 * at once. A rank that has lost its ledger row, deleted with its show, is sent to everyone: what
 * it counted is no longer checked, even if some of those points came from a show still paying.
 *
 * Send it as it is: the points, results and date behind a rank are not for players.
 *
 * @param {object} db - Prisma client or transaction
 * @param {number[]} horseIds
 * @param {{ includeUnsettled?: boolean }} [options] true only for the horses' own owner
 * @returns {Promise<Map<number, Array<{ showType: string|null, discipline: string|null,
 *   rank: string }>>>} by horse id; both null for the overall rank
 */
export async function shownPrestigeRanks(db, horseIds, { includeUnsettled = false } = {}) {
  const held = await db.horsePrestigeRank.findMany({
    where: { horseId: { in: horseIds } },
    select: {
      horseId: true,
      scopeKey: true,
      showType: true,
      discipline: true,
      rank: true,
      prestigeEventId: true,
    },
    orderBy: { scopeKey: 'asc' },
  });
  if (held.length === 0) {
    return new Map();
  }
  const firstUnsettled = includeUnsettled ? new Map() : await firstUnsettledResults(db, horseIds);
  const highest = new Map();
  for (const row of held) {
    const unsettledFrom = firstUnsettled.get(row.horseId) ?? Infinity;
    if (row.prestigeEventId !== null && row.prestigeEventId >= unsettledFrom) {
      continue;
    }
    const scopes = highest.get(row.horseId) ?? new Map();
    const best = scopes.get(row.scopeKey);
    if (!best || prestigeRankAtLeast(row.rank, best.rank)) {
      const { showType, discipline, rank } = row;
      scopes.set(row.scopeKey, { showType, discipline, rank });
    }
    highest.set(row.horseId, scopes);
  }
  return new Map([...highest].map(([horseId, scopes]) => [horseId, [...scopes.values()]]));
}

/** Each horse's first ledger row at a show still paying; ledger ids follow the order written. */
async function firstUnsettledResults(db, horseIds) {
  const rows = await db.horsePrestigeEvent.findMany({
    where: { horseId: { in: horseIds }, show: { stagedOrdering: { not: Prisma.DbNull } } },
    select: { id: true, horseId: true },
    orderBy: { id: 'desc' },
  });
  return new Map(rows.map(({ id, horseId }) => [horseId, id])); // the lowest id is set last
}

/**
 * The Prestige ranks of these horses, read once for any number of shows. Works with the
 * prisma client or a tx client.
 *
 * @param {object} db
 * @param {number[]} horseIds
 * @returns {Promise<(horseId: number, scopeKey: string|null) => string[]>} the ranks one horse
 *   holds in one kind of competition (constants/prestigeRanks prestigeScopeOf)
 */
export async function loadPrestigeRanks(db, horseIds) {
  const rows =
    horseIds.length > 0
      ? await db.horsePrestigeRank.findMany({
          where: { horseId: { in: horseIds } },
          select: { horseId: true, scopeKey: true, rank: true },
        })
      : [];
  const held = new Map();
  for (const { horseId, scopeKey, rank } of rows) {
    const key = `${horseId}:${scopeKey}`;
    held.set(key, [...(held.get(key) ?? []), rank]);
  }
  return (horseId, scopeKey) => held.get(`${horseId}:${scopeKey}`) ?? [];
}
