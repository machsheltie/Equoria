/**
 * The scheduled jobs and the live connections, for the Owner's Server Health
 * (owner ruling 2026-10-28 q158, Equoria-s6cd0).
 *
 * These three reads were admin tools (GET /api/v1/admin/cron/status,
 * /admin/cron/health and /admin/sse/metrics). q158 put every server
 * diagnostic in the Steward's Office for the Owner alone, so they moved here,
 * behind server.health.view, unchanged in what they return. Nothing in them
 * starts, stops or holds a job: holding the nightly jobs is the Owner's job
 * hold (q377), and the admin start/stop routes were retired.
 *
 * Read only, from this server's own memory plus the cron run log; no external
 * telemetry. Not exported from the staff barrel: only the staff controller
 * reads it, so the job registry this imports never joins the barrel's closure.
 */

import cronJobService from '../../../services/cronJobs.mjs';
import { getActiveConnectionMetrics } from '../../../services/eventBus.mjs';
import { getMultiInstanceStatus } from '../../../utils/sseMultiInstanceGuard.mjs';

/** Whether the scheduler is running and each scheduled job with it. */
export function readJobStatus() {
  return cronJobService.getStatus();
}

/**
 * Each job's last start and finish, whether it is overdue (stale), and its last
 * five runs from the cron run log (Equoria-0elk, Equoria-9wby). If the run log
 * cannot be read, each job's recentRuns is empty and the in-memory heartbeat
 * still answers.
 */
export function readJobHealth() {
  return cronJobService.getHealthWithHistory({ recentRunsLimit: 5 });
}

/**
 * How many live update connections are open, for how many players, the most
 * one player holds, and whether more than one server is running (Equoria-fsuys,
 * Equoria-o3ync).
 */
export function readLiveConnections() {
  return { ...getActiveConnectionMetrics(), multiInstance: getMultiInstanceStatus() };
}
