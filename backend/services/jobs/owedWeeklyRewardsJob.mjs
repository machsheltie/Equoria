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
import logger from '../../utils/logger.mjs';
import { grantOwedWeeklyRewards } from '../../modules/economy/index.mjs';

/**
 * A job-wide failure (for example the owed-row query itself failing) is logged and rethrown
 * so the cron monitor records the run as an error, not a success. A single player's failed
 * grant is counted in `errors` by grantOwedWeeklyRewards and does not fail the run.
 */
export async function runOwedWeeklyRewards({ now, userIds } = {}) {
  try {
    return await grantOwedWeeklyRewards({ now, userIds });
  } catch (error) {
    logger.error(`[cronJobService] Error granting owed weekly rewards: ${error.message}`);
    throw error;
  }
}

export default Object.freeze({
  jobName: 'owedWeeklyRewards',
  schedule: '35 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:owedWeeklyRewards',
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runOwedWeeklyRewards,
});
