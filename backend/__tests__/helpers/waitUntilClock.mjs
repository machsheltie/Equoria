import { setTimeout as realSleep } from 'node:timers/promises';

export async function waitUntilClock(target, { now = Date.now, sleep = realSleep } = {}) {
  const remaining = target - now();
  if (remaining > 0) {
    await sleep(remaining);
  }
}
