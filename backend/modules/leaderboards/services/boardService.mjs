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
 * id, ascending. Everything a board shows is computed in SQL (boardRecords.mjs,
 * horseBoardQueries.mjs).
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
 * they own now. Places then count within the group. A cached answer for a group is keyed
 * by the horses of the group that the board depends on (digestOfGroupHorses), so no sale
 * leaves a wrong answer standing.
 */

import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { boards, pageSql } from './boardRecords.mjs';
import { horsePageSql } from './horseBoardQueries.mjs';

export const boardPeriods = ['overall', 'monthly'];

// Beyond the end of any board, and still a whole number for Postgres however far a page asks.
const pastEveryBoard = 2_000_000_000;

// Wait for a free connection as a plain read does; Prisma's own limit is 2 seconds.
const oneSnapshot = { isolationLevel: 'RepeatableRead', maxWait: 10_000 };

// Two settings of Postgres, for the transaction only (measured with 300,000 horses, 2.3 million
// results). `jit`: compiling a ranking before running it took longer than running it, up to 550
// of 740 ms. `plan_cache_mode`: a plan made for one month goes wrong in the first days of the
// next, of which Postgres knows nothing yet (1,600 ms for 160); the general plan does not.
const forRankings = Prisma.sql`
  SELECT set_config('jit', 'off', true), set_config('plan_cache_mode', 'force_generic_plan', true)`;

/**
 * Runs `read` in a transaction that sees the database as it was at its first statement, with
 * the settings the rankings are quick with. Every ranking belongs in one. `begun` is called when
 * it holds its connection, just before that first statement.
 */
export const inOneSnapshot = (read, client = prisma, begun = () => {}) =>
  client.$transaction(async tx => {
    begun();
    await tx.$executeRaw(forRankings);
    return read(tx);
  }, oneSnapshot);

/**
 * A fingerprint of the horses these players own now; `withOwners` also tells which of them
 * owns each, for an answer that names owners (Equoria-yaagy.2). `withoutEntrant` takes only
 * the horses with a result that names no entrant, for an answer no other horse decides
 * (followsOwners in boardRecords.mjs).
 *
 * It goes in the key of every cached answer about a group of players, so a horse sold, bought
 * or made by any path gives a new key: no path has to remember to clear anything. It reads
 * only these players' horses (index on userId), however many the game holds. Read it in the
 * same snapshot as the answer it keys.
 */
export async function digestOfGroupHorses(
  db,
  playerIds,
  { withOwners = false, withoutEntrant = false } = {},
) {
  const horse = withOwners ? Prisma.sql`"id"::text || ':' || "userId"` : Prisma.sql`"id"::text`;
  const [{ digest }] = await db.$queryRaw(Prisma.sql`
    SELECT md5(COALESCE(string_agg(${horse}, ',' ORDER BY "id"), '')) AS "digest"
    FROM "horses" WHERE "userId" IN (${Prisma.join(playerIds)})${
      withoutEntrant
        ? Prisma.sql` AND "id" IN (
            SELECT "horseId" FROM "competition_results" WHERE "entrantUserId" IS NULL)`
        : Prisma.empty
    }`);
  return digest;
}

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
  return {
    rank: row.rank,
    total: row.total,
    primaryStat: boards[boardName].stat === 'winPercentage' ? percentOf(row) : Number(row.value),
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
  return inOneSnapshot(async tx => {
    const standings = [];
    for (const name of playerBoardNames) {
      standings.push(await loadPlayerStanding(name, userId, tx));
    }
    return standings;
  }, client);
}

export const isBoardName = name => Object.hasOwn(boards, name);

export const isClubBoard = name => boards[name]?.kind === 'club';

/**
 * The clubs of each of these players with their places on the whole club board, however far
 * down, in one read: clubs with a win first, then by club id. A club with no win has rank
 * null. These are the answers of single players, so they are never put in the shared page
 * cache.
 *
 * @param {string[]} userIds - the viewers, at least one.
 * @param {'overall'|'monthly'} period
 * @param {{ now?: Date, client?: object }} [options]
 * @returns {Promise<Map<string, Array<{ clubId: number, clubName: string, rank: number | null,
 *   wins: number }>>>} by viewer
 */
