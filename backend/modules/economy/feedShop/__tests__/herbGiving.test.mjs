/**
 * What each herb and supplement does, and when it is refused (Equoria-t4ekc.3, .4; owner rulings
 * Q-DESK-959 A to 961 A, 963 A). Pure.
 */

import { describe, it, expect } from '@jest/globals';
import {
  feedingHerbById,
  heldHerbIndex,
  heldHerbs,
  herbFeedingEffects,
  herbGivenToday,
  herbRefusal,
  rosehipTreat,
  withHerbGiven,
} from '../services/herbGiving.mjs';

const now = new Date('2026-12-29T04:30:00.000Z'); // 11:30 pm Eastern on 28 December
const givenToday = { herb: { givenOn: '2026-12-28' } };

const horse = (extra = {}) => ({
  name: 'Moonflower',
  tack: null,
  hunger: 'Good',
  inFoal: true,
  feedingDaysOver: false,
  firstFeedingToday: true,
  feedTier: 'performance',
  bondFull: false,
  ...extra,
});
const refusalOf = (herb, extra) => herbRefusal(herb, horse(extra), now);
const clover = feedingHerbById('sweetCloverBundle');
const tonic = feedingHerbById('goldenOatTonic');
const blend = feedingHerbById('raspberryLeafBlend');
const mash = feedingHerbById('maresGoldMash');

describe('what can go with a feeding', () => {
  it('is four of the five, by their id and nothing else', () => {
    expect([clover, tonic, blend, mash].map(herb => herb.name)).toEqual([
      'Sweet Clover Bundle',
      'Golden Oat Tonic',
      'Raspberry Leaf Blend',
      "Mare's Gold Mash",
    ]);
    for (const other of ['rosehipTreat', 'elite', '', 'constructor', undefined, null, 7, {}]) {
      expect(feedingHerbById(other)).toBeNull();
    }
    expect(feedingHerbById(['sweetCloverBundle'])).toBeNull();
    expect(rosehipTreat).toMatchObject({ itemId: 'rosehipTreat', name: 'Rosehip Treat' });
  });
});

describe('what a feeding does with it', () => {
  const plain = { hungerLevels: 1, statChancePoints: 0, pregnancyPoints: 0 };

  it('is nothing more without one', () => {
    expect(herbFeedingEffects(null, 'elite')).toEqual(plain);
  });

  it('Sweet Clover lifts hunger two steps', () => {
    expect(herbFeedingEffects(clover, 'basic')).toEqual({ ...plain, hungerLevels: 2 });
  });

  it.each(['basic', 'performance', 'performancePlus', 'highPerformance', 'elite'])(
    'the Tonic adds 5 points to the chance with %s',
    tier => {
      expect(herbFeedingEffects(tonic, tier)).toEqual({ ...plain, statChancePoints: 5 });
    },
  );

  it.each([
    ['basic', 5, 10],
    ['performance', 5, 10],
    ['performancePlus', 5, 10],
    ['highPerformance', 5, 5],
    ['elite', 0, 0],
  ])("with %s the Blend stores %i points and the Mash %i, never above Elite's 20", (tier, a, b) => {
    expect(herbFeedingEffects(blend, tier)).toEqual({ ...plain, pregnancyPoints: a });
    expect(herbFeedingEffects(mash, tier)).toEqual({ ...plain, pregnancyPoints: b });
  });
});

