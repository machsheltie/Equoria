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
});
