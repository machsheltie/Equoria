/**
 * Requests in a known order, for the World shop shelf race tests (Equoria-8o83w.1, .2).
 */

import { holdLock } from '../../../../../__tests__/helpers/rowLockBarrier.mjs';

/** `lock` for a barrier: one player's User row. */
export const playerRow = id => tx =>
  tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;

/**
 * `inOrder(lock, ...senders)`: hold `lock`, send the requests one at a time so the order they
 * queue in is known, then let them run. The answers come back in the order sent.
 */
export const senderQueue =
  barrierClient =>
  async (lock, ...senders) => {
    const held = await holdLock(barrierClient, lock);
    const inFlight = [];
    try {
      for (const send of senders) {
        // A supertest request is thenable, not a Promise; Promise.resolve starts it.
        inFlight.push(Promise.resolve(send()));
        await held.waitForQueued(inFlight.length);
      }
    } finally {
      await held.release();
    }
    return Promise.all(inFlight);
  };
