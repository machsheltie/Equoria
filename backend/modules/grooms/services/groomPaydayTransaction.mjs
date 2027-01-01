/**
 * One transaction of the Owner's manual groom payday (Equoria-8f5wr).
 *
 * It takes the nightly-job barrier in shared mode before any other lock, because an undo of time
 * given back takes a player's grooms in more than one pass and beside a payment the two could
 * deadlock. Each payment holds the barrier itself: on a connection of its own, for the whole run,
 * the barrier could be lost while payments went on, and cost one of production's three
 * connections. An apply or undo may therefore run between two players; each payment decides from
 * the rows it locks.
 *
 * ONLY for the payday. The nightly settlement already holds the barrier on its job's own
 * connection and must not ask for it again. An apply, undo or hold change only tries the barrier
 * and tries again (jobHoldService.mjs); were one ever to queue for it behind the job, a settlement
 * asking again would queue behind that and so wait for itself, which PostgreSQL cannot see.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { isConnectionWaitTimeout, takeJobBarrierSharedTx } from '../../staff/index.mjs';

/** How long a step waits for a connection, and then for an apply, undo or hold change to end. */
const startWaitMs = 10_000;
/** What the step itself may take once it has the barrier. */
const bodyTimeoutMs = 30_000;

/** The step never began: no connection came free or the barrier stayed taken. Nothing was written. */
export class PaydayStepNotStartedError extends Error {
  constructor(cause) {
    super(`The payday step could not start: ${cause.message}`, { cause });
    this.name = 'PaydayStepNotStartedError';
    this.code = 'paydayStepNotStarted';
  }
}

/** A wait that ran out: for a connection, or for the barrier (lock_timeout, SQLSTATE 55P03). */
const isBusy = error => isConnectionWaitTimeout(error) || error?.meta?.code === '55P03';

/**
 * Run `body(tx)` with the barrier held until the transaction ends.
 * @template T
 * @param {(tx: object) => Promise<T>} body
 * @returns {Promise<T>}
 * @throws {PaydayStepNotStartedError} when `body` was never called; every other error is its own
 */
export async function inPaydayTransaction(body) {
  let started = false;
  try {
    return await prisma.$transaction(
      async tx => {
        // Bounds the wait for the barrier alone, so that it never eats into the body's time.
        await tx.$queryRaw`SELECT set_config('lock_timeout', ${`${startWaitMs}ms`}, true)`;
        await takeJobBarrierSharedTx(tx);
        await tx.$executeRaw`SET LOCAL lock_timeout TO DEFAULT`;
        started = true;
        return body(tx);
      },
      { maxWait: startWaitMs, timeout: startWaitMs + bodyTimeoutMs },
    );
  } catch (error) {
    if (started) {
      throw error;
    }
    // Callers log the message only. Anything but a wait that ran out may be a fault in the code.
    if (!isBusy(error)) {
      logger.error(
        `[groomPaydayTransaction] A payday step failed before it began: ${error.message}`,
        {
          stack: error.stack,
        },
      );
    }
    throw new PaydayStepNotStartedError(error);
  }
}
