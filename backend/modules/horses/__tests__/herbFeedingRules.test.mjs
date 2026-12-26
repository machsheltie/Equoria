/**
 * The feeding rules an herb changes: the stat chance, the hunger step and the pregnancy points
 * (Equoria-t4ekc.3; owner rulings Q-DESK-959 A to 961 A). Pure.
 */

import { describe, it, expect } from '@jest/globals';
import { getFeedHealth, hungerFeedingPlan } from '../../../utils/horseHealth.mjs';
import { rollStatBoost } from '../services/horseFeedService.mjs';
import { calculatePregnancyEpigeneticChances } from '../services/pregnancyBonus.mjs';

/** An rng that answers `first`, then 0, and counts its calls. */
const rolls = first => {
  const rng = () => (rng.calls++ === 0 ? first : 0);
  rng.calls = 0;
  return rng;
};
const gain = { stat: 'precision', amount: 1 };

describe('5 points more on the stat chance', () => {
  it.each([
    ['basic', 0.049, gain],
    ['basic', 0.05, null],
    ['performance', 0.149, gain],
    ['performance', 0.15, null],
    ['elite', 0.299, gain],
    ['elite', 0.3, null],
  ])('%s at a roll of %d', (tier, roll, expected) => {
    expect(rollStatBoost(tier, rolls(roll), 5)).toEqual(expected);
  });

  it('without them nothing changes: Basic does not even roll', () => {
    const rng = rolls(0);
    expect(rollStatBoost('basic', rng)).toBeNull();
    expect(rng.calls).toBe(0);
    expect(rollStatBoost('elite', rolls(0.249))).toEqual(gain);
    expect(rollStatBoost('elite', rolls(0.25))).toBeNull();
    expect(rollStatBoost('noSuchFeed', rolls(0), 5)).toBeNull();
  });
});

describe('hunger steps', () => {
  const now = new Date('2026-12-28T17:00:00.000Z');
  const hungry = days => ({ lastFedDate: new Date(now.getTime() - days * 24 * 60 * 60 * 1000) });
  const hungerAfter = (days, levels) => {
    const plan = hungerFeedingPlan(hungry(days), now, levels);
    expect(plan.canFeed).toBe(true);
    return getFeedHealth({ lastFedDate: now, hungerSince: plan.hungerSince }, now);
  };

  it.each([
    ['Bad', 9, 'Fair', 'Good'],
    ['Fair', 7, 'Good', 'Very Good'],
    ['Good', 5, 'Very Good', 'Excellent'],
    ['Very Good', 3, 'Excellent', 'Excellent'],
  ])('from %s: one step, and two', (word, days, one, two) => {
    expect(getFeedHealth(hungry(days), now)).toBe(word);
    expect(hungerAfter(days)).toBe(one);
    expect(hungerAfter(days, 2)).toBe(two);
  });
});

describe('the points of a mare fed with a Blend or a Mash', () => {
  const chances = calculatePregnancyEpigeneticChances;

  it.each([
    ['Performance and the Blend', { performance: 7, herbPoints: 35 }, { performancePlus: 7 }],
    ['High Performance and the Mash', { highPerformance: 7, herbPoints: 35 }, { elite: 7 }],
  ])('seven days of %s give what the better feed gives', (_label, fed, same) => {
    const { feedQuality, ...given } = chances(fed);
    const { feedQuality: _better, ...better } = chances(same);
    expect(given).toEqual(better);
    // The herb is not a feeding and does not change the feed.
    const { herbPoints: _points, ...feedOnly } = fed;
    expect(feedQuality).toBe(chances(feedOnly).feedQuality);
  });

  it('one day of seven counts for a seventh, and a missed day still ends the birth boost', () => {
    expect(chances({ basic: 7, herbPoints: 10 })).toMatchObject({ totalFeedings: 7 });
    expect(chances({ basic: 7, herbPoints: 10 }).positiveChance).toBeCloseTo(10 / 7, 10);
    expect(chances({ basic: 7, herbPoints: 10 }).birthStatBoostPct).toBeCloseTo(2 / 7, 10);
    expect(chances({ basic: 6, herbPoints: 10 })).toMatchObject({ birthStatBoostPct: 0, totalFeedings: 6 });
  });

  it.each([[-5], ['x'], [null], [{}]])('unreadable points (%j) count as none', herbPoints => {
    expect(chances({ elite: 7, herbPoints })).toEqual(chances({ elite: 7 }));
  });
});
