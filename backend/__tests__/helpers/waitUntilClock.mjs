import { setTimeout as realSleep } from 'node:timers/promises';

export async function waitUntilClock(target, { now = Date.now, sleep = realSleep } = {}) {
  let remaining = target - now();
  while (remaining > 0) {
    await sleep(remaining);
    remaining = target - now();
  }
}
