/**
 * Equoria-8xxnf.9: the founder pigment draw conditioned on realized-score
 * bands (legacy seeding). It must give the same distribution as redrawing
 * whole founders until one fits (checked against that brute force where it is
 * affordable) and must reach rare stated combinations that brute force would
 * often miss under q439's spread. Pure, no database; seeded.
 */

import { describe, it, expect } from '@jest/globals';
import { drawBoundedFoundationPigment } from '../services/appearancePigmentConditionedDraw.mjs';
import {
  drawFoundationPigment,
  pigmentPriorMeans,
  pigmentTraits,
  realizedPigmentScores,
  seededPigmentRandom,
} from '../services/appearancePigmentModel.mjs';

const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;
const within = (scores, bounds) =>
  Object.entries(bounds).every(([trait, [low, high]]) => scores[trait] >= low && scores[trait] <= high);

/** Mean breeding value and residual per axis over a list of drawn blocks. */
function summary(draws) {
  return Object.fromEntries(
    pigmentTraits.map(trait => [
      trait,
      {
        breedingValue: average(draws.map(d => d.breedingValues[trait])),
        residual: average(draws.map(d => d.residuals[trait])),
      },
    ]),
  );
}

function bruteForce(means, bounds, label, wanted) {
  const rng = seededPigmentRandom(label, 'bruteForce');
  const kept = [];
  while (kept.length < wanted) {
    const drawn = drawFoundationPigment(means, rng);
    if (within(realizedPigmentScores(drawn), bounds)) {
      kept.push(drawn);
    }
  }
  return kept;
}

function conditioned(means, bounds, label, count) {
  const rng = seededPigmentRandom(label, 'conditioned');
  return Array.from({ length: count }, () => drawBoundedFoundationPigment(means, bounds, rng));
}

describe('drawBoundedFoundationPigment', () => {
  const { means } = pigmentPriorMeans();

  it.each([
    ['Golden Chestnut (one axis)', { pheomelaninDepth: [200, 399] }],
    ['Blood Bay (two correlated axes)', { pheomelaninDepth: [400, 599], pigmentSaturation: [700, 1000] }],
    ['Nonfading Black (two correlated axes)', { sunFadeLiability: [0, 499], eumelaninDepth: [300, 1000] }],
  ])('%s: matches redrawing whole founders until one fits', (_label, bounds) => {
    const exact = summary(bruteForce(means, bounds, JSON.stringify(bounds), 6000));
    const fast = summary(conditioned(means, bounds, JSON.stringify(bounds), 6000));
    for (const trait of pigmentTraits) {
      expect(Math.abs(fast[trait].breedingValue - exact[trait].breedingValue)).toBeLessThan(0.08);
      expect(Math.abs(fast[trait].residual - exact[trait].residual)).toBeLessThan(0.08);
    }
  });

  it('reaches rare stated combinations on every draw (Liver Chestnut with rabicano, Light Chestnut, Mahogany)', () => {
    const rabicano = pigmentPriorMeans({ rabicanoPrevalence: 0.05 }).means;
    for (const bounds of [
      { pheomelaninDepth: [900, 1000], rabicanoLiability: [500, 1000] },
      { pheomelaninDepth: [0, 199], rabicanoLiability: [500, 1000] },
      { pheomelaninDepth: [800, 1000], pigmentSaturation: [700, 1000] },
    ]) {
      const draws = conditioned(rabicano, bounds, `rare${JSON.stringify(bounds)}`, 300);
      const inside = draws.filter(d => within(realizedPigmentScores(d), bounds)).length;
      // Only a draw that rounds onto a band edge can miss (the record redraws it).
      expect(inside).toBeGreaterThanOrEqual(297);
    }
  });

  it('splits a stated shade between breeding value and residual by heritability (h² 0.8 on red depth)', () => {
    const draws = conditioned(means, { pheomelaninDepth: [900, 1000] }, 'liverSplit', 3000);
    const phenotype = average(draws.map(d => d.breedingValues.pheomelaninDepth + d.residuals.pheomelaninDepth));
    expect(average(draws.map(d => d.breedingValues.pheomelaninDepth))).toBeCloseTo(0.8 * phenotype, 1);
    expect(average(draws.map(d => d.residuals.pheomelaninDepth))).toBeCloseTo(0.2 * phenotype, 1);
    // An axis with no stated band keeps its prior apart from the genetic correlation.
    expect(
      Math.abs(average(draws.map(d => d.breedingValues.rabicanoLiability)) - means.rabicanoLiability),
    ).toBeLessThan(0.05);
  });

  it('is deterministic for a seeded source and falls back to a plain founder draw with no bounds', () => {
    const once = conditioned(means, { pheomelaninDepth: [750, 899] }, 'repeat', 5);
    expect(conditioned(means, { pheomelaninDepth: [750, 899] }, 'repeat', 5)).toEqual(once);
    expect(drawBoundedFoundationPigment(means, {}, seededPigmentRandom('plain', 'x'))).toEqual(
      drawFoundationPigment(means, seededPigmentRandom('plain', 'x')),
    );
  });
});
