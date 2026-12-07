/**
 * The owner's server memory and speed panel (Equoria-brh8c, owner ruling q158),
 * and the scheduled jobs and live connections that moved there from the admin
 * tools (Equoria-s6cd0, q158).
 *
 * Every route runs behind requireStaffCapability('server.health.view'), which the
 * Owner alone holds, so they need the emailed staff check-in on this browser.
 */

import { readServerHealth } from '../services/serverHealthService.mjs';
import {
  readJobHealth,
  readJobStatus,
  readLiveConnections,
} from '../services/serverJobsHealthService.mjs';
import {
  fileOwnerReport,
  filingState,
  serverFilingSubject,
} from '../services/ownerFilingService.mjs';

/** GET /api/v1/staff/server-health */
export async function getServerHealth(req, res, next) {
  try {
    const filing = await filingState(serverFilingSubject());
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, health: readServerHealth(), filing });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/v1/staff/server-health/file: File for Claude Code (Equoria-brh8c, q234),
 * once per game day. The report is built here, never taken from the browser.
 */
export async function fileServerHealth(req, res, next) {
  try {
    const { report } = readServerHealth();
    const filing = await fileOwnerReport(serverFilingSubject(), report, req.staff);
    return res.json({ success: true, filing });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/v1/staff/server-health/job-status: whether the scheduler and each
 * scheduled job are running (was GET /api/v1/admin/cron/status).
 */
export function getServerJobStatus(req, res, next) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, jobStatus: readJobStatus() });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/v1/staff/server-health/job-health: each job's last run, whether it is
 * overdue, and its recent runs (was GET /api/v1/admin/cron/health).
 */
export async function getServerJobHealth(req, res, next) {
  try {
    const jobHealth = await readJobHealth();
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, jobHealth });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/v1/staff/server-health/live-connections: the open live update
 * connections (was GET /api/v1/admin/sse/metrics).
 */
export function getServerLiveConnections(req, res, next) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, liveConnections: readLiveConnections() });
  } catch (error) {
    return next(error);
  }
}
