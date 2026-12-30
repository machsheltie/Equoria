/**
 * The horse boards as SQL that stays quick with hundreds of thousands of horses
 * (Equoria-yaagy.6). The rules of the boards are told in boardService.mjs.
 *
 * `horsePageSql` gives one page of a board with its total, `ownPlacesSql` the places of
 * given horses with the horse one place higher. A board is the horses at the figure their
 * own table or their results hold, with one correction: the few horses in shows that are
 * still paying are taken out at that figure and put in at the settled one ("gained").
 *
 * - Lifetime points and earnings of the whole game are counted from the index on the figure
 *   and never list every horse: reading that many horse rows is what takes the time.
 * - Every other board is counted from an index. Its places are counted too, not numbered one by
 *   one: putting every horse in order is what takes the time. The horses of a group of players
 *   are few, so those are read once and put in order, which is quicker.
 *
 * Postgres plans these without their values (inOneSnapshot in boardService.mjs). So what is
 * looked up for every horse of a board is looked up in a sorted list by halving (isGained,
 * placeOf), which several processes of Postgres can do at once, or as `(x IN (SELECT ...)) IS
 * TRUE`, which is always a hash table. As a join or as `= ANY(list)` it may go through the
 * whole list for every horse, which took seconds.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { gainsOfUnsettledShows, pageOfBoard } from './boardRecords.mjs';
import { winPercentageMinShows } from './leaderboardCompetitionQueries.mjs';

const { sql, empty, join, raw } = Prisma;

const firstPlaces = (only, discipline) => sql`
  SELECT r."horseId" AS "subjectId", COUNT(*)::int AS "value"
  FROM "competition_results" r
  WHERE r."placement" = 1${
    discipline === undefined ? empty : sql` AND r."discipline" = ${discipline}`
  }${only(sql`r."horseId"`)}
  GROUP BY r."horseId"`;

const monthTotals = (only, month, category, atLeast = 1) => sql`
  SELECT t."horseId" AS "subjectId", t."value"
  FROM "horse_monthly_totals" t
  WHERE t."month" = ${month} AND t."category" = ${category} AND t."value" >= ${atLeast}${only(
    sql`t."horseId"`,
  )}`;

// Of the horses of a group only; those of the whole game are counted by value (horsesByValue).
const groupFigures = only => sql`
  SELECT "id" AS "subjectId", "value" FROM "group" WHERE "value" > 0${only(sql`"id"`)}`;

const countOf = (horse, placement) => sql`(
  SELECT COUNT(*)::int FROM "competition_results" r
  WHERE r."placement" ${placement} AND r."horseId" = ${horse})`;

// Wins and shows of the horses with enough shows. A result with no placement is no show; there
// are few, so they are taken off the count of all results, which an index gives alone. Of a few
// horses (`few`) each is looked up in the index; of all, the index is read once.
const lifetimeRecords = (only, few) => {
  const entered = sql`
    SELECT r."horseId" AS "subjectId", COUNT(*)::int AS "entered"
    FROM "competition_results" r WHERE TRUE${only(sql`r."horseId"`)}
    GROUP BY r."horseId" HAVING COUNT(*) >= ${winPercentageMinShows}`;
  if (few) {
    return sql`
      SELECT e."subjectId", ${countOf(sql`e."subjectId"`, sql`= 1`)} AS "wins",
             e."entered" - ${countOf(sql`e."subjectId"`, sql`IS NULL`)} AS "shows"
      FROM (${entered}) e`;
  }
  return sql`
    SELECT e."subjectId", COALESCE(w."value", 0) AS "wins",
           e."entered" - COALESCE(n."unplaced", 0) AS "shows"
    FROM (${entered}) e
    LEFT JOIN (
      SELECT r."horseId" AS "subjectId", COUNT(*)::int AS "unplaced"
      FROM "competition_results" r WHERE r."placement" IS NULL
      GROUP BY r."horseId"
    ) n ON n."subjectId" = e."subjectId"
    LEFT JOIN (${firstPlaces(() => empty)}) w ON w."subjectId" = e."subjectId"`;
};

const monthRecords = (only, month) => sql`
  SELECT s."subjectId", COALESCE(w."value", 0) AS "wins", s."value" AS "shows"
  FROM (${monthTotals(only, month, 'shows', winPercentageMinShows)}) s
  LEFT JOIN (${monthTotals(() => empty, month, 'wins')}) w ON w."subjectId" = s."subjectId"`;

/** The settled shows of one horse, for a board that ranks wins. */
const showsOf = (horse, { period, month, discipline }) => {
  const entered =
    period === 'monthly'
      ? sql`SELECT t."value" FROM "horse_monthly_totals" t
          WHERE t."month" = ${month} AND t."category" = 'shows' AND t."horseId" = ${horse}`
      : sql`SELECT COUNT(*)::int FROM "competition_results" r
          WHERE r."horseId" = ${horse} AND r."placement" IS NOT NULL${
            discipline === undefined ? empty : sql` AND r."discipline" = ${discipline}`
          }`;
  return sql`(${entered}) - COALESCE((SELECT g."shows" FROM "gained" g WHERE g."subjectId" = ${horse}), 0)`;
};

