/**
 * Run real work at a named moment: only the date is set, every timer stays real, so the database,
 * the routes and the locks work as they do.
 */

import { jest } from '@jest/globals';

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

export async function atInstant(instant, work) {
  jest.useFakeTimers({ now: instant, doNotFake: realExceptDate });
  try {
    return await work();
  } finally {
    jest.useRealTimers();
  }
}
