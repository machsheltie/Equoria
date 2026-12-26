/**
 * A scheduled job that could not start gets another try, and one noticed a few seconds late still
 * runs (Equoria-k8gaf).
 *
 * Real database, the app's own three-connection pool, real node-cron tasks. The pool is filled
 * with transactions of the test's own, always released in `finally`; what another server or the
 * Owner does meanwhile goes through a second client. A late server is this process, blocked.
 *
 * Game-wide suite lock exclusive: holds the nightly jobs, and runs the rider and trainer job and
 * the staff pay job over every player's rows. The run logged for a past week would also make that
 * pay week payable for a suite beside it (gameWasDown, staffPayWeeks.mjs); its test removes it.
 *
 * @gameWideLock exclusive
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import prisma from '../../packages/database/prismaClient.mjs';
import { getPoolConfig } from '../../packages/database/dbPoolConfig.mjs';
import cronJobService from '../services/cronJobs.mjs';
import * as cronJobStart from '../services/jobs/cronJobStart.mjs';
import riderTrainerJob from '../services/jobs/weeklyRiderTrainerCareerJob.mjs';
import { settleStaffPayWeeks } from '../services/jobs/impl/staffPayWeeks.mjs';
import * as grooms from '../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { restoreHold, snapshotHold } from '../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { jobNameToLockKey } from '../utils/cronLock.mjs';
import { startOfGameWeek } from '../utils/gameTime.mjs';
import logger from '../utils/logger.mjs';
import { createBarrierClient, openRowLockBarrier } from './helpers/rowLockBarrier.mjs';
import { waitUntilClock } from './helpers/waitUntilClock.mjs';

const prefix = 'TestFixture-startRetry';
const poolSize = getPoolConfig(process.env).connection_limit;
/** A try gives up after 5 s; by now the first one has, and the second has not begun. */
const firstTryOverMs = 6_000;
const retryAfterMs = 2_500;
const testMs = 60_000;

const otherServer = createBarrierClient();
const groomSide = grooms.createGroomPayFixtures(prefix);
const tasks = [];
let suiteStart;
let holdBefore;
let jobName;
let warn;

beforeAll(async () => {
  suiteStart = new Date();
  holdBefore = await snapshotHold();
});

beforeEach(async () => {
  jobName = `${prefix}-${randomBytes(4).toString('hex')}`;
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  warn = jest.spyOn(logger, 'warn');
});

afterEach(async () => {
  warn.mockRestore();
  for (const task of tasks.splice(0)) {
    await task.destroy();
  }
});

afterAll(async () => {
  try {
    await restoreHold(holdBefore);
    await prisma.cronRunLog.deleteMany({ where: { jobName: { startsWith: prefix } } });
    await prisma.cronRunLog.deleteMany({
      where: {
        jobName: { in: [riderTrainerJob.jobName, 'staffPayCatchUp', 'payrollFailure'] },
        startedAt: { gte: suiteStart },
      },
    });
    await groomSide.cleanup.run();
  } finally {
    await otherServer.$disconnect();
  }
}, testMs);

