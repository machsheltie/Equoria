/**
 * The monthly-totals backfill never overwrites a live increment (Equoria-ltzro,
 * review-1 Important 2).
 *
 * backfillLeaderboardMonthlyTotals --apply SETs each month's totals to what the
 * history says. Live settlements and XP awards keep ADDING to the same rows. The
 * defect: under READ COMMITTED the rebuild read the history from its statement
 * snapshot, then waited on the row an uncommitted award held, then wrote the
 * older history over it once the award committed. The award was lost for good.
 *
 * The guard: each table is rebuilt in its own transaction that first takes it in
 * SHARE ROW EXCLUSIVE mode, so the rebuild waits for a writer already on the
 * table and reads its award, and a later writer waits and adds on top.
 *
 * The interleaving is forced, not timed: a second client runs the real XP award
 * cores inside a transaction it holds open, the backfill is started and observed
 * queued behind that transaction (pg_blocking_pids of the holder only), then the
 * holder finishes. Real DB, real award cores, real backfill.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file holds LOCK TABLE on
 * competition_results and runs backfillLeaderboardMonthlyTotals, which takes
 * LOCK TABLE on the monthly-totals tables it rebuilds. A table-level lock
 * beside another file queues behind that file's held row lock and holds up its
 * next write to the table, which that file's row-lock barrier would count as
 * queued.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { addXpToUserCore } from '../modules/users/services/userModelService.mjs';
import { addXpToHorseCore } from '../modules/horses/services/horseXpModelService.mjs';
import { backfillLeaderboardMonthlyTotals } from '../scripts/backfillLeaderboardMonthlyTotals.mjs';
import { createBarrierClient, holdLock, waitForBlockedSessions } from './helpers/rowLockBarrier.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../tests/helpers/testAuth.mjs';
import { gameMonthKey } from '../utils/gameTime.mjs';

const reason = 'TestFixture-ltzroGuard award';
let barrierClient;

/** The player's Monthly XP total for this game month. */
async function playerXp(userId) {
  const row = await prisma.playerMonthlyTotal.findUnique({
    where: { monthCategoryPlayerId: { month: gameMonthKey(), category: 'xp', playerId: userId } },
  });
  return row?.value ?? 0;
}

async function horsePoints(horseId) {
  const row = await prisma.horseMonthlyTotal.findUnique({
    where: { monthCategoryHorseId: { month: gameMonthKey(), category: 'points', horseId } },
  });
  return row?.value ?? 0;
}

