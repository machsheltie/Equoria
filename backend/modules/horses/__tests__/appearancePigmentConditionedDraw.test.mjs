/**
 * Equoria-8xxnf.9: the founder pigment draw conditioned on realized-score
 * bands (legacy seeding). It must give the same distribution as redrawing
 * whole founders until one fits (checked against that brute force where it is
 * affordable) and must reach rare stated combinations that brute force would
 * often miss under q439's spread. Pure, no database; seeded.
 */

import { describe, it, expect } from '@jest/globals';
import { createHash } from 'node:crypto';
import { drawBoundedFoundationPigment } from '../services/appearancePigmentConditionedDraw.mjs';
import {
  drawFoundationPigment,
  pigmentPriorMeans,
  pigmentTraits,
  realizedPigmentScores,
  seededPigmentRandom,
} from '../services/appearancePigmentModel.mjs';
import {
  buildFoundationPigmentBlock,
  buildInheritedPigmentBlock,
  buildNamedPigmentBlock,
  legacyPigmentEvidence,
  readPigmentBlock,
  realizedPigmentScoresOf,
} from '../services/appearancePigmentRecord.mjs';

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

describe('a founder fitted to its color name can always be read back (Equoria-6f3re)', () => {
  // The two ends of what the game's own random source (cryptoRandom) can return.
  const lowest = 2 ** -49;
  const highest = 1 - lowest;
  // A seeded source whose first rolls are the given ones; `null` keeps the seeded roll.
  const forced = rolls => {
    const seeded = seededPigmentRandom(1, 'limitNamed');
    let index = 0;
    return () => {
      const roll = seeded();
      return rolls[index++] ?? roll;
    };
  };
  // Eight rolls in ten are one of the two ends.
  const extreme = label => {
    const seeded = seededPigmentRandom(label, 'limitNamed');
    const pick = seededPigmentRandom(label, 'limitPick');
    return () => {
      const roll = seeded();
      const p = pick();
      return p < 0.4 ? lowest : p < 0.8 ? highest : roll;
    };
  };
  const norikerScores = { pheomelaninDepth: { value: 700 }, eumelaninDepth: { value: 700 } };
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

  // Before the fix this founder was saved with 11.1785 and -2.4846, and could not be read.
  it('what the breeding value cannot hold goes to the horse’s own part, so the shade stays', () => {
    const block = buildNamedPigmentBlock({
      phenotype: { colorName: 'Liver Chestnut' },
      // The shade's roll, seven breeding-value rolls, then the first own part.
      rng: forced([lowest, highest, null, null, null, null, null, null, lowest]),
    });
    expect(readPigmentBlock(block).state).toBe('current');
    expect(block.provenance.axes.pheomelaninDepth).toBe('legacyInferred');
    expect(block.breedingValues).toEqual({
      pheomelaninDepth: 8,
      pheomelaninHue: 2.358,
      eumelaninDepth: 1.7069,
      pigmentSaturation: 1.6945,
      maneTailContrast: 0.7496,
      sunFadeLiability: -0.1869,
      rabicanoLiability: -1.859,
    });
    expect(block.residuals).toEqual({
      pheomelaninDepth: 0.6939,
      pheomelaninHue: 0.3021,
      eumelaninDepth: 0.2056,
      pigmentSaturation: 0.3824,
      maneTailContrast: -0.29,
      sunFadeLiability: 0.7534,
      rabicanoLiability: -1.4014,
    });
    expect(realizedPigmentScoresOf(block).pheomelaninDepth).toBe(1000);

    const foal = buildInheritedPigmentBlock({
      sirePigment: block,
      damPigment: buildFoundationPigmentBlock({ rng: seededPigmentRandom(1, 'limitMate') }),
      rng: seededPigmentRandom(1, 'limitNamedFoal'),
    });
    expect(foal.status).toBe('current');
    expect(readPigmentBlock(foal).state).toBe('current');
  });

  // Recorded from the code before any hold: the first draw passes the limit, the finished values do not.
  it('a founder whose first draw alone passes the limit is exactly as it was', () => {
    const block = buildNamedPigmentBlock({
      phenotype: { colorName: 'Mahogany Bay' },
      pigmentPriorScores: norikerScores,
      rng: forced([null, highest]),
    });
    expect(block.breedingValues).toEqual({
      pheomelaninDepth: 4.1617,
      pheomelaninHue: 0.4426,
      eumelaninDepth: 2.5017,
      pigmentSaturation: 0.4096,
      maneTailContrast: 0.7496,
      sunFadeLiability: -0.1869,
      rabicanoLiability: -1.859,
    });
    expect(block.residuals).toEqual({
      pheomelaninDepth: -1.329,
      pheomelaninHue: 0.3021,
      eumelaninDepth: 0.2056,
      pigmentSaturation: 0.3824,
      maneTailContrast: -0.29,
      sunFadeLiability: 0.7534,
      rabicanoLiability: -1.4014,
    });
  });

  it('every color name, at neutral, Noriker and the two furthest breed averages, under an extreme source', () => {
    const names = `Light Chestnut, Golden Chestnut, Standard Chestnut, Red Chestnut, Dark Chestnut, Liver Chestnut,
      Isabella Palomino, Light Palomino, Classic Palomino, Golden Palomino, Dark Palomino, Chocolate Palomino,
      Buttermilk Buckskin, Classic Buckskin, Golden Buckskin, Copper Buckskin, Honey Bay, Golden Bay, Standard Bay,
      Blood Bay, Copper Bay, Mahogany Bay, Light Seal Brown, Standard Seal Brown, Chocolate Seal Brown,
      Dark Seal Brown, Mahogany Seal Brown, Black Seal Brown, Fading Black, Nonfading Black`.split(/,\s+/);
    const furthest = value => ({
      rabicanoPrevalence: value / 1000,
      pigmentPriorScores: Object.fromEntries(pigmentTraits.map(trait => [trait, { value }])),
    });
    const breeds = [{}, { pigmentPriorScores: norikerScores }, furthest(0), furthest(1000)];
    const refused = [];
    const outsideName = [];
    const drawsAndScores = [];
    const belowLimit = [];
    breeds.forEach((breed, breedIndex) => {
      for (const colorName of names) {
        for (const isRabicano of [undefined, true, false]) {
          for (let seed = 1; seed <= 3; seed++) {
            const label = `${breedIndex}:${colorName}:${isRabicano}:${seed}`;
            const phenotype = { colorName, modifiers: { isRabicano } };
            const source = extreme(label);
            let draws = 0;
            const block = buildNamedPigmentBlock({
              phenotype,
              ...breed,
              rng: () => {
                draws += 1;
                return source();
              },
            });
            const scores = realizedPigmentScores(block);
            if (readPigmentBlock(block).state !== 'current') {
              refused.push(label);
            }
            const fitted = Object.values(block.provenance.axes).includes('legacyInferred');
            if (fitted && !within(scores, legacyPigmentEvidence({ phenotype }).bounds)) {
              outsideName.push(label);
            }
            drawsAndScores.push([draws, scores]);
            const values = [...Object.values(block.breedingValues), ...Object.values(block.residuals)];
            if (values.every(value => Math.abs(value) < 8)) {
              belowLimit.push(block);
            }
          }
        }
      }
    });
    expect(drawsAndScores).toHaveLength(1080);
    expect(refused).toEqual([]);
    expect(outsideName).toEqual([]);
    // Recorded from the code before any hold: how many rolls each founder took and every score it
    // has, then the 506 founders that code saved readably, whole. The other 574 it could not read.
    expect(digest(drawsAndScores)).toBe('85eb7836436c15d51aec8e7d854a22587f373fdc6da67c71f0103c2a07397483');
    expect(belowLimit).toHaveLength(506);
    expect(digest(belowLimit)).toBe('eac0fa37be45619d8e218d7b683346463e60f97f7017f3bcd4e0c674b6f08133');
  });
});
