import prisma from '../../../packages/database/prismaClient.mjs';
import logger from '../../utils/logger.mjs';
import { withAdmission, withAdvisoryLock } from '../../utils/cronLock.mjs';
import { cronJobRegistry } from './index.mjs';
import electionTransitionJob from './electionTransitionJob.mjs';
import { expectedIntervalMs, alertThresholdForIntervalMs } from './cronSchedule.mjs';
import { warnStartRetried } from './cronJobStart.mjs';
import { cronRunLogColumns, summaryFields } from './cronRunLogColumns.mjs';
import { admitJobRunTx } from '../../modules/staff/index.mjs';
import { isStaleBlock, latestFinishedMs } from './cronJobFreshness.mjs';

/**
 * Equoria-urqic.3.5 — CronJobMonitor: the run-observability collaborator.
 *
 * This module owns the SECOND of the two concerns that used to be tangled in
 * CronJobService (backend/services/cronJobs.mjs): RUN-OBSERVABILITY. The
 * scheduler/lifecycle concern (registry wiring, start()/stop(), per-job
 * delegators) stays on CronJobService; everything that observes a job RUN —
 * heartbeat liveness, CronRunLog persistence, the /api/v1/staff/server-health/job-health
 * surface, and the stale-alert debounce — lives here. CronJobService COMPOSES
 * one instance (`this.monitor`) and delegates through it, so the orchestrator
 * becomes a thin scheduler (SRP / composition-over-god-class).
 *
 * The two pieces of mutable state this collaborator owns:
 *   - `heartbeats`     — jobName -> { startedAt, finishedAt, status, summary,
 *                        error, lockHeld, lastLockAcquired } for the LAST run
 *                        of each job in THIS process.
 *   - `staleAlertState`— jobName -> lastAlertedAt ms; debounces stale-heartbeat
 *                        stale-heartbeat alerts to one per stale streak.
 *
 * These Maps are exposed as own properties (not getters) so the singleton's
 * test-isolation helpers — which snapshot/restore via `new Map(monitor.x)` and
 * mutate `monitor.x` in place (`.clear()`/`.set()`) — keep operating on the
 * SAME live Map instance. CronJobService re-exposes them via getters so the
 * existing `cronJobService.heartbeats` / `.staleAlertState` test access stays
 * behavior-identical with zero test churn.
 *
 * getHealth()/getHealthWithHistory() take the scheduler's job-name list +
 * serviceRunning flag as INPUTS rather than reaching back into a CronJobService
 * reference — the monitor stays decoupled from how jobs are registered, and the
 * /api/v1/staff/server-health/job-health response shape is produced here unchanged.
 */

/**
 * Equoria-s20o: Realm-safe ISO-string serializer for timestamp values.
 *
 * `value instanceof Date` is fragile across JS module realms: the Prisma
 * client and this module can resolve `@prisma/client` through different
 * `node_modules` trees (e.g. a git-worktree junction), so a Date produced by
 * Prisma may fail `instanceof Date` against this realm's `Date` even though it
 * IS a Date. `Object.prototype.toString` tag-checking is realm-independent and
 * is the correct cross-realm guard.
 *
 * Returns an ISO 8601 string for any Date-like value (any realm), the value
 * unchanged if null/undefined, and otherwise re-wraps via `new Date(value)` so
 * string/number timestamps are normalized too.
 *
 * @param {*} value
 * @returns {string|null|*}
 */
export function toIsoStringSafe(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (Object.prototype.toString.call(value) === '[object Date]') {
    const ms = value.getTime();
    return Number.isNaN(ms) ? value : value.toISOString();
  }
  // String/number timestamp → normalize to ISO; leave non-coercible as-is.
  const wrapped = new Date(value);
  return Number.isNaN(wrapped.getTime()) ? value : wrapped.toISOString();
}

/**
 * Equoria-304a: the daily deadline (24h + 1h grace): by then a daily job is
 * provably skipped. Used for a job the registry does not know.
 */
