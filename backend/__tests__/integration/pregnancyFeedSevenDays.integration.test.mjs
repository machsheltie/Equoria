/**
 * Only the seven Eastern days of a pregnancy count for the foal (Equoria-t7nit; BF-13-FINAL,
 * owner ruling 2026-12-04). The foal is born at 00:25 Eastern on day 7, or later when the job is
 * late, and a feed after that midnight filled in for a missed day.
 *
 * Real database, feeding, foaling and Time Back rules. Only Date is set by hand. It sits here
 * because it crosses horses and staff.
 */

import { describe, it, expect, jest, afterEach, afterAll } from '@jest/globals';

import { createBarrierClient, holdLock } from '../helpers/rowLockBarrier.mjs';
import { gameCalendarDate } from '../../utils/gameTime.mjs';
import { applyFieldRuleTx, movedFieldRules, windowParams } from '../../modules/staff/services/timeBackRules.mjs';
import { createFoalFromPregnancy } from '../../modules/horses/services/foalingService.mjs';
import { feedHorse } from '../../modules/horses/services/horseFeedService.mjs';
import { feedRecord, herbPlayers } from '../../modules/horses/__tests__/helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-t7nit');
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

/** Run `action` with the clock at this instant. */
async function at(instant, action) {
  jest.useFakeTimers({ now: new Date(instant), doNotFake: realExceptDate });
  try {
    return await action();
  } finally {
    jest.useRealTimers();
  }
}

afterEach(cleanUp, 60000);
afterAll(() => barrierClient.$disconnect());

/** A mare on Elite Feed, bred at `bredAt` and last fed at `lastFedAt`, with what counts so far. */
async function mareInFoal({ bredAt, lastFedAt, counted = {} }) {
  const owner = await player([feedRecord('elite'), feedRecord('basic')]);
  const born = { dateOfBirth: gameCalendarDate(bredAt, -6 * 7), age: 6 };
  const sire = await horse(owner, { ...born, sex: 'Stallion' });
  const mare = await horse(owner, {
    ...born,
    equippedFeedType: 'elite',
    lastFedDate: new Date(lastFedAt),
    inFoalSinceDate: new Date(bredAt),
    pregnancySireId: sire.id,
    pregnancyFeedingsByTier: counted,
  });
  // 0.99: no stat is gained.
  const feedAt = instant => at(instant, () => feedHorse({ userId: owner.id, horseId: mare.id, rng: () => 0.99 }));
  const countsNow = async () => (await horseNow(mare.id)).pregnancyFeedingsByTier;
  return { owner, mare, feedAt, countsNow };
}

describe('the last day that counts', () => {
  it.each([
    // Bred 23:50 Eastern; midnight of day 7 is under seven times 24 hours later.
    ['in an ordinary week', '2027-06-08T03:50:00.000Z', '2027-06-14T04:00:00.000Z'],
    // The clocks spring forward on 14 March: 23:50 EST to 00:00 EDT.
    ['when the clocks spring forward', '2027-03-11T04:50:00.000Z', '2027-03-17T04:00:00.000Z'],
    // The clocks go back on 7 November. Bred 00:05 EDT: day 6 ends over seven times 24 hours later.
    ['when the clocks go back', '2027-11-03T04:05:00.000Z', '2027-11-10T05:00:00.000Z'],
  ])('ends at Eastern midnight %s', async (_label, bredAt, daySevenStarts) => {
    const midnight = new Date(daySevenStarts).getTime();
    const { owner, feedAt, countsNow } = await mareInFoal({
      bredAt,
      lastFedAt: midnight - 30 * 60 * 60 * 1000,
      counted: { elite: 5 },
    });

    await feedAt(midnight - 1);
    expect(await countsNow()).toEqual({ elite: 6 });

    // 00:00 to 00:25, before the foal is born: she is fed, and it is no day of hers.
    await feedAt(midnight);
    expect(await countsNow()).toEqual({ elite: 6 });
    expect(await owner.unitsOf('elite')).toBe(8);
  });
});

