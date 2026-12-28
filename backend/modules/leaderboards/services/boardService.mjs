/**
 * The leaderboards (Equoria-y3nia, owner rulings q10, q11, q40, q42).
 *
 * Ten boards, each in two periods:
 *   players     playerXp, playerEarnings, playerWins, playerWinPercentage
 *   horses      horsePoints, horseEarnings, horseWins, horseWinPercentage
 *   discipline  horses ranked by wins in ONE discipline (q40: wins only)
 *   clubs       clubWins, the Player Wins of a club's members added together
 *               (owner ruling Q-DESK-883 B, Equoria-1dhvv)
 *
 * A club's wins are those of the players in it now, from before they joined too, so
 * its figure equals the sum of its members' Player Wins rows. A player in several
 * clubs counts in each. A club with no win is not listed.
 *
 * `overall` is counted live from the tables the game already keeps (indexed);
 * `monthly` reads player_monthly_totals / horse_monthly_totals, which the
 * settlement and XP transactions add to (utils/monthlyTotals.mjs) for the
 * current Eastern game month. Win percentage needs at least
 * winPercentageMinShows shows entered in the period. Ties break on the subject
 * id, ascending. Everything a board shows is computed in SQL.
 *
 * A show counts on a board once all its placements are paid (owner ruling
 * Q-DESK-1053 A, Equoria-g31m4), as on the horse's visit page and leaderboard
 * profile and in the level on a player's public profile. The stored figures grow as
 * each placement is paid, so every board takes off what the shows still paying have
 * added (gainsOfUnsettledShows). A show can finish between two reads, so everything one
 * reply holds (a page, its total and its names; a player's rankings) is read from one
 * snapshot.
 *
 * A player or horse board can be narrowed to a group of players (the Friends view,
 * Equoria-korit.3, owner ruling Q-DESK-883): the players themselves, or the horses
 * they own now. Places then count within the group.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { ownerPlacementXp } from '../../../constants/ownerPlacementXp.mjs';
import { gameMonthKey, gameTimeZone } from '../../../utils/gameTime.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { isResultOfUnsettledShowSql } from '../../users/index.mjs';
import { winPercentageMinShows } from './leaderboardCompetitionQueries.mjs';

export const boardPeriods = ['overall', 'monthly'];

// Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
const oneSnapshot = { isolationLevel: 'RepeatableRead', maxWait: 10_000 };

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
const boards = {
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

/** The boards that rank a player or a horse. The club board ranks groups of players. */
export const boardNames = Object.keys(boards).filter(name => boards[name].kind !== 'club');

/**
 * The player boards, the categories of "Your rankings" (Equoria-3kfne, owner
 * rulings q10, q11).
 */
export const playerBoardNames = Object.keys(boards).filter(name => boards[name].kind === 'player');

/** Authored labels for the player boards: the card title and the stat's own label. */
export const playerBoardLabels = {
  playerXp: { categoryLabel: 'Player XP', statLabel: 'XP' },
  playerEarnings: { categoryLabel: 'Player Earnings', statLabel: 'Earnings' },
  playerWins: { categoryLabel: 'Player Wins', statLabel: 'Wins' },
  playerWinPercentage: { categoryLabel: 'Player Win %', statLabel: 'Win %' },
};

/**
 * One player board over the whole game with every entry's place, exactly as
 * the board page orders it (value, then subject id). Columns: subjectId,
 * value, wins, shows, rank, total. A player who is not on the board has no row.
 */
function rankedPlayerBoardSql(boardName) {
  return Prisma.sql`
    SELECT "subjectId", "value", "wins", "shows",
           (ROW_NUMBER() OVER (ORDER BY "value" DESC, "subjectId" ASC))::int AS "rank",
           (COUNT(*) OVER ())::int AS "total"
    FROM (${boards[boardName].records('overall', {})}) AS "board"`;
}

