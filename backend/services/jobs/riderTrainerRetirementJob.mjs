/**
 * Rider/Trainer auto-retirement job descriptor (Equoria-1j167 cronJobService
 * split).
 *
 * Registry entry consumed by CronJobService.start().
 * Behaviour identical to the pre-split inline `cron.schedule('30 9 * * 1', ...)`:
 * Every Monday 09:30 Eastern (just after weekly salary processing), advisory-locked
 * under 'cronJobService:riderTrainerRetirement'. Retires trainers whose
 * careerWeeks have crossed the mandatory-retirement threshold (Equoria-osum) and
 * runs the rider pass: riders retire at a hidden random age after a one-week
 * notice (Equoria-or2ua).
 *
 * `runRiderTrainerRetirement` stays the work function; cronJobService.mjs has a
 * sibling triggerRiderTrainerRetirement that calls processRiderTrainerRetirement
 * directly for testing/admin.
 */

import logger from '../../utils/logger.mjs';
import { processRiderTrainerRetirement } from '../../modules/trainers/index.mjs';

/**
 * Run Rider + Trainer auto-retirement pass (Equoria-osum).
 * Retires riders at their hidden age (after the one-week notice) and trainers
 * past the mandatory-retirement threshold, deactivating their assignments.
 */
export async function runRiderTrainerRetirement(service) {
  // The cron runner passes its service, whose method of this name runs the job (Equoria-04u2j).
  if (service?.runRiderTrainerRetirement) {
    return service.runRiderTrainerRetirement();
  }
  try {
    logger.info('[cronJobService] Starting rider/trainer auto-retirement pass...');
    const results = await processRiderTrainerRetirement();
    logger.info(
      '[cronJobService] Rider/trainer auto-retirement complete. ' +
        `Riders retired: ${results.riders.retiredCount}; ` +
        `trainers retired: ${results.trainers.retiredCount}.`,
    );
    return results;
  } catch (error) {
    logger.error(`[cronJobService] Error in rider/trainer auto-retirement: ${error.message}`);
    return { riders: null, trainers: null, error: error.message };
  }
}

export default Object.freeze({
  jobName: 'riderTrainerRetirement',
  // Every Monday at 09:30 Eastern.
  schedule: '30 9 * * 1',
  applyLock: true,
  lockKey: 'cronJobService:riderTrainerRetirement',
  // Heartbeat staleness budget (Equoria-cmw85.9): 168h period + 24h tolerance, as the primary registry.
  staleAfterMs: 192 * 60 * 60 * 1000,
  run: runRiderTrainerRetirement,
});
