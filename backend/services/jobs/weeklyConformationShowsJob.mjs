/**
 * Weekly Conformation Shows job descriptor (Equoria-f9wan, owner rulings
 * Q-DESK-879 and Q-DESK-976).
 *
 * The game opens two new Conformation Shows each game week (from Monday 00:00
 * Eastern). openWeeklyConformationShows opens only what the week is missing, so
 * every other run of the week does nothing.
 *
 * Schedule: hourly at :12, a minute no other job starts on. Last week's pair
 * closes seven days after it opened, so a Monday run lost to a deploy leaves no
 * show open until the next run; hourly keeps that to an hour, not a day.
 * Advisory-locked so one replica runs it. 2h staleness, like the other hourly job.
 */
import logger from '../../utils/logger.mjs';
import { openWeeklyConformationShows } from '../../modules/competition/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error. */
export async function runWeeklyConformationShows(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runWeeklyConformationShows) {
    return input.runWeeklyConformationShows();
  }
  // Only a real Date is honoured as the clock.
  const now = input?.now instanceof Date ? input.now : undefined;
  const result = await openWeeklyConformationShows({ now });
  if (result.opened.length > 0) {
    logger.info(
      `[weeklyConformationShows] opened ${result.opened.length} shows for the week of ${result.weekStart.toISOString()}`,
    );
  }
  return result;
}

export default Object.freeze({
  jobName: 'weeklyConformationShows',
  schedule: '12 * * * *',
  applyLock: true,
  staleAfterMs: 2 * 60 * 60 * 1000,
  run: runWeeklyConformationShows,
});