/**
 * One player's place on one board, or null when they are not on it.
 *
 * @param {object} [db] - Prisma client or transaction client.
 * @returns {Promise<{ rank: number, total: number, primaryStat: number } | null>}
 */
export async function loadPlayerStanding(boardName, userId, db = prisma) {
  const rows = await db.$queryRaw(Prisma.sql`
    SELECT * FROM (${rankedPlayerBoardSql(boardName)}) AS "ranked" WHERE "subjectId" = ${userId}`);
  const row = rows[0];
  if (!row) {
    return null;
  }
  const value = Number(row.value);
  return {
    rank: row.rank,
    total: row.total,
    primaryStat: boards[boardName].stat === 'winPercentage' ? toPercent(value) : value,
  };
}

/**
 * The player's place on each player board ("Your rankings"), from one snapshot.
 *
 * @param {string} userId
 * @param {{ client?: object }} [options] a Prisma client
 * @returns {Promise<Array<{ rank: number, total: number, primaryStat: number } | null>>} in
 *   the order of playerBoardNames
 */
export async function loadPlayerStandings(userId, { client = prisma } = {}) {
  return client.$transaction(async tx => {
    const standings = [];
    for (const name of playerBoardNames) {
      standings.push(await loadPlayerStanding(name, userId, tx));
    }
    return standings;
  }, oneSnapshot);
}

export const isBoardName = name => Object.hasOwn(boards, name);

export const isClubBoard = name => boards[name]?.kind === 'club';

/**
 * The viewer's clubs with their places on the whole club board, however far down, in one
 * read: clubs with a win first, then by club id. A club with no win has rank null. This
 * is one player's answer, so it is never put in the shared page cache.
 *
 * @param {string} userId - the viewer.
 * @param {'overall'|'monthly'} period
 * @param {{ now?: Date, client?: object }} [options]
 * @returns {Promise<Array<{ clubId: number, clubName: string, rank: number | null, wins: number }>>}
 */
export async function loadYourClubs(userId, period, options = {}) {
  const month = gameMonthKey(options.now ?? new Date());
  const client = options.client ?? prisma;
  return client.$queryRaw(Prisma.sql`
    WITH "ranked" AS (
      SELECT "subjectId", "value",
             (ROW_NUMBER() OVER (ORDER BY "value" DESC, "subjectId" ASC))::int AS "rank"
      FROM (${boards.clubWins.records(period, { month })}) AS "board"
    )
    SELECT c."id" AS "clubId", c."name" AS "clubName", r."rank",
           COALESCE(r."value", 0)::int AS "wins"
    FROM "ClubMembership" mine
    JOIN "Club" c ON c."id" = mine."clubId"
    LEFT JOIN "ranked" r ON r."subjectId" = c."id"
    WHERE mine."userId" = ${userId}
    ORDER BY (r."rank" IS NULL), c."id"`);
}

/** A finished board, keeping only the players of a group, or the horses they own now. */
const ofPlayers = (kind, records, playerIds) => {
  const ids = Prisma.join(playerIds);
  // Horses as ANY(ARRAY(...)), not IN (SELECT ...): Postgres carries the first into the
  // board's own grouping, so it reads only these horses' results.
  const inGroup =
    kind === 'horse'
      ? Prisma.sql`= ANY(ARRAY(SELECT h."id" FROM "horses" h WHERE h."userId" IN (${ids})))`
      : Prisma.sql`IN (${ids})`;
  return Prisma.sql`SELECT * FROM (${records}) AS "whole" WHERE "subjectId" ${inGroup}`;
};

/** Win percentage to one decimal place, for display only (ranking uses the exact ratio). */
const toPercent = ratio => Math.round(ratio * 1000) / 10;

/**
 * Names for a page of subjects: player usernames, horse names with their owners, or club
 * names with what each club is for and how many players it has. A club names no player,
 * and nothing about its leader or its coins is read.
 */
