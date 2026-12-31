/**
 * Major events job descriptor (Equoria-3siaj.7, owner rulings Q-DESK-771 A, Q-DESK-1061 A).
 *
 * The game opens a Qualifier and a Championship in every discipline and in Conformation each game
 * week (from Monday 0:00 Eastern), for seven days. openMajorEvents opens only what the week is
 * missing, so the other nights do nothing, and a Monday that was missed or failed is made up the
 * next night.
 *
 * NOTHING OPENS while the first Mondays (majorEventFirstMondays) are null, as they are now:
 * setting one is a decision of its own.
 *
 * Schedule: 00:47 Eastern, a free minute. Nightly and not hourly, because an event closes at the
 * clock time it opened: it must close before the 3:00 show run, or it would pay a day late.
 * Advisory-locked so one replica runs it. 30h staleness, like the other daily jobs.
 */
import logger from '../../utils/logger.mjs';
import { majorEventFirstMondays, openMajorEvents } from '../../modules/competition/index.mjs';

/**
 * A failure propagates, so the cron monitor records the run as an error, not a success.
 * `firstMondays` is for tests; the scheduler gives none.
 */
export async function runMajorEvents(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runMajorEvents) {
    return input.runMajorEvents();
  }
  // Only a real Date is honoured as the clock.
  const now = input?.now instanceof Date ? input.now : undefined;
  const firstMondays = input?.firstMondays ?? majorEventFirstMondays;
  const { weekStart, opened } = await openMajorEvents({ now, firstMondays });
  if (opened.length > 0) {
    logger.info(
      `[majorEvents] opened ${opened.length} events for the week of ${weekStart.toISOString()}`,
    );
  }
  // The run record keeps `opened`: numbers and names, not fifty whole shows.
  return { weekStart, opened: opened.map(({ id, name }) => ({ id, name })) };
}

export default Object.freeze({
  jobName: 'majorEvents',
  schedule: '47 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:majorEvents',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runMajorEvents,
});
