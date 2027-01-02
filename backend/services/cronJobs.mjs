import logger from '../utils/logger.mjs';
// Equoria-urqic.3: heavy job-logic clusters extracted out of this orchestrator
// into focused, individually-testable impl modules. The class keeps thin
// delegator methods (the names integration tests call on the singleton) that
// forward into these. See each impl module's header for the why.
import * as horseAgingImpl from './jobs/impl/horseAging.mjs';
import { transitionElectionStatuses as transitionElectionStatusesImpl } from './jobs/impl/electionTransition.mjs';
// Equoria-urqic.3.3: retention/maintenance single-delegator cluster (audit-log /
// cron-run-log / doc-coverage purges + recording, rider/trainer career tick,
// overnight show execution).
import * as retentionMaintenanceImpl from './jobs/impl/retentionMaintenance.mjs';
import * as showExecutionReaperImpl from './jobs/impl/showExecutionReaper.mjs';
import * as groomCareerProgressionImpl from './jobs/impl/groomCareerProgression.mjs';
// Equoria-fx4e7: per-job descriptors (schedule + lock policy
// + run thunk) live in backend/services/jobs/. start() iterates this registry
// instead of carrying ten inline cron.schedule(...) blocks.
import { cronJobRegistry } from './jobs/index.mjs';
import { scheduleCronJob, startRetryDelaysMs } from './jobs/cronJobStart.mjs';
import { runSalaryProcessing } from './jobs/weeklySalariesJob.mjs';
import { requireStaffPaySettled } from './jobs/impl/staffPayWeeks.mjs';
import staffPayCatchUpJob, { runStaffPayCatchUp } from './jobs/staffPayCatchUpJob.mjs';
import { runPrestigeRankCatchUp } from './jobs/prestigeRankCatchUpJob.mjs';
import { runBreederStandings } from './jobs/breederStandingJob.mjs';
import { runCareerTotalsFold } from './jobs/careerTotalsFoldJob.mjs';
import { runTokenCleanup } from './jobs/tokenCleanupJob.mjs';
import { runFoalingJobScheduled } from './jobs/foalingJob.mjs';
import { runRiderTrainerRetirement } from './jobs/riderTrainerRetirementJob.mjs';
import { runOwedWeeklyRewards } from './jobs/owedWeeklyRewardsJob.mjs';
import { runClubTreasuryWeeklyPay } from './jobs/clubTreasuryWeeklyPayJob.mjs';
import { runWeeklyConformationShows } from './jobs/weeklyConformationShowsJob.mjs';
import { runSeasonalThemeParades } from './jobs/seasonalThemeParadesJob.mjs';
import { runRiderPoolFill } from './jobs/riderPoolFillJob.mjs';
import { runMonthlyPresidentVotes } from './jobs/monthlyPresidentVotesJob.mjs';
import { runMembershipTokens } from './jobs/membershipTokensJob.mjs';
import { runRiderHallOfFame } from './jobs/riderHallOfFameJob.mjs';
import { runMajorEvents } from './jobs/majorEventsJob.mjs';
import { runThenAlways } from './jobs/impl/runThenAlways.mjs';
import { runEmailOutbox } from '../modules/staff/index.mjs';
import { postClubNews, postDailyNewsEntries } from '../modules/news/index.mjs';
import { runNightlyTraitReveal } from '../modules/traits/index.mjs';
import { runHallOfFameRounds } from '../modules/community/index.mjs';
import { accrueAssignedStaffFamiliarity } from '../modules/horses/index.mjs';
// Equoria-urqic.3.5: the run-observability concern (heartbeat liveness,
// CronRunLog persistence, the /api/v1/staff/server-health/job-health surface, and the
// stale-alert debounce) is now a dedicated collaborator that this scheduler
// COMPOSES. CronJobService owns scheduling/lifecycle; CronJobMonitor owns
// observing each run. staleAlertThresholdMs is re-exported below because a
// test imports it from this module's public surface.
import CronJobMonitor, { staleAlertThresholdMs } from './jobs/cronJobMonitor.mjs';

export { staleAlertThresholdMs };