/** Every connection of the app's pool but `but`, each in an open transaction until `release()`. */
async function fillPool({ but = 0 } = {}) {
  let open;
  const gate = new Promise(resolve => {
    open = resolve;
  });
  const holders = Array.from({ length: poolSize - but }, () => {
    let entered;
    const holding = new Promise(resolve => {
      entered = resolve;
    });
    const done = prisma.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT 1`;
        entered();
        await gate;
      },
      { maxWait: 20_000, timeout: testMs },
    );
    // `done` settles first only when it failed.
    return { done, holding: Promise.race([holding, done]) };
  });
  const release = async () => {
    open();
    await Promise.all(holders.map(({ done }) => done));
  };
  try {
    await Promise.all(holders.map(({ holding }) => holding));
  } catch (error) {
    open();
    await Promise.allSettled(holders.map(({ done }) => done));
    throw error;
  }
  return { release };
}

/** Run `during` with no connection free for the app; the pool is free again afterwards. */
async function whilePoolIsFull(during, options) {
  const pool = await fillPool(options);
  try {
    return await during();
  } finally {
    await pool.release();
  }
}

/** A started run and how it ends, so a rejection never goes unhandled while the test waits. */
const watch = run =>
  run.then(
    result => ({ result }),
    error => ({ error }),
  );

async function until(what, isTrue, withinMs = 25_000) {
  const deadline = Date.now() + withinMs;
  while (!(await isTrue())) {
    if (Date.now() > deadline) {
      throw new Error(`waited ${withinMs} ms for: ${what}`);
    }
    await sleep(25);
  }
}

const warningsNaming = name => warn.mock.calls.map(([message]) => String(message)).filter(text => text.includes(name));
const runsOf = name =>
  prisma.cronRunLog.findMany({ where: { jobName: name, startedAt: { gte: suiteStart } }, orderBy: { id: 'asc' } });
const statusesOf = async name => (await runsOf(name)).map(row => row.status);

/** A run whose first try finds the pool full and whose second finds it free. */
async function runWithOneFailedStart(handler, { retries = 1, meanwhile = async () => {} } = {}) {
  let ending;
  await whilePoolIsFull(async () => {
    ending = watch(
      cronJobService.runWithHeartbeat(jobName, handler, {
        applyLock: true,
        startRetryDelaysMs: Array(retries).fill(retryAfterMs),
      }),
    );
    await meanwhile();
    await sleep(firstTryOverMs);
  });
  return ending;
}

describe('a job whose transaction cannot start', () => {
  it(
    'runs once when a connection comes free, with one warning, and keeps no connection',
    async () => {
      const handler = jest.fn(async () => ({ totalProcessed: 7 }));

      const { result, error } = await runWithOneFailedStart(handler);

      expect(error).toBeUndefined();
      expect(result).toEqual({ totalProcessed: 7 });
      expect(handler).toHaveBeenCalledTimes(1);
      expect(await statusesOf(jobName)).toEqual(['success']);
      const warnings = warningsNaming(jobName);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/started on try 2 after [78] s/);
      // Every connection is free: as many transactions as the pool holds are open at once.
      await (await fillPool()).release();
    },
    testMs,
  );

  it(
    'says which other jobs were running',
    async () => {
      const other = `${jobName}-other`;
      cronJobService.recordHeartbeat(other, { startedAt: new Date(), status: 'running' });
      try {
        await runWithOneFailedStart(async () => null);
      } finally {
        cronJobService.heartbeats.delete(other);
      }
      expect(warningsNaming(other)).toHaveLength(1);
    },
    testMs,
  );

  it(
    'never starts: one warning, the database error, one failed run on record',
    async () => {
      const handler = jest.fn(async () => null);
      let ending;
      await whilePoolIsFull(async () => {
        ending = watch(
          cronJobService.runWithHeartbeat(jobName, handler, { applyLock: true, startRetryDelaysMs: [200, 200] }),
        );
        // The warning is there while the pool is still full, when no row can be written.
        await until('the warning', () => warningsNaming(jobName).length > 0);
      });
      const { error } = await ending;

      expect(error?.code).toBe('P2028');
      expect(error?.message).toMatch(/Unable to start a transaction/);
      expect(handler).not.toHaveBeenCalled();
      expect(warningsNaming(jobName)).toHaveLength(1);
      expect(warningsNaming(jobName)[0]).toMatch(/did not start in 3 tries/);
      expect(await statusesOf(jobName)).toEqual(['error']);
    },
    testMs,
  );

  it(
    'is skipped when the Owner holds the jobs while it waits',
    async () => {
      const handler = jest.fn(async () => null);
      const { result, error } = await runWithOneFailedStart(handler, {
        meanwhile: () => otherServer.gameControl.create({ data: { id: 1, jobsHeld: true, heldAt: new Date() } }),
      });

      expect({ result, error }).toEqual({ result: null });
      expect(handler).not.toHaveBeenCalled();
      expect(await statusesOf(jobName)).toEqual(['skipped-held']);
      expect(warningsNaming(jobName)).toHaveLength(1);
    },
    testMs,
  );

  it(
    'is skipped, without a third try, when another server has the job by then',
    async () => {
      const handler = jest.fn(async () => null);
      let lock;
      try {
        const { result, error } = await runWithOneFailedStart(handler, {
          retries: 2,
          meanwhile: async () => {
            lock = await openRowLockBarrier(
              otherServer,
              tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${jobNameToLockKey(jobName)}::bigint)`,
            );
          },
        });
        expect({ result, error }).toEqual({ result: null });
      } finally {
        await lock?.release();
      }
      expect(handler).not.toHaveBeenCalled();
      expect(await statusesOf(jobName)).toEqual(['skipped-locked']);
      expect(warningsNaming(jobName)).toHaveLength(1);
      expect(warningsNaming(jobName)[0]).toMatch(/started on try 2 /);
    },
    testMs,
  );

  it(
    'ages staff one year when another server ran the career job meanwhile',
    async () => {
      // Begun seconds before Monday 00:00 Eastern, the two runs would fall in two game weeks.
      const soon = new Date(Date.now() + 2 * testMs);
      if (startOfGameWeek(soon, 1) > new Date()) {
        await waitUntilClock(startOfGameWeek(soon, 1).getTime());
      }
      const player = await groomSide.makePlayer();
      const rider = await prisma.rider.create({
        data: {
          userId: player.id,
          firstName: 'TestFixture',
          lastName: jobName,
          personality: 'methodical',
          careerWeeks: 5,
        },
      });
      const run = options =>
        cronJobService.runWithHeartbeat(riderTrainerJob.jobName, () => riderTrainerJob.run(cronJobService), {
          applyLock: true,
          lockKey: riderTrainerJob.lockKey,
          ...options,
        });
      try {
        let waiting;
        await whilePoolIsFull(async () => {
          waiting = watch(run({ startRetryDelaysMs: [15_000] }));
          await sleep(firstTryOverMs);
        });
        await run();
        expect(await prisma.rider.findUnique({ where: { id: rider.id } })).toMatchObject({ careerWeeks: 6 });

        expect((await waiting).error).toBeUndefined();
        expect(warningsNaming(riderTrainerJob.jobName)).toHaveLength(1);
        expect(await statusesOf(riderTrainerJob.jobName)).toEqual(['success', 'success']);
        expect(await prisma.rider.findUnique({ where: { id: rider.id } })).toMatchObject({ careerWeeks: 6 });
        expect(await prisma.staffCareerTick.count({ where: { staffKind: 'rider', staffId: rider.id } })).toBe(1);
      } finally {
        await prisma.staffCareerTick.deleteMany({ where: { staffKind: 'rider', staffId: rider.id } });
        await prisma.rider.delete({ where: { id: rider.id } });
      }
    },
    2 * testMs,
  );

  it(
    'is tried again on the real schedule and at server start, with the real delays',
    async () => {
      let ending;
      await whilePoolIsFull(async () => {
        ending = watch(cronJobService.catchUpStaffPayAtStart());
        await sleep(firstTryOverMs);
      });
      expect((await ending).error).toBeUndefined();
      expect(await statusesOf('staffPayCatchUp')).toEqual(['success']);
      expect(warningsNaming('staffPayCatchUp')[0]).toMatch(/started on try 2 after 1[56] s/);
    },
    testMs,
  );
});

