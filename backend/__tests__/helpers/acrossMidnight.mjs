/**
 * An action that waits for a held row while the Eastern day ends (Equoria-a7fvr). The way of
 * feedAcrossMidnight.integration.test.mjs, shared: the row is really held, only Date is set by hand.
 */

import { jest } from '@jest/globals';

import { gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import { holdLock } from './rowLockBarrier.mjs';

// Everything but Date stays real, so the database client and its waits keep running.
const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

/** As text: a Date made while the clock is set by hand does not print in a failure. */
export const iso = date => date?.toISOString() ?? null;

const nextMidnight = () => startOfGameDayIndex(gameDayIndex(new Date()) + 1);

/**
 * A test body run one second before the next Eastern midnight, or before the one that
 * `findMidnight` gives. It gets
 * `{ beforeMidnight, afterMidnight, waitPastMidnight }`; the real clock is back when it ends,
 * however it ends.
 * @param {object} barrierClient - from createBarrierClient()
 * @param {(night: object, ...args: unknown[]) => Promise<void>} body
 * @param {() => Date} [findMidnight]
 */
export const nearMidnight =
  (barrierClient, body, findMidnight = nextMidnight) =>
  async (...args) => {
    const midnight = findMidnight().getTime();
    const beforeMidnight = new Date(midnight - 1000);
    const afterMidnight = new Date(midnight + 1000);

    /**
     * Send the action before midnight while `lock` is held, see it queue, and let it through
     * after midnight. `whileQueued` runs while it still waits.
     */
    const waitPastMidnight = async (lock, send, whileQueued = async () => {}) => {
      const held = await holdLock(barrierClient, lock);
      let action;
      try {
        // A supertest request is thenable, not a Promise; Promise.resolve starts it.
        action = Promise.resolve(send());
        await held.waitForQueued(1);
        await whileQueued();
        jest.setSystemTime(afterMidnight);
      } finally {
        await held.release();
      }
      return action;
    };

    jest.useFakeTimers({ now: beforeMidnight, doNotFake: realExceptDate });
    try {
      await body({ beforeMidnight, afterMidnight, waitPastMidnight }, ...args);
    } finally {
      jest.useRealTimers();
    }
  };
