/**
 * Equoria-40uae.1: per-pair failures in the nightly staff familiarity pass
 * surface as a numeric top-level `errors` count in the pass result, the
 * heartbeat summary, and the persisted CronRunLog row (errorsCount + summary),
 * matching sibling nightly jobs (daily horse aging, nightly trait reveal).
 *
 * Real database, real HTTP assignments, real CronJobMonitor + advisory lock,
 * and a real PostgreSQL statement cancellation via rowLockBarrier +
 * pg_cancel_backend on one pair's relationship row. No mocks.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs
 * accrueAssignedStaffFamiliarity over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from './helpers/createTestHorse.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';
import { CronJobMonitor } from '../services/jobs/cronJobMonitor.mjs';
import dailyStaffFamiliarityJob from '../services/jobs/dailyStaffFamiliarityJob.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../utils/gameTime.mjs';
import { accrueAssignedStaffFamiliarity } from '../modules/horses/services/staffFamiliarityService.mjs';

const RUN = randomBytes(4).toString('hex');
const ORIGIN = 'http://localhost:3000';
const hourMs = 60 * 60 * 1000;
const todayIndex = gameDayIndex(new Date());
/** Noon Eastern on a past game day so fixtures are never ahead of real time. */
const pastDay = n => new Date(startOfGameDayIndex(todayIndex - 50 + n).getTime() + 12 * hourMs);

const cleanup = createCleanupTracker();
const horseIds = [];
const runLogIds = [];
/** When the current test began; afterEach collects this job's run logs from here on. */
let testStartedAt;
let user;
let token;

async function makeHorse(label) {
  return createTestHorse(
    prisma,
    {
      name: `TestFixture-40uae1-${label}-${RUN}`,
      sex: 'Mare',
      age: 15,
      userId: user.id,
      healthStatus: 'Excellent',
      bondScore: 0,
      temperament: 'Independent',
      epigeneticModifiers: { positive: [], negative: [], hidden: [] },
    },
    horseIds,
  );
}

const makeRider = (label, personality = 'methodical') =>
  prisma.rider.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae1-${label}-${RUN}`,
      personality,
      weeklyRate: 200,
      userId: user.id,
    },
  });

const makeTrainer = (label, personality = 'focused') =>
  prisma.trainer.create({
    data: {
      firstName: 'TestFixture',
      lastName: `40uae1-${label}-${RUN}`,
      personality,
      skillLevel: 'expert',
      speciality: 'Dressage',
      userId: user.id,
    },
  });

async function send(method, path, body) {
  const csrf = await fetchCsrf(app);
  const agent = request(app);
  return agent[method](path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function assignRider(riderId, horseId) {
  const res = await send('post', '/api/v1/riders/assignments', { riderId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

async function assignTrainer(trainerId, horseId) {
  const res = await send('post', '/api/v1/trainers/assignments', { trainerId, horseId });
  expect(res.status).toBe(201);
  return res.body.data;
}

const riderPair = (horseId, riderId) =>
  prisma.horseRiderRelationship.findUnique({ where: { horseRiderPair: { horseId, riderId } } });

const trainerPair = (horseId, trainerId) =>
  prisma.horseTrainerRelationship.findUnique({
    where: { horseTrainerPair: { horseId, trainerId } },
  });

beforeAll(async () => {
  const suffix = randomBytes(5).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `tf40uae1-${suffix}`,
      email: `tf40uae1-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Nightly',
      lastName: 'Errors',
      money: 100000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: [...runLogIds] } } }), 'cronRunLogs');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { userId: user.id } }), 'riderAssignments');
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { userId: user.id } }), 'trainerAssignments');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: user.id } }), 'trainers');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60_000);

beforeEach(() => {
  testStartedAt = new Date(Date.now() - 1000);
});

