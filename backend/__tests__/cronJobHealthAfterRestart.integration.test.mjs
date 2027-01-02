/**
 * Equoria-kjzys — the job-health snapshot agrees with the stale-job alert after
 * a process restart.
 *
 * The alert (Equoria-ykxd6) judges a job by its newest SUCCESSFUL CronRunLog
 * finish when the in-memory heartbeat is empty. getHealthWithHistory must use
 * the same source, so the staff job-health page and the alert say the same thing:
 *   - a weekly job that succeeded 2 days before the restart is fresh and shows
 *     that finish, not 'never-run';
 *   - a job whose last success is 9 days old is stale, with that finish shown;
 *   - a job with no success anywhere stays 'never-run' and stale;
 *   - error/skip rows (late starts included) never count as a successful finish,
 *     so they do not move the deadline;
 *   - Equoria-cmuj7: the status and last finish shown are those of the newest
 *     finished run, success or not, as before the restart. A late start that
 *     never ran ('skipped-late') is not a run; this process's own run wins;
 *   - one deadline for both (Q-DESK-938 A): the schedule's interval plus grace,
 *     so the page says stale exactly when the alert fires, for every job;
 *   - a job seen fresh clears the alert debounce, so the next real miss alerts.
 *
 * Real DB (the private lane database) and the real CronJobMonitor. The clock is
 * controlled through the `now` argument. The jobs are the real registry jobs.
 *
 * Game-wide suite lock exclusive: the every-job deadline cases delete and write
 * the CronRunLog history of every registry job, which other files read and write.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { CronJobMonitor, jobAlertThresholdMs } from '../services/jobs/cronJobMonitor.mjs';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import prisma from '../../packages/database/prismaClient.mjs';

const jobName = 'weeklySalaries';
const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;
const nowDate = new Date('2026-12-17T12:00:00.000Z');

const minuteMs = 60 * 1000;
const jobNames = cronJobRegistry.map(job => job.jobName);

const createdIds = [];

async function recordRun(finishedAt, status = 'success', name = jobName) {
  const row = await prisma.cronRunLog.create({
    data: {
      jobName: name,
      startedAt: new Date(finishedAt.getTime() - 1000),
      finishedAt,
      status,
      errorMessage: status === 'error' ? 'boom' : null,
    },
  });
  createdIds.push(row.id);
}

async function clearHistory(names = [jobName]) {
  await prisma.cronRunLog.deleteMany({ where: { jobName: { in: names } } });
}

describe('Equoria-kjzys: job-health snapshot after a restart', () => {
  beforeAll(async () => {
    await clearHistory();
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.cronRunLog.deleteMany({ where: { id: { in: createdIds } } });
    }
  });

  it('shows a weekly job that succeeded 2 days ago as fresh, with that finish', async () => {
    await clearHistory();
    const finishedAt = new Date(nowDate.getTime() - 2 * dayMs);
    await recordRun(finishedAt);
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([jobName], { now: nowDate });
    const block = health.jobs[jobName];

    expect(block.status).toBe('success');
    expect(block.stale).toBe(false);
    expect(block.lastFinishedAt).toBe(finishedAt.toISOString());
    expect(health.anyStale).toBe(false);
    expect(monitor.staleAlertState.has(jobName)).toBe(false);
  });

  it('shows a job whose last success is 9 days old as stale, and the alert fires too', async () => {
    await clearHistory();
    const finishedAt = new Date(nowDate.getTime() - 9 * dayMs);
    await recordRun(finishedAt);
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([jobName], { now: nowDate });
    const block = health.jobs[jobName];

    expect(block.stale).toBe(true);
    expect(block.lastFinishedAt).toBe(finishedAt.toISOString());
    expect(health.anyStale).toBe(true);
    expect(monitor.staleAlertState.has(jobName)).toBe(true);
  });

  it('keeps a job with no success anywhere as never-run and stale', async () => {
    await clearHistory();
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([jobName], { now: nowDate });
    const block = health.jobs[jobName];

    expect(block.status).toBe('never-run');
    expect(block.lastFinishedAt).toBeNull();
    expect(block.stale).toBe(true);
    expect(health.anyStale).toBe(true);
  });

  it('does not count recent error rows as a finish (last success 9 days ago)', async () => {
    await clearHistory();
    await recordRun(new Date(nowDate.getTime() - 9 * dayMs));
    await recordRun(new Date(nowDate.getTime() - 1 * hourMs), 'error');
    await recordRun(new Date(nowDate.getTime() - 2 * hourMs), 'skipped-held');
    await recordRun(new Date(nowDate.getTime() - 3 * hourMs), 'skipped-late');
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([jobName], { now: nowDate });
    expect(health.jobs[jobName].stale).toBe(true);

    // The alert and the snapshot agree on the same finish.
    monitor.staleAlertState.delete(jobName);
    const alerted = monitor.evaluateStaleAlerts(health, nowDate);
    expect(alerted.map(a => a.jobName)).toEqual([jobName]);
    // Equoria-cmuj7: lastFinishedAt is now the failed run's; the alert's finish is
    // the last success.
    expect(alerted[0].lastFinishedAt).toBe(health.jobs[jobName].lastSuccessAt);
  });

  it('a job seen fresh clears the alert debounce so a later real miss alerts again', async () => {
    await clearHistory();
    const monitor = new CronJobMonitor();
    // An earlier stale streak left the debounce set (e.g. a history-read blip).
    monitor.staleAlertState.set(jobName, nowDate.getTime() - hourMs);
    await recordRun(new Date(nowDate.getTime() - 2 * dayMs));

    const fresh = await monitor.getHealthWithHistory([jobName], { now: nowDate });
    expect(fresh.jobs[jobName].stale).toBe(false);
    expect(monitor.staleAlertState.has(jobName)).toBe(false);

    // Later the job misses its slot: the alert must fire again.
    const later = new Date(nowDate.getTime() + 9 * dayMs);
    const missed = await monitor.getHealthWithHistory([jobName], { now: later });
    expect(missed.jobs[jobName].stale).toBe(true);
    expect(monitor.staleAlertState.has(jobName)).toBe(true);
  });

  it.each([
    ['dailyHorseAging', 27 * hourMs],
    ['weeklySalaries', 7.5 * dayMs],
  ])('page and alert both call %s late past its deadline', async (name, age) => {
    await clearHistory([name]);
    await recordRun(new Date(nowDate.getTime() - age), 'success', name);
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([name], { now: nowDate });

    expect(health.jobs[name].stale).toBe(true);
    expect(monitor.staleAlertState.has(name)).toBe(true);
  });

  it.each([
    ['one minute inside', -minuteMs, false],
    ['one minute past', minuteMs, true],
  ])('%s its deadline, every job reads the same on the page and in the alert', async (_name, offset, late) => {
    await clearHistory(jobNames);
    for (const name of jobNames) {
      await recordRun(new Date(nowDate.getTime() - jobAlertThresholdMs[name] - offset), 'success', name);
    }
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory(jobNames, { now: nowDate });

    const stale = jobNames.filter(name => health.jobs[name].stale);
    expect(stale).toEqual(late ? jobNames : []);
    expect([...monitor.staleAlertState.keys()]).toEqual(stale);
  });

  it('does not count the daily catch-up as the Sunday pay job, though both share a lock', async () => {
    const catchUp = 'staffPayCatchUp';
    await clearHistory([jobName, catchUp]);
    await recordRun(new Date(nowDate.getTime() - 9 * dayMs));
    await recordRun(new Date(nowDate.getTime() - hourMs), 'success', catchUp);
    const monitor = new CronJobMonitor();

    const health = await monitor.getHealthWithHistory([jobName, catchUp], { now: nowDate });

    expect(health.jobs[jobName].stale).toBe(true);
    expect(health.jobs[catchUp].stale).toBe(false);
    expect([...monitor.staleAlertState.keys()]).toEqual([jobName]);
  });

  describe('Equoria-cmuj7: the latest run, not the latest success, is what the page shows', () => {
    const ago = ms => new Date(nowDate.getTime() - ms);
    const read = async (monitor = new CronJobMonitor()) =>
      (await monitor.getHealthWithHistory([jobName], { now: nowDate })).jobs[jobName];

    it.each(['error', 'skipped-held', 'skipped-locked'])(
      'shows a %s run that came after a success, and keeps the deadline on the success',
      async status => {
        await clearHistory();
        await recordRun(ago(2 * dayMs));
        await recordRun(ago(hourMs), status);

        const block = await read();

        expect(block.status).toBe(status);
        expect(block.lastFinishedAt).toBe(ago(hourMs).toISOString());
        expect(block.lastSuccessAt).toBe(ago(2 * dayMs).toISOString());
        expect(block.stale).toBe(false);
      },
    );

    it('shows a failed run of a job that has never succeeded, still overdue', async () => {
      await clearHistory();
      await recordRun(ago(hourMs), 'error');

      const block = await read();

      expect(block.status).toBe('error');
      expect(block.lastFinishedAt).toBe(ago(hourMs).toISOString());
      expect(block.lastSuccessAt).toBeNull();
      expect(block.stale).toBe(true);
    });

    it('does not take a late start that never ran for the latest run', async () => {
      await clearHistory();
      await recordRun(ago(2 * dayMs));
      await recordRun(ago(hourMs), 'skipped-late');

      const block = await read();

      expect(block.status).toBe('success');
      expect(block.lastFinishedAt).toBe(ago(2 * dayMs).toISOString());
    });

    it('finds the latest run behind more late starts than the recent-runs list holds', async () => {
      await clearHistory();
      await recordRun(ago(10 * hourMs), 'error');
      for (let i = 1; i <= 6; i += 1) {
        await recordRun(ago(i * hourMs), 'skipped-late');
      }

      const block = await read();

      expect(block.status).toBe('error');
      expect(block.lastFinishedAt).toBe(ago(10 * hourMs).toISOString());
    });

    it('shows a run still going in this process over the failed one on record', async () => {
      await clearHistory();
      await recordRun(ago(2 * dayMs));
      await recordRun(ago(hourMs), 'error');
      const monitor = new CronJobMonitor();
      monitor.recordHeartbeat(jobName, { startedAt: ago(minuteMs), status: 'running' });

      const block = await read(monitor);

      expect(block.status).toBe('running');
      expect(block.lastStartedAt).toBe(ago(minuteMs).toISOString());
      expect(block.lastFinishedAt).toBeNull();
    });

    it.each([
      ['success', 'error'],
      ['error', 'success'],
    ])("shows this process's newer %s over an older %s on record", async (live, recorded) => {
      await clearHistory();
      await recordRun(ago(2 * hourMs), recorded);
      const monitor = new CronJobMonitor();
      monitor.recordHeartbeat(jobName, {
        startedAt: ago(2 * minuteMs),
        finishedAt: ago(minuteMs),
        status: live,
      });

      const block = await read(monitor);

      expect(block.status).toBe(live);
      expect(block.lastFinishedAt).toBe(ago(minuteMs).toISOString());
    });

    it('reads the same after a restart as before it when a real run failed', async () => {
      await clearHistory();
      const before = new CronJobMonitor();
      await expect(
        before.runWithHeartbeat(jobName, async () => {
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      const live = await read(before);
      const restarted = await read();
      await clearHistory();

      expect(live.status).toBe('error');
      expect(restarted.status).toBe(live.status);
      expect(restarted.lastFinishedAt).toBe(live.lastFinishedAt);
    });
  });

  it('gives a job the registry does not know the daily deadline of 25 hours', () => {
    const health = new CronJobMonitor().getHealth(['noSuchJob'], { now: nowDate });

    expect(health.jobs.noSuchJob.stalenessMs).toBe(25 * hourMs);
  });
});
