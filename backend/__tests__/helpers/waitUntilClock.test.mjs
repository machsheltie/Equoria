import { expect, it } from '@jest/globals';
import { waitUntilClock } from './waitUntilClock.mjs';

it('sleeps again when the first sleep wakes a millisecond early', async () => {
  let clock = Date.parse('2026-12-25T02:27:45.000Z');
  const target = Date.parse('2026-12-25T02:28:00.000Z');
  const sleeps = [];
  const sleep = async ms => {
    sleeps.push(ms);
    clock += ms - (sleeps.length === 1 ? 1 : 0);
  };

  await waitUntilClock(target, { now: () => clock, sleep });

  expect(clock).toBeGreaterThanOrEqual(target);
  expect(sleeps).toEqual([15_000, 1]);
});

it('does not sleep when the clock is already past the target', async () => {
  const target = Date.parse('2026-12-25T02:28:00.000Z');
  const sleep = async () => {
    throw new Error('A past target should not sleep');
  };

  await waitUntilClock(target, { now: () => target + 1, sleep });
});
