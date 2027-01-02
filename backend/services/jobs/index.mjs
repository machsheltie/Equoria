/**
 * Cron job registry (Equoria-fx4e7 cronJobs split).
 *
 * Single ordered list of every scheduled-job descriptor that CronJobService
 * wires in `start()`. Each descriptor is `{ jobName, schedule, applyLock,
 * run, lockKey? }`:
 *   - jobName      — canonical key (CronJobService.jobs / heartbeats key,
 *                    /api/v1/staff/server-health/job-health key).
 *   - schedule     — node-cron schedule string (Eastern game clock, GAME_TIME_ZONE).
 *   - applyLock    — true => wrap in pg_try_advisory_xact_lock so the
 *                    side-effect runs EXACTLY ONCE cluster-wide (Equoria-iot0h).
 *   - lockKey      — optional established advisory-lock key for rolling deploys.
 *   - run(service) — thunk invoking the matching CronJobService instance
 *                    method. The domain impls stay as instance methods on the
 *                    class because integration tests call them directly on the
 *                    singleton (e.g. processHorseAging, transitionElectionStatuses,
 *                    executeOvernightShows, manualHorseAging)
 *                    and they share a `this`-coupled call graph; moving the
 *                    bodies to free functions would break that contract. This
 *                    registry extracts the per-job METADATA + wiring, which is
 *                    what bloated start().
 *
 * How late a job may be is not set per job: cronJobMonitor reads it from
 * `schedule` (Equoria-kjzys).
 *
 * Scheduled jobs share one Postgres pool and hold a connection for their
 * advisory lock. Pick a free start time when adding a job (Equoria-bvddn.15).
 *
 * ORDER IS PRESERVED from the pre-split `start()` registration sequence so the
 * Map insertion order (and therefore getStatus()/getHealth() iteration order)
 * is byte-identical to before the split.
 */

import dailyAgingJob from './dailyAgingJob.mjs';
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
import dailyStaffFamiliarityJob from './dailyStaffFamiliarityJob.mjs';
import owedWeeklyRewardsJob from './owedWeeklyRewardsJob.mjs';
import clubTreasuryWeeklyPayJob from './clubTreasuryWeeklyPayJob.mjs';
import weeklyConformationShowsJob from './weeklyConformationShowsJob.mjs';
import seasonalThemeParadesJob from './seasonalThemeParadesJob.mjs';
import riderPoolFillJob from './riderPoolFillJob.mjs';
import monthlyPresidentVotesJob from './monthlyPresidentVotesJob.mjs';
import staffPayCatchUpJob from './staffPayCatchUpJob.mjs';
import prestigeRankCatchUpJob from './prestigeRankCatchUpJob.mjs';
import breederStandingJob from './breederStandingJob.mjs';
import membershipTokensJob from './membershipTokensJob.mjs';
import riderHallOfFameJob from './riderHallOfFameJob.mjs';
import majorEventsJob from './majorEventsJob.mjs';
import careerTotalsFoldJob from './careerTotalsFoldJob.mjs';

/**
 * Ordered registry. Removing the two retired foal jobs leaves the
 * scheduling and relative order of every remaining job intact.
 *
 * groomCareerProgression (Equoria-m9lz1) is appended last, after
 * showExecutionReaper, for the same reason — it reorders nothing. It lives in
 * same registry to give its silent failures a heartbeat, CronRunLog row and
 * visibility at /api/v1/staff/server-health/job-health. See its descriptor header.
 *
 * staffCheckinRetention (STAFF-CR-18) is appended after it, reordering nothing.
 * emailOutboxDelivery (STAFF-CR-10) is appended after that, likewise.
 * dailyNewsPosting (Equoria-wbt8l) is appended after that, likewise.
 * nightlyTraitReveal (Equoria-2d55z) is appended after that, likewise.
 * hallOfFameRounds (Equoria-vb1n0) is appended after that, likewise.
 * Equoria-sjyvs.4 appends the former service jobs in their original health order.
 * dailyStaffFamiliarity (Equoria-40uae) is appended after those, likewise.
 * owedWeeklyRewards (Equoria-m1wpx, Q-DESK-661) is appended after that, likewise.
 * clubTreasuryWeeklyPay (Equoria-yu25a, Q-DESK-800) is appended after that, likewise.
 * weeklyConformationShows (Equoria-f9wan, Q-DESK-976) is appended after that, likewise.
 * seasonalThemeParades (Equoria-ni6lx, Q-DESK-968) is appended after that, likewise.
 * riderPoolFill (Equoria-cs5sh.5, Q-DESK-979) is appended after that, likewise.
 * monthlyPresidentVotes (Equoria-eg6wa.2, Q-DESK-1002) is appended after that, likewise.
 * staffPayCatchUp (Equoria-82zoc) is appended after that, likewise.
 * prestigeRankCatchUp (Equoria-jyf8c.5) is appended after that, likewise.
 * breederStandings (Equoria-2xni0.4) is appended after that, likewise.
 * membershipTokens (Equoria-hoawb.2, Q-DESK-980) is appended after that, likewise.
 * riderHallOfFame (Equoria-75ypl.1, Q-DESK-1275) is appended after that, likewise.
 * majorEvents (Equoria-3siaj.7, Q-DESK-771) is appended after that, likewise.
 * careerTotalsFold (Equoria-yaagy.7) is appended after that, likewise.
 *
 * weeklyFlagEvaluation (Mondays 00:30) was removed (Equoria-koxep; owner rulings
 * 2026-10-27, q112-q118): it turned a foal's weekly care pattern into traits,
 * and traits now change only through the nightly reveal ladder above.
 * temporaryFlagExpiry (daily 00:20) was removed with the temporary flags it swept
 * (Equoria-kqdde; owner ruling 2026-10-22 on Equoria-q4uem.17).
 */
export const cronJobRegistry = Object.freeze([
  dailyAgingJob,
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
  dailyStaffFamiliarityJob,
  owedWeeklyRewardsJob,
  clubTreasuryWeeklyPayJob,
  weeklyConformationShowsJob,
  seasonalThemeParadesJob,
  riderPoolFillJob,
  monthlyPresidentVotesJob,
  staffPayCatchUpJob,
  prestigeRankCatchUpJob,
  breederStandingJob,
  membershipTokensJob,
  riderHallOfFameJob,
  majorEventsJob,
  careerTotalsFoldJob,
]);

export default cronJobRegistry;