describe('when it is refused', () => {
  const refused = {
    givenToday: 'Moonflower has already had an herb or supplement today.',
    wellFed: "Moonflower isn't hungry, so this would do nothing.",
    oneIsEnough: 'One ordinary feeding is enough today.',
    notInFoal: 'Only a mare in foal can have this.',
    feedingDaysOver: 'Her seven feeding days are over, so this would do nothing.',
    eliteFeed: 'Elite Feed already gives her all she can use.',
    alreadyCounted: "Today's feeding already counts for her foal. Give this with tomorrow's first feeding.",
    bondFull: 'Your bond with Moonflower is already as strong as it can be.',
  };
  const refusal = code => ({ code, message: refused[code] });

  it('any second one that day, before every other reason', () => {
    for (const herb of [clover, tonic, blend, mash, rosehipTreat]) {
      expect(refusalOf(herb, { tack: givenToday, inFoal: false, hunger: 'Excellent', bondFull: true })).toEqual(
        refusal('givenToday'),
      );
    }
  });

  it.each([
    ['Excellent', refusal('wellFed')],
    ['retired', refusal('wellFed')],
    ['Very Good', refusal('oneIsEnough')],
    ['Good', null],
    ['Fair', null],
    ['Bad', null],
  ])('Sweet Clover at hunger %s', (hunger, expected) => {
    expect(refusalOf(clover, { hunger })).toEqual(expected);
  });

  it('the Tonic never, for what the horse is', () => {
    expect(
      refusalOf(tonic, { hunger: 'Excellent', inFoal: false, firstFeedingToday: false, bondFull: true }),
    ).toBeNull();
  });

  it.each([
    [{}, null],
    [{ inFoal: false, feedTier: 'elite' }, refusal('notInFoal')],
    [{ feedingDaysOver: true, feedTier: 'elite' }, refusal('feedingDaysOver')],
    [{ feedTier: 'elite' }, refusal('eliteFeed')],
    [{ firstFeedingToday: false }, refusal('alreadyCounted')],
    [{ feedTier: null }, null],
  ])('the Blend and the Mash for %j', (extra, expected) => {
    expect(refusalOf(blend, extra)).toEqual(expected);
    expect(refusalOf(mash, extra)).toEqual(expected);
  });

  it('the Rosehip Treat only when the bond is full', () => {
    expect(refusalOf(rosehipTreat, { hunger: 'Excellent', inFoal: false })).toBeNull();
    expect(refusalOf(rosehipTreat, { bondFull: true })).toEqual(refusal('bondFull'));
  });
});

describe("the day's mark", () => {
  it('counts on its own Eastern day and not on the next', () => {
    expect(herbGivenToday(givenToday, now)).toBe(true);
    expect(herbGivenToday(givenToday, new Date('2026-12-29T04:59:59.999Z'))).toBe(true);
    expect(herbGivenToday(givenToday, new Date('2026-12-29T05:00:00.000Z'))).toBe(false);
  });

  it.each([[null], [undefined], ['saddle'], [[]], [{}], [{ herb: '2026-12-28' }], [{ herb: null }]])(
    'is not on %j, and is written whole over it',
    tack => {
      expect(herbGivenToday(tack, now)).toBe(false);
      expect(withHerbGiven(tack, now)).toEqual(givenToday);
    },
  );

  it('leaves the rest of the tack as it is', () => {
    const tack = { saddle: 'dressage-saddle', herb: { givenOn: '2026-12-01' } };
    expect(withHerbGiven(tack, now)).toEqual({ saddle: 'dressage-saddle', ...givenToday });
    expect(tack.herb.givenOn).toBe('2026-12-01');
  });
});

describe('the ones a player holds', () => {
  const inventory = [
    { id: 'a', itemId: 'goldenOatTonic', category: 'herb', quantity: 0 },
    { id: 'b', itemId: 'goldenOatTonic', category: 'herb', quantity: 1, craftedAt: '2026-12-20' },
    { id: 'c', itemId: 'saddle', category: 'saddle', quantity: 1 },
    null,
    { id: 'd', itemId: 'sweetCloverBundle', category: 'herb' },
    { id: 'shelf-x', itemId: 'goldenOatTonic', category: 'herb', quantity: 2 },
  ];

  it('are found by what they are, whatever record they sit in', () => {
    expect(heldHerbIndex(inventory, 'goldenOatTonic')).toBe(1);
    expect(heldHerbIndex(inventory, 'sweetCloverBundle')).toBe(4);
    expect(heldHerbIndex(inventory, 'rosehipTreat')).toBe(-1);
  });

  it('are counted together, in the shelf order, and none that are out', () => {
    expect(heldHerbs(inventory).map(({ herb, count }) => [herb.itemId, count])).toEqual([
      ['sweetCloverBundle', 1],
      ['goldenOatTonic', 3],
    ]);
    expect(heldHerbs([])).toEqual([]);
  });
});
