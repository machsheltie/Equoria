/**
 * Equoria-cmw85.9 — the four cronJobService-registry jobs (weeklySalaries,
 * tokenCleanup, foaling, riderTrainerRetirement) used to run
 * only under an advisory lock: no heartbeat, no CronRunLog row, and
 * /api/v1/staff/server-health/job-health never listed them, so a silent stall of the salary job
 * raised no signal.
 *
 * Real node-cron tasks, real DB, no mocks. The scheduled callback is invoked
 * through node-cron's own `execute()`, so this proves the wiring the scheduler
 * uses, not a helper the scheduler might bypass.
 *
 * Game-wide suite lock exclusive (Equoria-umw66): initializeCronJobs() starts
 * every registry job on its real-clock schedule, and the scheduled token
 * cleanup it executes deletes expired refresh tokens of every player.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { initializeCronJobs, stopCronJobs } from '../services/cronJobService.mjs';
import cronJobService from '../services/cronJobs.mjs';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import { jobAlertThresholdMs } from '../services/jobs/cronJobMonitor.mjs';
import { withAdvisoryLock } from '../utils/cronLock.mjs';
import { snapshotCronSingleton, restoreCronSingleton } from './helpers/cronSingletonIsolation.mjs';

const registryNames = ['weeklySalaries', 'tokenCleanup', 'foaling', 'riderTrainerRetirement'];
const serviceRegistry = registryNames.map(name => cronJobRegistry.find(job => job.jobName === name));

describe('cronJobService registry heartbeat coverage (Equoria-cmw85.9)', () => {
  let cronSnapshot;
  let suiteStart;

  beforeAll(() => {
    cronSnapshot = snapshotCronSingleton();
    suiteStart = new Date();
    cronJobService.heartbeats.clear();
  });

  afterAll(async () => {
    stopCronJobs();
    // Only the rows this suite's own scheduled run wrote (name + start window).
    await prisma.cronRunLog.deleteMany({
      where: { jobName: { in: registryNames }, startedAt: { gte: suiteStart } },
    });
    restoreCronSingleton(cronSnapshot);
  });

  afterEach(() => {
    stopCronJobs();
  });

  it('every registry descriptor has a deadline read from its schedule', () => {
    for (const job of serviceRegistry) {
      expect({ jobName: job.jobName, ok: jobAlertThresholdMs[job.jobName] > 0 }).toEqual({
        jobName: job.jobName,
        ok: true,
      });
    }
  });

  it('cron health lists all four registry jobs once the service is initialised', () => {
    initializeCronJobs();
    const health = cronJobService.getHealth();
    for (const jobName of registryNames) {
      expect(health.jobs).toHaveProperty(jobName);
      expect(health.jobs[jobName].stalenessMs).toBe(jobAlertThresholdMs[jobName]);
    }
  });

  it('a scheduled registry run records a heartbeat and a CronRunLog row', async () => {
    initializeCronJobs();
    const task = cronJobService.jobs.get('tokenCleanup');
    expect(task).toBeDefined();

    await task.execute();

    const health = await cronJobService.getHealthWithHistory({ recentRunsLimit: 5 });
    expect(health.jobs.tokenCleanup.status).toBe('success');
    expect(health.jobs.tokenCleanup.stale).toBe(false);
    expect(health.jobs.tokenCleanup.lockHeld).toBe(false);
    expect(health.jobs.tokenCleanup.lastLockAcquired).toBe(true);

    const rows = await prisma.cronRunLog.findMany({
      where: { jobName: 'tokenCleanup', startedAt: { gte: suiteStart } },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('success');
  });

  it('scheduled token cleanup respects the established lock held by an older replica', async () => {
    initializeCronJobs();
    const task = cronJobService.jobs.get('tokenCleanup');

    const holder = await withAdvisoryLock('cronJobService:tokenCleanup', () => task.execute());
    expect(holder.acquired).toBe(true);
    expect(cronJobService.heartbeats.get('tokenCleanup').status).toBe('skipped-locked');
  });
});
