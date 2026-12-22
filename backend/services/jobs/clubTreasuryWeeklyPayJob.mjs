/**
 * Club treasury weekly pay job descriptor (Equoria-yu25a, owner ruling Q-DESK-800).
 *
 * Every club receives 10,000 coins each game week. The week starts Monday 00:00
 * Eastern (the week a club's 10 shows are counted in); the pay is owed from
 * then. The job runs every night so a missed night (a deploy, an outage) is made
 * up the next night; payClubTreasuryWeeks pays each club exactly once for each
 * week that has begun since its last pay, so the six other nightly runs of a
 * week pay nothing.
 *
 * Schedule: 00:10 Eastern, a free minute early in the new game day. Advisory-
 * locked so one replica runs it; each club's pay is a guarded conditional
 * update, so even two runs at once pay a week once. 30h staleness, like the
 * other daily jobs.
 */
import logger from '../../utils/logger.mjs';
import { payClubTreasuryWeeks } from '../../modules/community/index.mjs';

/**
 * A job-wide failure propagates, so the cron monitor records the run as an
 * error, not a success.
 */
export async function runClubTreasuryWeeklyPay(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runClubTreasuryWeeklyPay) {
    return input.runClubTreasuryWeeklyPay();
  }
  // Only a real club-id array and a real Date are honoured (tests own their fixtures that way).
  const { now, clubIds } = input ?? {};
  const result = await payClubTreasuryWeeks({
    now: now instanceof Date ? now : undefined,
    clubIds: Array.isArray(clubIds) ? clubIds : undefined,
  });
  logger.info(
    `[clubTreasuryWeeklyPay] ${result.clubsPaid} clubs paid ${result.coinsPaid} coins for the week of ${result.weekStart.toISOString()}`,
  );
  return result;
}

export default Object.freeze({
  jobName: 'clubTreasuryWeeklyPay',
  schedule: '10 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:clubTreasuryWeeklyPay',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runClubTreasuryWeeklyPay,
});
