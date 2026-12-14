/**
 * Equoria-qair0: the cron runner calls every registry job as `run(cronService)`. The owed
 * weekly rewards job read its first argument as an options bag, so the service handed to it
 * leaked `userIds` and `now` (a function on the real service, a Proxy member elsewhere) into
 * the owed-row query and Prisma rejected `userId: { in: <function> }`. Drives the job through
 * the real registry entry and the real CronJobMonitor, with the real cron service as the
 * argument, the way cronJobs.mjs does. Real database, no mocks.
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { CronJobMonitor } from '../services/jobs/cronJobMonitor.mjs';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import cronJobService from '../services/cronJobs.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const runLogIds = [];
const startedAt = new Date(Date.now() - 1000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: [...runLogIds] } } }), 'cronRunLogs');
afterAll(() => cleanup.run(), 60_000);

describe('owed weekly rewards job through the real registry runner (Equoria-qair0)', () => {
  it('runs with the cron service as its argument and no userIds, and records success', async () => {
    const job = cronJobRegistry.find(entry => entry.jobName === 'owedWeeklyRewards');
    expect(job).toBeDefined();
    // The service the real runner passes exposes callable members; a function must never be
    // mistaken for the player filter.
    cronJobService.userIds = () => [];
    cronJobService.now = () => new Date();
    try {
      const monitor = new CronJobMonitor();
      const result = await monitor.runWithHeartbeat(job.jobName, () => job.run(cronJobService), {
        applyLock: job.applyLock,
        lockKey: job.lockKey,
      });
      expect(result).toEqual({ granted: expect.any(Number), errors: expect.any(Number) });
      expect(monitor.heartbeats.get(job.jobName)).toMatchObject({ status: 'success' });
    } finally {
      delete cronJobService.userIds;
      delete cronJobService.now;
      const logs = await prisma.cronRunLog.findMany({
        where: { jobName: job.jobName, startedAt: { gte: startedAt } },
        select: { id: true },
      });
      runLogIds.push(...logs.map(row => row.id));
    }
  });
});
