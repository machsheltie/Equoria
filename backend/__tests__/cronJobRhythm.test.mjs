/**
 * Equoria-ahmau — the stale-job alert judges each job by its own rhythm.
 *
 * A weekly job must not raise a stale alert two days after a normal run, a
 * daily job must still alert past its day plus one hour, and no job can be
 * registered without a rhythm the monitor can read from its own schedule.
 * Real registry, real monitor; no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import { cronJobRegistry } from '../services/jobs/index.mjs';
import { CronJobMonitor, staleAlertThresholdMs } from '../services/jobs/cronJobMonitor.mjs';
import { expectedIntervalMs, alertThresholdForIntervalMs } from '../services/jobs/cronSchedule.mjs';

const hourMs = 60 * 60 * 1000;
const dayMs = 24 * hourMs;

function planted(monitor, jobName, hoursAgo) {
  const finishedAt = new Date(Date.now() - hoursAgo * hourMs).toISOString();
  return {
    anyStale: true,
    now: new Date().toISOString(),
    jobs: { [jobName]: { lastStartedAt: finishedAt, lastFinishedAt: finishedAt, status: 'success' } },
  };
}

describe('Equoria-ahmau: expectedIntervalMs reads the schedule', () => {
  it('daily, weekly, hourly and every-few-minutes schedules', () => {
    expect(expectedIntervalMs('5 0 * * *')).toBe(dayMs);
    expect(expectedIntervalMs('7 0 * * 0')).toBe(7 * dayMs);
    expect(expectedIntervalMs('13 * * * *')).toBe(hourMs);
    expect(expectedIntervalMs('3,18,33,48 * * * *')).toBe(15 * 60 * 1000);
    expect(expectedIntervalMs('*/5 * * * *')).toBe(5 * 60 * 1000);
  });

  it('rejects a schedule it cannot read instead of guessing', () => {
    expect(() => expectedIntervalMs('0 0 1 * *')).toThrow();
    expect(() => expectedIntervalMs('nonsense')).toThrow();
  });

  it('allows one hour of grace on a daily or weekly rhythm, less on a short one', () => {
    expect(alertThresholdForIntervalMs(dayMs)).toBe(25 * hourMs);
    expect(alertThresholdForIntervalMs(7 * dayMs)).toBe(7 * dayMs + hourMs);
    expect(alertThresholdForIntervalMs(15 * 60 * 1000)).toBe(30 * 60 * 1000);
  });
});

describe('Equoria-ahmau: every registered job has a rhythm', () => {
  it('walks the registry: each job schedule yields a positive interval', () => {
    expect(cronJobRegistry.length).toBeGreaterThan(0);
    for (const job of cronJobRegistry) {
      const interval = expectedIntervalMs(job.schedule);
      expect(Number.isFinite(interval)).toBe(true);
      expect(interval).toBeGreaterThan(0);
    }
  });

  it('the monitor holds an alert threshold for every registered job', () => {
    const monitor = new CronJobMonitor();
    for (const job of cronJobRegistry) {
      expect(monitor.alertThresholdMsFor(job.jobName)).toBe(
        alertThresholdForIntervalMs(expectedIntervalMs(job.schedule)),
      );
    }
  });
});

describe('Equoria-ahmau: evaluateStaleAlerts uses each job’s own rhythm', () => {
  it('a weekly job that ran 2 days ago is not stale', () => {
    const monitor = new CronJobMonitor();
    const fired = monitor.evaluateStaleAlerts(planted(monitor, 'weeklySalaries', 48));
    expect(fired).toEqual([]);
  });

  it('a weekly job that missed its week is stale', () => {
    const monitor = new CronJobMonitor();
    const fired = monitor.evaluateStaleAlerts(planted(monitor, 'weeklySalaries', 7 * 24 + 2));
    expect(fired.map(j => j.jobName)).toEqual(['weeklySalaries']);
  });

  it('a daily job that ran 26 hours ago is stale', () => {
    const monitor = new CronJobMonitor();
    const fired = monitor.evaluateStaleAlerts(planted(monitor, 'dailyHorseAging', 26));
    expect(fired.map(j => j.jobName)).toEqual(['dailyHorseAging']);
  });

  it('an hourly job is judged by the hour, not the day', () => {
    const monitor = new CronJobMonitor();
    const fired = monitor.evaluateStaleAlerts(planted(monitor, 'hallOfFameRounds', 3));
    expect(fired.map(j => j.jobName)).toEqual(['hallOfFameRounds']);
  });

  it('a job unknown to the registry keeps the daily default', () => {
    const monitor = new CronJobMonitor();
    expect(monitor.evaluateStaleAlerts(planted(monitor, 'ahmauUnknownJob', 24))).toEqual([]);
    expect(monitor.alertThresholdMsFor('ahmauUnknownJob')).toBe(staleAlertThresholdMs);
  });
});
