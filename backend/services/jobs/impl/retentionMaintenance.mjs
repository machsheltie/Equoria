/**
 * Retention / maintenance cluster (Equoria-urqic.3.3 cronJobs split).
 *
 * The registry invokes these single-job wrappers through CronJobService.
 * Each calls a domain service, builds a JSON-safe summary, and lets failures
 * reach the cron orchestrator so it can record the failed run. Retention uses
 * each row's stored timestamp; no inline horse-age calculation belongs here.
 */

import logger from '../../../utils/logger.mjs';
import { startOfGameWeek } from '../../../utils/gameTime.mjs';
import { incrementWeeklyCareerWeeks } from '../../../modules/trainers/index.mjs';
import { purgeExpiredAuditLogs as purgeExpiredAuditLogsService } from '../../../modules/admin/index.mjs';
import {
  executeClosedShows,
  repairVanishedShareOwnerXp,
} from '../../../modules/competition/index.mjs';
import { recordCoverageSnapshot } from '../../apiDocumentationService.mjs';
import { purgeExpiredDocCoverageSnapshots } from '../../docCoverageSnapshotRetentionService.mjs';
import { purgeExpiredCronRunLogs as purgeExpiredCronRunLogsService } from '../../cronRunLogRetentionService.mjs';
import {
  purgeSettledEmails,
  purgeStaleStaffCheckinRecords,
} from '../../../modules/staff/index.mjs';

/**
 * Equoria-r1nr: Weekly career-week ++ pass for riders and trainers.
 * Mirrors the groom progression cron for the other NPC types. Staff already aged this game week
 * (from Monday 00:00 Eastern) get no second year from another run (Equoria-bvddn.18).
 *
 * @returns {Promise<{ ridersTicked: number, trainersTicked: number }>}
 */
export async function tickRiderTrainerCareerWeeks() {
  const startTime = Date.now();
  logger.info(
    '[CronJobService.tickRiderTrainerCareerWeeks] Starting weekly rider/trainer career-week tick',
  );

  const result = await incrementWeeklyCareerWeeks({
    onceSince: startOfGameWeek(new Date(), 1),
  });
  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.tickRiderTrainerCareerWeeks] Completed in ${duration}ms — riders: ${result.ridersTicked}, trainers: ${result.trainersTicked}`,
  );
  return result;
}

/**
 * Equoria-aghl (FR-CN8): Overnight show execution pass.
 *
 * Invokes the competition module's executeClosedShows handler with no req/res
 * (the controller already gracefully handles missing res — see
 * showController.mjs `if (res)` guards on success/error branches), which means
 * it functions as both an HTTP-callable admin endpoint AND a cron-callable
 * service action without duplicating the scoring/prize/XP pipeline.
 *
 * Behaviour: finds every Show where status='open' AND closeDate <= now, scores
 * all entries, awards prizes, awards rider XP, sets firstEverWin milestones,
 * and marks each show 'completed' with executedAt populated.
 *
 * Returns nothing meaningful — executeClosedShows handles its own
 * persistence; the cron layer only needs success/failure (recorded by
 * runWithHeartbeat).
 *
 * @returns {Promise<void>}
 */
export async function executeOvernightShows() {
  const startTime = Date.now();
  logger.info('[CronJobService.executeOvernightShows] Starting nightly overnight show execution');

  // Pass undefined for req/res — controller's `if (res)` guards both response
  // paths, so from cron the sends are skipped and a failed run rethrows,
  // which runWithHeartbeat records as an error.
  // Equoria-3s28k: owner XP the first Parade deploy left unpaid on finished shows, held so the shows still run.
  // Logged here, because a show run that fails too is what this job then throws (Equoria-zj74v).
  const repair = await repairVanishedShareOwnerXp().then(
    () => null,
    error => {
      logger.error(`[CronJobService.executeOvernightShows] ${error.message}`);
      return error;
    },
  );
  await executeClosedShows(undefined, undefined);
  if (repair) {
    throw repair;
  }
  const duration = Date.now() - startTime;
  logger.info(`[CronJobService.executeOvernightShows] Completed in ${duration}ms`);
}

/**
 * Equoria-54qq8 (OWASP A09 follow-up): nightly audit-log retention purge.
 *
 * Delegates to auditLogRetentionService.purgeExpiredAuditLogs() (modules/admin
 * barrel), a scoped DELETE of audit_logs rows older than the retention window.
 * The returned summary ({ deletedCount, retentionDays, cutoff }) flows into the
 * heartbeat layer so /api/v1/staff/server-health/job-health surfaces what was purged.
 *
 * @returns {Promise<{ deletedCount: number, retentionDays: number, cutoff: string }>}
 */
export async function purgeExpiredAuditLogs() {
  const startTime = Date.now();
  logger.info('[CronJobService.purgeExpiredAuditLogs] Starting audit-log retention purge');

  const result = await purgeExpiredAuditLogsService();
  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.purgeExpiredAuditLogs] Completed in ${duration}ms — ` +
      `deleted ${result.deletedCount} row(s), retention ${result.retentionDays}d`,
  );
  return result;
}

