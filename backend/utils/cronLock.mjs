/**
 * Equoria-iot0h — Postgres advisory-lock gate for cron jobs.
 *
 * PROBLEM (from Equoria-iot0h)
 * ---------------------------
 * `backend/services/cronJobs.mjs` schedules dailyHorseAging,
 * executeClosedShows, auditLogRetention, processHorseBirthdays, etc. with
 * `node-cron`. node-cron schedules fire **per process** — every Railway replica
 * runs every schedule. On a single-replica deployment this is invisible. The
 * instant horizontal scaling enables `replicas > 1` (or two staging boxes share
 * the same Postgres), every nightly handler fires N times in parallel:
 *
 *   - dailyHorseAging:    every horse ages N times in a row → off-by-N years
 *   - executeClosedShows: every prize is paid N times → double-spend
 *   - auditLogRetention:   N parallel scoped-DELETEs of audit_logs rows
 *   - processHorseBirthdays: notifications and milestones fired N times
 *
 * In-process Map heartbeat (current code) does NOT prevent this — each
 * replica has its own Map.
 *
 * SOLUTION
 * --------
 * Wrap each cron handler in `pg_try_advisory_xact_lock(key)` inside a
 * Prisma transaction. The transaction-scoped advisory lock is bound to
 * the transaction's connection AND released automatically when the
 * transaction ends (COMMIT or ROLLBACK). Only ONE caller across the whole
 * DB cluster can hold a given key at a time. Other callers see
 * `pg_try_advisory_xact_lock` return `false` and early-exit (recorded as
 * `status: 'skipped-locked'` so /api/v1/staff/server-health/job-health surfaces the skip
 * rather than silently dropping it).
 *
 * WHY xact_lock RATHER THAN SESSION lock
 * --------------------------------------
 * Prisma's connection pool means two consecutive `$queryRaw` calls can
 * land on DIFFERENT pooled connections — i.e. different Postgres sessions.
 * Session-scoped `pg_try_advisory_lock` acquired on connection A is NOT
 * visible on connection B. The TX-scoped variant (`pg_try_advisory_xact_lock`)
 * binds the lock to the active transaction's connection, so any subsequent
 * query in that same transaction sees the lock and the lock is released
 * the moment the transaction commits (or rolls back on throw). No stale-
 * lock leakage possible.
 *
 * The cron handler is invoked INSIDE the transaction so its own DB writes
 * (heartbeat persist, etc.) reuse the same transactional connection. We
 * deliberately set a long transaction timeout (default Prisma is 5s, which
 * is much too short for dailyHorseAging) so the lock is held for the full
 * duration of the work.
 *
 * DECISION (Equoria-mquci): the lock stays transaction-scoped; a session lock on a
 * dedicated connection was considered and REJECTED. (1) Prisma sends queries
 * through a pool of connections (packages/database/dbPoolConfig.mjs). A session
 * advisory lock is not safe there: the lock sticks to whichever backend ran the
 * lock statement while the unlock can land on another, leaving the job skipped
 * on every replica until that backend recycles. A Prisma interactive transaction
 * pins one backend for its whole life, which is what makes the xact lock exact.
 * This also holds behind a transaction-mode connection pooler.
 * (2) The reproduced ways a "held" lock silently vanished mid-handler were two
 * client copies in one process (Equoria-fefh2.44, see prismaClient.mjs) and a
 * middleware that re-bound $queryRaw/$executeRaw to the root client (deleted,
 * Equoria-6q7wr). No
 * degradation under pool pressure alone has been demonstrated.
 * cronLockHeldDuringHandler.integration.test.mjs proves the production path keeps
 * a second session out for the full handler.
 *
 * KEY DERIVATION
 * --------------
 * Postgres advisory-lock keys are bigints. We hash the canonical job name
 * (`dailyHorseAging`, `auditLogRetention`, …) with SHA-256 and take the
 * first 8 bytes as a signed bigint. Deterministic across replicas (same
 * name → same key) and collision-resistant for the O(10) job names in use.
 * The conversion to a signed 63-bit bigint stays within Postgres `bigint`
 * range (-2^63 .. 2^63-1) so no overflow can occur.
 *
 * FAIL-CLOSED CONTRACT (EDGE_CASE_FIX_DISCIPLINE §3)
 * --------------------------------------------------
 * If `pg_try_advisory_xact_lock` THROWS (DB down, connection lost), we
 * MUST NOT silently fall through and run the handler — that would defeat
 * the whole point and re-introduce the double-execution bug. Throwing the
 * error up means the caller (`runWithHeartbeat`) records the failure as a
 * status:'error' heartbeat. If it returns FALSE (lock held by another
 * replica), we return `{ acquired: false, result: null }`.
 */