describe('a foaling job that runs late', () => {
  it('leaves the seven days as they were, however long she waits', async () => {
    const { owner, mare, feedAt, countsNow } = await mareInFoal({
      bredAt: '2027-06-07T14:00:00.000Z',
      lastFedAt: '2027-06-13T14:00:00.000Z',
      counted: { elite: 6, basic: 1 },
    });

    for (const late of ['2027-06-14T16:00:00.000Z', '2027-06-15T16:00:00.000Z', '2027-06-17T16:00:00.000Z']) {
      await feedAt(late);
      // Fed like any other horse: a unit is used and the day is written down.
      expect((await horseNow(mare.id)).lastFedDate.toISOString()).toBe(late);
      expect(await countsNow()).toEqual({ elite: 6, basic: 1 });
    }
    expect(await owner.unitsOf('elite')).toBe(7);

    const { breedingAnalysis } = await at('2027-06-18T04:25:00.000Z', () =>
      createFoalFromPregnancy({
        damId: mare.id,
        options: { statRng: () => 0.5, traitRng: () => 0.99 },
      }),
    );
    expect(breedingAnalysis.pregnancyBonus.birthStatBoostPct).toBeCloseTo((6 * 4) / 7, 5);
  });
});

describe('a pregnancy moved by Time Back', () => {
  // Bred on 7 June. The game was away for three days, from noon on 10 June to noon on 13 June.
  const bredAt = '2027-06-07T14:00:00.000Z';
  const outage = { start: new Date('2027-06-10T16:00:00.000Z'), end: new Date('2027-06-13T16:00:00.000Z') };

  /**
   * Time Back's own rules for this mare's dates, and for no other horse. The record they write to
   * is gone again before anyone else could see it.
   */
  async function giveTimeBackTx(tx, ownerId, mareId) {
    const pauseMs = outage.end.getTime() - outage.start.getTime();
    const window = windowParams({ ...outage, startDate: '2027-06-10', endDate: '2027-06-13', pauseMs });
    const { id: timeBackId } = await tx.timeBack.create({
      data: {
        windowStart: outage.start,
        windowEnd: outage.end,
        pauseSeconds: pauseMs / 1000,
        appliedById: ownerId,
        summary: {},
      },
    });
    for (const key of ['Horse.inFoalSinceDate', 'Horse.lastFedDate', 'Horse.hungerSince']) {
      const rule = movedFieldRules.find(moved => moved.key === key);
      await applyFieldRuleTx(tx, timeBackId, rule, window, [mareId]);
    }
    await tx.timeBackChange.deleteMany({ where: { timeBackId } });
    await tx.timeBack.delete({ where: { id: timeBackId } });
  }

  it('has seven days from where it was moved to', async () => {
    const { owner, mare, feedAt, countsNow } = await mareInFoal({
      bredAt,
      lastFedAt: '2027-06-09T14:00:00.000Z',
      counted: { elite: 3 },
    });
    await barrierClient.$transaction(tx => giveTimeBackTx(tx, owner.id, mare.id));
    expect((await horseNow(mare.id)).inFoalSinceDate.toISOString()).toBe('2027-06-10T14:00:00.000Z');

    // Four days are left: 13 to 16 June. By the old date the last three would be too late.
    for (const [day, counted] of [
      [13, 4],
      [14, 5],
      [15, 6],
      [16, 7],
      [17, 7],
    ]) {
      await feedAt(`2027-06-${day}T20:00:00.000Z`);
      expect({ day, counts: await countsNow() }).toEqual({ day, counts: { elite: counted } });
    }
  });

  it('counts a feeding that waited while it was moved', async () => {
    // Fed after the outage, so Time Back leaves her feed clock alone and moves only the pregnancy.
    const { owner, mare, feedAt, countsNow } = await mareInFoal({
      bredAt,
      lastFedAt: '2027-06-13T19:00:00.000Z',
      counted: { elite: 4 },
    });

    const held = await holdLock(barrierClient, tx => giveTimeBackTx(tx, owner.id, mare.id));
    let feeding;
    try {
      feeding = feedAt('2027-06-14T14:00:00.000Z');
      await held.waitForQueued(1);
    } finally {
      await held.release();
    }
    await feeding;

    expect((await horseNow(mare.id)).inFoalSinceDate.toISOString()).toBe('2027-06-10T14:00:00.000Z');
    expect(await countsNow()).toEqual({ elite: 5 });
  });
});