/**
 * Equoria-2tx16: nightly cron-run-log retention purge.
 *
 * Delegates to cronRunLogRetentionService.purgeExpiredCronRunLogs(), a scoped
 * DELETE of cron_run_logs rows older than the retention window. The returned
 * summary ({ deletedCount, retentionDays, cutoff }) flows into the heartbeat
 * layer so /api/v1/staff/server-health/job-health surfaces what was purged. Without this the
 * runWithHeartbeat() writer grows the table unbounded (one row per cycle,
 * ~11 jobs/day) — the same unbounded-observability-table class already closed
 * for audit_logs (Equoria-54qq8) and doc_coverage_snapshots (Equoria-qr114).
 *
 * @returns {Promise<{ deletedCount: number, retentionDays: number, cutoff: string }>}
 */
export async function purgeExpiredCronRunLogs() {
  const startTime = Date.now();
  logger.info('[CronJobService.purgeExpiredCronRunLogs] Starting cron-run-log retention purge');

  const result = await purgeExpiredCronRunLogsService();
  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.purgeExpiredCronRunLogs] Completed in ${duration}ms — ` +
      `deleted ${result.deletedCount} row(s), retention ${result.retentionDays}d`,
  );
  return result;
}

/**
 * Equoria-qr114: daily documentation-coverage snapshot recording + retention.
 *
 * Step 1 — record: calls recordCoverageSnapshot() (Equoria-zr9kl), which
 * persists ONE DocCoverageSnapshot row capturing the CURRENT coverage +
 * quality score. A series of these rows is what deriveCoverageTrend() reads to
 * compute a real improving/declining/stable trend.
 *
 * Step 2 — purge: calls purgeExpiredDocCoverageSnapshots() (a scoped DELETE of
 * rows older than the retention window) so daily recording can't grow the
 * table unbounded. Mirrors the auditLogRetention pattern (env-overridable
 * window + 7-day floor + scoped DELETE).
 *
 * The two are independent maintenance steps: the purge runs even if a prior
 * run's recording succeeded. This wrapper SHAPES a flattened summary
 * (snapshotId/coveragePct/qualityScore from the record step,
 * deletedCount/retentionDays from the purge step) — the only non-trivial
 * summary-shaping wrapper in this cluster, hence its focused real-DB test.
 *
 * @returns {Promise<{
 *   snapshotId: number,
 *   coveragePct: number,
 *   qualityScore: number,
 *   deletedCount: number,
 *   retentionDays: number,
 * }>}
 */
export async function recordDocCoverageSnapshot() {
  const startTime = Date.now();
  logger.info('[CronJobService.recordDocCoverageSnapshot] Starting doc-coverage snapshot record');

  const snapshot = await recordCoverageSnapshot();
  const purge = await purgeExpiredDocCoverageSnapshots();
  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.recordDocCoverageSnapshot] Completed in ${duration}ms — ` +
      `recorded snapshot id=${snapshot.id} (coverage=${snapshot.coveragePct.toFixed(1)}%, ` +
      `quality=${snapshot.qualityScore}); purged ${purge.deletedCount} expired row(s), ` +
      `retention ${purge.retentionDays}d`,
  );
  return {
    snapshotId: snapshot.id,
    coveragePct: snapshot.coveragePct,
    qualityScore: snapshot.qualityScore,
    deletedCount: purge.deletedCount,
    retentionDays: purge.retentionDays,
  };
}

/**
 * STAFF-CR-18: nightly staff check-in retention purge.
 *
 * Delegates to the staff module's purgeStaleStaffCheckinRecords(): deletes
 * check-in codes and player sign-in codes used or expired more than 1 day ago,
 * and trusted devices expired or revoked more than 30 days ago. STAFF-CR-10 adds the staff email
 * outbox (purgeSettledEmails): sent or cancelled emails 30 days after they
 * settled, failed ones after 90. Idempotent; the summary flows into the
 * heartbeat layer so /api/v1/staff/server-health/job-health shows what was purged.
 *
 * @returns {Promise<{ codesDeleted: number, playerCodesDeleted: number,
 *   devicesDeleted: number, codeCutoff: string, deviceCutoff: string, emailsDeleted: number,
 *   sentCutoff: string, failedCutoff: string }>}
 */
export async function purgeStaleStaffCheckins() {
  const startTime = Date.now();
  logger.info('[CronJobService.purgeStaleStaffCheckins] Starting staff check-in retention purge');

  const now = new Date();
  const result = {
    ...(await purgeStaleStaffCheckinRecords(now)),
    ...(await purgeSettledEmails(now)),
  };
  const duration = Date.now() - startTime;
  logger.info(
    `[CronJobService.purgeStaleStaffCheckins] Completed in ${duration}ms — ` +
      `deleted ${result.codesDeleted} code(s), ${result.playerCodesDeleted} player code(s), ` +
      `${result.devicesDeleted} device(s), ` +
      `${result.emailsDeleted} email(s)`,
  );
  return result;
}
