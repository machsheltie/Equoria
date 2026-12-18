/**
 * Equoria-ykxd6 — stale-job alerts after a process restart.
 *
 * Heartbeats live in process memory, so right after a deploy every job reads
 * as "never ran in this process". The stale-job alert must judge a job against
 * the last run recorded in CronRunLog (the durable history), not against the
 * empty in-memory heartbeat:
 *   - a weekly job that ran 2 days before the restart must NOT alert;
 *   - a weekly job that missed its slot (last recorded run older than its own
 *     interval plus grace) MUST still alert;
 *   - a job with no recorded run anywhere keeps alerting (unchanged contract).
 *
 * Real DB (the private lane database) and the real CronJobMonitor. The clock is
 * controlled through getHealthWithHistory's `now` argument. The job is the real
 * registry job `weeklySalaries` (schedule '7 0 * * 0'), so its own
 * 7-day interval + 1 h grace threshold is what the test exercises.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { CronJobMonitor } from '../services/jobs/cronJobMonitor.mjs';
import prisma from '../../packages/database/prismaClient.mjs';

const JOB = 'weeklySalaries';
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const NOW = new Date('2026-12-17T12:00:00.000Z');

const createdIds = [];

async function recordRunFinishedAt(finishedAt) {
  const row = await prisma.cronRunLog.create({
    data: {
      jobName: JOB,
      startedAt: new Date(finishedAt.getTime() - 1000),
      finishedAt,
      status: 'success',
    },
  });
  createdIds.push(row.id);
}

/** Simulates a fresh process after a deploy: new monitor, empty heartbeats. */
async function healthAfterRestart(monitor) {
  await monitor.getHealthWithHistory([JOB], { now: NOW });
  return monitor.staleAlertState.has(JOB);
}

describe('Equoria-ykxd6: stale-job alerts after a restart', () => {
  beforeAll(async () => {
    // Private lane DB: start this job's history empty so only fixtures count.
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.cronRunLog.deleteMany({ where: { id: { in: createdIds } } });
    }
  });

  it('does not alert a weekly job that ran 2 days before the restart', async () => {
    await recordRunFinishedAt(new Date(NOW.getTime() - 2 * dayMs));
    const monitor = new CronJobMonitor();
    expect(await healthAfterRestart(monitor)).toBe(false);
    expect(monitor.heartbeats.has(JOB)).toBe(false);
  });

  it('does not alert while inside the interval plus grace (7 days + 30 min since the last run)', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    await recordRunFinishedAt(new Date(NOW.getTime() - (7 * dayMs + 30 * 60 * 1000)));
    const monitor = new CronJobMonitor();
    expect(await healthAfterRestart(monitor)).toBe(false);
  });

  it('still alerts a weekly job that misses its slot (last recorded run 8 days ago)', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    await recordRunFinishedAt(new Date(NOW.getTime() - 8 * dayMs));
    const monitor = new CronJobMonitor();
    expect(await healthAfterRestart(monitor)).toBe(true);
  });

  it('keeps alerting a job with no recorded run anywhere', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    const monitor = new CronJobMonitor();
    expect(await healthAfterRestart(monitor)).toBe(true);
  });

  it('a run in this process still wins over an older DB record', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    await recordRunFinishedAt(new Date(NOW.getTime() - 8 * dayMs));
    const monitor = new CronJobMonitor();
    monitor.recordHeartbeat(JOB, {
      startedAt: new Date(NOW.getTime() - 1000),
      finishedAt: new Date(NOW.getTime() - 500),
      status: 'success',
    });
    expect(await healthAfterRestart(monitor)).toBe(false);
  });

  it('still alerts when the newest rows are errors and skips (last success 8 days ago, outside the recent-runs window)', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    await recordRunFinishedAt(new Date(NOW.getTime() - 8 * dayMs));
    const failing = ['error', 'error', 'error', 'skipped-held', 'skipped-locked', 'error'];
    for (const [i, status] of failing.entries()) {
      const finishedAt = new Date(NOW.getTime() - (i + 1) * hourMs);
      const row = await prisma.cronRunLog.create({
        data: {
          jobName: JOB,
          startedAt: new Date(finishedAt.getTime() - 1000),
          finishedAt,
          status,
          errorMessage: status === 'error' ? 'boom' : null,
        },
      });
      createdIds.push(row.id);
    }
    const monitor = new CronJobMonitor();
    expect(await healthAfterRestart(monitor)).toBe(true);
  });

  it('an in-process error does not count as a finish (DB success 8 days ago, error 1 hour ago)', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    await recordRunFinishedAt(new Date(NOW.getTime() - 8 * dayMs));
    const monitor = new CronJobMonitor();
    monitor.recordHeartbeat(JOB, {
      startedAt: new Date(NOW.getTime() - hourMs - 1000),
      finishedAt: new Date(NOW.getTime() - hourMs),
      status: 'error',
      error: 'boom',
    });
    expect(await healthAfterRestart(monitor)).toBe(true);
  });

  it('says the run history could not be read when the CronRunLog read fails', async () => {
    await prisma.cronRunLog.deleteMany({ where: { jobName: JOB } });
    const monitor = new CronJobMonitor();
    // recentRunsLimit 'many' is rejected by Prisma (take must be an integer): a real read failure.
    const health = await monitor.getHealthWithHistory([JOB], { now: NOW, recentRunsLimit: 'many' });
    expect(health.historyUnreadable).toBe(true);
    // getHealthWithHistory already alerted and set the debounce; clear it to read the alert payload.
    monitor.staleAlertState.delete(JOB);
    const alerted = monitor.evaluateStaleAlerts(health, NOW);
    expect(alerted).toHaveLength(1);
    expect(alerted[0].jobName).toBe(JOB);
    expect(alerted[0].historyUnreadable).toBe(true);
  });
});
