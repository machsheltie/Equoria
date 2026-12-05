/**
 * Cron job registry (Equoria-fx4e7 cronJobs split).
 *
 * Single ordered list of every scheduled-job descriptor that CronJobService
 * wires in `start()`. Each descriptor is `{ jobName, schedule, applyLock,
 * staleAfterMs, run, lockKey? }`:
 *   - jobName      — canonical key (CronJobService.jobs / heartbeats key,
 *                    /api/admin/cron/health key).
 *   - schedule     — node-cron schedule string (Eastern game clock, GAME_TIME_ZONE).
 *   - applyLock    — true => wrap in pg_try_advisory_xact_lock so the
 *                    side-effect runs EXACTLY ONCE cluster-wide (Equoria-iot0h).
 *   - lockKey      — optional established advisory-lock key for rolling deploys.
 *   - staleAfterMs — heartbeat staleness budget (Equoria-0elk) — surfaced in
 *                    the cron-health endpoint and used by getHealth().
 *   - run(service) — thunk invoking the matching CronJobService instance
 *                    method. The domain impls stay as instance methods on the
 *                    class because integration tests call them directly on the
 *                    singleton (e.g. evaluateFoalTraits, transitionElectionStatuses,
 *                    executeOvernightShows, manualHorseAging)
 *                    and they share a `this`-coupled call graph; moving the
 *                    bodies to free functions would break that contract. This
 *                    registry extracts the per-job METADATA + wiring, which is
 *                    what bloated start()/JOB_STALENESS_MS.
 *
 * Scheduled jobs share one Postgres pool and hold a connection for their
 * advisory lock. Pick a free start time when adding a job (Equoria-bvddn.15).
 *
 * ORDER IS PRESERVED from the pre-split `start()` registration sequence so the
 * Map insertion order (and therefore getStatus()/getHealth() iteration order)
 * is byte-identical to before the split.
 */

import dailyTraitJob from './dailyTraitJob.mjs';
import dailyAgingJob from './dailyAgingJob.mjs';
import dailyMilestoneJob from './dailyMilestoneJob.mjs';
import weeklyRiderTrainerCareerJob from './weeklyRiderTrainerCareerJob.mjs';
import electionTransitionJob from './electionTransitionJob.mjs';
import nightlyShowExecutionJob from './nightlyShowExecutionJob.mjs';
import auditLogRetentionJob from './auditLogRetentionJob.mjs';
import docCoverageSnapshotJob from './docCoverageSnapshotJob.mjs';
import cronRunLogRetentionJob from './cronRunLogRetentionJob.mjs';
import showExecutionReaperJob from './showExecutionReaperJob.mjs';
import groomCareerProgressionJob from './groomCareerProgressionJob.mjs';
import staffCheckinRetentionJob from './staffCheckinRetentionJob.mjs';
import emailOutboxJob from './emailOutboxJob.mjs';
import dailyNewsPostingJob from './dailyNewsPostingJob.mjs';
import nightlyTraitRevealJob from './nightlyTraitRevealJob.mjs';
import hallOfFameRoundsJob from './hallOfFameRoundsJob.mjs';
import weeklySalariesJob from './weeklySalariesJob.mjs';
import tokenCleanupJob from './tokenCleanupJob.mjs';
import foalingJob from './foalingJob.mjs';
import riderTrainerRetirementJob from './riderTrainerRetirementJob.mjs';

/**
 * Ordered registry. The first ten entries match the original `this.jobs.set(...)`
 * order in cronJobs.mjs#start() exactly:
 *   dailyTraitEvaluation, dailyHorseAging, dailyFoalMilestoneEvaluation,
 *   weeklyRiderTrainerCareerWeeks, electionStatusTransition,
 *   nightlyShowExecution, auditLogRetention,
 *   weeklyFlagEvaluation, temporaryFlagExpiry.
 *
 * docCoverageSnapshot (Equoria-qr114) is APPENDED at the end so the pre-existing
 * job order — and therefore getStatus()/getHealth() iteration order for those
 * ten jobs — is unchanged. cronRunLogRetention (Equoria-2tx16) is appended after
 * it for the same order-preserving reason.
 *
 * groomCareerProgression (Equoria-m9lz1) is appended last, after
 * showExecutionReaper, for the same reason — it reorders nothing. It lives in
 * same registry to give its silent failures a heartbeat, CronRunLog row and
 * visibility at /api/admin/cron/health. See its descriptor header.
 *
 * staffCheckinRetention (STAFF-CR-18) is appended after it, reordering nothing.
 * emailOutboxDelivery (STAFF-CR-10) is appended after that, likewise.
 * dailyNewsPosting (Equoria-wbt8l) is appended after that, likewise.
 * nightlyTraitReveal (Equoria-2d55z) is appended after that, likewise.
 * hallOfFameRounds (Equoria-vb1n0) is appended after that, likewise.
 * Equoria-sjyvs.4 appends the former service jobs in their original health order.
 *
 * weeklyFlagEvaluation (Mondays 00:30) was removed (Equoria-koxep; owner rulings
 * 2026-10-27, q112-q118): it turned a foal's weekly care pattern into traits,
 * and traits now change only through the nightly reveal ladder above.
 * temporaryFlagExpiry (daily 00:20) was removed with the temporary flags it swept
 * (Equoria-kqdde; owner ruling 2026-10-22 on Equoria-q4uem.17).
 */
export const cronJobRegistry = Object.freeze([
  dailyTraitJob,
  dailyAgingJob,
  dailyMilestoneJob,
  weeklyRiderTrainerCareerJob,
  electionTransitionJob,
  nightlyShowExecutionJob,
  auditLogRetentionJob,
  docCoverageSnapshotJob,
  cronRunLogRetentionJob,
  showExecutionReaperJob,
  groomCareerProgressionJob,
  staffCheckinRetentionJob,
  emailOutboxJob,
  dailyNewsPostingJob,
  nightlyTraitRevealJob,
  hallOfFameRoundsJob,
  weeklySalariesJob,
  tokenCleanupJob,
  foalingJob,
  riderTrainerRetirementJob,
]);

export default cronJobRegistry;