export const staleAlertThresholdMs = 25 * 60 * 60 * 1000;

/**
 * Equoria-ahmau: per-job deadlines, derived from each registered job's own
 * schedule (interval + grace), so a job cannot be registered without a rhythm:
 * an unreadable schedule throws here. Equoria-kjzys (Q-DESK-938 A): the alert
 * and the job-health page both call a job late past this one deadline.
 */
export const jobAlertThresholdMs = Object.freeze(
  Object.fromEntries(
    cronJobRegistry.map(job => [
      job.jobName,
      alertThresholdForIntervalMs(expectedIntervalMs(job.schedule)),
    ]),
  ),
);

export class CronJobMonitor {
  constructor() {
    // Equoria-0elk: per-job heartbeat — last-run timestamps + status + summary.
    this.heartbeats = new Map();
    // Equoria-304a: debounce state for stale-heartbeat alerting (jobName ->
    // lastAlertedAt ms). One alert per stale streak; cleared on a
    // successful run so a recovered + re-staling job alerts again.
    this.staleAlertState = new Map();
  }

  /**
   * Equoria-0elk: Record a job heartbeat (success or error path) so
   * /api/v1/staff/server-health/job-health can surface STALE jobs.
   *
   * @param {string} jobName - Canonical job key.
   * @param {Object} entry   - { startedAt, finishedAt, status, summary?, error? }
   */
  recordHeartbeat(jobName, entry) {
    const existing = this.heartbeats.get(jobName) ?? {};
    this.heartbeats.set(jobName, {
      ...existing,
      ...entry,
      // Always keep the first-seen startedAt for the current cycle's entry.
      startedAt: entry.startedAt ?? existing.startedAt ?? null,
      finishedAt: entry.finishedAt ?? null,
      status: entry.status ?? existing.status ?? 'unknown',
    });
    // Equoria-304a: a successful run clears the stale alert debounce so a
    // subsequent stale streak fires a fresh alert (not silently suppressed).
    if (entry.status === 'success') {
      this.staleAlertState.delete(jobName);
    }
  }