class CronJobService {
  constructor() {
    this.jobs = new Map();
    this.isRunning = false;
    // Equoria-urqic.3.5: the run-observability collaborator. This scheduler
    // delegates every job execution through it (runWithHeartbeat) and reads the
    // health surface from it (getHealth / getHealthWithHistory).
    this.monitor = new CronJobMonitor();
  }

  /**
   * Equoria-urqic.3.5: live-Map accessors for the monitor's heartbeat /
   * stale-alert state. The cron test suites mutate these in place on the
   * singleton (`cronJobService.heartbeats.clear()/.set()`, `new Map(...)`
   * snapshots). Returning the monitor's SAME Map instance keeps that access
   * behavior-identical with zero test churn — the scheduler never owns this
   * state, it only re-exposes the collaborator's.
   */
  get heartbeats() {
    return this.monitor.heartbeats;
  }

  get staleAlertState() {
    return this.monitor.staleAlertState;
  }

  // --- run-observability delegators (forward to this.monitor) -------------
  // Public methods that integration tests / the admin route call ON THE
  // SINGLETON. They stay on the class as thin forwarders so the existing
  // contract is preserved; the implementation lives in CronJobMonitor.

  /** Equoria-0elk delegator → CronJobMonitor.recordHeartbeat. */
  recordHeartbeat(jobName, entry) {
    return this.monitor.recordHeartbeat(jobName, entry);
  }

  /** Equoria-0elk/9wby/iot0h delegator → CronJobMonitor.runWithHeartbeat. */
  async runWithHeartbeat(jobName, handler, opts = {}) {
    return this.monitor.runWithHeartbeat(jobName, handler, opts);
  }

  /** Equoria-9wby delegator → CronJobMonitor.persistRunLog. */
  async persistRunLog(entry) {
    return this.monitor.persistRunLog(entry);
  }

  /** Equoria-0elk delegator → CronJobMonitor.summarizeResult. */
  summarizeResult(result) {
    return this.monitor.summarizeResult(result);
  }

  /** Equoria-304a delegator → CronJobMonitor.evaluateStaleAlerts. */
  evaluateStaleAlerts(health, now = new Date()) {
    return this.monitor.evaluateStaleAlerts(health, now);
  }

  /**
   * Equoria-0elk delegator → CronJobMonitor.getHealth. The scheduler supplies
   * its job-name list + running flag; the monitor produces the snapshot shape.
   */
  getHealth(now = new Date()) {
    return this.monitor.getHealth(this.jobs.keys(), {
      serviceRunning: this.isRunning,
      now,
    });
  }

  /**
   * Equoria-9wby delegator → CronJobMonitor.getHealthWithHistory. Used by the
   * admin route so cross-restart CronRunLog history is visible.
   */
  async getHealthWithHistory({ now = new Date(), recentRunsLimit = 5 } = {}) {
    return this.monitor.getHealthWithHistory(this.jobs.keys(), {
      serviceRunning: this.isRunning,
      now,
      recentRunsLimit,
    });
  }

  /**
   * One run of a registered job as the schedule makes it: under its own name and lock, and tried
   * again when its database transaction could not start (Equoria-k8gaf).
   */
  async runScheduled({ jobName, run, applyLock, lockKey }) {
    return this.runWithHeartbeat(jobName, () => run(this), {
      applyLock,
      lockKey,
      startRetryDelaysMs,
    });
  }

  /**
   * Initialize and start all cron jobs.
   *
   * Equoria-0elk: every scheduled handler is wrapped in runWithHeartbeat so
   * /api/v1/staff/server-health/job-health can detect "cron silently didn't run" failures.
   * Equoria-iot0h: every PRODUCTION schedule uses `applyLock: true` so with
   * replicas > 1 the side-effect runs EXACTLY ONCE cluster-wide via
   * pg_try_advisory_xact_lock; the loser records status:'skipped-locked'.
   * Equoria-fx4e7: the per-job descriptors (schedule + applyLock
   * + run thunk) live in backend/services/jobs/. We iterate the ordered
   * cronJobRegistry and put each job on its schedule, on the owner's Eastern game
   * clock (scheduleCronJob), through runScheduled. Map insertion order is
   * preserved, so getStatus()/getHealth() iteration order is unchanged.
   */
  start() {
    if (this.isRunning) {
      logger.warn('[CronJobService] Cron jobs are already running');
      return;
    }

    logger.info('[CronJobService] Starting cron job service');

    for (const job of cronJobRegistry) {
      const { jobName, schedule } = job;
      const task = scheduleCronJob({
        jobName,
        schedule,
        start: () => this.runScheduled(job),
        persistRunLog: entry => this.persistRunLog(entry),
      });
      this.jobs.set(jobName, task);
    }

    // Start all jobs.
    this.jobs.forEach((job, name) => {
      job.start();
      logger.info(`[CronJobService] Started job: ${name}`);
    });

    this.isRunning = true;
    logger.info('[CronJobService] All cron jobs started successfully');
  }

