/**
 * Career totals job descriptor (Equoria-yaagy.7).
 *
 * Adds the show results since its last run to the stored career totals
 * (modules/leaderboards/services/careerTotals.mjs). It goes on from the last result counted, so a
 * missed run is made up by the next. A run that gave way to settlements at every try is recorded
 * as failed; no board is wrong then, only a little slower until the next run.
 *
 * Schedule: 05:57 and 17:57 Eastern. No other job starts at minute 57 of any hour; the first is
 * well after the nightly shows (03:00), and twelve hours apart keeps what a board still has to
 * count itself small.
 */
import { foldCareerTotals } from '../../modules/leaderboards/index.mjs';

export async function runCareerTotalsFold(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runCareerTotalsFold) {
    return input.runCareerTotalsFold();
  }
  const { results } = await foldCareerTotals(input);
  return { resultsAdded: results };
}

export default Object.freeze({
  jobName: 'careerTotalsFold',
  schedule: '57 5,17 * * *',
  applyLock: true,
  run: runCareerTotalsFold,
});
