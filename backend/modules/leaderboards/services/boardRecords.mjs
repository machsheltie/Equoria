/**
 * What each leaderboard counts, as SQL (the rules are told in boardService.mjs).
 *
 * `boards[name].records(period, context)` is a finished board with no order: the columns
 * subjectId, value, wins, shows. Whoever ranks it orders by value, then subject id.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { ownerPlacementXp } from '../../../constants/ownerPlacementXp.mjs';
import { gameTimeZone } from '../../../utils/gameTime.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { isResultOfUnsettledShowSql } from '../../users/index.mjs';
import { winPercentageMinShows } from './leaderboardCompetitionQueries.mjs';

const noRecord = Prisma.sql`0 AS "wins", 0 AS "shows"`;

// When Equoria-xal4m (show settlement adds each prize to Horse.totalEarnings) went
// live: its commit on master, 2026-10-23 05:11:30 Eastern, as the UTC wall time the
// timestamp-without-time-zone columns hold. Shows settle nightly at 03:00 Eastern,
// so it falls between the 2026-10-23 and 2026-10-24 runs. A result settled
// (createdAt) before this instant is taken as never having reached the stored
// figure. (The legacy instant path, retired 2026-07-08, did add its prizes, but its
// rows cannot be told apart from the nightly executor's rows of that time.)
const earningsTrackedSince = '2026-10-23 09:11:30';

// The player a result belongs to (owner ruling q256, Equoria-r9q06, Equoria-ltzro):
// the player who entered the show, so selling a horse never moves its past results
// onto the buyer. Only a legacy row that never recorded its entrant falls back to
// the horse's owner.
const resultPlayer = Prisma.sql`COALESCE(r."entrantUserId", h."userId")`;

// A win is a first place; a placeholder row (no placement) is not a show entered.
const playerRecords = Prisma.sql`
  SELECT ${resultPlayer} AS "subjectId",
         (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
         COUNT(*)::int AS "shows"
  FROM "competition_results" r
  JOIN "horses" h ON h."id" = r."horseId"
  WHERE r."placement" IS NOT NULL AND ${resultPlayer} IS NOT NULL
  GROUP BY ${resultPlayer}`;

// A player's lifetime prize money (Overall Earnings). A sale moves only the prizes
// the seller earned (owner ruling q256, Equoria-ltzro), nothing else:
//   - a player who entered a horse that is not theirs today is credited with
//     exactly the prizes of the results they entered;
//   - the horse's current owner keeps the horse's stored totalEarnings minus those
//     of the prizes the stored figure holds. Results the owner entered, and legacy
//     results with no recorded entrant, stay inside that stored figure as they
//     always did, so a horse that was never sold counts exactly its totalEarnings,
//     as before.
// Horse.totalEarnings is NOT the sum of its results' prizes: results settled
// before Equoria-xal4m went live (earningsTrackedSince, no backfill of old rows)
// paid prizeWon without adding it to the horse, and seeded or pre-result earnings
// have no result at all. So a prize another player entered before then was never
// in the stored figure and is not taken from it (Equoria-x0xlt); it is still
// credited to its entrant. Even so the stored figure can be smaller than the
// tracked prizes others entered; the owner's share is then clamped at 0, never
// negative, and each entrant still gets exactly their own prizes, so no prize is
// counted twice. The per-horse sums are computed once (enteredByOthers) and read
// twice.
const playerLifetimeEarnings = Prisma.sql`
  WITH "enteredByOthers" AS (
    SELECT r."horseId", r."entrantUserId" AS "subjectId", SUM(r."prizeWon")::float8 AS "amount",
           COALESCE(SUM(r."prizeWon") FILTER (
             WHERE r."createdAt" >= ${earningsTrackedSince}::timestamp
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

const horseRecords = discipline => Prisma.sql`
  SELECT r."horseId" AS "subjectId",
         (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
         COUNT(*)::int AS "shows"
  FROM "competition_results" r
  WHERE r."placement" IS NOT NULL${
    discipline === undefined ? Prisma.empty : Prisma.sql` AND r."discipline" = ${discipline}`
  }
  GROUP BY r."horseId"`;

const monthlyRecords = (kind, month) =>
  kind === 'player'
    ? Prisma.sql`
  SELECT s."playerId" AS "subjectId", COALESCE(w."value", 0)::int AS "wins", s."value"::int AS "shows"
  FROM "player_monthly_totals" s
  LEFT JOIN "player_monthly_totals" w
    ON w."month" = s."month" AND w."category" = 'wins' AND w."playerId" = s."playerId"
  WHERE s."month" = ${month} AND s."category" = 'shows'`
    : Prisma.sql`
  SELECT s."horseId" AS "subjectId", COALESCE(w."value", 0)::int AS "wins", s."value"::int AS "shows"
  FROM "horse_monthly_totals" s
  LEFT JOIN "horse_monthly_totals" w
    ON w."month" = s."month" AND w."category" = 'wins' AND w."horseId" = s."horseId"
  WHERE s."month" = ${month} AND s."category" = 'shows'`;

/** The game month ('YYYY-MM') of a timestamp column, which holds a UTC instant. */
const monthOf = column =>
  Prisma.sql`to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${gameTimeZone}, 'YYYY-MM')`;