async function readSubjects(db, kind, ids) {
  const people = new Map();
  if (ids.length === 0) {
    return people;
  }
  if (kind === 'player') {
    const users = await db.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, username: true },
    });
    for (const user of users) {
      people.set(user.id, { ownerId: user.id, ownerName: user.username });
    }
    return people;
  }
  if (kind === 'club') {
    const clubs = await db.club.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, category: true, _count: { select: { members: true } } },
    });
    for (const club of clubs) {
      people.set(club.id, {
        clubName: club.name,
        clubCategory: club.category,
        memberCount: club._count.members,
      });
    }
    return people;
  }
  const found = await db.horse.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, userId: true, user: { select: { username: true } } },
  });
  for (const horse of found) {
    people.set(horse.id, {
      horseName: horse.name,
      ownerId: horse.userId,
      ownerName: horse.user?.username ?? null,
    });
  }
  return people;
}

/** The secondary figures an entry shows beside its primary stat. */
function secondaryStatsOf(board, period, row, percent) {
  if (board.kind === 'club') {
    return {};
  }
  if (board.stat === 'winPercentage') {
    return { wins: row.wins, totalCompetitions: row.shows, winRate: percent };
  }
  if (board.stat === 'wins') {
    return period === 'overall' || board.kind === 'horse'
      ? { wins: row.wins, totalCompetitions: row.shows }
      : { wins: row.wins };
  }
  return {};
}

/**
 * One page of a board, with its total, as page entries. The page, the total and the names
 * are read from one snapshot.
 *
 * @param {string} boardName - a key in boards, including clubWins.
 * @param {'overall'|'monthly'} period
 * @param {{ take: number, skip: number }} window
 * @param {{ discipline?: string, playerIds?: string[], now?: Date, client?: object }} [options]
 *   discipline for the discipline board; playerIds narrows a player or horse board to those
 *   players (at least one); now picks the game month of the monthly boards; a Prisma client.
 * @returns {Promise<{ entries: object[], total: number }>}
 */
export async function loadBoard(boardName, period, { take, skip }, options = {}) {
  const board = boards[boardName];
  const month = gameMonthKey(options.now ?? new Date());
  const whole = board.records(period, { month, discipline: options.discipline });
  const records = options.playerIds ? ofPlayers(board.kind, whole, options.playerIds) : whole;
  const client = options.client ?? prisma;

  const { rows, total, people } = await client.$transaction(async tx => {
    const rows = await tx.$queryRaw(Prisma.sql`
      SELECT * FROM (${records}) AS "board"
      ORDER BY "value" DESC, "subjectId" ASC
      LIMIT ${take} OFFSET ${skip}`);
    const totals = await tx.$queryRaw(
      Prisma.sql`SELECT COUNT(*)::int AS "total" FROM (${records}) AS "board"`,
    );
    const people = await readSubjects(
      tx,
      board.kind,
      rows.map(row => row.subjectId),
    );
    return { rows, total: Number(totals[0]?.total ?? 0), people };
  }, oneSnapshot);

  const entries = rows.map((row, index) => {
    const subject = people.get(row.subjectId);
    const value = Number(row.value);
    const percent = board.stat === 'winPercentage' ? toPercent(value) : null;
    const entry = {
      rank: skip + index + 1,
      ownerId: subject?.ownerId ?? null,
      ownerName: subject?.ownerName ?? null,
      primaryStat: percent ?? value,
      secondaryStats: secondaryStatsOf(board, period, row, percent),
    };
    if (board.kind === 'horse') {
      entry.horseId = row.subjectId;
      entry.horseName = subject?.horseName ?? null;
    }
    if (board.kind === 'club') {
      entry.clubId = row.subjectId;
      entry.clubName = subject?.clubName ?? null;
      entry.clubCategory = subject?.clubCategory ?? null;
      entry.memberCount = subject?.memberCount ?? 0;
    }
    return entry;
  });
  return { entries, total };
}
