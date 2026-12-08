/**
 * The shared staff star-level table (owner ruling 2026-10-28, Equoria-nawn5): five levels,
 * stars 1-5, prices 100-500; offers cached from before star levels placed from their old
 * skill word and price. Owner ruling q226 (2026-10-28): every hire, old or new, pays its
 * star level's price. Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2): a new trainer draws
 * its star level directly, at the odds the retired two-step draw gave each level.
 */

import { describe, it, expect } from '@jest/globals';
import {
  drawTrainerStarLevel,
  hiredStaffFee,
  isStaffLevel,
  legacyStaffLevel,
  offerLevelAndFee,
  staffLevelFee,
  staffLevelLabel,
  staffLevelStars,
  staffLevels,
  trainerStarLevelOdds,
} from '../constants/staffLevels.mjs';

describe('the five levels', () => {
  it('are stored as camelCase words with 1-5 stars, labels and prices 100-500', () => {
    expect(
      staffLevels.map(level => [level, staffLevelStars(level), staffLevelLabel(level), staffLevelFee(level)]),
    ).toEqual([
      ['rookie', 1, 'Rookie', 100],
      ['novice', 2, 'Novice', 200],
      ['intermediate', 3, 'Intermediate', 300],
      ['advanced', 4, 'Advanced', 400],
      ['expert', 5, 'Expert', 500],
    ]);
  });

  it('refuses to price an unknown level, and never labels it with the stored word', () => {
    expect(isStaffLevel('master')).toBe(false);
    expect(() => staffLevelFee('master')).toThrow('Unknown staff level');
    expect(staffLevelLabel('master')).toBe('Unrated');
    expect(staffLevelStars('master')).toBe(0);
  });
});

// Riders draw no old skill tier any more (owner ruling 2026-10-29, q282): every new
// rider is a Rookie (riderMarketplace). Old contract: riders drew rookie/developing/
// experienced here too.
//
// Owner ruling 2026-12-03 #1 (Equoria-2yb2b.2) retired the trainers' old skill word.
// Old contract: drawStaffLevel('trainer') drew a skill tier (novice 45 / developing 40 /
// expert 15) and then a level evenly inside it, returning { skillLevel, starLevel }.
// New contract: a trainer draws only its star level, at the same per-level odds that
// two-step draw gave (rookie 22.5, novice 22.5, intermediate 20, advanced 20, expert 15).
describe('drawing a new trainer', () => {
  it('keeps the odds the old two-step draw gave each level', () => {
    expect(trainerStarLevelOdds).toEqual({
      rookie: 22.5,
      novice: 22.5,
      intermediate: 20,
      advanced: 20,
      expert: 15,
    });
    expect(Object.keys(trainerStarLevelOdds)).toEqual([...staffLevels]);
    expect(Object.values(trainerStarLevelOdds).reduce((a, b) => a + b, 0)).toBe(100);
    expect(Object.isFrozen(trainerStarLevelOdds)).toBe(true);
  });

  it.each([
    [0, 'rookie'],
    [0.2249, 'rookie'],
    [0.2251, 'novice'],
    [0.4499, 'novice'],
    [0.4501, 'intermediate'],
    [0.6499, 'intermediate'],
    [0.6501, 'advanced'],
    [0.8499, 'advanced'],
    [0.8501, 'expert'],
    [0.9999999, 'expert'],
  ])('a roll of %d draws %s, from one random number', (roll, starLevel) => {
    let calls = 0;
    const random = () => {
      calls += 1;
      return roll;
    };
    expect(drawTrainerStarLevel(random)).toBe(starLevel);
    expect(calls).toBe(1);
  });

  it('returns only a star level, never a skill word', () => {
    for (let i = 0; i < 50; i++) {
      expect(staffLevels).toContain(drawTrainerStarLevel());
    }
  });
});

// Only marketplace offers cached before star levels (2026-10-28) still carry an old skill
// word without a star level; no stored trainer does (Equoria-2yb2b.2 drops the column).
describe('placing staff from before star levels', () => {
  it.each([
    // q282: a rider has no old skill word; one stored without a star level is a Rookie.
    ['rider', 'rookie', 225, 'rookie'],
    ['rider', 'experienced', 800, 'rookie'],
    ['trainer', 'novice', 149, 'rookie'],
    ['trainer', 'novice', 150, 'novice'],
    ['trainer', 'developing', 274, 'intermediate'],
    ['trainer', 'developing', 275, 'advanced'],
    ['trainer', 'expert', 350, 'expert'],
    ['groom', 'novice', 2, 'rookie'],
    ['groom', 'novice', 3, 'rookie'],
    ['groom', 'intermediate', 5, 'rookie'],
    ['groom', 'expert', 10, 'rookie'],
    ['groom', 'master', 18, 'rookie'],
    ['groom', 'mysterious', 9, 'rookie'],
  ])('%s %s at %i is %s', (type, skillLevel, measure, expected) => {
    expect(legacyStaffLevel(type, skillLevel, measure)).toBe(expected);
  });

  // Owner ruling q226 changed this contract: an old offer used to cost what it
  // advertised; now every offer costs its level's price.
  it('every offer costs its level price; an old offer is placed from its old skill word', () => {
    expect(offerLevelAndFee('rider', { starLevel: 'advanced', weeklyRate: 999 }, 999)).toEqual({
      starLevel: 'advanced',
      fee: 400,
    });
    // q282: an old rider offer with only its retired skill word is a Rookie.
    expect(offerLevelAndFee('rider', { skillLevel: 'experienced', weeklyRate: 650 }, 650)).toEqual({
      starLevel: 'rookie',
      fee: 100,
    });
    expect(offerLevelAndFee('groom', { starLevel: 'advanced', weeklyFee: 999 })).toEqual({
      starLevel: 'advanced',
      fee: 400,
    });
  });

  // Equoria-2yb2b.2: trainer offers cached before the skill word was retired carry both
  // words; the star level decides. Offers cached before star levels carry only the old
  // word and rate, which place them as the 20261028120000 backfill placed hired trainers.
  it('a cached trainer offer is placed by its star level, else by its old word and rate', () => {
    expect(
      offerLevelAndFee('trainer', { skillLevel: 'developing', starLevel: 'advanced', sessionRate: 400 }, 400),
    ).toEqual({ starLevel: 'advanced', fee: 400 });
    expect(offerLevelAndFee('trainer', { skillLevel: 'developing', sessionRate: 250 }, 250)).toEqual({
      starLevel: 'intermediate',
      fee: 300,
    });
    expect(offerLevelAndFee('trainer', { skillLevel: 'expert', sessionRate: 450 }, 450)).toEqual({
      starLevel: 'expert',
      fee: 500,
    });
    expect(offerLevelAndFee('trainer', { sessionRate: 450 }, 450)).toEqual({
      starLevel: 'rookie',
      fee: 100,
    });
  });
});

// Owner ruling q226 (2026-10-28, "change it now") changed this contract: staff hired
// before star levels no longer keep the price they were hired at.
describe('what a hired rider, trainer or groom costs (owner ruling q226)', () => {
  it('is always the star level price', () => {
    expect(staffLevels.map(level => hiredStaffFee({ starLevel: level }))).toEqual([100, 200, 300, 400, 500]);
  });

  it('refuses a row without a star level rather than charging nothing', () => {
    expect(() => hiredStaffFee({})).toThrow('Unknown staff level');
    expect(() => hiredStaffFee(null)).toThrow('Unknown staff level');
  });
});
