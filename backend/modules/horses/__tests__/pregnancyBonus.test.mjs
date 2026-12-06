/**
 * Tests for the pregnancy bonus formula (feed-system redesign 2026-04-29).
 *
 * Spec: docs/superpowers/specs/2026-04-29-feed-system-redesign-design.md §8.2
 *
 * Pure-function math — no DB, no I/O, no mocks.
 */

import { describe, it, expect } from '@jest/globals';
import {
  calculatePregnancyEpigeneticChances,
  pregnancyBonusPct,
  pregnancyStatBoostPct,
  pregnancyFeedQualityScore,
  gestationDays,
  negPerMissedDay,
} from '../../../utils/pregnancyBonus.mjs';

// Owner ruling 2026-12-04 (Equoria-6euf8 / BF-13):
// - positiveChance uses 7-day average coverage (Option A, divisor max(7, total))
//   to boost inheriting parents' positive traits.
// - birthStatBoostPct awards 0%/1%/2%/3%/4% average ONLY when all 7 days are fed
//   (any missed day = 0%).
// - negativeChance is ALWAYS 0 (old contract: 5% per missed day -> fragile;
//   fragile now comes STRICTLY from inbreeding only).
// - feedQuality is derived strictly from real pregnancyFeedingsByTier (0 when unfed).
describe('calculatePregnancyEpigeneticChances', () => {
  it('worked example: 7× elite → 20.0% positive, 0% negative, 4% stat boost, 100 feedQuality', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 7 });
    expect(r.positiveChance).toBeCloseTo(20, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBeCloseTo(4, 5);
    expect(r.feedQuality).toBe(100);
    expect(r.allDaysFed).toBe(true);
  });

  it('worked example: 4× elite + 3× basic → ~11.4% positive, 0% negative, 16/7% stat boost', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 4, basic: 3 });
    expect(r.positiveChance).toBeCloseTo(80 / 7, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBeCloseTo(16 / 7, 5);
    expect(r.allDaysFed).toBe(true);
  });

  it('worked example: 3× elite + 4× basic → ~8.6% positive, 0% negative, 12/7% stat boost', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 3, basic: 4 });
    expect(r.positiveChance).toBeCloseTo(60 / 7, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBeCloseTo(12 / 7, 5);
  });

  it('worked example: 7× performance → 5.0% positive, 0% negative, 1% stat boost', () => {
    const r = calculatePregnancyEpigeneticChances({ performance: 7 });
    expect(r.positiveChance).toBeCloseTo(5, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBeCloseTo(1, 5);
    expect(r.feedQuality).toBe(75);
  });

  it('worked example: 7× basic → 0% positive, 0% negative, 0% stat boost, 60 feedQuality', () => {
    const r = calculatePregnancyEpigeneticChances({ basic: 7 });
    expect(r.positiveChance).toBe(0);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBe(0);
    expect(r.feedQuality).toBe(60);
    expect(r.allDaysFed).toBe(true);
  });

  it('worked example: 5× elite + 2 missed days → ~14.3% positive, 0% negative, 0% stat boost (missed day forfeits stat boost)', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 5 });
    expect(r.positiveChance).toBeCloseTo(100 / 7, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBe(0);
    expect(r.allDaysFed).toBe(false);
  });

  it('worked example: 0 feedings → 0% positive, 0% negative, 0% stat boost, 0 feedQuality', () => {
    const r = calculatePregnancyEpigeneticChances({});
    expect(r.positiveChance).toBe(0);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBe(0);
    expect(r.feedQuality).toBe(0);
    expect(r.allDaysFed).toBe(false);
  });

  it('8 feedings (edge case) caps divisor at max(7, total) — bonuses stay bounded', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 8 });
    expect(r.positiveChance).toBeCloseTo(20, 5);
    expect(r.positiveChance).toBeLessThanOrEqual(20);
    expect(r.birthStatBoostPct).toBeCloseTo(4, 5);
    expect(r.birthStatBoostPct).toBeLessThanOrEqual(4);
    expect(r.negativeChance).toBe(0);
  });

  it('ignores unknown tier keys and non-positive counts gracefully', () => {
    const r = calculatePregnancyEpigeneticChances({
      elite: 3,
      basic: -4,
      garbage: 99,
      somethingElse: 7,
    });
    expect(r.positiveChance).toBeCloseTo(60 / 7, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.birthStatBoostPct).toBe(0);
    expect(r.totalFeedings).toBe(3);
  });

  it('handles undefined, null, array, and missing input as zero feedings', () => {
    for (const input of [undefined, null, []]) {
      const r = calculatePregnancyEpigeneticChances(input);
      expect(r.positiveChance).toBe(0);
      expect(r.negativeChance).toBe(0);
      expect(r.birthStatBoostPct).toBe(0);
      expect(r.feedQuality).toBe(0);
    }
    expect(calculatePregnancyEpigeneticChances().positiveChance).toBe(0);
  });

  it('mixed tiers covering all 5 valid keys across all 7 days', () => {
    const r = calculatePregnancyEpigeneticChances({
      basic: 1,
      performance: 1,
      performancePlus: 1,
      highPerformance: 1,
      elite: 3,
    });
    expect(r.positiveChance).toBeCloseTo(90 / 7, 5);
    expect(r.birthStatBoostPct).toBeCloseTo((0 + 1 + 2 + 3 + 12) / 7, 5);
    expect(r.negativeChance).toBe(0);
    expect(r.allDaysFed).toBe(true);
  });

  it('sentinel: divisor floor is max(7, total) — NOT divide-by-N for N<7', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 3 });
    expect(r.positiveChance).toBeCloseTo(60 / 7, 5);
    expect(r.positiveChance).not.toBeCloseTo(20, 1);
    expect(r.birthStatBoostPct).toBe(0);
  });

  it('sentinel: 6× elite (1 missed day) forfeits the entire birth stat boost', () => {
    const r = calculatePregnancyEpigeneticChances({ elite: 6 });
    expect(r.positiveChance).toBeCloseTo(120 / 7, 5);
    expect(r.birthStatBoostPct).toBe(0);
    expect(r.allDaysFed).toBe(false);
    expect(r.negativeChance).toBe(0);
  });

  it('sentinel: tier weights match 0/5/10/15/20 trait bonus and 0/1/2/3/4 stat boost', () => {
    expect(calculatePregnancyEpigeneticChances({ basic: 7 })).toMatchObject({
      positiveChance: 0,
      birthStatBoostPct: 0,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ performance: 7 })).toMatchObject({
      positiveChance: 5,
      birthStatBoostPct: 1,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ performancePlus: 7 })).toMatchObject({
      positiveChance: 10,
      birthStatBoostPct: 2,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ highPerformance: 7 })).toMatchObject({
      positiveChance: 15,
      birthStatBoostPct: 3,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ elite: 7 })).toMatchObject({
      positiveChance: 20,
      birthStatBoostPct: 4,
      negativeChance: 0,
    });
  });

  it('handles null, non-numeric string, and zero rawCounts safely', () => {
    expect(calculatePregnancyEpigeneticChances({ elite: null })).toMatchObject({
      positiveChance: 0,
      birthStatBoostPct: 0,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ performance: 'abc' })).toMatchObject({
      positiveChance: 0,
      birthStatBoostPct: 0,
      negativeChance: 0,
    });
    expect(calculatePregnancyEpigeneticChances({ elite: 0, basic: 7 })).toMatchObject({
      positiveChance: 0,
      birthStatBoostPct: 0,
      negativeChance: 0,
      allDaysFed: true,
    });
  });
});

describe('exported constants', () => {
  it('defines exact 5-tier positive trait and birth stat boost weights', () => {
    expect(pregnancyBonusPct).toEqual({
      basic: 0,
      performance: 5,
      performancePlus: 10,
      highPerformance: 15,
      elite: 20,
    });
    expect(pregnancyStatBoostPct).toEqual({
      basic: 0,
      performance: 1,
      performancePlus: 2,
      highPerformance: 3,
      elite: 4,
    });
    expect(pregnancyFeedQualityScore).toEqual({
      basic: 60,
      performance: 75,
      performancePlus: 85,
      highPerformance: 95,
      elite: 100,
    });
  });

  it('gestationDays is 7 and negPerMissedDay is 0 (fragile is inbreeding-only)', () => {
    expect(gestationDays).toBe(7);
    expect(negPerMissedDay).toBe(0);
  });
});