  /**
   * Equoria-0elk: Wrap a scheduled-job handler to record heartbeat (success +
   * error). Returns the handler's result so caller semantics are preserved.
   *
   * Equoria-9wby: Also persists each run to CronRunLog so the health endpoint
   * can surface cross-restart history. The DB write is best-effort — if
   * persistence fails the cron itself MUST NOT fail (the observability layer
   * must not break the system it observes); DB errors are logged and swallowed.
   *
   * Equoria-iot0h: When `opts.applyLock === true`, the handler runs under a
   * Postgres advisory lock so only ONE replica runs the side-effect when
   * multiple replicas fire the same schedule. The loser-of-the-race records
   * `status: 'skipped-locked'` (recording success would lie). Production
   * schedules pass `applyLock: true`; tests can opt out.
   *
   * Equoria-puj1e.5: every run reads the durable nightly-job hold
   * (GameControl) AFTER taking its lock, inside the lock's transaction, under
   * the nightly-job barrier that hold, release and time-back apply take
   * exclusively (admitJobRunTx; Codex r2 #1). While the owner holds the jobs,
   * the run records 'skipped-held' (heartbeat and CronRunLog) and the handler
   * never runs, so a hold survives a restart; a hold cannot commit while a
   * handler is mid-run. A failed read takes the error path: the job does not
   * run, and the failure shows on the cron-health page.
   *
   * @param {string} jobName
   * @param {Function} handler - async () => Promise<result>
   * @param {Object}  [opts]
   * @param {boolean} [opts.applyLock=false]
   * @param {string}  [opts.lockKey] - advisory-lock name when it differs from
   *   `jobName` (Equoria-cmw85.9: moved jobs retain their
   *   existing 'cronJobService:<job>' keys so a rolling deploy still excludes).
   * @param {number[]} [opts.startRetryDelaysMs] - tries again after these waits when the
   *   transaction could not start (Equoria-k8gaf); none for a run somebody is waiting for.
   */
  async runWithHeartbeat(jobName, handler, opts = {}) {
    const startedAt = new Date();
    const applyLock = opts.applyLock === true;
    this.recordHeartbeat(jobName, {
      startedAt,
      finishedAt: null,
      status: 'running',
      lockHeld: applyLock ? true : null,
    });
    try {
      const admission = {
        admit: admitJobRunTx,
        startRetryDelaysMs: opts.startRetryDelaysMs,
        onStartRetried: retried => warnStartRetried(jobName, retried, this.heartbeats),
      };
      const outcome = applyLock
        ? await withAdvisoryLock(opts.lockKey ?? jobName, handler, admission)
        : await withAdmission(handler, admission);
      const { acquired, result } = outcome;

      const finishedAt = new Date();

      if (outcome.admitted === false) {
        this.recordHeartbeat(jobName, {
          startedAt,
          finishedAt,
          status: 'skipped-held',
          summary: null,
          error: null,
          lockHeld: false,
        });
        await this.persistRunLog({ jobName, startedAt, finishedAt, status: 'skipped-held' });
        return null;
      }

      if (!acquired) {
        // Equoria-iot0h: loser-of-the-lock path. Record an explicit
        // 'skipped-locked' heartbeat so /api/v1/staff/server-health/job-health surfaces the
        // skip rather than implying success. Persisted so cross-restart history
        // reflects which replicas yielded.
        this.recordHeartbeat(jobName, {
          startedAt,
          finishedAt,
          status: 'skipped-locked',
          summary: null,
          error: null,
          lockHeld: false,
          lastLockAcquired: false,
        });
        await this.persistRunLog({
          jobName,
          startedAt,
          finishedAt,
          status: 'skipped-locked',
          summary: null,
        });
        return null;
      }

      const summary = this.summarizeResult(result);
      this.recordHeartbeat(jobName, {
        startedAt,
        finishedAt,
        status: 'success',
        summary,
        error: null,
        lockHeld: false,
        lastLockAcquired: applyLock ? true : null,
      });
      await this.persistRunLog({ jobName, startedAt, finishedAt, status: 'success', summary });
      return result;
    } catch (error) {
      const finishedAt = new Date();
      const errorMessage = error?.message ?? String(error);
      this.recordHeartbeat(jobName, {
        startedAt,
        finishedAt,
        status: 'error',
        error: errorMessage,
        lockHeld: false,
      });
      await this.persistRunLog({
        jobName,
        startedAt,
        finishedAt,
        status: 'error',
        errorMessage,
      });
      throw error;
    }
  }

  /**
   * Equoria-9wby: Persist a single cron run to CronRunLog. Maps the free-form
   * handler summary to typed counter columns where present, while always
   * storing the full summary in the JSONB `summary` column for forward-compat.
   * Best-effort — DB errors are logged and swallowed so cron never dies because
   * the observability sidecar table is unhealthy.
   *
   * @param {Object} entry
   * @param {string} entry.jobName
   * @param {Date} entry.startedAt
   * @param {Date} entry.finishedAt
   * @param {'success'|'error'|'skipped-locked'|'skipped-held'|'skipped-late'} entry.status
   * @param {Object|null} [entry.summary]
   * @param {string|null} [entry.errorMessage]
   */
  async persistRunLog({
    jobName,
    startedAt,
    finishedAt,
    status,
    summary = null,
    errorMessage = null,
  }) {
    try {
      const summaryObj = summary && typeof summary === 'object' ? summary : null;
      await prisma.cronRunLog.create({
        data: {
          jobName,
          startedAt,
          finishedAt,
          status,
          // Other registered jobs return `opened`/`closed` too (shows, Hall of
          // Fame rounds), so only the election job fills the election columns.
          ...cronRunLogColumns(summaryObj, {
            elections:
              jobName === electionTransitionJob.jobName ||
              !Object.hasOwn(jobAlertThresholdMs, jobName),
          }),
          errorMessage,
          summary: summaryObj,
        },
      });
    } catch (err) {
      logger.warn(
        `[CronJobMonitor.persistRunLog] Failed to persist CronRunLog for ${jobName}: ${err?.message ?? err}`,
      );
    }
  }