  /**
   * Stop all cron jobs.
   */
  stop() {
    if (!this.isRunning) {
      logger.warn('[CronJobService] Cron jobs are not running');
      return;
    }

    logger.info('[CronJobService] Stopping cron job service');

    this.jobs.forEach((job, name) => {
      job.stop();
      logger.info(`[CronJobService] Stopped job: ${name}`);
    });

    this.isRunning = false;
    logger.info('[CronJobService] All cron jobs stopped');
  }

  /**
   * Equoria-urqic.3.1: thin delegators into the horse-aging impl module
   * (backend/services/jobs/impl/horseAging.mjs). The heavy logic moved out of
   * this orchestrator; these entrypoints stay on the class because real-DB
   * integration tests call them directly on the singleton
   * (cronJobService.processHorseAging / .manualHorseAging / .logAgingSummary)
   * and share a `this`-coupled call graph (processHorseAging re-enters
   * logAgingSummary). `this` is forwarded as the `service` handle so the impl
   * re-enters through these same delegators (a test spy still observes it).
   *
   * Daily horse aging process — processes all horses for birthday updates and
   * milestone evaluation, then writes an aging audit summary.
   * @param {Object} options - Processing options (e.g. horseIds filter)
   */
  async processHorseAging(options = {}) {
    return horseAgingImpl.processHorseAging(this, options);
  }

  /**
   * Weekly career-week ++ pass for riders and trainers (Equoria-r1nr).
   * @returns {Promise<{ ridersTicked: number, trainersTicked: number }>}
   */
  async tickRiderTrainerCareerWeeks() {
    return retentionMaintenanceImpl.tickRiderTrainerCareerWeeks();
  }

  /**
   * Weekly groom career-progression + auto-retirement pass (Equoria-m9lz1).
   *
   * The ONLY thing that advances a groom's career age, and therefore the only
   * thing that can ever retire one — the player-facing retirement trigger is
   * closed (403) because this pass is meant to be the whole mechanism. It sits in
   * this registry rather than the function-based cronJobService specifically so
   * that runWithHeartbeat records it and /api/v1/staff/server-health/job-health can report a pass
   * that has stopped running; its failure has no other external symptom.
   *
   * @returns {Promise<Object>} { processed, retired, scheduled, errors, retirements }
   */
  async runGroomCareerProgression() {
    return groomCareerProgressionImpl.runGroomCareerProgression();
  }

  /**
   * Overnight show execution pass (Equoria-aghl / FR-CN8).
   * @returns {Promise<void>}
   */
  async executeOvernightShows() {
    return retentionMaintenanceImpl.executeOvernightShows();
  }

  /**
   * Periodic show-execution reaper (Equoria-c7mx0 crash recovery).
   * Releases shows stranded in 'executing' for >2h by an executor crash back
   * to 'open' and re-drives them through the real executeClosedShows path.
   * Runs every 30 minutes via the registry. Throws when a released show fails
   * to reach 'completed', so the heartbeat records an error.
   * @returns {Promise<{staleShowsFound: number, releasedCount: number, recoveredCount: number, failedShowIds: number[]}>}
   */
  async reapStaleExecutingShows() {
    return showExecutionReaperImpl.reapStaleExecutingShows();
  }

  /**
   * Nightly audit-log retention purge (Equoria-54qq8, OWASP A09 follow-up).
   * @returns {Promise<{ deletedCount: number, retentionDays: number, cutoff: string }>}
   */
  async purgeExpiredAuditLogs() {
    return retentionMaintenanceImpl.purgeExpiredAuditLogs();
  }