/**
 * Each board: which gain of unsettled shows it takes off, and `figures(only, context, few)`,
 * what every horse has: `value`, or `wins` and `shows` on a `share` board. `only` narrows it to
 * some horses, and `few` says that it does. `column` is where the horse itself holds the
 * lifetime value.
 */
const horseBoards = {
  horsePoints: {
    gain: 'points',
    column: raw('"horseXp"'),
    figures: (only, { month }) => monthTotals(only, month, 'points'),
  },
  horseEarnings: {
    gain: 'earnings',
    column: raw('"totalEarnings"'),
    figures: (only, { month }) => monthTotals(only, month, 'earnings'),
  },
  horseWins: {
    gain: 'wins',
    figures: (only, { period, month }) =>
      period === 'monthly' ? monthTotals(only, month, 'wins') : firstPlaces(only),
    showsOf,
  },
  horseWinPercentage: {
    gain: 'wins',
    share: true,
    figures: (only, { period, month }, few) =>
      period === 'monthly' ? monthRecords(only, month) : lifetimeRecords(only, few),
  },
  discipline: {
    gain: 'wins',
    figures: (only, { period, month, discipline }) =>
      period === 'monthly'
        ? monthTotals(only, month, disciplineWinsCategory(discipline))
        : firstPlaces(only, discipline),
    showsOf,
  },
};

/**
 * "gained", and the same horses as a sorted list for isGained. It starts on the line of its WITH:
 * by `WITH "gained" AS` a running ranking is known in pg_stat_activity (leaderboardSales tests).
 */
const gainedHorses = gains => sql`"gained" AS MATERIALIZED (${gains}),
  "gainedList" AS (SELECT ARRAY(SELECT "subjectId" FROM "gained" ORDER BY 1) AS "ids")`;

const isGained = horse => sql`((SELECT "ids" FROM "gainedList")[
  width_bucket(${horse}, (SELECT "ids" FROM "gainedList"))] = ${horse}) IS TRUE`;

/**
 * A counted board in two parts with the same columns: subjectId, value, and on a `share` board
 * wins and shows. `horses(only, few)` has the horses no unsettled show changes, and "settled",
 * in `tables`, the few others. With a group, both hold only the horses those players own.
 */
