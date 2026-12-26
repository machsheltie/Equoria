/**
 * Equoria-prcv0 (owner ruling Q-DESK-977 A): with the Competitor job a rider's hidden items
 * come to light 3 every 50 shows instead of every 100. The star levels, and so the pay, come
 * at the same shows with the job as without it. Pure rule: applyGrowthShows.
 */

import { describe, it, expect } from '@jest/globals';
import { applyGrowthShows } from '../constants/staffGrowth.mjs';

const job = { competitorJob: true };
const twelveItems = revealed =>
  Array.from({ length: 12 }, (_, i) => ({ kind: 'trait', value: `item${i}`, sign: 'positive', revealed }));
const rider = (showsAtLevel = 0, starLevel = 'rookie', revealed = false) => ({
  starLevel,
  showsAtLevel,
  items: twelveItems(revealed),
});
const shown = state => state.items.filter(item => item.revealed).length;

/** A source of luck that counts how often it was asked. */
function counted() {
  const random = () => {
    random.draws += 1;
    return 0.5;
  };
  random.draws = 0;
  return random;
}

/** Record `count` shows one at a time, noting what is shown after each total asked about. */
function showByShow(state, count, options, noted = []) {
  let next = state;
  const at = new Map();
  for (let total = 1; total <= count; total += 1) {
    next = applyGrowthShows(next, 1, counted(), options);
    if (noted.includes(total)) {
      at.set(total, shown(next));
    }
  }
  return { state: next, seen: noted.map(total => at.get(total)) };
}

const totals = [50, 100, 150, 200, 300, 400];
const withTheJob = [3, 6, 9, 12, 12, 12];
const without = [0, 3, 3, 6, 9, 12];

describe('rider discoveries with the Competitor job', () => {
  it('come 3 every 50 shows with the job and every 100 without it, show by show', () => {
    expect(showByShow(rider(), 400, job, totals).seen).toEqual(withTheJob);
    expect(showByShow(rider(), 400, undefined, totals).seen).toEqual(without);
  });

  it('come the same when the shows are recorded in one call', () => {
    expect(totals.map(n => shown(applyGrowthShows(rider(), n, counted(), job)))).toEqual(withTheJob);
    expect(totals.map(n => shown(applyGrowthShows(rider(), n, counted())))).toEqual(without);
  });

  it('come once for the 50th show and once for the 100th when one call passes both', () => {
    const next = applyGrowthShows(rider(49), 51, counted(), job);
    expect(next).toMatchObject({ starLevel: 'novice', showsAtLevel: 0, levelsGained: ['novice'] });
    expect(shown(next)).toBe(6);
  });

  it('never move a star: the level and the count are the same after every show', () => {
    let plain = rider();
    let competitor = rider();
    for (let total = 1; total <= 420; total += 1) {
      plain = applyGrowthShows(plain, 1, counted());
      competitor = applyGrowthShows(competitor, 1, counted(), job);
      expect([competitor.starLevel, competitor.showsAtLevel, competitor.levelsGained]).toEqual([
        plain.starLevel,
        plain.showsAtLevel,
        plain.levelsGained,
      ]);
    }
  });

  it('give nothing back when the job is taken at show 60: next at 100, then every 50', () => {
    const sixty = applyGrowthShows(rider(), 60, counted());
    // Shows 61 to 99 bring nothing: show 50 has passed.
    const before = showByShow(sixty, 39, job);
    expect(shown(before.state)).toBe(0);
    expect(showByShow(sixty, 190, job, [40, 90, 140, 190]).seen).toEqual([3, 6, 9, 12]);
  });

  it('bring nothing for an Expert', () => {
    const random = counted();
    const next = applyGrowthShows(rider(0, 'expert'), 200, random, job);
    expect(shown(next)).toBe(0);
    expect(random.draws).toBe(0);
  });

  it('bring nothing when nothing is hidden', () => {
    const random = counted();
    const state = rider(49, 'rookie', true);
    const next = applyGrowthShows(state, 1, random, job);
    expect(next.items).toEqual(state.items);
    expect(random.draws).toBe(0);
  });

  it('leave a rider without the job exactly as before, from every count', () => {
    for (let start = 0; start < 100; start += 1) {
      for (const options of [undefined, { competitorJob: false }]) {
        const random = counted();
        const next = applyGrowthShows(rider(start), 60, random, options);
        const levelUp = start + 60 >= 100;
        expect([start, next.starLevel, next.showsAtLevel, shown(next), random.draws]).toEqual([
          start,
          levelUp ? 'novice' : 'rookie',
          levelUp ? start - 40 : start + 60,
          levelUp ? 3 : 0,
          levelUp ? 3 : 0,
        ]);
      }
    }
  });
});
