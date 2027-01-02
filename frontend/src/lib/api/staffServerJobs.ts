/**
 * The scheduled jobs and live connections in the Owner's Server Health
 * (Equoria-s6cd0, owner ruling 2026-10-28 q158). Shapes mirror
 * backend/modules/staff/services/serverJobsHealthService.mjs.
 *
 *   GET /api/v1/staff/server-health/job-status       → { jobStatus }       (owner only)
 *   GET /api/v1/staff/server-health/job-health       → { jobHealth }       (owner only)
 *   GET /api/v1/staff/server-health/live-connections → { liveConnections } (owner only)
 */

import { apiClient } from '../http/apiClient.js';

const BASE = '/api/v1/staff/server-health';

/** Whether the scheduler is running, and each job with it. */
export interface ServerJobStatus {
  serviceRunning: boolean;
  totalJobs: number;
  jobs: Record<string, { running: boolean; scheduled: boolean }>;
}

/** One past run of a job, from the job run log. */
export interface ServerJobRun {
  id: number;
  startedAt: string | null;
  finishedAt: string | null;
  status: string;
  errorsCount: number | null;
}

/** A job's last run in this server's memory, whether it is overdue, and its recent runs. */
export interface ServerJobHealthEntry {
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  status: string;
  stale: boolean;
  recentRuns?: ServerJobRun[];
  /** How the latest run on record ended; set only while this server has not run the job. */
  latestRun?: { status: string; lastFinishedAt: string } | null;
}

export interface ServerJobHealth {
  serviceRunning: boolean;
  now: string;
  anyStale: boolean;
  jobs: Record<string, ServerJobHealthEntry>;
}

/** The open live update connections, and whether more than one server is running. */
export interface ServerLiveConnections {
  total: number;
  userCount: number;
  maxPerUser: number;
  multiInstance: { multiInstance: boolean };
}

export const staffServerJobsApi = {
  jobStatus: () => apiClient.get<{ jobStatus: ServerJobStatus }>(`${BASE}/job-status`),
  jobHealth: () => apiClient.get<{ jobHealth: ServerJobHealth }>(`${BASE}/job-health`),
  liveConnections: () =>
    apiClient.get<{ liveConnections: ServerLiveConnections }>(`${BASE}/live-connections`),
};
