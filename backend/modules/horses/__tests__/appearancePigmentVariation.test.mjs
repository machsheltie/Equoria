/**
 * Equoria-8xxnf.9, owner ruling q439 (variation MEDIUM: SD 100 on the 0-1000
 * scale): the hidden pigment axes vary like the slice 4 tendencies. Full
 * siblings of unrelated parents spread by SD 100 on every axis, and parents
 * typical of a dark name (not extreme breeding values) usually have a
 * dark-ish foal. Pure, no database; every random source is seeded, so each
 * assertion is a bound a fixed sequence always meets.
 */

import { describe, it, expect } from '@jest/globals';
import {
  drawFoundationPigment,
  drawInheritedPigment,
  pigmentPriorMeans,
  pigmentTraits,
  realizedPigmentScores,
  seededPigmentRandom,
} from '../services/appearancePigmentModel.mjs';

const average = list => list.reduce((sum, x) => sum + x, 0) / list.length;
const variance = list => {
  const mean = average(list);
  return average(list.map(x => (x - mean) ** 2));
};
const share = (list, test) => list.filter(test).length / list.length;

const { means } = pigmentPriorMeans();
const founderRng = seededPigmentRandom('q439Founders', 'test');
const founders = Array.from({ length: 20000 }, () => {
  const pigment = drawFoundationPigment(means, founderRng);
  return { pigment, scores: realizedPigmentScores(pigment) };
});

/** Pooled within-family SD of realized scores per axis over many full-sibling families. */
function siblingSd(label, relatedness = {}) {
  const rng = seededPigmentRandom(label, 'test');
  const pooled = Object.fromEntries(pigmentTraits.map(trait => [trait, []]));
  for (let family = 0; family < 200; family++) {
    const sire = founders[2 * family].pigment.breedingValues;
    const dam = founders[2 * family + 1].pigment.breedingValues;
    const siblings = Array.from({ length: 100 }, () =>
      realizedPigmentScores(drawInheritedPigment(sire, dam, rng, relatedness)),
    );
    for (const trait of pigmentTraits) {
      pooled[trait].push(variance(siblings.map(s => s[trait])));
    }
  }
  return Object.fromEntries(pigmentTraits.map(trait => [trait, Math.sqrt(average(pooled[trait]))]));
}

describe('pigment variation follows q439 (MEDIUM, SD 100 on 0-1000)', () => {
  it('full siblings of unrelated parents vary by SD 100 on every axis', () => {
    const spread = siblingSd('q439Siblings');
    for (const trait of pigmentTraits) {
      expect(Math.abs(spread[trait] - 100)).toBeLessThan(4);
    }
  });

  it('an inbred pair’s full siblings vary a little less (Mendelian sampling ½(1 - F))', () => {
    const outbred = siblingSd('q439Outbred');
    const inbred = siblingSd('q439Inbred', { sireInbreeding: 0.25, damInbreeding: 0.25 });
    expect(inbred.pheomelaninDepth).toBeLessThan(outbred.pheomelaninDepth - 3);
    expect(inbred.pheomelaninDepth).toBeGreaterThan(85);
  });

  it('two typical Dark Chestnuts (the median dark-named shade) usually have a Red Chestnut or darker foal', () => {
    // Dark Chestnut is realized red-pigment depth 750-899 (the dark classifier's band).
    const darkNamed = founders.filter(f => f.scores.pheomelaninDepth >= 750 && f.scores.pheomelaninDepth <= 899);
    const sorted = darkNamed.map(f => f.scores.pheomelaninDepth).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    // Parents at that median shade, with whatever breeding values they really have.
    const typical = darkNamed.filter(f => Math.abs(f.scores.pheomelaninDepth - median) <= 15);
    expect(typical.length).toBeGreaterThanOrEqual(60);
    const rng = seededPigmentRandom('q439DarkPair', 'test');
    const depths = [];
    for (let i = 0; i + 1 < typical.length; i += 2) {
      for (let foal = 0; foal < 200; foal++) {
        const drawn = drawInheritedPigment(
          typical[i].pigment.breedingValues,
          typical[i + 1].pigment.breedingValues,
          rng,
        );
        depths.push(realizedPigmentScores(drawn).pheomelaninDepth);
      }
    }
    // Expected for h² 0.8: foal mean 500 + 0.8 x (median - 500) with SD about 107
    // (siblings' 100 plus the parents' breeding-value uncertainty): about 89%
    // Red Chestnut or darker (>= 600), about 43% Dark or Liver (>= 750),
    // essentially never Golden or lighter (< 400).
    expect(Math.abs(average(depths) - (500 + 0.8 * (median - 500)))).toBeLessThan(10);
    expect(share(depths, d => d >= 600)).toBeGreaterThan(0.85);
    expect(share(depths, d => d >= 600)).toBeLessThan(0.93);
    expect(share(depths, d => d >= 750)).toBeGreaterThan(0.36);
    expect(share(depths, d => d >= 750)).toBeLessThan(0.5);
    expect(share(depths, d => d < 400)).toBeLessThan(0.01);
  });
});