function countedBoard({ share, column, figures }, context) {
  const { period, playerIds } = context;
  const held = column !== undefined && period === 'overall';
  const figuresOf = (only, few) => (held ? groupFigures(only) : figures(only, context, few));
  // ANY(ARRAY(...)), not IN (SELECT ...): so Postgres reads only these horses, by index.
  const inGroup = horse =>
    playerIds && !held ? sql` AND ${horse} = ANY(ARRAY(SELECT "id" FROM "group"))` : empty;
  const inGroupAndGained = horse => sql` AND ${horse} = ANY(ARRAY(
    SELECT "subjectId" FROM "gained"${
      playerIds ? sql` WHERE ("subjectId" IN (SELECT "id" FROM "group")) IS TRUE` : empty
    }))`;
  const group = playerIds
    ? sql`"group" AS MATERIALIZED (
        SELECT o."id"${held ? sql`, o.${column} AS "value"` : empty}
        FROM "horses" o WHERE o."userId" IN (${join(playerIds)})), `
    : empty;
  const listed = share
    ? sql`"subjectId", "wins"::float8 / "shows" AS "value", "wins", "shows"`
    : sql`"subjectId", "value"::float8 AS "value"`;
  const counts = share ? sql`"shows" >= ${winPercentageMinShows}` : sql`"value" > 0`;
  const settled = share
    ? sql`f."wins" - g."wins" AS "wins", f."shows" - g."shows" AS "shows"`
    : sql`f."value"::float8 - g."value" AS "value"`;
  return {
    horses: (only = () => empty, few = Boolean(playerIds)) => sql`
      SELECT ${listed} FROM (${figuresOf(horse => sql`${inGroup(horse)}${only(horse)}`, few)}) f
      WHERE ${counts} AND NOT (${isGained(sql`"subjectId"`)})`,
    tables: sql`${group}"settled" AS MATERIALIZED (
      SELECT ${listed} FROM (
        SELECT f."subjectId", ${settled}
        FROM (${figuresOf(inGroupAndGained, true)}) f JOIN "gained" g ON g."subjectId" = f."subjectId"
      ) s WHERE ${counts})`,
  };
}

/** "board": every horse of a counted board, kept. */
const keptBoard = ({ horses }) => sql`"board" AS (${horses()} UNION ALL SELECT * FROM "settled")`;

/**
 * "tally" and "page" of a counted board. The horses of a month are read twice, once to count
 * them, once for the first `skip` and `take`: each is done by several processes, and neither
 * keeps every horse. A lifetime board takes longer to count, and a group has few horses, so
 * those are counted once and kept.
 */
const countedPage = (counted, { period, playerIds }, { take, skip }) => {
  if (period === 'overall' || playerIds) {
    return sql`${keptBoard(counted)}, ${pageOfBoard({ take, skip })}`;
  }
  const { horses } = counted;
  return sql`
  "tally" AS (
    SELECT ((SELECT COUNT(*) FROM (${horses()}) b) + (SELECT COUNT(*) FROM "settled"))::int AS "total"),
  "page" AS (
    SELECT * FROM (
      (SELECT * FROM (${horses()}) b ORDER BY "value" DESC, "subjectId"
       LIMIT ${take}::int + ${skip}::int)
      UNION ALL SELECT * FROM "settled"
    ) b
    ORDER BY "value" DESC, "subjectId" LIMIT ${take}::int OFFSET ${skip}::int)`;
};

/** "changed": the horses whose lifetime figure holds gains of unsettled shows, before and after. */
const changedHorses = column => sql`"changed" AS (
  SELECT h."id" AS "subjectId", h.${column}::float8 AS "stored",
         h.${column}::float8 - g."value" AS "value"
  FROM "gained" g JOIN "horses" h ON h."id" = g."subjectId" WHERE h.${column} > 0)`;

/** How many horses (`horses`) have each `value` at last: a changed one leaves its stored value. */
const horsesByValue = column => sql`
  SELECT h.${column}::float8 AS "value", 1 AS "horses" FROM "horses" h WHERE h.${column} > 0
  UNION ALL SELECT "stored", -1 FROM "changed"
  UNION ALL SELECT "value", 1 FROM "changed" WHERE "value" > 0`;

/**
 * "tally" and "page" of a lifetime figure. "top" is the stored value `skip` horses down. Taking
 * gains off never raises a horse, so no more than `skip` horses end above it, and the page is
 * found among those at or below it.
 */
