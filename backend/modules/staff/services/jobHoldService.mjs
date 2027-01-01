/**
 * The durable nightly-job hold (Equoria-puj1e.5, owner ruling q377,
 * docs/features/admin-time-back.md "Nightly-job hold").
 *
 * One GameControl row (id 1). While it says held, every scheduled job records
 * 'skipped-held' and does nothing, so a hold survives a restart: there is no
 * in-memory state. No row means jobs run. Holding and releasing are the
 * owner's (`jobs.hold`), each recorded in the staff action log in the same
 * transaction.
 *
 * The hold is a quiescence barrier (Codex r2 #1). Every job run takes the
 * nightly-job barrier lock in SHARED mode inside its own lock transaction,
 * reads the hold there (admitJobRunTx), and keeps the lock until its body has
 * finished. Hold, release and time-back apply take the same lock EXCLUSIVELY
 * (lockJobHoldTx) before they read or change the hold. So:
 *   - a hold cannot commit while any job body is mid-run: it waits for it;
 *   - while hold, apply or undo is still WAITING, it is not in the lock queue:
 *     it retries the lock without waiting (Postgres would queue every new
 *     shared request behind a waiting exclusive one, each holding a pooled
 *     connection; Equoria-puj1e.5.2). A job that starts during that wait is
 *     admitted, runs normally, and the hold waits for it too (owner q398);
 *   - while it waits it holds no pooled connection (inJobHoldTransaction):
 *     each retry is one statement that never waits, and its transaction opens
 *     only once the barrier is free. Admitted work keeps its lock transaction's
 *     connection AND runs its body through the root client, so a waiting hold
 *     that kept a transaction open took the last of production's three
 *     connections from two admitted runs and stalled both until it gave up
 *     (Codex desk-round-1203b);
 *   - once the hold has the lock, a job that has not yet read the hold waits
 *     for the hold to commit, then reads "held" and records 'skipped-held';
 *   - while apply or undo holds the lock, no job body can be running or start.
 * The wait is bounded (holdLockWaitMs): past it the hold, apply or undo is
 * refused with 'jobsRunning' and nothing changes. The bound covers the waits
 * for a pooled connection too, for the probe and for the transaction, so a
 * full pool is refused the same way at the same time, never a 500 after the
 * pool timeout (Equoria-bhl8m).
 *
 * The show settlements that are not nightly jobs take the same barrier in
 * shared mode before any row lock (takeJobBarrierSharedTx, Equoria-puj1e.5.3):
 * the Owner's Run Show and test run of a quarantined show, in their own
 * transaction. (The admin's run of every due show, POST /api/v1/shows/execute,
 * took it too until it was retired: owner ruling q158, Equoria-s6cd0.) So none of them settles a show
 * while apply, undo or a hold change holds the barrier (apply moves open shows'
 * dates), and those wait for a settlement already running. They do not read
 * the hold: only the nightly jobs stop while it is on.
 *
 * The Owner's manual groom payday takes it the same way, in each player's
 * own payment transaction (Equoria-8f5wr, groomPaydayTransaction.mjs): an undo
 * takes grooms in more than one pass and could deadlock with it.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import AppError from '../../../errors/AppError.mjs';
import { jobHoldReasonMaxLength } from '../../../constants/staffTextLimits.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { recordStaffActionTx } from './staffActionLogService.mjs';

const controlId = 1;
const barrierKey = jobNameToLockKey('nightlyJobBarrier');
/** How long hold, release, apply or undo waits for running jobs before refusing. */
const holdLockWaitMs = 10_000;
/** How often a waiting hold, release, apply or undo tries the barrier again. */
const barrierRetryMs = 50;
/** setJobHold's transaction budget (Prisma's default is 5s). */
const holdTxTimeoutMs = holdLockWaitMs + 20_000;

/** A refused hold or release; `code` is for the API, the message for a person. */
export class JobHoldError extends AppError {
  constructor(message, statusCode, code) {
    super(message, statusCode);
    this.code = code;
  }
}

function shape(row) {
  return {
    held: row?.jobsHeld === true,
    heldAt: row?.jobsHeld ? row.heldAt : null,
    heldById: row?.jobsHeld ? row.heldById : null,
    reason: row?.jobsHeld ? row.reason : null,
  };
}