  /**
   * Nightly cron-run-log retention purge (Equoria-2tx16).
   * @returns {Promise<{ deletedCount: number, retentionDays: number, cutoff: string }>}
   */
  async purgeExpiredCronRunLogs() {
    return retentionMaintenanceImpl.purgeExpiredCronRunLogs();
  }

  /**
   * Nightly staff check-in code/device retention purge (STAFF-CR-18).
   * @returns {Promise<{ codesDeleted: number, devicesDeleted: number,
   *                      codeCutoff: string, deviceCutoff: string }>}
   */
  async purgeStaleStaffCheckins() {
    return retentionMaintenanceImpl.purgeStaleStaffCheckins();
  }

  /**
   * Email-outbox delivery (STAFF-CR-10): sends due staff-ticket emails,
   * retries failures with backoff, ends a row as failed after its last try.
   * `opts` ({ clock, keys }) exists for tests; the schedule passes none.
   * @returns {Promise<{ claimed: number, sent: number, retrying: number,
   *                      failed: number, cancelled: number }>}
   */
  async deliverEmailOutbox(opts) {
    return runEmailOutbox(opts);
  }

  /**
   * Daily News posting (Equoria-wbt8l): the game-written entries due at the
   * start of the Eastern game day (club news, new store items). Idempotent.
   * @returns {Promise<{ clubNews: number, newItems: number }>}
   */
  async postDailyNews() {
    return postDailyNewsEntries();
  }

  /**
   * Nightly trait reveal (Equoria-2d55z, owner rulings 2026-10-27): rolls each
   * completed day of every foal's first 21 days against its grooming record.
   * Each day is rolled once (progress is stored per horse). Does nothing while
   * no trait has a ruled rarity and polarity.
   * @returns {Promise<{ skipped: string|null, horsesEvaluated: number, changes: number, errors: number }>}
   */
  async revealTraitsFromCare() {
    return runNightlyTraitReveal();
  }

  /**
   * Hall of Fame rounds (Equoria-vb1n0, owner rulings 2026-10-28): decides due
   * rounds (induction or a one-day run-off of tied horses) and opens this
   * week's round of last week's nominations.
   * @returns {Promise<{ closed: number, inducted: number, runoffs: number, nomineesOpened: number }>}
   */
  async runHallOfFameRounds() {
    return runHallOfFameRounds();
  }

  /**
   * Daily horse–staff familiarity (Equoria-40uae, owner ruling 2026-12-02): every
   * rider and trainer actively assigned to a horse gains that pair's day, once per
   * Eastern game day. Groom pairs grow through "groom horse" instead.
   * @returns {Promise<{ gameDay: number, errors: number, rider: object, trainer: object }>}
   */
  async accrueStaffFamiliarity() {
    return accrueAssignedStaffFamiliarity();
  }

  /**
   * Daily documentation-coverage snapshot recording + retention (Equoria-qr114).
   * @returns {Promise<{ snapshotId: number, coveragePct: number,
   *                      qualityScore: number, deletedCount: number,
   *                      retentionDays: number }>}
   */
  async recordDocCoverageSnapshot() {
    return retentionMaintenanceImpl.recordDocCoverageSnapshot();
  }

  // Equoria-04u2j: the jobs whose work lives in their own descriptor file. The runner passes
  // this service to a job's run, which calls the method of the same name here, so a stand-in
  // service reaches every scheduled job. Called without the service, the function does the work.

  async runSalaryProcessing() {
    return requireStaffPaySettled(await runSalaryProcessing());
  }

  async runStaffPayCatchUp() {
    return requireStaffPaySettled(await runStaffPayCatchUp());
  }

  async runPrestigeRankCatchUp(options) {
    return runPrestigeRankCatchUp(options);
  }

  /**
   * Rejects when a breeder could not be judged, after every other one was (Equoria-2xni0.4).
   * @param {{ userIds: string[] }} [options] only these breeders; the nightly run passes nothing
   */
  async runBreederStandings(options) {
    return runBreederStandings(options);
  }