// The owner XP each paid place earned its entrant, as unsettledXpOfPlayer counts it.
const ownerXpOfPlacement = Prisma.sql`CASE r."placement" ${Prisma.join(
  Object.entries(ownerPlacementXp).map(
    ([place, xp]) => Prisma.sql`WHEN ${Number(place)}::int THEN ${xp}::int`,
  ),
  ' ',
)} ELSE 0 END`;

// What one result added to a stored figure, and the column that dates it for the Monthly
// totals: the settlement counts Horse Points and XP when it writes them, the rest on the
// run date (utils/monthlyTotals.mjs).
const gainColumns = {
  xp: { amount: ownerXpOfPlacement, datedBy: Prisma.sql`r."createdAt"` },
  points: { amount: Prisma.sql`r."horsePointsAwarded"`, datedBy: Prisma.sql`r."createdAt"` },
  earnings: { amount: Prisma.sql`r."prizeWon"`, datedBy: Prisma.sql`r."runDate"` },
  wins: {
    amount: Prisma.sql`CASE WHEN r."placement" = 1 THEN 1 ELSE 0 END`,
    datedBy: Prisma.sql`r."runDate"`,
  },
};

/**
 * What the shows still paying their placements have already added, per player or horse:
 * `value` is the named gain, `wins` and `shows` the record. With a month, only that
 * game month's; with a discipline, only its shows. There are few such shows at any time,
 * so this reads few results.
 */
const gainsOfUnsettledShows = (kind, gain, { month, discipline } = {}) => {
  const { amount, datedBy } = gainColumns[gain];
  const subject = kind === 'player' ? resultPlayer : Prisma.sql`r."horseId"`;
  return Prisma.sql`
  SELECT ${subject} AS "subjectId", COALESCE(SUM(${amount}), 0)::float8 AS "value",
         (COUNT(*) FILTER (WHERE r."placement" = 1))::int AS "wins",
         COUNT(*)::int AS "shows"
  FROM "competition_results" r
  JOIN "horses" h ON h."id" = r."horseId"
  WHERE ${isResultOfUnsettledShowSql} AND r."placement" IS NOT NULL${
    month === undefined ? Prisma.empty : Prisma.sql` AND ${monthOf(datedBy)} = ${month}`
  }${discipline === undefined ? Prisma.empty : Prisma.sql` AND r."discipline" = ${discipline}`}
  GROUP BY 1`;
};

/** A board ranked by one stored figure, less what unsettled shows added to it. */
const settledValues = (stored, gained) => Prisma.sql`
  SELECT "subjectId", "value", ${noRecord}
  FROM (
    SELECT b."subjectId", b."value" - COALESCE(g."value", 0) AS "value"
    FROM (${stored}) AS b LEFT JOIN (${gained}) AS g ON g."subjectId" = b."subjectId"
  ) AS "settled"
  WHERE "value" > 0`;

/** Wins and shows entered, less those of unsettled shows. */
const settledRecords = (records, gained) => Prisma.sql`
  SELECT b."subjectId", b."wins" - COALESCE(g."wins", 0) AS "wins",
         b."shows" - COALESCE(g."shows", 0) AS "shows"
  FROM (${records}) AS b LEFT JOIN (${gained}) AS g ON g."subjectId" = b."subjectId"`;

const winsOf = records => Prisma.sql`
  SELECT "subjectId", "wins" AS "value", "wins", "shows" FROM (${records}) AS "record"
  WHERE "wins" >= 1`;

// The wins of each club's members added up, over the same records playerWins ranks, so
// there is one definition of a win.
const clubWinsOf = records => Prisma.sql`
  SELECT m."clubId" AS "subjectId", SUM(w."wins")::int AS "value",
         SUM(w."wins")::int AS "wins", SUM(w."shows")::int AS "shows"
  FROM (${winsOf(records)}) AS w
  JOIN "ClubMembership" m ON m."userId" = w."subjectId"
  GROUP BY m."clubId"`;

const winPercentageOf = records => Prisma.sql`
  SELECT "subjectId", "wins"::float8 / "shows" AS "value", "wins", "shows"
  FROM (${records}) AS "record"
  WHERE "shows" >= ${winPercentageMinShows}`;

const playerCounter = (month, category) => Prisma.sql`
  SELECT "playerId" AS "subjectId", "value"::float8 AS "value", ${noRecord}
  FROM "player_monthly_totals"
  WHERE "month" = ${month} AND "category" = ${category} AND "value" > 0`;

