/**
 * What the player and club boards count, as SQL, and what shows still paying have added to any
 * board (the rules are told in boardService.mjs; the horse boards are in horseBoardQueries.mjs).
 *
 * `boards[name].records(period, context)` is a finished board with no order: the columns
 * subjectId, value, wins, shows. Whoever ranks it orders by value, then subject id.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { ownerPlacementXp } from '../../../constants/ownerPlacementXp.mjs';
import { gameTimeZone } from '../../../utils/gameTime.mjs';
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

// A win is a first place; a placeholder row (no placement) is not a show entered. The results
// that name no entrant are few; apart from the rest, only they need the horse's owner.
const playerRecords = Prisma.sql`
  SELECT "subjectId", SUM("wins")::int AS "wins", SUM("shows")::int AS "shows"
  FROM (
    SELECT r."entrantUserId" AS "subjectId",
           COUNT(*) FILTER (WHERE r."placement" = 1) AS "wins", COUNT(*) AS "shows"
    FROM "competition_results" r
    WHERE r."placement" IS NOT NULL AND r."entrantUserId" IS NOT NULL
    GROUP BY r."entrantUserId"
    UNION ALL
    SELECT h."userId", COUNT(*) FILTER (WHERE r."placement" = 1), COUNT(*)
    FROM "competition_results" r
    JOIN "horses" h ON h."id" = r."horseId"
    WHERE r."placement" IS NOT NULL AND r."entrantUserId" IS NULL AND h."userId" IS NOT NULL
    GROUP BY h."userId"
  ) AS "counted"
  GROUP BY "subjectId"`;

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
// counted twice.
//
// "moved" holds the prizes of every horse someone else entered; it adds to their entrants and
// takes from the horses' owners. Of a group (Friends) both sides come from one read of the
// results, by index: those its players entered and those of the horses they own ("owned"). A
// horse that is not in "owned" is another's, so it needs no look at the horse.
const playerLifetimeEarnings = playerIds => {
  const inGroup = player =>
    playerIds ? Prisma.sql` AND ${player} IN (${Prisma.join(playerIds)})` : Prisma.empty;
  const [owned, horses, ofGroup] = playerIds
    ? [
        Prisma.sql`"owned" AS MATERIALIZED (
          SELECT "id", "userId", "totalEarnings" FROM "horses"
          WHERE "userId" IN (${Prisma.join(playerIds)})), `,
        Prisma.sql`"owned"`,
        Prisma.sql` AND (r."entrantUserId" IN (${Prisma.join(playerIds)})
          OR r."horseId" = ANY(ARRAY(SELECT "id" FROM "owned")))`,
      ]
    : [Prisma.empty, Prisma.sql`"horses"`, Prisma.empty];
  return Prisma.sql`
  WITH ${owned}"moved" AS MATERIALIZED (
    SELECT r."horseId", r."entrantUserId" AS "subjectId", SUM(r."prizeWon")::float8 AS "amount",
           COALESCE(SUM(r."prizeWon") FILTER (
             WHERE r."createdAt" >= ${earningsTrackedSince}::timestamp
           ), 0)::float8 AS "inStoredFigure"
    FROM "competition_results" r
    LEFT JOIN ${horses} h ON h."id" = r."horseId"
    WHERE r."prizeWon" > 0
      AND r."entrantUserId" IS NOT NULL
      AND r."entrantUserId" IS DISTINCT FROM h."userId"${ofGroup}
    GROUP BY r."horseId", r."entrantUserId"
  )
  SELECT "subjectId", SUM("amount")::float8 AS "value", ${noRecord}
  FROM (
    SELECT "subjectId", "amount" FROM "moved" WHERE TRUE${inGroup(Prisma.sql`"subjectId"`)}
    UNION ALL
    SELECT h."userId", h."totalEarnings"::float8 FROM ${horses} h WHERE h."userId" IS NOT NULL
    UNION ALL
    SELECT h."userId", -LEAST(o."inStoredFigure", h."totalEarnings"::float8)
    FROM (
      SELECT "horseId", SUM("inStoredFigure") AS "inStoredFigure" FROM "moved" GROUP BY "horseId"
    ) o
    JOIN "horses" h ON h."id" = o."horseId"
    WHERE h."userId" IS NOT NULL${inGroup(Prisma.sql`h."userId"`)}
  ) AS "earned"
  GROUP BY "subjectId"
  HAVING SUM("amount") > 0`;
};

const monthlyRecords = month => Prisma.sql`
  SELECT s."playerId" AS "subjectId", COALESCE(w."value", 0)::int AS "wins", s."value"::int AS "shows"
  FROM "player_monthly_totals" s
  LEFT JOIN "player_monthly_totals" w
    ON w."month" = s."month" AND w."category" = 'wins' AND w."playerId" = s."playerId"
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
export const gainsOfUnsettledShows = (kind, gain, { month, discipline } = {}) => {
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

/** The Overall figure each value board reads from the tables the game keeps. */
const overallValues = {
  playerXp: () =>
    Prisma.sql`SELECT "id" AS "subjectId", "xp"::float8 AS "value" FROM "User" WHERE "xp" > 0`,
  playerEarnings: playerLifetimeEarnings,
};

