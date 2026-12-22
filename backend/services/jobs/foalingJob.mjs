/**
 * Foaling job descriptor (Equoria-1j167 cronJobService split).
 *
 * Registry entry consumed by CronJobService.start().
 * Behaviour identical to the pre-split inline `cron.schedule('5 0 * * *', ...)`:
 * Daily 00:25 Eastern (moved from 00:05 by Equoria-bvddn.15 / Equoria-cmw85.8 (owner ruling 2026-09-30): it shared the minute
 * with dailyHorseAging; it stays AFTER aging so newborns are not double-processed
 * the same night), advisory-locked under 'cronJobService:foaling'. Mares whose
 * inFoalSinceDate is older than 7 days are foaled and their pregnancy columns
 * are cleared. (B5, parent Equoria-3gqg / Equoria-wmnq)
 *
 * `runFoalingJobScheduled` stays the work function; cronJobService.mjs has a
 * sibling triggerFoalingJob that calls runFoalingJob directly for admin use.
 */

import logger from '../../utils/logger.mjs';
import { runFoalingJob } from '../../modules/horses/index.mjs';

/**
 * Run the foaling job — finds mares whose 7-day gestation has elapsed,
 * delivers their foals, and clears pregnancy state.
 */
export async function runFoalingJobScheduled(service) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (service?.runFoalingJobScheduled) {
    return service.runFoalingJobScheduled();
  }
  try {
    logger.info('[cronJobService] Starting foaling job...');
    const results = await runFoalingJob();
    logger.info(
      `[cronJobService] Foaling job completed. Foals born: ${results.foalsBorn}, errors: ${results.errors.length}`,
    );
    return results;
  } catch (error) {
    logger.error(`[cronJobService] Error in foaling job: ${error.message}`);
    return { foalsBorn: 0, errors: [{ damId: null, error: error.message }] };
  }
}

export default Object.freeze({
  jobName: 'foaling',
  // Daily at 00:25 Eastern. Old: '5 0 * * *' (collided with dailyHorseAging).
  // Keep it after aging (00:05) and off competing jobs' start times.
  schedule: '25 0 * * *',
  applyLock: true,
  lockKey: 'cronJobService:foaling',
  // Heartbeat staleness budget (Equoria-cmw85.9): 24h period + 6h tolerance, as the primary registry.
  staleAfterMs: 30 * 60 * 60 * 1000,
  run: runFoalingJobScheduled,
});