const horseCounter = (month, category) => Prisma.sql`
  SELECT "horseId" AS "subjectId", "value"::float8 AS "value", ${noRecord}
  FROM "horse_monthly_totals"
  WHERE "month" = ${month} AND "category" = ${category} AND "value" > 0`;

/** The Overall figure each value board reads from the tables the game keeps. */
const overallValues = {
  playerXp: Prisma.sql`SELECT "id" AS "subjectId", "xp"::float8 AS "value" FROM "User" WHERE "xp" > 0`,
  playerEarnings: playerLifetimeEarnings,
  horsePoints: Prisma.sql`SELECT "id" AS "subjectId", "horseXp"::float8 AS "value" FROM "horses" WHERE "horseXp" > 0`,
  horseEarnings: Prisma.sql`SELECT "id" AS "subjectId", "totalEarnings"::float8 AS "value" FROM "horses" WHERE "totalEarnings" > 0`,
};

/** `records` of a board ranked by a figure that is `gain` (also its monthly category). */
const valueBoard = (name, kind, gain) => ({
  kind,
  stat: 'value',
  records: (period, { month }) =>
    period === 'monthly'
      ? settledValues(
          (kind === 'player' ? playerCounter : horseCounter)(month, gain),
          gainsOfUnsettledShows(kind, gain, { month }),
        )
      : settledValues(overallValues[name], gainsOfUnsettledShows(kind, gain)),
});

/** Every subject's settled wins and shows entered in the period. */
const recordsOf = (kind, period, month) =>
  period === 'monthly'
    ? settledRecords(monthlyRecords(kind, month), gainsOfUnsettledShows(kind, 'wins', { month }))
    : settledRecords(
        kind === 'player' ? playerRecords : horseRecords(),
        gainsOfUnsettledShows(kind, 'wins'),
      );

/**
 * Each board: its subject kind, which figure ranks it, and `records(period,
 * context)`, SQL with the columns subjectId, value, wins, shows.
 */
export const boards = {
  playerXp: valueBoard('playerXp', 'player', 'xp'),
  playerEarnings: valueBoard('playerEarnings', 'player', 'earnings'),
  playerWins: {
    kind: 'player',
    stat: 'wins',
    records: (period, { month }) => winsOf(recordsOf('player', period, month)),
  },
  playerWinPercentage: {
    kind: 'player',
    stat: 'winPercentage',
    records: (period, { month }) => winPercentageOf(recordsOf('player', period, month)),
  },
  horsePoints: valueBoard('horsePoints', 'horse', 'points'),
  horseEarnings: valueBoard('horseEarnings', 'horse', 'earnings'),
  horseWins: {
    kind: 'horse',
    stat: 'wins',
    records: (period, { month }) => winsOf(recordsOf('horse', period, month)),
  },
  horseWinPercentage: {
    kind: 'horse',
    stat: 'winPercentage',
    records: (period, { month }) => winPercentageOf(recordsOf('horse', period, month)),
  },
  discipline: {
    kind: 'horse',
    stat: 'wins',
    records: (period, { month, discipline }) =>
      period === 'monthly'
        ? settledValues(
            horseCounter(month, disciplineWinsCategory(discipline)),
            gainsOfUnsettledShows('horse', 'wins', { month, discipline }),
          )
        : winsOf(
            settledRecords(
              horseRecords(discipline),
              gainsOfUnsettledShows('horse', 'wins', { discipline }),
            ),
          ),
  },
  clubWins: {
    kind: 'club',
    stat: 'wins',
    records: (period, { month }) => clubWinsOf(recordsOf('player', period, month)),
  },
};

/**
 * Whether who owns a horse now decides this board: the horse boards, and lifetime Player
 * Earnings (playerLifetimeEarnings). On the other player boards a result stays with its
 * entrant whoever owns the horse; only one with no entrant goes with the horse (resultPlayer).
 */
export const followsOwners = (name, period) =>
  boards[name].kind === 'horse' || (name === 'playerEarnings' && period === 'overall');

/** A finished board, keeping only the players of a group, or the horses they own now. */
export const ofPlayers = (kind, records, playerIds) => {
  const ids = Prisma.join(playerIds);
  // Horses as ANY(ARRAY(...)), not IN (SELECT ...): Postgres carries the first into the
  // board's own grouping, so it reads only these horses' results.
  const inGroup =
    kind === 'horse'
      ? Prisma.sql`= ANY(ARRAY(SELECT h."id" FROM "horses" h WHERE h."userId" IN (${ids})))`
      : Prisma.sql`IN (${ids})`;
  return Prisma.sql`SELECT * FROM (${records}) AS "whole" WHERE "subjectId" ${inGroup}`;
};
