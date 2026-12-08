/**
 * backfillLeaderboardMonthlyTotals.mjs (Equoria-y3nia)
 *
 * One-off, idempotent fill of the monthly leaderboard totals from history, for
 * the months before the totals were kept:
 *   - competition_results -> shows, wins, earnings (prizeWon), and per-discipline
 *     wins for each horse, and shows, wins, earnings for each horse's owner;
 *   - xp_events -> each player's xp;
 *   - horse_xp_events -> each horse's points.
 * A result or event belongs to the Eastern game month of its run date or
 * timestamp (America/New_York, like every game clock).
 *
 * Every figure is SET to what the history says, never added, so a second run
 * writes nothing new and a re-run after a partial one is safe. A result is
 * credited to the player who entered the show (competition_results.entrantUserId,
 * owner ruling q256, Equoria-r9q06, Equoria-ltzro), as live settlements credit
 * it, so a horse sold since keeps its results off the buyer's totals. Only a
 * legacy row that never recorded its entrant falls back to the horse's owner.
 * A row in a category it rebuilds that the history has no key for is deleted
 * (Equoria-ltzro, Codex): the old conformation settlement credited the horse's
 * owner on settlement day, so a horse entered, sold, then settled left its win on
 * the buyer, and the history holds only the seller's key. Rows in any other
 * category are left alone.
 *
 * Live totals keep moving while it runs (every settlement and XP award adds to
 * them), so --apply rebuilds each table in its own transaction that first takes
 * the table in SHARE ROW EXCLUSIVE mode (Equoria-ltzro). That mode conflicts with
 * the ROW EXCLUSIVE lock every live INSERT ... ON CONFLICT increment takes, and
 * with another backfill, but not with board reads:
 *   - a writer that already added to the table makes the backfill wait until it
 *     commits, so the history the backfill then reads includes that award;
 *   - a writer that has not reached the table yet waits until the backfill
 *     commits, then adds its award on top of the rebuilt figure.
 * Without it, an award committing between the rebuild's read and its write was
 * overwritten with the older history, and lost for good.
 * The cost (Equoria-x0xlt): a live writer waits for as long as the rebuild of a
 * table takes. On a large history that can pass Prisma's default 5 s interactive
 * transaction timeout; the waiting transaction is then refused and rolled back
 * whole, never half-applied. Run --apply when the game is quiet.
 * One table per transaction, because live writers do not take the two tables in
 * one order: a settlement's totals write players then horses
 * (recordSettledResultTotals), but its progression awards horse Points before the
 * owner's XP (competitionAwards). A backfill holding one table while it waited for
 * the other could deadlock either kind of writer. Holding one table, taken as its
 * first statement, it never waits while holding anything a writer needs. The two
 * tables are independent figures and every write is a SET, so a run that stops
 * between them is finished by running it again.
 *
 * Usage (never run against production without the owner's say-so):
 *   node backend/scripts/backfillLeaderboardMonthlyTotals.mjs --dry-run   # counts, writes nothing
 *   node backend/scripts/backfillLeaderboardMonthlyTotals.mjs --apply     # fills the tables
 * Without --apply it is a dry run.
 */

import { fileURLToPath } from 'node:url';
import prisma, { Prisma } from '../../packages/database/prismaClient.mjs';

// The columns are timestamp without time zone holding UTC instants: read them as UTC first.
const month = column =>
  Prisma.sql`to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE 'America/New_York', 'YYYY-MM')`;

