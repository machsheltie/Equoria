/**
 * Server lifecycle and manual cron trigger entrypoints. The shared service
 * owns every scheduled job and all heartbeat tracking (Equoria-sjyvs.4).
 */

import logger from '../utils/logger.mjs';
import { processWeeklySalaries } from '../modules/grooms/index.mjs';
import { runFoalingJob } from '../modules/horses/index.mjs';
import { processRiderTrainerRetirement } from '../modules/trainers/index.mjs';
import cronJobService from './cronJobs.mjs';
import { runTokenCleanup } from './jobs/tokenCleanupJob.mjs';

// Preserve the existing getCronJobStatus projection for its callers. Jobs and
// their metadata are registered exclusively by the shared service.
const statusJobNames = ['weeklySalaries', 'tokenCleanup', 'foaling', 'riderTrainerRetirement'];

export function initializeCronJobs() {
  try {
    logger.info('[cronJobService] Initializing cron jobs...');
    cronJobService.start();
    logger.info('[cronJobService] All cron jobs initialized and started');
  } catch (error) {
    logger.error(`[cronJobService] Error initializing cron jobs: ${error.message}`);
  }
}

/**
 * Settle the staff pay weeks that ended while no server was running (Equoria-82zoc). Never
 * rejects: a failure is logged and recorded, and the daily job tries again.
 */
export async function catchUpStaffPayAtStart() {
  try {
    await cronJobService.catchUpStaffPayAtStart();
  } catch (error) {
    logger.error(`[cronJobService] Could not settle staff pay at startup: ${error.message}`);
  }
}

export function stopCronJobs() {
  try {
    logger.info('[cronJobService] Stopping all cron jobs...');
    cronJobService.stop();
    logger.info('[cronJobService] All cron jobs stopped');
  } catch (error) {
    logger.error(`[cronJobService] Error stopping cron jobs: ${error.message}`);
  }
}

export function getCronJobStatus() {
  try {
    const jobs = {};

    if (cronJobService.isRunning) {
      for (const jobName of statusJobNames) {
        const job = cronJobService.jobs.get(jobName);
        if (job) {
          jobs[jobName] = {
            running: job.running,
            scheduled: job.scheduled,
            timezone: job.timezone,
          };
        }
      }
    }

    return { totalJobs: Object.keys(jobs).length, jobs };
  } catch (error) {
    logger.error(`[cronJobService] Error getting cron job status: ${error.message}`);
    return { totalJobs: 0, jobs: {}, error: error.message };
  }
}

/**
 * Manually trigger the rider/trainer auto-retirement pass (for testing/admin).
 * @returns {Promise<Object>} Processing results
 */
export async function triggerRiderTrainerRetirement() {
  return processRiderTrainerRetirement();
}

/**
 * Manually trigger salary processing (for testing/admin use)
 * @returns {Object} Processing results
 */
export async function triggerSalaryProcessing() {
  try {
    logger.info('[cronJobService] Manually triggering salary processing...');

    const results = await processWeeklySalaries();

    logger.info(`[cronJobService] Manual salary processing completed: ${JSON.stringify(results)}`);

    return results;
  } catch (error) {
    logger.error(`[cronJobService] Error in manual salary processing: ${error.message}`);
    return {
      processed: 0,
      successful: 0,
      failed: 1,
      terminated: 0,
      totalAmount: 0,
      errors: [error.message],
    };
  }
}

/**
 * Manually trigger the foaling job (for testing/admin use)
 * @returns {Promise<{foalsBorn:number, errors:Array}>}
 */
export async function triggerFoalingJob() {
  try {
    logger.info('[cronJobService] Manually triggering foaling job...');
    const results = await runFoalingJob();
    logger.info(`[cronJobService] Manual foaling job completed: ${JSON.stringify(results)}`);
    return results;
  } catch (error) {
    logger.error(`[cronJobService] Error in manual foaling job: ${error.message}`);
    return { foalsBorn: 0, errors: [{ damId: null, error: error.message }] };
  }
}

/**
 * Manually trigger token cleanup (for testing/admin use)
 * @returns {Object} Cleanup results
 */
export async function triggerTokenCleanup() {
  try {
    logger.info('[cronJobService] Manually triggering token cleanup...');

    const results = await runTokenCleanup();

    logger.info(`[cronJobService] Manual token cleanup completed: ${JSON.stringify(results)}`);

    return results;
  } catch (error) {
    logger.error(`[cronJobService] Error in manual token cleanup: ${error.message}`);
    return {
      removed: 0,
      timestamp: new Date().toISOString(),
      error: error.message,
    };
  }
}