export async function loadClubsOf(userIds, period, options = {}) {
  const month = gameMonthKey(options.now ?? new Date());
  const client = options.client ?? prisma;
  const rows = await client.$queryRaw(Prisma.sql`
    WITH "ranked" AS (
      SELECT "subjectId", "value",
             (ROW_NUMBER() OVER (ORDER BY "value" DESC, "subjectId" ASC))::int AS "rank"
      FROM (${boards.clubWins.records(period, { month })}) AS "board"
    )
    SELECT mine."userId", c."id" AS "clubId", c."name" AS "clubName", r."rank",
           COALESCE(r."value", 0)::int AS "wins"
    FROM "ClubMembership" mine
    JOIN "Club" c ON c."id" = mine."clubId"
    LEFT JOIN "ranked" r ON r."subjectId" = c."id"
    WHERE mine."userId" IN (${Prisma.join(userIds)})
    ORDER BY (r."rank" IS NULL), c."id"`);
  const clubsOf = new Map(userIds.map(id => [id, []]));
  for (const { userId, ...club } of rows) {
    clubsOf.get(userId).push(club);
  }
  return clubsOf;
}

/** The clubs of one viewer (loadClubsOf). */
export const loadYourClubs = async (userId, period, options) =>
  (await loadClubsOf([userId], period, options)).get(userId);

/**
 * Win percentage to one decimal place, halves up, for display only: ranking uses the exact
 * share. Worked in whole numbers, because 201 of 400 as a fraction comes out a hair under
 * 50.25. It never falls when the share rises, so it cannot contradict a place.
 */
export const percentOf = ({ wins, shows }) => Math.floor((wins * 2000 + shows) / (shows * 2)) / 10;

/**
 * Names for a page of subjects: player usernames, horse names with their owners, picture
 * and breed, or club names with what each club is for and how many players it has. Nothing
 * else of a horse is read. A club names no player, and nothing about its leader or its
 * coins is read.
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
    select: {
      id: true,
      name: true,
      userId: true,
      imageUrl: true,
      user: { select: { username: true } },
      breed: { select: { name: true } },
    },
  });
  for (const horse of found) {
    people.set(horse.id, {
      horseName: horse.name,
      ownerId: horse.userId,
      ownerName: horse.user?.username ?? null,
      imageUrl: horse.imageUrl,
      breedName: horse.breed?.name ?? null,
    });
  }
  return people;
}

/** The secondary figures an entry shows beside its primary stat. */
export function secondaryStatsOf(board, period, row, percent) {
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
 * are read from one snapshot: that of `tx` when the caller already holds one (inOneSnapshot).
 *
 * @param {string} boardName - a key in boards, including clubWins.
 * @param {'overall'|'monthly'} period
 * @param {{ take: number, skip: number }} window
 * @param {{ discipline?: string, playerIds?: string[], now?: Date, client?: object,
 *   tx?: object }} [options] discipline for the discipline board; playerIds narrows a player
 *   or horse board to those players (at least one); now picks the game month of the monthly
 *   boards; a Prisma client; the transaction to read in.
 * @returns {Promise<{ entries: object[], total: number }>}
 */
export async function loadBoard(boardName, period, { take, skip }, options = {}) {
  const board = boards[boardName];
  const month = gameMonthKey(options.now ?? new Date());
  const { discipline, playerIds } = options;
  const query = board.kind === 'horse' ? horsePageSql : pageSql;
  const read = async tx => {
    const window = { take, skip: Math.min(skip, pastEveryBoard) };
    const found = await tx.$queryRaw(
      query(boardName, { period, month, discipline, playerIds }, window),
    );
    const rows = found.filter(row => row.subjectId !== null);
    const people = await readSubjects(
      tx,
      board.kind,
      rows.map(row => row.subjectId),
    );
    return { rows, total: found[0].total, people };
  };
  const { rows, total, people } = await (options.tx
    ? read(options.tx)
    : inOneSnapshot(read, options.client));

  const entries = rows.map((row, index) => {
    const subject = people.get(row.subjectId);
    const percent = board.stat === 'winPercentage' ? percentOf(row) : null;
    const entry = {
      rank: skip + index + 1,
      ownerId: subject?.ownerId ?? null,
      ownerName: subject?.ownerName ?? null,
      primaryStat: percent ?? Number(row.value),
      secondaryStats: secondaryStatsOf(board, period, row, percent),
    };
    if (board.kind === 'horse') {
      entry.horseId = row.subjectId;
      entry.horseName = subject?.horseName ?? null;
      entry.imageUrl = subject?.imageUrl ?? null;
      entry.breedName = subject?.breedName ?? null;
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