const lifetimePage = (column, { take, skip }) => sql`
  "top" AS (SELECT (
    SELECT h.${column} FROM "horses" h WHERE h.${column} > 0
    ORDER BY h.${column} DESC LIMIT 1 OFFSET ${skip}::int) AS "value"),
  "tally" AS (
    SELECT COALESCE(SUM("horses"), 0)::int AS "total",
           COALESCE(SUM("horses") FILTER (WHERE "value" > (SELECT "value" FROM "top")), 0)::int AS "above"
    FROM (${horsesByValue(column)}) v),
  "page" AS (
    SELECT * FROM (
      (SELECT h."id" AS "subjectId", h.${column}::float8 AS "value" FROM "horses" h
       WHERE h.${column} > 0 AND h.${column} <= (SELECT "value" FROM "top")
         AND NOT (${isGained(sql`h."id"`)})
       ORDER BY h.${column} DESC, h."id"
       LIMIT ${take}::int + ${skip}::int - (SELECT "above" FROM "tally"))
      UNION ALL
      SELECT "subjectId", "value" FROM "changed"
      WHERE "value" > 0 AND "value" <= (SELECT "value" FROM "top")
    ) b
    ORDER BY "value" DESC, "subjectId"
    LIMIT ${take}::int OFFSET ${skip}::int - (SELECT "above" FROM "tally"))`;

/**
 * "own" of a lifetime figure. "marks" are the values the given horses have. One read of the
 * index counts the horses at or above each; the horses level with one are read to put them in
 * order; the next higher horse is looked up for the first of a level.
 */
const lifetimePlaces = (column, horseIds) => sql`
  "mine" AS (
    SELECT h."id" AS "subjectId", COALESCE(c."value", h.${column}::float8) AS "value"
    FROM "horses" h LEFT JOIN "changed" c ON c."subjectId" = h."id"
    WHERE h."id" = ANY(${horseIds}::int[]) AND h.${column} > 0),
  "marks" AS (
    SELECT ARRAY(SELECT DISTINCT "value" FROM "mine" WHERE "value" > 0 ORDER BY 1) AS "values"),
  "atOrAbove" AS (
    SELECT ARRAY(
      SELECT (SUM(SUM("horses")) OVER (ORDER BY "mark" DESC))::int
      FROM (SELECT width_bucket("value", (SELECT "values" FROM "marks")) AS "mark", "horses"
            FROM (${horsesByValue(column)}) v) m
      WHERE "mark" > 0 GROUP BY "mark" ORDER BY "mark") AS "horses"),
  "level" AS (
    SELECT "subjectId", "value", COUNT(*) OVER (PARTITION BY "value") AS "horses",
           ROW_NUMBER() OVER "byId" AS "place", LAG("subjectId") OVER "byId" AS "aheadId"
    FROM (
      SELECT h."id" AS "subjectId", h.${column}::float8 AS "value" FROM "horses" h
      WHERE h.${column} = ANY(ARRAY(
          SELECT v::int FROM "marks", unnest("values") v WHERE v = floor(v)))
        AND NOT (${isGained(sql`h."id"`)})
      UNION ALL
      SELECT "subjectId", "value" FROM "changed" WHERE "value" IN (SELECT "value" FROM "mine")
    ) l
    WINDOW "byId" AS (PARTITION BY "value" ORDER BY "subjectId")),
  "own" AS (
    SELECT l."subjectId", l."value",
           ((SELECT "horses" FROM "atOrAbove")[width_bucket(l."value", (SELECT "values" FROM "marks"))]
             - l."horses" + l."place")::int AS "rank",
           COALESCE(l."aheadId", a."subjectId") AS "aheadId",
           CASE WHEN l."aheadId" IS NULL THEN a."value" ELSE l."value" END AS "aheadValue"
    FROM "level" l
    LEFT JOIN LATERAL (
      SELECT * FROM (
        (SELECT h."id" AS "subjectId", h.${column}::float8 AS "value" FROM "horses" h
         WHERE l."aheadId" IS NULL AND h.${column} > floor(l."value")::int
           AND NOT (${isGained(sql`h."id"`)})
         ORDER BY h.${column}, h."id" DESC LIMIT 1)
        UNION ALL
        (SELECT "subjectId", "value" FROM "changed" c
         WHERE l."aheadId" IS NULL AND c."value" > l."value"
         ORDER BY "value", "subjectId" DESC LIMIT 1)
      ) n ORDER BY "value", "subjectId" DESC LIMIT 1
    ) a ON TRUE
    WHERE (l."subjectId" IN (SELECT "subjectId" FROM "mine" WHERE "value" > 0)) IS TRUE)`;