/** Rows (month, category, subjectId, value) the history says each table holds. */
const historicalRows = {
  player: Prisma.sql`
    SELECT ${month(Prisma.sql`r."runDate"`)} AS "month", c."category",
           COALESCE(r."entrantUserId", h."userId") AS "subjectId", c."value"
    FROM (
      SELECT r."id", 'shows' AS "category", 1 AS "value" FROM "competition_results" r WHERE r."placement" IS NOT NULL
      UNION ALL
      SELECT r."id", 'wins', 1 FROM "competition_results" r WHERE r."placement" = 1
      UNION ALL
      SELECT r."id", 'earnings', ROUND(r."prizeWon")::int FROM "competition_results" r WHERE r."placement" IS NOT NULL AND r."prizeWon" > 0
    ) c
    JOIN "competition_results" r ON r."id" = c."id"
    JOIN "horses" h ON h."id" = r."horseId"
    WHERE COALESCE(r."entrantUserId", h."userId") IS NOT NULL
    UNION ALL
    SELECT ${month(Prisma.sql`e."timestamp"`)}, 'xp', e."userId", e."amount"
    FROM "xp_events" e WHERE e."amount" > 0`,
  horse: Prisma.sql`
    SELECT ${month(Prisma.sql`r."runDate"`)} AS "month", c."category", r."horseId" AS "subjectId", c."value"
    FROM (
      SELECT r."id", 'shows' AS "category", 1 AS "value" FROM "competition_results" r WHERE r."placement" IS NOT NULL
      UNION ALL
      SELECT r."id", 'wins', 1 FROM "competition_results" r WHERE r."placement" = 1
      UNION ALL
      SELECT r."id", 'earnings', ROUND(r."prizeWon")::int FROM "competition_results" r WHERE r."placement" IS NOT NULL AND r."prizeWon" > 0
      UNION ALL
      SELECT r."id", 'disciplineWins:' || r."discipline", 1 FROM "competition_results" r WHERE r."placement" = 1
    ) c
    JOIN "competition_results" r ON r."id" = c."id"
    UNION ALL
    SELECT ${month(Prisma.sql`e."timestamp"`)}, 'points', e."horseId", e."amount"
    FROM "horse_xp_events" e WHERE e."amount" > 0`,
};

/** The history summed per row; `userIds` limits it to those players and their horses. */
const summed = (kind, userIds) => {
  const scope =
    userIds === undefined
      ? Prisma.empty
      : kind === 'player'
        ? Prisma.sql`WHERE "subjectId" = ANY(${userIds})`
        : Prisma.sql`WHERE "subjectId" IN (SELECT "id" FROM "horses" WHERE "userId" = ANY(${userIds}))`;
  return Prisma.sql`
  SELECT "month", "category", "subjectId", SUM("value")::int AS "value"
  FROM (${historicalRows[kind]}) AS "history"
  ${scope}
  GROUP BY "month", "category", "subjectId"`;
};

const tables = {
  player: {
    table: Prisma.sql`"player_monthly_totals"`,
    subject: Prisma.sql`"playerId"`,
    // The categories historicalRows.player rebuilds.
    rebuilt: Prisma.sql`t."category" IN ('shows', 'wins', 'earnings', 'xp')`,
  },
  horse: {
    table: Prisma.sql`"horse_monthly_totals"`,
    subject: Prisma.sql`"horseId"`,
    // The categories historicalRows.horse rebuilds.
    rebuilt: Prisma.sql`(t."category" IN ('shows', 'wins', 'earnings', 'points') OR t."category" LIKE 'disciplineWins:%')`,
  },
};

/**
 * The existing rows of one table (alias t) that the history should account for,
 * yet has no key for: in the run's scope, in a category the backfill rebuilds.
 * Such a row is stale (Equoria-ltzro, Codex): the old conformation settlement,
 * for one, credited a sold horse's win to the buyer, while the history credits
 * only the seller. Setting the history's keys alone would leave it standing.
 */
const staleRows = (kind, userIds) => {
  const { subject, rebuilt } = tables[kind];
  const scope =
    userIds === undefined
      ? Prisma.empty
      : kind === 'player'
        ? Prisma.sql`AND t."playerId" = ANY(${userIds})`
        : Prisma.sql`AND t."horseId" IN (SELECT "id" FROM "horses" WHERE "userId" = ANY(${userIds}))`;
  return Prisma.sql`${rebuilt} ${scope}
    AND NOT EXISTS (
      SELECT 1 FROM (${summed(kind, userIds)}) h
      WHERE h."month" = t."month" AND h."category" = t."category" AND h."subjectId" = t.${subject}
    )`;
};