  /**
   * Equoria-0elk: Reduce a handler's free-form result to a JSON-safe summary
   * for the health endpoint. Defensive — handlers return varied shapes.
   */
  summarizeResult(result) {
    if (!result || typeof result !== 'object') {
      return null;
    }
    const out = {};
    for (const k of summaryFields) {
      if (k in result) {
        out[k] = result[k];
      }
    }
    return Object.keys(out).length ? out : null;
  }

  /**
   * Equoria-ahmau: how long this job may stay silent before it alerts. A job the
   * registry does not know keeps the daily default (staleAlertThresholdMs).
   */
  alertThresholdMsFor(jobName) {
    return jobAlertThresholdMs[jobName] ?? staleAlertThresholdMs;
  }

  /**
   * Equoria-304a: Evaluate the health snapshot for stale jobs and fire a
   * debounced operational alert when any job has been stale for > 25h.
   *
   * Debounce rule: at most ONE alert per stale streak per job. The streak ends
   * (and the debounce clears) when the job records a successful run (see
   * recordHeartbeat) or a poll here sees it fresh. If the job stays stale across polls we do NOT re-emit; if
   * it recovers and goes stale again we DO emit.
   *
   * Safe to call on every /health poll — the debounce + threshold guarantee a
   * bounded emit rate.
   *
   * @param {Object} health - snapshot from getHealth()
   * @param {Date}   [now]
   * @returns {Object[]}    - jobs alerted this call (empty if debounced/below
   *                          threshold)
   */
  evaluateStaleAlerts(health, now = new Date()) {
    const nowMs = now.getTime();
    const toAlert = [];
    for (const [jobName, block] of Object.entries(health.jobs)) {
      // Fire only when this job is overdue by its own rhythm plus grace
      // (Equoria-ahmau; 25h for a daily job), recomputed here rather than read
      // from block.stale.
      // Equoria-ykxd6: the last finish is the newest of this process's
      // heartbeat and the durable CronRunLog history, so a deploy does not
      // make a job that ran last week read as "never ran".
      const finishedAtMs = latestFinishedMs(block);
      const staleForMs = finishedAtMs === null ? Infinity : nowMs - finishedAtMs;
      if (!isStaleBlock(block, nowMs, this.alertThresholdMsFor(jobName))) {
        // Equoria-kjzys: seen fresh, so the next real miss is a new stale streak.
        this.staleAlertState.delete(jobName);
        continue;
      }

      // Debounce: one alert per stale streak per job.
      if (this.staleAlertState.has(jobName)) {
        continue;
      }

      this.staleAlertState.set(jobName, nowMs);
      toAlert.push({
        jobName,
        lastFinishedAt: finishedAtMs === null ? null : new Date(finishedAtMs).toISOString(),
        thresholdHours: Math.round(this.alertThresholdMsFor(jobName) / (60 * 60 * 1000)),
        status: block.status,
        staleForHours: Number.isFinite(staleForMs)
          ? Math.round(staleForMs / (60 * 60 * 1000))
          : null,
        // Equoria-ykxd6: "never ran" may be a read failure; say so in the alert.
        historyUnreadable: health.historyUnreadable === true,
      });
    }

    if (toAlert.length === 0) {
      return [];
    }

    const historyNote = health.historyUnreadable === true ? ' (run history unreadable)' : '';
    try {
      logger.error(
        `[CronJobMonitor.evaluateStaleAlerts] Stale cron jobs (overdue by their own rhythm): ${toAlert
          .map(j => `${j.jobName}(${j.staleForHours}h)`)
          .join(', ')}${historyNote}`,
        {
          alertType: 'cronStaleHeartbeat',
          eventType: 'operational',
          count: toAlert.length,
          jobs: toAlert,
          historyUnreadable: health.historyUnreadable === true,
        },
      );
    } catch (err) {
      logger.warn(`[CronJobMonitor.evaluateStaleAlerts] alert emit failed: ${err?.message ?? err}`);
    }
    return toAlert;
  }

