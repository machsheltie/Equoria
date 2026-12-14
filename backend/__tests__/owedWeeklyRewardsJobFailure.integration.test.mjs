/**
 * Equoria-m1wpx (Codex round-1214c, P1): a fatal failure of the owed weekly rewards job
 * (the owed-row query itself failing, so no player is paid) must reach the cron monitor as
 * a failure. The job used to catch it and return an error object, so the monitor recorded
 * `status: 'success'` and Server Health cleared its stale/failure state.
 *
 * Real database, real CronJobMonitor with the job's own advisory lock, real CronRunLog row.
 * The failure is real: the owed-row query is handed a user filter Prisma rejects, so the
 * genuine findMany inside grantOwedWeeklyRewards throws before any row is read. No mocks.
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import prisma from '../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { CronJobMonitor } from '../services/jobs/cronJobMonitor.mjs';
import owedWeeklyRewardsJob, { runOwedWeeklyRewards } from '../services/jobs/owedWeeklyRewardsJob.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const runLogIds = [];
let testStartedAt = new Date(Date.now() - 1000);

afterEach(async () => {
  const { rss } = process.memoryUsage();
  const logs = await prisma.cronRunLog.findMany({
    where: {
      jobName: owedWeeklyRewardsJob.jobName,
      startedAt: { gte: testStartedAt },
      id: { notIn: [...runLogIds] },
    },
    select: { id: true },
  });
  runLogIds.push(...logs.map(row => row.id));
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
}, 60_000);

cleanup.add(() => prisma.cronRunLog.deleteMany({ where: { id: { in: [...runLogIds] } } }), 'cronRunLogs');
afterAll(() => cleanup.run(), 60_000);

describe('owed weekly rewards job fatal failure reaches the cron monitor (Equoria-m1wpx)', () => {
  it('records an error heartbeat and CronRunLog row, and rethrows, when the owed-row query fails', async () => {
    testStartedAt = new Date(Date.now() - 1000);
    const monitor = new CronJobMonitor();
    const { jobName, applyLock, lockKey } = owedWeeklyRewardsJob;

    await expect(
      monitor.runWithHeartbeat(jobName, () => runOwedWeeklyRewards({ userIds: [12345] }), {
        applyLock,
        lockKey,
      }),
    ).rejects.toMatchObject({ message: expect.any(String) });

    expect(monitor.heartbeats.get(jobName)).toMatchObject({ status: 'error' });
    expect(monitor.heartbeats.get(jobName).error).toEqual(expect.any(String));

    const logs = await prisma.cronRunLog.findMany({
      where: { jobName, startedAt: { gte: testStartedAt } },
    });
    runLogIds.push(...logs.map(row => row.id));
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe('error');
    expect(logs[0].errorMessage).toEqual(expect.any(String));
  });

  it('still records success when the job runs with nothing owed to the filtered player', async () => {
    testStartedAt = new Date(Date.now() - 1000);
    const monitor = new CronJobMonitor();
    const { jobName, applyLock, lockKey } = owedWeeklyRewardsJob;

    const result = await monitor.runWithHeartbeat(
      jobName,
      () => runOwedWeeklyRewards({ userIds: ['00000000-0000-4000-8000-000000000000'] }),
      { applyLock, lockKey },
    );

    expect(result).toEqual({ granted: 0, errors: 0 });
    expect(monitor.heartbeats.get(jobName)).toMatchObject({ status: 'success' });
  });
});
