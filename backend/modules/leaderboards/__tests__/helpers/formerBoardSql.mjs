/**
 * The leaderboards as they were counted before Equoria-yaagy.6: slow with many horses, but plain
 * to read. Only the test that holds the present queries against these answers uses them.
 *
 * `formerRecords(name, context)` is a whole board without order; `formerPageSql` and
 * `formerPlacesSql` rank it.
 */

import { Prisma } from '../../../../../packages/database/prismaClient.mjs';
import { disciplineWinsCategory } from '../../../../utils/monthlyTotals.mjs';
import { boards, gainsOfUnsettledShows } from '../../services/boardRecords.mjs';

const { sql, empty, join } = Prisma;
const noRecord = sql`0 AS "wins", 0 AS "shows"`;

const playerRecords = sql`
  SELECT COALESCE(r."entrantUserId", h."userId") AS "subjectId",
         (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
         COUNT(*)::int AS "shows"
  FROM "competition_results" r
  JOIN "horses" h ON h."id" = r."horseId"
  WHERE r."placement" IS NOT NULL AND COALESCE(r."entrantUserId", h."userId") IS NOT NULL
  GROUP BY COALESCE(r."entrantUserId", h."userId")`;

const horseRecords = discipline => sql`
  SELECT r."horseId" AS "subjectId",
         (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
         COUNT(*)::int AS "shows"
  FROM "competition_results" r
  WHERE r."placement" IS NOT NULL${discipline === undefined ? empty : sql` AND r."discipline" = ${discipline}`}
  GROUP BY r."horseId"`;

const horseMonth = month => sql`
  SELECT s."horseId" AS "subjectId", COALESCE(w."value", 0)::int AS "wins", s."value"::int AS "shows"
  FROM "horse_monthly_totals" s
  LEFT JOIN "horse_monthly_totals" w
    ON w."month" = s."month" AND w."category" = 'wins' AND w."horseId" = s."horseId"
  WHERE s."month" = ${month} AND s."category" = 'shows'`;

const horseCounter = (month, category) => sql`
  SELECT "horseId" AS "subjectId", "value"::float8 AS "value", ${noRecord}
  FROM "horse_monthly_totals"
  WHERE "month" = ${month} AND "category" = ${category} AND "value" > 0`;

const settledValues = (stored, gained) => sql`
  SELECT "subjectId", "value", ${noRecord}
  FROM (
    SELECT b."subjectId", b."value" - COALESCE(g."value", 0) AS "value"
    FROM (${stored}) AS b LEFT JOIN (${gained}) AS g ON g."subjectId" = b."subjectId"
  ) AS "settled"
  WHERE "value" > 0`;

const settledRecords = (records, gained) => sql`
  SELECT b."subjectId", b."wins" - COALESCE(g."wins", 0) AS "wins",
         b."shows" - COALESCE(g."shows", 0) AS "shows"
  FROM (${records}) AS b LEFT JOIN (${gained}) AS g ON g."subjectId" = b."subjectId"`;

const winsOf = records => sql`
  SELECT "subjectId", "wins" AS "value", "wins", "shows" FROM (${records}) AS "record" WHERE "wins" >= 1`;

const shareOf = records => sql`
  SELECT "subjectId", "wins"::float8 / "shows" AS "value", "wins", "shows"
  FROM (${records}) AS "record" WHERE "shows" >= 100`;

const clubWinsOf = records => sql`
  SELECT m."clubId" AS "subjectId", SUM(w."wins")::int AS "value",
         SUM(w."wins")::int AS "wins", SUM(w."shows")::int AS "shows"
  FROM (${winsOf(records)}) AS w JOIN "ClubMembership" m ON m."userId" = w."subjectId"
  GROUP BY m."clubId"`;

const playerEarnings = sql`
  WITH "enteredByOthers" AS (
    SELECT r."horseId", r."entrantUserId" AS "subjectId", SUM(r."prizeWon")::float8 AS "amount",
           COALESCE(SUM(r."prizeWon") FILTER (
             WHERE r."createdAt" >= '2026-10-23 09:11:30'::timestamp
           ), 0)::float8 AS "inStoredFigure"
    FROM "competition_results" r
    JOIN "horses" h ON h."id" = r."horseId"
    WHERE r."prizeWon" > 0
      AND r."entrantUserId" IS NOT NULL
      AND r."entrantUserId" IS DISTINCT FROM h."userId"
    GROUP BY r."horseId", r."entrantUserId"
  )
  SELECT "subjectId", SUM("amount")::float8 AS "value", ${noRecord}
  FROM (
    SELECT "subjectId", "amount" FROM "enteredByOthers"
    UNION ALL
    SELECT h."userId",
           CASE WHEN o."inStoredFigure" IS NULL THEN h."totalEarnings"::float8
                ELSE GREATEST(h."totalEarnings"::float8 - o."inStoredFigure", 0) END
    FROM "horses" h
    LEFT JOIN (
      SELECT "horseId", SUM("inStoredFigure") AS "inStoredFigure" FROM "enteredByOthers" GROUP BY "horseId"
    ) o ON o."horseId" = h."id"
    WHERE h."userId" IS NOT NULL
  ) AS "earned"
  GROUP BY "subjectId"
  HAVING SUM("amount") > 0`;