// How many of the given horses' values ("marks") the value of a horse reaches.
const markOf = sql`width_bucket("value", (SELECT "values" FROM "marks"))`;

// Where a horse stands among the given ones, as one number: its mark, then its id.
const placeOf = sql`${markOf}::bigint * 4294967296 + "subjectId"`;

const isGiven = (horse, horseIds) => sql`(${horse} IN (SELECT unnest(${horseIds}::int[]))) IS TRUE`;

/** "own" of a group's board: every horse numbered in order, the given ones kept. */
const sortedPlaces = (counted, share, horseIds) => sql`
  ${keptBoard(counted)},
  "ranked" AS (
    SELECT b.*, (ROW_NUMBER() OVER "inOrder")::int AS "rank",
           LAG("subjectId") OVER "inOrder" AS "aheadId",
           LAG("value") OVER "inOrder" AS "aheadValue"${
             share
               ? sql`, LAG("wins") OVER "inOrder" AS "aheadWins", LAG("shows") OVER "inOrder" AS "aheadShows"`
               : empty
           }
    FROM "board" b
    WINDOW "inOrder" AS (ORDER BY "value" DESC, "subjectId" ASC)),
  "own" AS (SELECT * FROM "ranked" WHERE ${isGiven(sql`"subjectId"`, horseIds)})`;

/**
 * "own" of a counted board of the whole game. Every horse falls in a part: the horses of one
 * value, cut again where a given horse stands, so each given horse is the first of its part. A
 * value no given horse has is never cut: with many given horses level, cutting it at each of
 * them left a part for nearly every horse of the game. A part tells how many horses it has and
 * its first and last one; adding up the parts gives the places, and the horse ahead is the last
 * of the part before. On a `share` board a horse is told with its wins and shows.
 */
const countedPlaces = ({ horses }, share, horseIds) => {
  const told = share ? sql`ARRAY["subjectId", "wins", "shows"]` : sql`ARRAY["subjectId"]`;
  const part = sql`CASE WHEN "value" = (SELECT "values" FROM "marks")[${markOf}]
    THEN width_bucket(${placeOf}, (SELECT "places" FROM "starts")) ELSE 0 END`;
  return sql`
  "given" AS MATERIALIZED (
    SELECT "subjectId", "value" FROM (
      ${horses(horse => sql` AND ${horse} = ANY(${horseIds}::int[])`, true)}
      UNION ALL SELECT * FROM "settled"
    ) b WHERE ${isGiven(sql`"subjectId"`, horseIds)}),
  "marks" AS (SELECT ARRAY(SELECT DISTINCT "value" FROM "given" ORDER BY 1) AS "values"),
  "starts" AS (SELECT ARRAY(SELECT ${placeOf} FROM "given" ORDER BY 1) AS "places"),
  "parts" AS (
    SELECT "value", "part", SUM("horses") AS "horses", MIN("first") AS "first", MAX("last") AS "last"
    FROM (
      SELECT "value", ${part} AS "part", COUNT(*) AS "horses", MIN(${told}) AS "first", MAX(${told}) AS "last"
      FROM (${horses()}) b GROUP BY 1, 2
      UNION ALL
      SELECT "value", ${part}, 1, ${told}, ${told} FROM "settled"
    ) p GROUP BY "value", "part"),
  "ranked" AS (
    SELECT "first", "value", (SUM("horses") OVER "inOrder" - "horses" + 1)::int AS "rank",
           LAG("last") OVER "inOrder" AS "ahead", LAG("value") OVER "inOrder" AS "aheadValue"
    FROM "parts" WINDOW "inOrder" AS (ORDER BY "value" DESC, "part")),
  "own" AS (
    SELECT "first"[1] AS "subjectId", "value", "rank", "ahead"[1] AS "aheadId", "aheadValue"${
      share
        ? sql`, "first"[2] AS "wins", "first"[3] AS "shows",
             "ahead"[2] AS "aheadWins", "ahead"[3] AS "aheadShows"`
        : empty
    }
    FROM "ranked" WHERE ${isGiven(sql`"first"[1]`, horseIds)})`;
};