/**
 * The hold as stored. `client` may be a transaction.
 * @returns {Promise<{ held: boolean, heldAt: Date|null, heldById: string|null, reason: string|null }>}
 */
export async function readJobHold(client = prisma) {
  return shape(await client.gameControl.findUnique({ where: { id: controlId } }));
}

/** Whether nightly jobs are held right now. Errors propagate (the caller decides). */
async function isJobsHeld(client = prisma) {
  return (await readJobHold(client)).held;
}

/**
 * Admission for one job run, on the job's own lock transaction (cronLock's
 * `admit`): take the barrier in shared mode, held until that transaction ends,
 * then read the hold. False means the jobs are held and the run must not start.
 * Several jobs run side by side; only hold, release and apply exclude them.
 */
export async function admitJobRunTx(tx) {
  await takeJobBarrierSharedTx(tx);
  return !(await isJobsHeld(tx));
}

/**
 * Take the nightly-job barrier in shared mode on `tx`, held until that
 * transaction ends: waits while hold, release, apply or undo holds it, and
 * keeps them out until `tx` ends. Must be the transaction's first lock. For a
 * show settlement that is not a nightly job (see the header); it does not read
 * the hold.
 */
export async function takeJobBarrierSharedTx(tx) {
  // $executeRaw: pg_advisory_xact_lock_shared returns void, which $queryRaw cannot read.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(${barrierKey}::bigint)`;
}

/** Refused because jobs ran past the bounded wait; nothing changed. */
function jobsRunningError() {
  return new JobHoldError(
    'A nightly job is running right now. Try again in a minute, once it finishes.',
    409,
    'jobsRunning',
  );
}

/** The barrier was not free when this transaction tried it (lockJobHoldTx). */
class BarrierTakenError extends JobHoldError {
  constructor() {
    const refusal = jobsRunningError();
    super(refusal.message, refusal.statusCode, refusal.code);
  }
}

/**
 * Whether the barrier is free right now, as one statement outside any
 * transaction: the try takes the lock and the statement's own end releases it.
 * It never waits, so a waiting hold occupies a pooled connection only for this
 * one statement.
 */
async function barrierLooksFree() {
  const [{ taken }] =
    await prisma.$queryRaw`SELECT pg_try_advisory_xact_lock(${barrierKey}::bigint) AS taken`;
  return taken === true;
}

/**
 * Prisma's refusal when no pooled connection came free in time: P2024 for a
 * query (the pool timeout), P2028 "Unable to start a transaction in the given
 * time" for a transaction (its maxWait). Any other P2028, such as a
 * transaction that ran past its timeout, is a real error.
 */
export function isConnectionWaitTimeout(error) {
  return (
    error?.code === 'P2024' ||
    (error?.code === 'P2028' &&
      /unable to start a transaction in the given time/i.test(error.message))
  );
}

/**
 * barrierLooksFree, refused with 409 jobsRunning if it has no answer by
 * `deadline` (all pooled connections busy). A probe still waiting for a
 * connection then runs when one frees and releases its try at once; nothing
 * waits for it.
 */
async function barrierLooksFreeBy(deadline) {
  const expired = Symbol('expired');
  const probe = barrierLooksFree();
  let timer;
  const deadlinePassed = new Promise(resolve => {
    timer = setTimeout(resolve, Math.max(0, deadline - Date.now()), expired);
  });
  try {
    const answer = await Promise.race([probe, deadlinePassed]);
    if (answer === expired) {
      throw jobsRunningError();
    }
    return answer;
  } catch (error) {
    throw isConnectionWaitTimeout(error) ? jobsRunningError() : error;
  } finally {
    clearTimeout(timer);
    // A probe abandoned at the deadline may still fail later (the pool timeout).
    probe.catch(() => {});
  }
}

/**
 * Take the barrier exclusively on `tx`, without waiting: refused with
 * BarrierTakenError (409 jobsRunning) when a job run or settlement holds it.
 * A blocking exclusive request would make every new shared admission queue
 * behind it (Equoria-puj1e.5.2). Must be the transaction's first lock.
 */
