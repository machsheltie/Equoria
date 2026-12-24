/**
 * Monthly President votes job descriptor (Equoria-eg6wa.2, owner rulings Q-DESK-913, 1002).
 *
 * On the 1st of each month the game opens a President vote in every club. The job runs every
 * night so a missed night (a deploy, an outage) is made up the next, through the 7th;
 * openMonthlyPresidentVotes opens one vote per club and month, so the other nights open nothing.
 *
 * Schedule: 00:09 Eastern, a free minute after the 00:03 election run, so a run-off that ends
 * that night frees its club the same night. Advisory-locked so one replica runs it. 30h
 * staleness, like the other daily jobs.
 */
import logger from '../../utils/logger.mjs';
import { openMonthlyPresidentVotes } from '../../modules/community/index.mjs';

/** A failure propagates, so the cron monitor records the run as an error, not a success. */
export async function runMonthlyPresidentVotes(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runMonthlyPresidentVotes) {
    return input.runMonthlyPresidentVotes();
  }
  // Only a real club-id array and a real Date are honoured (tests own their fixtures that way).
  const { now, clubIds } = input ?? {};
  const result = await openMonthlyPresidentVotes({
    now: now instanceof Date ? now : undefined,
    clubIds: Array.isArray(clubIds) ? clubIds : undefined,
  });
  logger.info(
    `[monthlyPresidentVotes] ${result.opened} votes opened, ${result.skipped} clubs still have a vote running`,
  );
  return result;
}

export default Object.freeze({
  jobName: 'monthlyPresidentVotes',
  schedule: '9 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:monthlyPresidentVotes',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runMonthlyPresidentVotes,
});