import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import prisma from '../../packages/database/prismaClient.mjs';
import logger from './logger.mjs';

// Long-running cron transaction budget. dailyHorseAging can touch every horse;
// auditLogRetention does a scoped DELETE that scales with corpus age. Set a
// generous ceiling so the lock isn't dropped mid-work. Prisma units: ms.
const defaultLockTxTimeoutMs = 60 * 60 * 1000; // 60 minutes
const defaultLockTxMaxWaitMs = 5 * 1000; // 5 seconds to start the txn

/**
 * Derive a deterministic, signed-bigint advisory-lock key from a job name.
 *
 * SHA-256 the canonical jobName → first 8 bytes → signed 64-bit bigint.
 * Exported for the sentinel test (so the test can release a lock by key
 * if needed) AND for any future operational tooling.
 *
 * @param {string} jobName
 * @returns {bigint}
 */
export function jobNameToLockKey(jobName) {
  if (typeof jobName !== 'string' || jobName.length === 0) {
    throw new TypeError('jobNameToLockKey: jobName must be a non-empty string');
  }
  const hash = createHash('sha256').update(jobName, 'utf8').digest();
  const unsigned = hash.readBigUInt64BE(0);
  const twoPow63 = 1n << 63n;
  const twoPow64 = 1n << 64n;
  const signed = unsigned >= twoPow63 ? unsigned - twoPow64 : unsigned;
  return signed;
}

/**
 * Run `handler` under a Postgres transaction-scoped advisory lock keyed on
 * `jobName`. Behaviour:
 *
 * - Lock acquired (true)  → runs handler inside the txn, lock + txn commit
 *                            together → returns `{ acquired: true, result }`.
 * - Lock contended (false)→ commits an empty txn, returns
 *                            `{ acquired: false, result: null }`.
 * - Acquire THREW         → rethrows (caller treats as status:'error').
 * - Handler THREW         → txn rolls back, lock released, error rethrown.
 * - `opts.admit` given   → after the lock, `admit(tx)` runs on the lock's own
 *                            transaction; false → the handler never runs and the
 *                            outcome is `{ acquired: true, admitted: false,
 *                            result: null }` (Equoria-puj1e.5: the nightly-job
 *                            hold is checked here, under the lock, not before it).
 * - `opts.startRetryDelaysMs` given → a transaction that could not start is tried
 *                            again after each delay (Equoria-k8gaf, runInLockTransaction).
 *
 * @template T
 * @param {string} jobName
 * @param {() => Promise<T>} handler
 * @param {Object} [opts]
 * @param {number} [opts.timeoutMs]  - transaction body timeout (default 60min)
 * @param {number} [opts.maxWaitMs]  - max wait to start the txn (default 5s)
 * @param {(tx: object) => Promise<boolean>} [opts.admit] - may this run start?
 * @param {number[]} [opts.startRetryDelaysMs] - waits before the 2nd, 3rd... try (default none)
 * @param {(retried: {started: boolean, tries: number, waitedMs: number}) => void}
 *   [opts.onStartRetried] - told once, when the tries end, if there was more than one
 * @returns {Promise<{acquired: boolean, admitted?: boolean, result: T|null}>}
 */