/** `records` of a player board ranked by a figure that is `gain` (also its monthly category). */
const valueBoard = (name, gain) => ({
  kind: 'player',
  stat: 'value',
  records: (period, { month, playerIds }) =>
    period === 'monthly'
      ? settledValues(playerCounter(month, gain), gainsOfUnsettledShows('player', gain, { month }))
      : settledValues(overallValues[name](playerIds), gainsOfUnsettledShows('player', gain)),
});

/** Every player's settled wins and shows entered in the period. */
const recordsOf = (period, month) =>
  period === 'monthly'
    ? settledRecords(monthlyRecords(month), gainsOfUnsettledShows('player', 'wins', { month }))
    : settledRecords(playerRecords, gainsOfUnsettledShows('player', 'wins'));

/**
 * Each board: its subject kind and which figure ranks it. A player or club board has
 * `records(period, { month, playerIds })`, SQL with the columns subjectId, value, wins, shows;
 * with `playerIds` only their rows are needed. The horse boards are in horseBoardQueries.mjs.
 */
export const boards = {
  playerXp: valueBoard('playerXp', 'xp'),
  playerEarnings: valueBoard('playerEarnings', 'earnings'),
  playerWins: {
    kind: 'player',
    stat: 'wins',
    records: (period, { month }) => winsOf(recordsOf(period, month)),
  },
  playerWinPercentage: {
    kind: 'player',
    stat: 'winPercentage',
    records: (period, { month }) => winPercentageOf(recordsOf(period, month)),
  },
  horsePoints: { kind: 'horse', stat: 'value' },
  horseEarnings: { kind: 'horse', stat: 'value' },
  horseWins: { kind: 'horse', stat: 'wins' },
  horseWinPercentage: { kind: 'horse', stat: 'winPercentage' },
  discipline: { kind: 'horse', stat: 'wins' },
  clubWins: {
    kind: 'club',
    stat: 'wins',
    records: (period, { month }) => clubWinsOf(recordsOf(period, month)),
  },
};

/**
 * Whether who owns a horse now decides this board: the horse boards, and lifetime Player
 * Earnings (playerLifetimeEarnings). On the other player boards a result stays with its
 * entrant whoever owns the horse; only one with no entrant goes with the horse (resultPlayer).
 */
export const followsOwners = (name, period) =>
  boards[name].kind === 'horse' || (name === 'playerEarnings' && period === 'overall');

/** A finished player board, keeping only the players of a group. */
const ofPlayers = (records, playerIds) => Prisma.sql`
  SELECT * FROM (${records}) AS "whole" WHERE "subjectId" IN (${Prisma.join(playerIds)})`;

/** "tally", how many the board holds, and "page", one page of "board" in the board's order. */
export const pageOfBoard = ({ take, skip }) => Prisma.sql`
  "tally" AS (SELECT COUNT(*)::int AS "total" FROM "board"),
  "page" AS (
    SELECT * FROM "board" ORDER BY "value" DESC, "subjectId" ASC
    LIMIT ${take}::int OFFSET ${skip}::int)`;

/** One page of a player or club board, as horsePageSql gives a horse board's. */
export function pageSql(name, { period, month, playerIds }, window) {
  const whole = boards[name].records(period, { month, playerIds });
  return Prisma.sql`
    WITH "board" AS (${playerIds ? ofPlayers(whole, playerIds) : whole}), ${pageOfBoard(window)}
    SELECT t."total", p.* FROM "tally" t LEFT JOIN "page" p ON TRUE
    ORDER BY p."value" DESC, p."subjectId"`;
}
