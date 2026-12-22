/**
 * Owed weekly rewards job descriptor (Equoria-m1wpx, owner ruling Q-DESK-661, 2026-12-14).
 *
 * A week an outage swallowed leaves one WeeklyRewardOwed row per player (the time-back writes
 * it). Owed rewards are awarded automatically: players never claim them and there is no
 * deadline. Each night this grants every unclaimed owed row whose theme is published and
 * whose piece may be released; a row that is not ready waits for a later run. Each grant is
 * one Prisma transaction under the player's User lock and re-checks for an existing claim,
 * so a re-run never pays twice.
 *
 * Schedule: 00:35 Eastern, a free minute early in the new game day. Advisory-locked so one
 * replica runs it. 30h staleness, like the other daily jobs.
 */
import { grantOwedWeeklyRewards } from '../../modules/economy/index.mjs';

/**
 * A job-wide failure (for example the owed-row query itself failing) propagates, so the cron
 * monitor records the run as an error, not a success. A single player's failed grant is
 * counted in `errors` by grantOwedWeeklyRewards and does not fail the run.
 */
export function runOwedWeeklyRewards(input) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (input?.runOwedWeeklyRewards) {
    return input.runOwedWeeklyRewards();
  }
  // Only a real player-id array and a real Date are honoured (tests own their fixtures that way).
  const { now, userIds } = input ?? {};
  return grantOwedWeeklyRewards({
    now: now instanceof Date ? now : undefined,
    userIds: Array.isArray(userIds) ? userIds : undefined,
  });
}

export default Object.freeze({
  jobName: 'owedWeeklyRewards',
  schedule: '35 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:owedWeeklyRewards',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runOwedWeeklyRewards,
});
