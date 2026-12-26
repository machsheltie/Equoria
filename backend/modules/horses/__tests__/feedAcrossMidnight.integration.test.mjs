/**
 * A feeding that waits for its horse while the Eastern day ends belongs to the new day
 * (Equoria-t4ekc.3, Codex round 1). The time was read before the horse was held, so the feeding
 * was written down under yesterday and a second one, with a second herb, was accepted at once.
 *
 * The test holds the horse's real row, sees the feeding wait for it one second before midnight,
 * moves the clock (only Date) past midnight, and lets go. Real routes, sign-in, CSRF, database.
 */

import { describe, it, expect, jest, beforeEach, afterEach, afterAll } from '@jest/globals';

import { createBarrierClient, holdLock, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { getFeedHealth } from '../../../utils/horseHealth.mjs';
import { answer, daysAgo, feedRecord, herbPlayers, herbRecord, markOf } from './helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-t4ekc3Midnight');
const barrierClient = createBarrierClient();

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
const iso = date => date.toISOString();
let beforeMidnight;
let afterMidnight;

beforeEach(() => {
  const midnight = startOfGameDayIndex(gameDayIndex(new Date()) + 1).getTime();
  beforeMidnight = new Date(midnight - 1000);
  afterMidnight = new Date(midnight + 1000);
  jest.useFakeTimers({ now: beforeMidnight, doNotFake: realExceptDate });
});
afterEach(async () => {
  jest.useRealTimers();
  await cleanUp();
}, 60000);
afterAll(() => barrierClient.$disconnect());

/** Send the feeding before midnight, and let it have the horse after midnight. */
async function feedAcrossMidnight(owner, mount, herb) {
  const held = await holdLock(barrierClient, horseRowLock(mount.id));
  let feeding;
  try {
    // A supertest request is thenable, not a Promise; Promise.resolve starts it.
    feeding = Promise.resolve(owner.feed(mount, herb));
    await held.waitForQueued(1);
    jest.setSystemTime(afterMidnight);
  } finally {
    await held.release();
  }
  return feeding;
}

describe('a feeding that waits for its horse past midnight', () => {
  it('is the new day’s feeding and herb, so a second of either is refused', async () => {
    const tonics = ['a', 'b'].map(id => herbRecord('goldenOatTonic', id));
    const owner = await player([feedRecord(), ...tonics]);
    const mount = await horse(owner);

    expect((await feedAcrossMidnight(owner, mount, 'goldenOatTonic')).status).toBe(200);

    const fed = await horseNow(mount.id);
    // markOf() reads the clock, which now stands after midnight.
    expect(fed.tack).toEqual({ herb: markOf() });
    expect([fed.lastFedDate, fed.hungerSince].map(iso)).toEqual([iso(afterMidnight), iso(afterMidnight)]);

    const again = [await owner.feed(mount, 'goldenOatTonic'), await owner.feed(mount)];
    expect(again.map(answer)).toEqual([
      { status: 400, code: undefined },
      { status: 400, code: undefined },
    ]);
    expect(await owner.unitsOf('goldenOatTonic')).toBe(1);
    expect(await owner.unitsOf('basic')).toBe(9);
    expect(await horseNow(mount.id)).toEqual(fed);
  }, 60000);

  it('raises the hunger the horse has on the new day', async () => {
    const owner = await player([feedRecord(), herbRecord('sweetCloverBundle')]);
    // Six days is the last day of Good; past midnight it is seven, Fair.
    const mount = await horse(owner, { lastFedDate: daysAgo(6), hungerSince: null });
    expect(getFeedHealth(mount, beforeMidnight)).toBe('Good');

    expect((await feedAcrossMidnight(owner, mount, 'sweetCloverBundle')).status).toBe(200);

    const fed = await horseNow(mount.id);
    expect(getFeedHealth(fed, afterMidnight)).toBe('Very Good');
    expect(gameDayIndex(afterMidnight) - gameDayIndex(fed.hungerSince)).toBe(4);
  }, 60000);

  it('counts for a mare in foal as the first of the new day', async () => {
    const owner = await player([feedRecord('performance')]);
    // Hungry enough for a second feeding on the evening of a day that already counts.
    const mare = await horse(owner, {
      equippedFeedType: 'performance',
      inFoalSinceDate: daysAgo(2),
      lastFedDate: daysAgo(0),
      hungerSince: daysAgo(4),
      lastFedTier: 'basic',
      pregnancyFeedingsByTier: { basic: 1 },
    });

    expect((await feedAcrossMidnight(owner, mare)).status).toBe(200);

    const fed = await horseNow(mare.id);
    expect(iso(fed.lastFedDate)).toBe(iso(afterMidnight));
    expect(fed).toMatchObject({
      lastFedTier: 'performance',
      pregnancyFeedingsByTier: { basic: 1, performance: 1 },
    });
  }, 60000);

  it('is not needed by a horse who turns 21 on the new day', async () => {
    const owner = await player([feedRecord()]);
    const mount = await horse(owner, {
      dateOfBirth: gameCalendarDate(new Date(), 1 - 21 * 7),
      age: 20,
    });

    const res = await feedAcrossMidnight(owner, mount);

    expect(res.status).toBe(200);
    expect(res.body.data.skipped).toBe('retired');
    expect(await owner.unitsOf('basic')).toBe(10);
    expect(iso((await horseNow(mount.id)).lastFedDate)).toBe(iso(mount.lastFedDate));
  }, 60000);
});