/** Polls `check` (a fresh statement each time) until it is true; throws after 15 s. */
async function pollUntil(what, check) {
  const deadline = Date.now() + 15000;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}`);
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

/**
 * The session holding `table` in SHARE ROW EXCLUSIVE mode (the backfill's rebuild
 * lock) while it is itself queued behind `barrierPid`.
 */
async function tableHolderBlockedBy(table, barrierPid) {
  let holder;
  await pollUntil(`the backfill holding ${table}, queued behind the barrier`, async () => {
    const rows = await barrierClient.$queryRaw`
      SELECT l.pid::int AS pid FROM pg_locks l
      JOIN pg_class c ON c.oid = l.relation
      WHERE l.database = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND c.relname = ${table} AND l.mode = 'ShareRowExclusiveLock' AND l.granted
        AND ${barrierPid}::int = ANY (pg_blocking_pids(l.pid))`;
    holder = rows[0]?.pid;
    return holder !== undefined;
  });
  return Number(holder);
}

/** Settles a promise into { value } or { error }, so neither side's failure is unhandled. */
const outcome = promise =>
  promise.then(
    value => ({ value }),
    error => ({ error }),
  );

beforeAll(() => {
  barrierClient = createBarrierClient();
});

afterAll(async () => {
  await cleanupTestData();
  await barrierClient.$disconnect();
}, 60000);

describe('backfillLeaderboardMonthlyTotals --apply against live awards (Equoria-ltzro)', () => {
  it('an XP award already on the player totals: the backfill waits for it and keeps it', async () => {
    const { user } = await createTestUser();
    // An earlier award, committed: the month's row exists and the history holds 5.
    await prisma.$transaction(tx => addXpToUserCore(tx, user.id, 5, reason));

    // The award in flight: it has added 7 to the row and not yet committed.
    const award = await holdLock(barrierClient, tx => addXpToUserCore(tx, user.id, 7, reason));
    const backfill = outcome(backfillLeaderboardMonthlyTotals({ dryRun: false, userIds: [user.id] }));
    try {
      await award.waitForQueued(1);
    } finally {
      await award.release();
    }
    const result = await backfill;

    expect(result.error).toBeUndefined();
    // Both awards: the rebuild read the history after the award committed.
    expect(await playerXp(user.id)).toBe(12);
    const events = await prisma.xpEvent.aggregate({ where: { userId: user.id }, _sum: { amount: true } });
    expect(events._sum.amount).toBe(12);
  });

  it('competition awards (horse Points, then the owner XP) during a backfill: no deadlock, nothing lost', async () => {
    const { user } = await createTestUser();
    const horse = await createTestHorse({ name: 'TestFixture-ltzroGuardHorse', userId: user.id });
    await prisma.$transaction(async tx => {
      await addXpToHorseCore(tx, horse.id, 2, reason);
      await addXpToUserCore(tx, user.id, 5, reason);
    });

    // awardPlacementProgression's order: the horse's Points first, the owner's XP
    // after. The writer holds the horse totals while the backfill runs.
    let release;
    const released = new Promise(resolve => {
      release = resolve;
    });
    let armed;
    const isArmed = new Promise(resolve => {
      armed = resolve;
    });
    let writerPid;
    const writer = outcome(
      barrierClient.$transaction(
        async tx => {
          const rows = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
          writerPid = Number(rows[0].pid);
          await addXpToHorseCore(tx, horse.id, 3, reason);
          armed();
          await released;
          await addXpToUserCore(tx, user.id, 7, reason);
        },
        { maxWait: 20000, timeout: 120000 },
      ),
    );
    await Promise.race([
      isArmed,
      writer.then(r => {
        throw r.error ?? new Error('the writer ended before it held the horse totals');
      }),
    ]);

    const backfill = outcome(backfillLeaderboardMonthlyTotals({ dryRun: false, userIds: [user.id] }));
    try {
      await waitForBlockedSessions(barrierClient, writerPid, 1);
    } finally {
      release();
    }
    const [writerResult, backfillResult] = await Promise.all([writer, backfill]);

    expect(writerResult.error).toBeUndefined();
    expect(backfillResult.error).toBeUndefined();
    expect(await horsePoints(horse.id)).toBe(5);
    expect(await playerXp(user.id)).toBe(12);
    const points = await prisma.horseXpEvent.aggregate({
      where: { horseId: horse.id },
      _sum: { amount: true },
    });
    expect(points._sum.amount).toBe(5);
  });

  it('an XP award that reaches the player totals while the backfill holds them waits, then adds on top (Equoria-x0xlt)', async () => {
    const { user } = await createTestUser();
    await prisma.$transaction(tx => addXpToUserCore(tx, user.id, 5, reason));

    // Pause the backfill while it holds the player totals: it takes that table as its
    // first statement, then reads the results history, which the barrier holds.
    const history = await holdLock(
      barrierClient,
      tx => tx.$executeRaw`LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE`,
    );
    let backfill;
    let writer;
    try {
      backfill = outcome(backfillLeaderboardMonthlyTotals({ dryRun: false, userIds: [user.id] }));
      const backfillPid = await tableHolderBlockedBy('player_monthly_totals', history.pid);

      // The award: it adds 7 and then queues on the table the backfill holds.
      let writerPid;
      writer = outcome(
        prisma.$transaction(
          async tx => {
            const rows = await tx.$queryRaw`SELECT pg_backend_pid()::int AS pid`;
            writerPid = Number(rows[0].pid);
            return addXpToUserCore(tx, user.id, 7, reason);
          },
          { maxWait: 20000, timeout: 120000 },
        ),
      );
      await pollUntil('the award queued behind the backfill', async () => {
        if (writerPid === undefined) {
          return false;
        }
        const rows = await barrierClient.$queryRaw`
          SELECT ${backfillPid}::int = ANY (pg_blocking_pids(${writerPid}::int)) AS "queued"`;
        return rows[0].queued === true;
      });
    } finally {
      await history.release();
    }
    const [backfillResult, writerResult] = await Promise.all([backfill, writer]);

    expect(backfillResult.error).toBeUndefined();
    expect(writerResult.error).toBeUndefined();
    // The rebuild set the committed history (5); the award then added its 7 on top.
    expect(await playerXp(user.id)).toBe(12);
    const events = await prisma.xpEvent.aggregate({ where: { userId: user.id }, _sum: { amount: true } });
    expect(events._sum.amount).toBe(12);
  });
});