  /**
   * Equoria-0elk: Heartbeat health snapshot for /api/v1/staff/server-health/job-health.
   *
   * For each scheduled job, returns lastStartedAt / lastFinishedAt (or null if
   * never run in this process — the "cron silently didn't run" signal), status
   * ('success' | 'error' | 'running' | 'never-run'), the last-success summary,
   * the job's deadline (`stalenessMs`), and a `stale` flag. Top-level `anyStale`
   * lets monitoring boolean-alert without walking the per-job map.
   *
   * @param {Iterable<string>} jobNames - scheduler-owned job keys to report on.
   * @param {Object}  [opts]
   * @param {boolean} [opts.serviceRunning=false] - scheduler running flag.
   * @param {Date}    [opts.now]
   * @returns {Object}
   */
  getHealth(jobNames, { serviceRunning = false, now = new Date() } = {}) {
    const nowMs = now.getTime();
    const perJob = {};
    let anyStale = false;

    for (const jobName of new Set(jobNames)) {
      const hb = this.heartbeats.get(jobName) ?? null;
      const stalenessMs = this.alertThresholdMsFor(jobName);
      const lastFinishedAt = hb?.finishedAt ?? null;
      const lastStartedAt = hb?.startedAt ?? null;
      const status = hb?.status ?? 'never-run';

      // Equoria-kjzys: same rule and deadline as the alert (successful finishes only).
      const stale = isStaleBlock(
        { status, lastFinishedAt, lastSuccessAt: null },
        nowMs,
        stalenessMs,
      );
      if (stale) {
        anyStale = true;
      }

      perJob[jobName] = {
        lastStartedAt: lastStartedAt ? new Date(lastStartedAt).toISOString() : null,
        lastFinishedAt: lastFinishedAt ? new Date(lastFinishedAt).toISOString() : null,
        status,
        lastSuccessAt: null,
        summary: hb?.summary ?? null,
        error: hb?.error ?? null,
        stalenessMs,
        stale,
        // Equoria-iot0h (AC #3): surface lock-acquisition state per job so the
        // health endpoint answers "is the cross-replica advisory lock held?"
        // and "did the last run acquire it (vs. skipped-locked)?". `null` for
        // jobs that don't use applyLock.
        lockHeld: hb?.lockHeld ?? null,
        lastLockAcquired: hb?.lastLockAcquired ?? null,
      };
    }

    return {
      serviceRunning,
      now: now.toISOString(),
      anyStale,
      jobs: perJob,
    };
  }