describe('a job that began is never tried again', () => {
  const startRetryDelaysMs = [10, 10];

  it(
    'when it throws',
    async () => {
      const handler = jest.fn(async () => {
        throw new Error('halfway');
      });
      const { error } = await watch(
        cronJobService.runWithHeartbeat(jobName, handler, { applyLock: true, startRetryDelaysMs }),
      );
      expect(error?.message).toBe('halfway');
      expect(handler).toHaveBeenCalledTimes(1);
      expect(warningsNaming(jobName)).toEqual([]);
      expect(await statusesOf(jobName)).toEqual(['error']);
    },
    testMs,
  );

  it(
    'when a transaction of its own could not start',
    async () => {
      // One connection is free: the job takes it, and its handler finds none.
      const handler = jest.fn(() => prisma.$transaction(async () => null, { maxWait: 100 }));
      const { error } = await whilePoolIsFull(
        () => watch(cronJobService.runWithHeartbeat(jobName, handler, { applyLock: true, startRetryDelaysMs })),
        { but: 1 },
      );
      expect(error?.code).toBe('P2028');
      expect(handler).toHaveBeenCalledTimes(1);
      expect(warningsNaming(jobName)).toEqual([]);
      expect(await statusesOf(jobName)).toEqual(['error']);
    },
    testMs,
  );

  it(
    'and one that could not start is not either, when nobody asked for it (the Owner pressing run)',
    async () => {
      const handler = jest.fn(async () => null);
      let ending;
      await whilePoolIsFull(async () => {
        ending = watch(cronJobService.runWithHeartbeat(jobName, handler, { applyLock: true }));
        await sleep(firstTryOverMs);
      });
      expect((await ending).error?.code).toBe('P2028');
      expect(handler).not.toHaveBeenCalled();
      expect(warningsNaming(jobName)).toEqual([]);
      expect(await statusesOf(jobName)).toEqual(['error']);
    },
    testMs,
  );
});