/**
 * `wins` and `shows` of the row of `from`; a share board has them already. The monthly
 * discipline board has never told them.
 */
const recordOf = ({ share, showsOf: shows }, from, context) => {
  if (share) {
    return empty;
  }
  const told = shows && !(context.discipline && context.period === 'monthly');
  return told
    ? sql`, ${from}."value"::int AS "wins", ${shows(sql`${from}."subjectId"`, context)} AS "shows"`
    : sql`, 0 AS "wins", 0 AS "shows"`;
};

const gainedOf = ({ gain }, { period, month, discipline }) =>
  gainsOfUnsettledShows('horse', gain, {
    month: period === 'monthly' ? month : undefined,
    discipline,
  });

/** Only the discipline board counts one discipline, whatever a request names. */
const contextOf = (name, context) =>
  name === 'discipline' ? context : { ...context, discipline: undefined };

/** Whether the board is a lifetime figure of the whole game, read from the figure's index. */
const readsFigureIndex = ({ column }, { period, playerIds }) =>
  column !== undefined && period === 'overall' && !playerIds;

/**
 * One page of a horse board: a row per horse in order, each with the board's `total`; one row
 * with no subjectId when the page is empty.
 *
 * @param {string} name
 * @param {{ period: string, month: string, discipline?: string, playerIds?: string[] }} asked
 * @param {{ take: number, skip: number }} window
 */
export function horsePageSql(name, asked, window) {
  const board = horseBoards[name];
  const context = contextOf(name, asked);
  const counted = countedBoard(board, context);
  const page = readsFigureIndex(board, context)
    ? sql`${changedHorses(board.column)}, ${lifetimePage(board.column, window)}`
    : sql`${counted.tables}, ${countedPage(counted, context, window)}`;
  return sql`
    WITH ${gainedHorses(gainedOf(board, context))}, ${page}
    SELECT t."total", p.*${recordOf(board, sql`p`, context)}
    FROM "tally" t LEFT JOIN "page" p ON TRUE
    ORDER BY p."value" DESC, p."subjectId"`;
}

/**
 * The places of `horseIds` on a horse board, best first: subjectId, value, wins, shows, rank,
 * horseName, and aheadId, aheadName and aheadValue of the horse one place higher (on a win %
 * board also aheadWins and aheadShows).
 */
export function ownPlacesSql(name, asked, horseIds) {
  const board = horseBoards[name];
  const context = contextOf(name, asked);
  const counted = countedBoard(board, context);
  const placesOf = context.playerIds ? sortedPlaces : countedPlaces;
  const places = readsFigureIndex(board, context)
    ? sql`${changedHorses(board.column)}, ${lifetimePlaces(board.column, horseIds)}`
    : sql`${counted.tables}, ${placesOf(counted, board.share, horseIds)}`;
  // Names one by one: a join could read every horse when Postgres expects many rows.
  return sql`
    WITH ${gainedHorses(gainedOf(board, context))}, ${places}
    SELECT o.*${recordOf(board, sql`o`, context)},
           (SELECT h."name" FROM "horses" h WHERE h."id" = o."subjectId") AS "horseName",
           (SELECT h."name" FROM "horses" h WHERE h."id" = o."aheadId") AS "aheadName"
    FROM "own" o ORDER BY o."rank"`;
}