// A run that throws before the test body records its CronRunLog id would
// otherwise leave the row behind. Collect every row this job wrote since the
// test began, by job name and start time; the file holds the game-wide lock
// exclusive, so no other suite writes this job's rows meanwhile.
afterEach(async () => {
  const logs = await prisma.cronRunLog.findMany({
    where: {
      jobName: dailyStaffFamiliarityJob.jobName,
      startedAt: { gte: testStartedAt },
      id: { notIn: [...runLogIds] },
    },
    select: { id: true },
  });
  runLogIds.push(...logs.map(row => row.id));
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('nightly staff familiarity run-log errors count (Equoria-40uae.1)', () => {
  it('records a numeric errors count in heartbeat and CronRunLog when one pair fails on an otherwise good night', async () => {
    const failedHorse = await makeHorse('pairFail');
    const healthyHorse = await makeHorse('pairHealthy');
    const failedRider = await makeRider('pairFail');
    const healthyRider = await makeRider('pairHealthy');
    const healthyTrainer = await makeTrainer('pairHealthy');

    await assignRider(failedRider.id, failedHorse.id);
    await assignRider(healthyRider.id, healthyHorse.id);
    await assignTrainer(healthyTrainer.id, healthyHorse.id);

    const lockedRow = await riderPair(failedHorse.id, failedRider.id);
    expect(lockedRow).not.toBeNull();

    const { jobName, applyLock, lockKey } = dailyStaffFamiliarityJob;
    const monitor = new CronJobMonitor();
    const targetDay = pastDay(12);
    const firstStartedAt = new Date(Date.now() - 1000);
    const barrierClient = createBarrierClient();

    let firstResult;
    let firstRun;
    try {
      // Hold FOR UPDATE on the one target relationship row so only its
      // updateMany claim blocks behind this barrier; every other pair commits.
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "horse_rider_relationships" WHERE "id" = ${lockedRow.id} FOR UPDATE`,
      );
      try {
        firstRun = monitor.runWithHeartbeat(jobName, () => accrueAssignedStaffFamiliarity({ now: targetDay }), {
          applyLock,
          lockKey,
        });
        await barrier.waitForQueued(1);
        const queuedPids = await blockedSessionPids(barrierClient, barrier.pid);
        expect(queuedPids).toHaveLength(1);
        await barrierClient.$queryRaw`SELECT pg_cancel_backend(${queuedPids[0]}::int) AS cancelled`;
      } finally {
        await barrier.release();
      }
      firstResult = await firstRun;
    } finally {
      await Promise.allSettled([firstRun]);
      await barrierClient.$disconnect();
      const logs = await prisma.cronRunLog.findMany({
        where: { jobName, startedAt: { gte: firstStartedAt } },
        orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      runLogIds.push(...logs.map(row => row.id));
    }

    // The pass resolved, carried top-level errors = 1, and spared the healthy pairs.
    expect(firstResult.errors).toBe(1);
    expect(firstResult.rider).toMatchObject({ failed: 1, pairsUnread: false });
    expect(firstResult.trainer).toMatchObject({ failed: 0, pairsUnread: false });

    expect(await riderPair(failedHorse.id, failedRider.id)).toMatchObject({
      score: 0,
      activeAssignmentDays: 0,
    });
    expect(await riderPair(healthyHorse.id, healthyRider.id)).toMatchObject({
      score: 2,
      activeAssignmentDays: 1,
    });
    expect(await trainerPair(healthyHorse.id, healthyTrainer.id)).toMatchObject({
      score: 2,
      activeAssignmentDays: 1,
    });

    // Heartbeat and persisted CronRunLog both surface the numeric errors count.
    expect(monitor.heartbeats.get(jobName)).toMatchObject({
      status: 'success',
      summary: { errors: 1 },
      error: null,
    });
    expect(runLogIds).toHaveLength(1);
    const firstLog = await prisma.cronRunLog.findUnique({
      where: { id: runLogIds[0] },
      select: { status: true, errorsCount: true, summary: true, errorMessage: true },
    });
    expect(firstLog).toEqual({
      status: 'success',
      errorsCount: 1,
      summary: { errors: 1 },
      errorMessage: null,
    });

    // A clean rerun on the same game day catches up the missed pair and logs errors: 0.
    const secondStartedAt = new Date(Date.now() - 1000);
    const secondResult = await monitor.runWithHeartbeat(
      jobName,
      () => accrueAssignedStaffFamiliarity({ now: targetDay }),
      { applyLock, lockKey },
    );
    const secondLogs = await prisma.cronRunLog.findMany({
      where: { jobName, startedAt: { gte: secondStartedAt }, id: { notIn: runLogIds } },
      select: { id: true, status: true, errorsCount: true, summary: true, errorMessage: true },
    });
    runLogIds.push(...secondLogs.map(row => row.id));

    expect(secondResult.errors).toBe(0);
    expect(secondResult.rider).toMatchObject({ failed: 0, pairsUnread: false });
    expect(secondResult.trainer).toMatchObject({ failed: 0, pairsUnread: false });
    expect(await riderPair(failedHorse.id, failedRider.id)).toMatchObject({
      score: 2,
      activeAssignmentDays: 1,
    });
    expect(monitor.heartbeats.get(jobName)).toMatchObject({
      status: 'success',
      summary: { errors: 0 },
      error: null,
    });
    expect(secondLogs).toHaveLength(1);
    expect(secondLogs[0]).toMatchObject({
      status: 'success',
      errorsCount: 0,
      summary: { errors: 0 },
      errorMessage: null,
    });
  }, 60_000);
});