describe('a run the server noticed late', () => {
  /** Schedule one job of this test, due at `second` of each minute, or every second. */
  function schedule(second, options = {}) {
    const handler = jest.fn(async () => null);
    const task = cronJobStart.scheduleCronJob({
      jobName,
      schedule: `${second} * * * * *`,
      start: () => cronJobService.runWithHeartbeat(jobName, handler, { applyLock: true }),
      persistRunLog: entry => cronJobService.persistRunLog(entry),
      ...options,
    });
    tasks.push(task);
    task.start();
    return handler;
  }
  const nextSecond = () => new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000);
  /** The whole server does nothing until `instant`. */
  const freezeUntil = instant =>
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.max(0, instant.getTime() - Date.now()));
  const after = (instant, ms) => new Date(instant.getTime() + ms);

  it(
    '3 seconds late: it still runs, once',
    async () => {
      const due = nextSecond();
      const handler = schedule(due.getUTCSeconds());
      freezeUntil(after(due, 3_200));

      await until('the run', async () => (await runsOf(jobName)).length > 0, 5_000);
      expect(handler).toHaveBeenCalledTimes(1);
      expect(await statusesOf(jobName)).toEqual(['success']);
      expect(warningsNaming(jobName)).toEqual([]);
    },
    testMs,
  );

  it(
    'later than allowed: no run, one warning, one record dated when it was noticed',
    async () => {
      const due = nextSecond();
      const handler = schedule(due.getUTCSeconds(), { lateStartToleranceMs: 1_000 });
      freezeUntil(after(due, 3_200));
      const noticed = new Date();

      await until('the record', async () => (await runsOf(jobName)).length > 0, 5_000);
      const [row, ...more] = await runsOf(jobName);
      expect(more).toEqual([]);
      expect(row).toMatchObject({
        status: 'skipped-late',
        summary: { missedRuns: 1, firstDueAt: due.toISOString(), lastDueAt: due.toISOString() },
      });
      expect(row.startedAt.getTime()).toBeGreaterThanOrEqual(noticed.getTime());
      expect(row.finishedAt).toEqual(row.startedAt);
      expect(handler).not.toHaveBeenCalled();
      expect(warningsNaming(jobName)).toHaveLength(1);
      // Not a run: the job's last run on the health page is still the one before.
      expect(cronJobService.heartbeats.has(jobName)).toBe(false);
    },
    testMs,
  );

  it(
    'several missed in one freeze: one record that counts them',
    async () => {
      const due = nextSecond();
      schedule('*');
      freezeUntil(after(due, 3_200));

      const late = async () => (await runsOf(jobName)).filter(row => row.status === 'skipped-late');
      await until('the record', async () => (await late()).length > 0, 5_000);
      const [row, ...more] = await late();
      expect(more).toEqual([]);
      expect(row.summary.missedRuns).toBeGreaterThanOrEqual(3);
      expect(new Date(row.summary.lastDueAt) - new Date(row.summary.firstDueAt)).toBe(
        (row.summary.missedRuns - 1) * 1000,
      );
    },
    testMs,
  );

  it(
    'due while the game was down, noticed weeks later: those weeks stay free of staff pay',
    async () => {
      const player = await groomSide.makePlayer();
      const groom = await groomSide.makeGroom(player, { startedAt: grooms.dayOf(grooms.weeksAgo(4), 3) });
      const { dayOf, keyOf, weeksAgo } = grooms;
      const stopped = dayOf(weeksAgo(3), 4);
      const lastRunBefore = await prisma.cronRunLog.create({
        data: { jobName, startedAt: stopped, finishedAt: stopped, status: 'success' },
      });
      try {
        await cronJobStart.recordMissedRuns({
          jobName,
          dueTimes: [dayOf(weeksAgo(2), 1), dayOf(weeksAgo(1), 1)],
          noticedAt: new Date(),
          persistRunLog: entry => cronJobService.persistRunLog(entry),
        });
        expect(await statusesOf(jobName)).toEqual(['skipped-late']);

        await settleStaffPayWeeks(new Date(), { userId: player.id });

        // The week it stopped in went unpaid while it ran; the two after it are nobody's debt.
        expect(await grooms.payRows(player)).toEqual([['missedInsufficientFunds', keyOf(weeksAgo(3))]]);
        expect(await grooms.markOf(groom)).toBe(keyOf(weeksAgo(3)));
      } finally {
        await prisma.cronRunLog.delete({ where: { id: lastRunBefore.id } });
      }
    },
    testMs,
  );
});