export async function withAdvisoryLock(jobName, handler, opts = {}) {
  return runInLockTransaction(jobName, handler, opts);
}

/**
 * Run `handler` inside the same kind of long transaction as withAdvisoryLock,
 * without a per-job lock, after `opts.admit(tx)` agrees (Equoria-puj1e.5): the
 * monitor's unlocked path still checks the nightly-job hold on the connection
 * that holds the admission lock for the whole run.
 * @returns {Promise<{acquired: true, admitted?: boolean, result: T|null}>}
 */
export async function withAdmission(handler, opts = {}) {
  return runInLockTransaction(null, handler, opts);
}

/**
 * withAdvisoryLock's transaction; `jobName` null takes no per-job lock.
 *
 * With `opts.startRetryDelaysMs`, a transaction whose body was never entered is tried again
 * (Equoria-k8gaf): nothing was written and no lock was taken, whatever the error says. Each try is
 * a new transaction, so it takes the lock and asks `admit` again; the wait between holds no
 * connection. Once the body began, every error is final: the handler may have done part of its work.
 */
async function runInLockTransaction(jobName, handler, opts) {
  const key = jobName === null ? null : jobNameToLockKey(jobName);
  const delays = opts.startRetryDelaysMs ?? [];
  const firstTryAt = Date.now();
  let tries = 0;
  let bodyEntered = false;
  const triesEnded = started => {
    if (tries > 1) {
      opts.onStartRetried?.({ started, tries, waitedMs: Date.now() - firstTryAt });
    }
  };
  const onBodyEntered = () => {
    bodyEntered = true;
    triesEnded(true);
  };
  for (;;) {
    tries += 1;
    try {
      return await lockTransaction({ key, jobName, handler, opts, onBodyEntered });
    } catch (error) {
      if (bodyEntered) {
        throw error;
      }
      if (tries > delays.length) {
        triesEnded(false);
        throw error;
      }
    }
    await sleep(delays[tries - 1]);
  }
}

/** One try of runInLockTransaction. */
async function lockTransaction({ key, jobName, handler, opts, onBodyEntered }) {
  const timeout = opts.timeoutMs ?? defaultLockTxTimeoutMs;
  const maxWait = opts.maxWaitMs ?? defaultLockTxMaxWaitMs;

  let outcome = { acquired: false, result: null };
  // Lock-release / outcome contract:
  // - Lock acquired + handler returns → COMMIT releases lock; outcome.acquired=true
  // - Lock acquired + handler throws  → ROLLBACK releases lock; error propagates
  // - Lock contended                  → COMMIT (no held lock); outcome.acquired=false
  // - DB unreachable                  → throw propagates (fail-closed per
  //                                     EDGE_CASE_FIX_DISCIPLINE §3)
  // No try/catch here because $transaction's own rollback handles release.
  await prisma.$transaction(
    async tx => {
      onBodyEntered();
      // Acquire the TX-scoped lock on THIS transaction's connection.
      // pg_try_advisory_xact_lock returns true if acquired, false if
      // another transaction (on any replica) already holds it.
      if (key !== null) {
        const rows = await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(${key}::bigint) AS locked`;
        if (rows?.[0]?.locked !== true) {
          logger.info(
            `[cronLock.withAdvisoryLock] Lock NOT acquired for job '${jobName}' (key=${key.toString()}) — another replica is running; skipping.`,
          );
          outcome = { acquired: false, result: null };
          return; // commit empty txn → releases nothing (nothing held)
        }
      }
      if (opts.admit && !(await opts.admit(tx))) {
        outcome = { acquired: true, admitted: false, result: null };
        return; // commit: the run never started
      }
      // Acquired — run handler inside the same txn so the lock is held
      // for the full duration. Lock auto-releases on COMMIT (returning
      // here) or ROLLBACK (throw propagates out of $transaction).
      const result = await handler();
      outcome = { acquired: true, result };
    },
    { timeout, maxWait },
  );
  return outcome;
}
