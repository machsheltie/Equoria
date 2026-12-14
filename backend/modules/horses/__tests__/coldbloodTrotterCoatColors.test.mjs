/**
 * Coldblood Trotter founder coat colors (Equoria-4tzfe).
 *
 * Old contract (seed before this bead): Bay family 45.5, Chestnut 35, Black 19.5. The cited
 * Norwegian-Swedish trotter breeding plan (p. 4) ranks Bay/Brown first, then Black, then Chestnut.
 * New contract: order per the plan; shares swapped, no figures published. Bay family stays 45.5,
 * Black takes 35 and Chestnut takes 19.5 (the old numbers, reassigned).
 *
 * Documented cost: none. The plan publishes no percentages, so the swapped numbers are a stated
 * default, not a measurement, and the exact figures remain open to owner direction.
 *
 * Targets are hard-coded percentages of the whole breed. The Bay family splits into Seal Brown
 * (At/At and At/a with E_, 6.4964) and Bay (38.9996 = 45.5 less that, the Q-DESK-672 At split kept
 * in proportion). The seed has no dun, roan, cream, silver, gray or pinto allele pair, so no
 * seal brown modifier coat may ever roll; each is checked by name.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Coldblood Trotter.txt', import.meta.url);
const rolls = 100000;
const familyTolerance = 0.3;
const shadeTolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  'Sealskin',
];
const chestnutNames = ['Light Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Liver Chestnut'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];

// Family targets, percent of the whole breed.
const familyTargets = [
  { label: 'Bay family', names: [...bayNames, ...sealNames], percent: 45.5 },
  { label: 'Black', names: blackNames, percent: 35 },
  { label: 'Chestnut', names: chestnutNames, percent: 19.5 },
  { label: 'Seal Brown', names: sealNames, percent: 6.4964 },
];

// Shade targets, percent of the whole breed, with the family percent and shadeBias key that set them.
const shadeTargets = [
  { names: ['Golden Bay'], percent: 11.69988, family: 'Bay', key: 'light', familyPercent: 38.9996 },
  { names: ['Standard Bay'], percent: 15.59984, family: 'Bay', key: 'standard', familyPercent: 38.9996 },
  { names: ['Mahogany Bay'], percent: 11.69988, family: 'Bay', key: 'dark', familyPercent: 38.9996 },
  { names: ['Light Chestnut'], percent: 5.85, family: 'Chestnut', key: 'light', familyPercent: 19.5 },
  { names: ['Red Chestnut'], percent: 7.8, family: 'Chestnut', key: 'medium', familyPercent: 19.5 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.85, family: 'Chestnut', key: 'dark', familyPercent: 19.5 },
  { names: ['Nonfading Black'], percent: 17.5, family: 'Black', key: 'standard', familyPercent: 35 },
  { names: ['Fading Black'], percent: 17.5, family: 'Black', key: 'faded', familyPercent: 35 },
  ...[
    ['Standard Seal Brown', 'standard'],
    ['Light Seal Brown', 'light'],
    ['Dark Seal Brown', 'dark'],
    ['Sealskin', 'sealskin'],
    ['Black Seal Brown', 'black'],
    ['Mahogany Seal Brown', 'mahogany'],
    ['Chocolate Seal Brown', 'chocolate'],
  ].map(([name, key]) => ({
    names: [name],
    percent: 6.4964 / 7,
    family: 'Seal Brown',
    key,
    familyPercent: 6.4964,
  })),
];

function roll(profile, seed) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of [
      'isAppaloosa',
      'isWhite',
      'hasTobiano',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'isBrindle',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags };
}

describe('Coldblood Trotter coat colors (Equoria-4tzfe)', () => {
  let name;
  let profile;
  let familyStream;
  let shadeStream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Coldblood Trotter.txt'));
    familyStream = roll(profile, 20261216);
    shadeStream = roll(profile, 20261214);
  });

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / rolls;
  const near = (stream, names, percent, tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Coldblood Trotter seed and pins the swapped base weights', () => {
    expect(name).toBe('Coldblood Trotter');
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.195, 'E/e': 0.5202, 'E/E': 0.2848 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4348,
      'A/a': 0.2907,
      'A/A': 0.1292,
      'A/At': 0.0646,
      'At/At': 0.0081,
      'At/a': 0.0726,
    });
  });

  it('rolls only the named bay, seal brown, chestnut and black coats, with no pattern flags', () => {
    for (const stream of [familyStream, shadeStream]) {
      const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames]);
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('never rolls a modifier on the seal brown base', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, familyStream.counts.has(modifier) || shadeStream.counts.has(modifier)]).toEqual([
        modifier,
        false,
      ]);
    }
  });

  it('ranks Bay family above Black above Chestnut, at 45.5 / 35 / 19.5', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyTolerance);
    }
    const [bay, black, chestnut] = [familyTargets[0], familyTargets[1], familyTargets[2]].map(({ names }) =>
      share(familyStream, names),
    );
    expect(bay).toBeGreaterThan(black);
    expect(black).toBeGreaterThan(chestnut);
  });

  it('rolls every shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeTargets) {
      near(shadeStream, names, percent, shadeTolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeTargets) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * familyPercent - base);
      });
      expect([names, shadeTolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });
});