  /**
   * Add the show results since the last run to the stored career totals (Equoria-yaagy.7).
   * @param {object} [options] as foldCareerTotals takes them; the scheduled run passes nothing
   */
  async runCareerTotalsFold(options) {
    return runCareerTotalsFold(options);
  }

  /**
   * The server has just started: make up the staff pay weeks that ended while it was not running
   * (Equoria-82zoc). The daily job, now, under its own name and lock and behind the nightly-job
   * hold. Rejects when a pass failed; the next daily job tries again.
   */
  async catchUpStaffPayAtStart() {
    return this.runScheduled(staffPayCatchUpJob);
  }

  async runTokenCleanup() {
    return runTokenCleanup();
  }

  async runFoalingJobScheduled() {
    return runFoalingJobScheduled();
  }

  async runRiderTrainerRetirement() {
    return runRiderTrainerRetirement();
  }

  async runOwedWeeklyRewards() {
    return runOwedWeeklyRewards();
  }

  async runClubTreasuryWeeklyPay() {
    return runClubTreasuryWeeklyPay();
  }

  async runWeeklyConformationShows() {
    return runWeeklyConformationShows();
  }

  async runSeasonalThemeParades() {
    return runSeasonalThemeParades();
  }

  async runRiderPoolFill() {
    return runRiderPoolFill();
  }

  async runMonthlyPresidentVotes() {
    return runMonthlyPresidentVotes();
  }

  async runMembershipTokens() {
    return runMembershipTokens();
  }

  async runRiderHallOfFame() {
    return runRiderHallOfFame();
  }

  async runMajorEvents() {
    return runMajorEvents();
  }

  /**
   * Log aging audit summary (Equoria-urqic.3.1 delegator).
   * @param {Object} summary - Summary data
   */
  async logAgingSummary(summary) {
    return horseAgingImpl.logAgingSummary(summary);
  }

  /**
   * Equoria-urqic.3: thin delegator into the election-transition impl module
   * (backend/services/jobs/impl/electionTransition.mjs). Transitions
   * ClubElection status (upcoming→open, open→closed) to match the current time.
   * Stays on the class because the cronJobs.test.mjs real-DB suite calls it
   * directly on the singleton.
   *
   * Then posts the club News, also when a vote could not be decided: a run-off lasts one day,
   * so the nightly News pass would name it a minute before it closes (Equoria-eg6wa.2).
   * The votes decided in this run are told however long ago they ended, and when both the votes
   * and the News fail, both errors are reported (Equoria-hacwv). A result whose News line an
   * earlier run failed to write is told by this one (Equoria-fi306).
   * @returns {Promise<{ opened: number, closed: number }>}
   */
  async transitionElectionStatuses() {
    const decidedIds = [];
    return runThenAlways(
      () => transitionElectionStatusesImpl(undefined, { decidedIds }),
      () => postClubNews(undefined, { decidedIds, includeUntold: true }),
    );
  }

  /**
   * Manually trigger horse aging (for testing/admin purposes).
   * @param {Object} options - Processing options
   * @returns {Object} - Aging results
   */
  async manualHorseAging(options = {}) {
    logger.info('[CronJobService.manualHorseAging] Manual horse aging triggered');
    return await this.processHorseAging(options);
  }

  /**
   * Get cron job status.
   * @returns {Object} - Status information
   */
  getStatus() {
    const jobStatuses = {};
    this.jobs.forEach((job, name) => {
      // node-cron 4 tasks keep their state behind getStatus(): 'idle' (waiting
      // for its next time), 'running', 'stopped' or 'destroyed'. They carry no
      // running/scheduled fields, so reading those gave the Owner's Server
      // Health an empty record for every job (Equoria-s6cd0, q158).
      const state = typeof job.getStatus === 'function' ? job.getStatus() : null;
      jobStatuses[name] = {
        running: state === 'running',
        scheduled: state === 'idle' || state === 'running',
      };
    });

    return {
      serviceRunning: this.isRunning,
      jobs: jobStatuses,
      totalJobs: this.jobs.size,
    };
  }
}

// Create singleton instance.
const cronJobService = new CronJobService();

export default cronJobService;