async function excludeJobRunsTx(tx) {
  const [{ taken }] =
    await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(${barrierKey}::bigint) AS taken`;
  if (taken !== true) {
    throw new BarrierTakenError();
  }
}

/**
 * Keep new runs from starting until this transaction ends, lock the control
 * row (creating it, not held, if absent) and return the hold. Serializes hold,
 * release and time-back apply against each other and against every job run.
 * Must be the first statement of the transaction. It does not wait: a running
 * job refuses it at once (409 jobsRunning); inJobHoldTransaction is the
 * waiting form every caller uses.
 */
export async function lockJobHoldTx(tx) {
  await excludeJobRunsTx(tx);
  await tx.$executeRaw`
    INSERT INTO "game_control" ("id", "jobsHeld", "updatedAt")
    VALUES (${controlId}, false, now()) ON CONFLICT ("id") DO NOTHING`;
  const [row] = await tx.$queryRaw`
    SELECT "jobsHeld", "heldAt", "heldById", "reason" FROM "game_control"
    WHERE "id" = ${controlId} FOR UPDATE`;
  return shape(row);
}

/**
 * Run `body(tx, hold)` in a transaction that first holds the barrier
 * exclusively (lockJobHoldTx), waiting at most holdLockWaitMs for running jobs
 * and settlements, including ones that start during the wait (owner q398);
 * past it, refused with 409 jobsRunning and nothing changed.
 *
 * The wait holds no pooled connection (Codex desk-round-1203b): it polls with
 * barrierLooksFree and opens the transaction only once the barrier is free.
 * If a run slips in first, the transaction's try fails at once and it rolls
 * back, so it is never open while it waits. The wait therefore takes no
 * connection from admitted work, and once a hold has the barrier no job or
 * settlement is mid-run; the body uses only `tx`.
 *
 * The deadline also bounds every wait for a pooled connection (Equoria-bhl8m):
 * the probe gets no answer past it, and the transaction waits for its
 * connection at most what is left (maxWait, never more than the caller's).
 * Either running out is the same 409 jobsRunning, and nothing has changed: the
 * body has not started. An error once the body has started is never mapped.
 * @template T
 * @param {(tx: object, hold: object) => Promise<T>} body
 * @param {{ timeout?: number, maxWait?: number }} [txOptions]
 * @returns {Promise<T>}
 */
export async function inJobHoldTransaction(body, txOptions) {
  const deadline = Date.now() + holdLockWaitMs;
  for (;;) {
    if (await barrierLooksFreeBy(deadline)) {
      const left = deadline - Date.now();
      if (left <= 0) {
        throw jobsRunningError();
      }
      let started = false;
      try {
        return await prisma.$transaction(
          async tx => {
            started = true;
            return body(tx, await lockJobHoldTx(tx));
          },
          { ...txOptions, maxWait: Math.min(txOptions?.maxWait ?? left, left) },
        );
      } catch (error) {
        if (!started && isConnectionWaitTimeout(error)) {
          throw jobsRunningError();
        }
        if (!(error instanceof BarrierTakenError)) {
          throw error;
        }
      }
    }
    const left = deadline - Date.now();
    if (left <= 0) {
      throw jobsRunningError();
    }
    await new Promise(resolve => setTimeout(resolve, Math.min(barrierRetryMs, left)));
  }
}

/**
 * Hold or release the nightly jobs.
 * @param {{ actor: { id: string, role: string }, held: boolean, reason?: string }} params
 * @returns {Promise<object>} the hold after the change
 */
export async function setJobHold({ actor, held, reason }) {
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (note.length > jobHoldReasonMaxLength) {
    throw new JobHoldError(
      `The reason can be at most ${jobHoldReasonMaxLength} characters.`,
      400,
      'jobHoldReasonTooLong',
    );
  }
  return inJobHoldTransaction(
    async (tx, before) => {
      if (before.held === held) {
        throw held
          ? new JobHoldError('The nightly jobs are already held.', 409, 'jobsAlreadyHeld')
          : new JobHoldError('The nightly jobs are not held.', 409, 'jobsNotHeld');
      }
      const now = new Date();
      const row = await tx.gameControl.update({
        where: { id: controlId },
        data: held
          ? { jobsHeld: true, heldAt: now, heldById: actor.id, reason: note || null }
          : { jobsHeld: false, heldAt: null, heldById: null, reason: null },
      });
      await recordStaffActionTx(tx, {
        actorId: actor.id,
        actorRole: actor.role,
        capability: 'jobs.hold',
        targetType: 'game',
        targetId: 'nightlyJobs',
        reason: note || null,
        before: { held: before.held },
        after: { held },
      });
      return shape(row);
    },
    { timeout: holdTxTimeoutMs },
  );
}