/** How many rows of one table the history would add, change or remove. */
async function countPendingOf(db, kind, userIds) {
  const { table, subject } = tables[kind];
  const rows = await db.$queryRaw(Prisma.sql`
    SELECT
      (SELECT COUNT(*) FROM (${summed(kind, userIds)}) h
        LEFT JOIN ${table} t
          ON t."month" = h."month" AND t."category" = h."category" AND t.${subject} = h."subjectId"
        WHERE t."value" IS DISTINCT FROM h."value")::int
      + (SELECT COUNT(*) FROM ${table} t WHERE ${staleRows(kind, userIds)})::int AS "pending"`);
  return Number(rows[0].pending);
}

/** How many rows of each table the history would add, change or remove. */
async function countPending(db, userIds) {
  return {
    players: await countPendingOf(db, 'player', userIds),
    horses: await countPendingOf(db, 'horse', userIds),
  };
}

/**
 * Rebuild one table from history in its own transaction, holding the table in
 * SHARE ROW EXCLUSIVE mode from its first statement (see the header: no live
 * increment can land between the history read and the write, and none is lost).
 * It sets every key the history has and deletes every stale row (staleRows).
 */
function rebuildTable(db, kind, userIds) {
  const { table, subject } = tables[kind];
  return db.$transaction(
    async tx => {
      await tx.$executeRaw(Prisma.sql`LOCK TABLE ${table} IN SHARE ROW EXCLUSIVE MODE`);
      const pending = await countPendingOf(tx, kind, userIds);
      const written = await tx.$executeRaw(Prisma.sql`
        INSERT INTO ${table} ("month", "category", ${subject}, "value")
        SELECT "month", "category", "subjectId", "value" FROM (${summed(kind, userIds)}) h
        ORDER BY "month", "category", "subjectId"
        ON CONFLICT ("month", "category", ${subject}) DO UPDATE SET "value" = EXCLUDED."value"
        WHERE ${table}."value" IS DISTINCT FROM EXCLUDED."value"`);
      const removed = await tx.$executeRaw(Prisma.sql`
        DELETE FROM ${table} t WHERE ${staleRows(kind, userIds)}`);
      return { pending, written: written + removed };
    },
    { maxWait: 20_000, timeout: 300_000 },
  );
}

/**
 * Fill the monthly totals from history.
 *
 * @param {{ dryRun?: boolean, db?: object, userIds?: string[] }} [options] dryRun
 *   defaults to true; userIds limits the run to those players and their horses (the
 *   tests use it to touch only rows they own; the command line runs on everyone).
 * @returns {Promise<{ dryRun: boolean, pending: { players: number, horses: number },
 *   written: { players: number, horses: number } }>} pending is what the history
 *   would add, change or remove before the run; written is what the run wrote.
 */
export async function backfillLeaderboardMonthlyTotals({
  dryRun = true,
  db = prisma,
  userIds,
} = {}) {
  if (dryRun) {
    return {
      dryRun: true,
      pending: await countPending(db, userIds),
      written: { players: 0, horses: 0 },
    };
  }
  const players = await rebuildTable(db, 'player', userIds);
  const horses = await rebuildTable(db, 'horse', userIds);
  return {
    dryRun: false,
    pending: { players: players.pending, horses: horses.pending },
    written: { players: players.written, horses: horses.written },
  };
}

async function main() {
  const dryRun = !process.argv.includes('--apply') || process.argv.includes('--dry-run');
  const result = await backfillLeaderboardMonthlyTotals({ dryRun });
  process.stdout.write(
    `backfillLeaderboardMonthlyTotals (${dryRun ? 'dry run, nothing written' : 'applied'}): ` +
      `player rows to add, change or remove ${result.pending.players}, horse rows ${result.pending.horses}; ` +
      `written ${result.written.players} + ${result.written.horses}\n`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .catch(error => {
      process.stderr.write(`backfillLeaderboardMonthlyTotals failed: ${error.message}\n`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