const lifetimeWins = kind =>
  settledRecords(
    kind === 'player' ? playerRecords : horseRecords(),
    gainsOfUnsettledShows(kind, 'wins'),
  );

const lifetime = {
  horsePoints: () =>
    settledValues(
      sql`SELECT "id" AS "subjectId", "horseXp"::float8 AS "value" FROM "horses" WHERE "horseXp" > 0`,
      gainsOfUnsettledShows('horse', 'points'),
    ),
  horseEarnings: () =>
    settledValues(
      sql`SELECT "id" AS "subjectId", "totalEarnings"::float8 AS "value" FROM "horses" WHERE "totalEarnings" > 0`,
      gainsOfUnsettledShows('horse', 'earnings'),
    ),
  horseWins: () => winsOf(lifetimeWins('horse')),
  horseWinPercentage: () => shareOf(lifetimeWins('horse')),
  discipline: discipline =>
    winsOf(
      settledRecords(
        horseRecords(discipline),
        gainsOfUnsettledShows('horse', 'wins', { discipline }),
      ),
    ),
  playerEarnings: () => settledValues(playerEarnings, gainsOfUnsettledShows('player', 'earnings')),
  playerWins: () => winsOf(lifetimeWins('player')),
  playerWinPercentage: () => shareOf(lifetimeWins('player')),
  clubWins: () => clubWinsOf(lifetimeWins('player')),
};

const monthly = {
  horsePoints: month =>
    settledValues(
      horseCounter(month, 'points'),
      gainsOfUnsettledShows('horse', 'points', { month }),
    ),
  horseEarnings: month =>
    settledValues(
      horseCounter(month, 'earnings'),
      gainsOfUnsettledShows('horse', 'earnings', { month }),
    ),
  horseWins: month =>
    winsOf(settledRecords(horseMonth(month), gainsOfUnsettledShows('horse', 'wins', { month }))),
  horseWinPercentage: month =>
    shareOf(settledRecords(horseMonth(month), gainsOfUnsettledShows('horse', 'wins', { month }))),
  discipline: (month, discipline) =>
    settledValues(
      horseCounter(month, disciplineWinsCategory(discipline)),
      gainsOfUnsettledShows('horse', 'wins', { month, discipline }),
    ),
};

/** The whole board. A board whose counting did not change comes from the present code. */
const formerRecords = (name, { period, month, discipline, playerIds }) => {
  const former =
    period === 'monthly' ? monthly[name]?.(month, discipline) : lifetime[name]?.(discipline);
  const whole = former ?? boards[name].records(period, { month });
  if (!playerIds) {
    return whole;
  }
  return boards[name].kind === 'horse'
    ? sql`SELECT * FROM (${whole}) AS "whole" WHERE "subjectId" = ANY(ARRAY(
        SELECT h."id" FROM "horses" h WHERE h."userId" IN (${join(playerIds)})))`
    : sql`SELECT * FROM (${whole}) AS "whole" WHERE "subjectId" IN (${join(playerIds)})`;
};

/** Every entry of the board, first to last. */
export const formerBoardSql = (name, context) => sql`
  SELECT * FROM (${formerRecords(name, context)}) AS "board" ORDER BY "value" DESC, "subjectId" ASC`;

export const formerPlacesSql = (name, context, horseIds) => sql`
  WITH "ranked" AS (
    SELECT "subjectId", "value", "wins", "shows",
           (ROW_NUMBER() OVER "inOrder")::int AS "rank",
           LAG("subjectId") OVER "inOrder" AS "aheadId",
           LAG("value") OVER "inOrder" AS "aheadValue",
           LAG("wins") OVER "inOrder" AS "aheadWins",
           LAG("shows") OVER "inOrder" AS "aheadShows"
    FROM (${formerRecords(name, context)}) AS "board"
    WINDOW "inOrder" AS (ORDER BY "value" DESC, "subjectId" ASC)
  ), "own" AS MATERIALIZED (
    SELECT * FROM "ranked" WHERE "subjectId" = ANY(${horseIds}::int[])
  )
  SELECT "own".*, h."name" AS "horseName", a."name" AS "aheadName"
  FROM "own"
  JOIN "horses" h ON h."id" = "own"."subjectId"
  LEFT JOIN "horses" a ON a."id" = "own"."aheadId"
  ORDER BY "own"."rank"`;