  /**
   * Equoria-9wby: Async health snapshot that augments getHealth() with
   * recentRuns[N] per job from the persistent CronRunLog table — used by the
   * admin route handler so cross-restart history is visible. Also evaluates the
   * stale-heartbeat alerts (debounced) on every poll.
   *
   * @param {Iterable<string>} jobNames - scheduler-owned job keys.
   * @param {Object}  [opts]
   * @param {boolean} [opts.serviceRunning=false]
   * @param {Date}    [opts.now]
   * @param {number}  [opts.recentRunsLimit=5]
   * @returns {Promise<Object>}
   */
  async getHealthWithHistory(
    jobNames,
    { serviceRunning = false, now = new Date(), recentRunsLimit = 5 } = {},
  ) {
    const base = this.getHealth(jobNames, { serviceRunning, now });
    try {
      for (const jobName of Object.keys(base.jobs)) {
        const rows = await prisma.cronRunLog.findMany({
          where: { jobName },
          // Secondary `id desc` tiebreak: startedAt has millisecond precision,
          // so two runs in the same ms tie on startedAt alone and Postgres
          // returns ties in arbitrary physical order — making recentRuns[0]
          // nondeterministic. id is autoincrement (monotonic with insertion),
          // so this deterministically surfaces the most-recent run first.
          orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
          take: recentRunsLimit,
          select: {
            id: true,
            startedAt: true,
            finishedAt: true,
            status: true,
            horsesProcessed: true,
            birthdaysFound: true,
            milestonesEvaluated: true,
            electionsOpened: true,
            electionsClosed: true,
            errorsCount: true,
            errorMessage: true,
            summary: true,
          },
        });
        base.jobs[jobName].recentRuns = rows.map(r => ({
          ...r,
          // Equoria-s20o: realm-safe ISO serialization. recentRuns[].startedAt/
          // finishedAt are contractually ISO strings (this feeds the JSON
          // /api/v1/staff/server-health/job-health response). The prior `instanceof Date` guard
          // silently fell through to the raw Date under a cross-realm Prisma
          // client, breaking the string contract.
          startedAt: toIsoStringSafe(r.startedAt),
          finishedAt: toIsoStringSafe(r.finishedAt),
        }));
        // Equoria-cmuj7: after a restart, how the latest run ended. By finish, as
        // the heartbeat holds the last one written when two runs overlapped.
        // A 'skipped-late' row records a start that never happened: not a run.
        base.jobs[jobName].latestRun = null;
        if (base.jobs[jobName].status === 'never-run') {
          const latest = await prisma.cronRunLog.findFirst({
            where: { jobName, finishedAt: { not: null }, status: { not: 'skipped-late' } },
            orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
            select: { status: true, finishedAt: true },
          });
          base.jobs[jobName].latestRun = latest && {
            status: latest.status,
            lastFinishedAt: toIsoStringSafe(latest.finishedAt),
          };
        }
        // Equoria-ykxd6: recentRuns may be all errors/skips; look back with one
        // bounded query (same (jobName, startedAt) index) when no success is in it.
        const newestSuccess = rows.find(r => r.status === 'success');
        const lastSuccess =
          newestSuccess ??
          (await prisma.cronRunLog.findFirst({
            where: { jobName, status: 'success' },
            orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
            select: { finishedAt: true },
          }));
        base.jobs[jobName].lastSuccessAt = toIsoStringSafe(lastSuccess?.finishedAt ?? null);
      }
    } catch (err) {
      logger.warn(
        `[CronJobMonitor.getHealthWithHistory] CronRunLog read failed: ${err?.message ?? err}`,
      );
      base.historyUnreadable = true;
      for (const jobName of Object.keys(base.jobs)) {
        base.jobs[jobName].recentRuns = [];
        base.jobs[jobName].lastSuccessAt = null;
        base.jobs[jobName].latestRun = null;
      }
    }
    // Equoria-kjzys: after a restart the in-memory heartbeat is empty, so take
    // the last finish from the same CronRunLog success the alert uses. A job
    // with no success anywhere keeps status 'never-run' and stays stale.
    const nowMs = now.getTime();
    let anyStale = false;
    for (const block of Object.values(base.jobs)) {
      if (block.status === 'never-run' && block.lastSuccessAt) {
        block.status = 'success';
        block.lastFinishedAt = block.lastSuccessAt;
      }
      block.stale = isStaleBlock(block, nowMs, block.stalenessMs);
      if (block.stale) {
        anyStale = true;
      }
    }
    base.anyStale = anyStale;
    // Equoria-304a: evaluate stale-heartbeat alerts on every /health poll.
    // Debounced internally — bounded emit rate even under poll storms.
    // Equoria-ykxd6: runs after the CronRunLog read so lastSuccessAt can supply
    // the last successful finish for jobs that have not run in this process yet.
    this.evaluateStaleAlerts(base, now);
    return base;
  }
}

export default CronJobMonitor;
