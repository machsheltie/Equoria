/**
 * The inbreeding stat and conformation penalty's arithmetic (Equoria-jmxir).
 *
 * Owner ruling Q-DESK-815 (2026-12-16): 1 percent off each stat and each
 * conformation score per duplicate ancestor within five generations, no cap.
 * Scores are whole numbers: the reduction is rounded to the nearest whole
 * number, an exact half rounding up (Math.round), and no score goes below 0.
 *
 * Pure functions on plain values; the real-pedigree path is in
 * foalInbreeding.integration.test.mjs.
 */

import { describe, expect, it } from '@jest/globals';
import {
  applyInbreedingConformationPenalty,
  applyInbreedingStatPenalty,
  countDuplicateAncestors,
  inbreedingPenalizedScore,
} from '../services/foalInbreeding.mjs';
import { horseStatNames } from '../services/foalLineageStatBonus.mjs';

describe('inbreeding penalty rounding (Q-DESK-815)', () => {
  it('takes 1% per duplicate, the reduction rounded half up', () => {
    expect(inbreedingPenalizedScore(100, 1)).toBe(99);
    expect(inbreedingPenalizedScore(50, 1)).toBe(49); // 0.5 rounds up to 1
    expect(inbreedingPenalizedScore(49, 1)).toBe(49); // 0.49 rounds to 0
    expect(inbreedingPenalizedScore(150, 3)).toBe(145); // 4.5 rounds up to 5
    expect(inbreedingPenalizedScore(250, 30)).toBe(175);
    expect(inbreedingPenalizedScore(0, 5)).toBe(0);
  });

  it('has no cap: 61 duplicates (the most five generations can hold) take 61%', () => {
    expect(inbreedingPenalizedScore(100, 61)).toBe(39);
  });

  it('leaves a score alone with no duplicates', () => {
    expect(inbreedingPenalizedScore(73, 0)).toBe(73);
  });

  it('applies to all 12 stats and leaves other fields alone', () => {
    const stats = Object.fromEntries(horseStatNames.map((stat, i) => [stat, 40 + i * 10]));
    const penalized = applyInbreedingStatPenalty({ ...stats, name: 'Foal' }, 2);
    for (const stat of horseStatNames) {
      expect(penalized[stat]).toBe(stats[stat] - Math.round((stats[stat] * 2) / 100));
    }
    expect(penalized.name).toBe('Foal');
  });

  it('applies to each conformation region and recomputes the overall score from them', () => {
    const scores = {
      head: 80,
      neck: 50,
      shoulders: 90,
      back: 66,
      hindquarters: 85,
      legs: 71,
      hooves: 77,
      topline: 88,
      overallConformation: 76,
    };
    const penalized = applyInbreedingConformationPenalty(scores, 10);
    expect(penalized).toEqual({
      head: 72,
      neck: 45,
      shoulders: 81,
      back: 59,
      hindquarters: 76,
      legs: 64,
      hooves: 69,
      topline: 79,
      overallConformation: 68, // (72+45+81+59+76+64+69+79) / 8 = 68.125
    });
  });
});

describe('counting duplicate ancestors', () => {
  it('counts each appearance beyond the first, inside the window only', () => {
    const appearances = [
      { id: 1, generation: 2 },
      { id: 1, generation: 2 },
      { id: 1, generation: 3 },
      { id: 2, generation: 4 },
      { id: 2, generation: 5 },
      { id: 3, generation: 1 },
    ];
    expect(countDuplicateAncestors(appearances, 3)).toBe(2);
    expect(countDuplicateAncestors(appearances, 5)).toBe(3);
  });
});
