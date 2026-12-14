/**
 * FoalActivity canonical store — real-DB invariant tests (Equoria-2emg)
 *
 * Game-design decision: "FoalActivity canonical". FoalActivity rows are the
 * single source of truth for foal-activity events; Horse.taskLog is a derived
 * O(1) count cache that MUST agree with an aggregate count over FoalActivity.
 *
 * These tests run against the real canonical DB (no mocks per CLAUDE.md
 * Testing Philosophy). Cleanup is strictly id-scoped (CLAUDE.md §2).
 *
 * Covered:
 *  1. Creating FoalActivity rows → deriveTaskCountsFromActivities returns the
 *     correct per-task counts (event creation produces canonical rows).
 *  2. Derived count equals what taskLog reports after reconcile (cache ==
 *     canonical floor) — no double-count.
 *  3. reconcileTaskLogFromActivities is idempotent (second run is a no-op).
 *  4. Legacy taskLog keys with no FoalActivity rows are preserved by reconcile
 *     (historical derivation tolerates the gap; counts not lost).
 *
 * @gameWideLock exclusive
 *
 * This file holds a table-level lock for the reconciliation/groom interleaving
 * test.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
import { giveStaffGrowthProfile } from '../helpers/staffGrowthFixture.mjs';
import { gameCalendarDate } from '../../utils/gameTime.mjs';
// Equoria-1ohys: fail-loud, scoped cleanup. The old afterAll swallowed each
// delete with an empty catch arm, so a leaked foalActivity/horse/user
// (Horse.userId onDelete:Restrict, schema:282) stayed hidden and could trip
// the canonical NULL-phenotype sentinel (Equoria-a429/lfj5).
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../helpers/rowLockBarrier.mjs';
import {
  deriveTaskCountsFromActivities,
  deriveTotalActivityCount,
  reconcileTaskLogFromActivities,
} from '../../modules/grooms/services/foalActivityStore.mjs';
import { groomHorse } from '../../modules/grooms/services/groomCareService.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let user;
let foal;

beforeAll(async () => {
  // Equoria-1ohys: FK order — foalActivity -> foal horse -> user.
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: foal.id } }), 'foalActivity');
  cleanup.add(() => prisma.horse.delete({ where: { id: foal.id } }), 'foal');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `2emg-${randomBytes(4).toString('hex')}@test.com`,
      username: `u2emg${randomBytes(5).toString('hex')}`,
      password: 'irrelevant-hash',
      firstName: 'Canon',
      lastName: 'Tester',
      money: 1000,
    },
  });

  foal = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-2emg-${Date.now()}`,
      sex: 'Filly',
      dateOfBirth: new Date(),
      age: 0,
      userId: user.id,
      taskLog: {},
    }),
  });
}, 30000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await barrierClient.$disconnect();
  }
}, 30000);

async function waitForGroomHorseLockBlock(client, tableBarrierPid, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const rows = await client.$queryRaw`
      SELECT
        groom.pid::int AS groom_pid,
        blocker.pid::int AS reconciliation_pid,
        groom.query AS groom_query,
        blocker.query AS reconciliation_query
      FROM pg_stat_activity AS groom
      JOIN LATERAL unnest(pg_blocking_pids(groom.pid)) AS direct_blocker(pid) ON TRUE
      JOIN pg_stat_activity AS blocker ON blocker.pid = direct_blocker.pid
      WHERE groom.wait_event_type = 'Lock'
        AND groom.query LIKE '%FROM "horses" WHERE "id" = $1 FOR UPDATE%'
        AND blocker.pid <> ${tableBarrierPid}
        AND blocker.query ILIKE '%foal_activities%'
    `;
    if (rows.length > 0) {
      return rows[0];
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Timed out waiting for groom horse lock to be blocked by reconciliation; table barrier pid ${tableBarrierPid}`,
      );
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }
}

describe('FoalActivity canonical store (Equoria-2emg)', () => {
  it('event creation produces FoalActivity rows; derived counts are correct', async () => {
    // Three "earlyTouch" events + two "desensitization" events.
    for (let i = 0; i < 3; i += 1) {
      await prisma.foalActivity.create({
        data: {
          foalId: foal.id,
          day: 0,
          activityType: 'earlyTouch',
          outcome: 'good',
          bondingChange: 2,
          description: 'test event',
        },
      });
    }
    for (let i = 0; i < 2; i += 1) {
      await prisma.foalActivity.create({
        data: {
          foalId: foal.id,
          day: 0,
          activityType: 'desensitization',
          outcome: 'good',
          bondingChange: 1,
          description: 'test event',
        },
      });
    }

    const derived = await deriveTaskCountsFromActivities(foal.id);
    expect(derived.earlyTouch).toBe(3);
    expect(derived.desensitization).toBe(2);

    const total = await deriveTotalActivityCount(foal.id);
    expect(total).toBe(5);
  });

  it('reconcile makes taskLog cache equal the canonical derived counts (no double-count)', async () => {
    const result = await reconcileTaskLogFromActivities(foal.id);
    expect(result.changed).toBe(true);
    expect(result.after.earlyTouch).toBe(3);
    expect(result.after.desensitization).toBe(2);

    // Cache invariant: persisted taskLog == derived from canonical log.
    const horse = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { taskLog: true },
    });
    const derived = await deriveTaskCountsFromActivities(foal.id);
    for (const [task, count] of Object.entries(derived)) {
      expect(horse.taskLog[task]).toBe(count);
    }
    // No double-count: total cached == total rows.
    const cachedTotal = Object.values(horse.taskLog).reduce((s, c) => s + c, 0);
    expect(cachedTotal).toBe(await deriveTotalActivityCount(foal.id));
  });

  it('reconcile is idempotent (second run is a no-op)', async () => {
    const second = await reconcileTaskLogFromActivities(foal.id);
    expect(second.changed).toBe(false);
    expect(second.before).toEqual(second.after);
  });

  it('preserves legacy taskLog keys that have no FoalActivity rows', async () => {
    // Simulate a pre-Equoria-2emg legacy count with no canonical rows.
    await prisma.horse.update({
      where: { id: foal.id },
      data: { taskLog: { earlyTouch: 3, desensitization: 2, legacyOnlyTask: 7 } },
    });

    const result = await reconcileTaskLogFromActivities(foal.id);
    // legacyOnlyTask has no FoalActivity rows → preserved, not dropped.
    expect(result.after.legacyOnlyTask).toBe(7);
    // canonical keys still equal their derived floor.
    expect(result.after.earlyTouch).toBe(3);
    expect(result.after.desensitization).toBe(2);
  });

  it('holds the horse lock while reconciling so a concurrent groom cannot be lost', async () => {
    const race = { userId: null, horseId: null, groomId: null };
    cleanup.add(
      () => (race.horseId ? prisma.foalActivity.deleteMany({ where: { foalId: race.horseId } }) : undefined),
      'race foalActivity',
    );
    cleanup.add(
      () => (race.horseId ? prisma.groomInteraction.deleteMany({ where: { foalId: race.horseId } }) : undefined),
      'race groomInteraction',
    );
    cleanup.add(
      () => (race.horseId ? prisma.groomHorseSynergy.deleteMany({ where: { horseId: race.horseId } }) : undefined),
      'race groomHorseSynergy',
    );
    cleanup.add(
      () => (race.horseId ? prisma.groomAssignment.deleteMany({ where: { foalId: race.horseId } }) : undefined),
      'race groomAssignment',
    );
    cleanup.add(
      () => (race.groomId ? prisma.groom.deleteMany({ where: { id: race.groomId } }) : undefined),
      'race groom',
    );
    cleanup.add(() => (race.horseId ? prisma.horse.delete({ where: { id: race.horseId } }) : undefined), 'race horse');
    cleanup.add(() => (race.userId ? prisma.user.delete({ where: { id: race.userId } }) : undefined), 'race user');

    const suffix = randomBytes(6).toString('hex');
    const raceUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `2emg-race-${suffix}@test.com`,
        username: `u2emgrace${suffix}`,
        password: 'irrelevant-hash',
        firstName: 'Race',
        lastName: 'Tester',
        money: 1000,
      },
    });
    race.userId = raceUser.id;

    const raceHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-2emg-race-${suffix}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -200),
        age: 5,
        userId: raceUser.id,
        taskLog: { groomHorse: 0 },
      }),
    });
    race.horseId = raceHorse.id;

    const raceGroom = await prisma.groom.create({
      data: {
        name: `TestFixture-2emg-race-groom-${suffix}`,
        personality: 'gentle',
        sessionRate: 40,
        startAge: 20,
        userId: raceUser.id,
      },
    });
    race.groomId = raceGroom.id;
    await giveStaffGrowthProfile(prisma, 'groom', raceGroom.id);
    await prisma.groomAssignment.create({
      data: { groomId: raceGroom.id, foalId: raceHorse.id, userId: raceUser.id, isActive: true },
    });

    // This unrelated canonical key makes the stale reconciliation write after the
    // groom commits. Without it, the pre-fix merge can be a no-op and hide the race.
    await prisma.foalActivity.create({
      data: {
        foalId: raceHorse.id,
        day: 0,
        activityType: 'priorCanonicalTask',
        outcome: 'good',
        bondingChange: 0,
        description: 'deterministic reconciliation interleaving fixture',
        source: null,
      },
    });

    const tableBarrier = await holdLock(
      barrierClient,
      tx => tx.$executeRaw`LOCK TABLE "foal_activities" IN ACCESS EXCLUSIVE MODE`,
    );
    const settled = promise =>
      promise.then(
        value => ({ value }),
        error => ({ error }),
      );
    const reconciliation = settled(reconcileTaskLogFromActivities(raceHorse.id));
    let grooming;
    let groomSettled = false;
    try {
      // A blocked aggregate proves the reconciliation transaction has already
      // locked and read this horse, and is paused at its first canonical-log read.
      await waitForBlockedSessions(barrierClient, tableBarrier.pid, 1);

      grooming = settled(
        groomHorse({ horseId: raceHorse.id, now: new Date() }).finally(() => {
          groomSettled = true;
        }),
      );
      // Prove the groom is waiting on reconciliation's horse FOR UPDATE, not
      // merely on the table barrier that pauses reconciliation's aggregate.
      const horseLockBlock = await waitForGroomHorseLockBlock(barrierClient, tableBarrier.pid);
      const reconciliationPids = await blockedSessionPids(barrierClient, tableBarrier.pid);
      expect(reconciliationPids).toContain(Number(horseLockBlock.reconciliation_pid));
      expect(groomSettled).toBe(false);
    } finally {
      await tableBarrier.release();
    }

    const [reconciliationResult, groomingResult] = await Promise.all([reconciliation, grooming]);
    expect(reconciliationResult.error).toBeUndefined();
    expect(groomingResult.error).toBeUndefined();

    const storedHorse = await prisma.horse.findUnique({
      where: { id: raceHorse.id },
      select: { taskLog: true },
    });
    const derived = await deriveTaskCountsFromActivities(raceHorse.id);
    expect(storedHorse.taskLog).toEqual(derived);
    expect(storedHorse.taskLog).toMatchObject({ groomHorse: 1, priorCanonicalTask: 1 });
    expect(await prisma.groomInteraction.count({ where: { foalId: raceHorse.id } })).toBe(1);
    expect(
      await prisma.foalActivity.count({
        where: { foalId: raceHorse.id, activityType: 'groomHorse' },
      }),
    ).toBe(1);
  }, 120000);
});
