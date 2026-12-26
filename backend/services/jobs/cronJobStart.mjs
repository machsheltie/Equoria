/**
 * How a scheduled job gets started when the server is slow (Equoria-k8gaf).
 *
 * - A run whose database transaction cannot start is tried again (startRetryDelaysMs).
 * - A run the scheduler notices up to lateStartToleranceMs after its time still starts.
 * - A run noticed later than that is lost: one warning and one 'skipped-late' record say so.
 *
 * The longest wait, 30 s late plus three tries of 5 s and both delays, is about 85 s, under the
 * shortest gap between two runs of a job (5 minutes), so a job cannot overlap itself.
 */

import cron from 'node-cron';
import { gameTimeZone } from '../../utils/gameTime.mjs';
import logger from '../../utils/logger.mjs';

/** Waits before the second and the third try. */
export const startRetryDelaysMs = Object.freeze([10_000, 30_000]);

/** Longer, and several jobs could start together after a freeze and use up the connections. */
const defaultLateStartToleranceMs = 30_000;

/**
 * The one warning for a run that needed more than one try.
 * @param {string} jobName
 * @param {{ started: boolean, tries: number, waitedMs: number }} retried
 * @param {Map<string, {status: string}>} heartbeats - the last run of each job in this process
 */
export function warnStartRetried(jobName, { started, tries, waitedMs }, heartbeats) {
  const seconds = Math.round(waitedMs / 1000);
  const outcome = started
    ? `started on try ${tries} after ${seconds} s`
    : `did not start in ${tries} tries over ${seconds} s, so this run is lost`;
  const running = [...heartbeats]
    .filter(([name, { status }]) => name !== jobName && status === 'running')
    .map(([name]) => name);
  logger.warn(
    `[cronJobStart] ${jobName}: its database transaction could not start; it ${outcome}. ` +
      `Other jobs running: ${running.join(', ') || 'none'}.`,
  );
}

/**
 * Record scheduled runs of one job that were noticed too late to start: one warning and one row.
 * The row is dated when they were NOTICED, never when they were due: staff pay reads any row as
 * proof that the game was up that week, and then charges it (gameWasDown, impl/staffPayWeeks.mjs).
 * It is not a run, so it leaves the job's heartbeat alone.
 *
 * @param {Object} missed
 * @param {string} missed.jobName
 * @param {Date[]} missed.dueTimes - oldest first
 * @param {Date} missed.noticedAt
 * @param {(entry: Object) => Promise<void>} missed.persistRunLog
 */
export async function recordMissedRuns({ jobName, dueTimes, noticedAt, persistRunLog }) {
  const summary = {
    missedRuns: dueTimes.length,
    firstDueAt: dueTimes[0].toISOString(),
    lastDueAt: dueTimes.at(-1).toISOString(),
  };
  // First the warning: with no connection free, the row can wait 30 s and then fail.
  logger.warn(
    `[cronJobStart] ${jobName}: ${summary.missedRuns} scheduled run(s) noticed too late to start, ` +
      `due ${summary.firstDueAt} to ${summary.lastDueAt}. The server was too busy.`,
  );
  await persistRunLog({
    jobName,
    startedAt: noticedAt,
    finishedAt: noticedAt,
    status: 'skipped-late',
    summary,
  });
}

/**
 * Put one job on its schedule.
 *
 * @param {Object} job
 * @param {string} job.jobName
 * @param {string} job.schedule - cron expression, read on the game's Eastern clock
 * @param {() => Promise<unknown>} job.start - one scheduled run
 * @param {(entry: Object) => Promise<void>} job.persistRunLog - saves a record; never rejects
 * @param {number} [job.lateStartToleranceMs]
 * @returns {import('node-cron').ScheduledTask}
 */
export function scheduleCronJob({
  jobName,
  schedule,
  start,
  persistRunLog,
  lateStartToleranceMs = defaultLateStartToleranceMs,
}) {
  const task = cron.schedule(
    schedule,
    async () => {
      await start();
    },
    {
      scheduled: false,
      timezone: gameTimeZone,
      missedExecutionTolerance: lateStartToleranceMs,
    },
  );
  // node-cron reports each missed run of a freeze at once, one by one. This listener also
  // replaces its own warning.
  let dueTimes = [];
  task.on('execution:missed', ({ date }) => {
    dueTimes.push(date);
    if (dueTimes.length === 1) {
      const noticedAt = new Date();
      setImmediate(() => {
        const missed = dueTimes;
        dueTimes = [];
        recordMissedRuns({ jobName, dueTimes: missed, noticedAt, persistRunLog });
      });
    }
  });
  return task;
}
