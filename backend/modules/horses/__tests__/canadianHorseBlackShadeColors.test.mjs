/**
 * Canadian horse Black shades (Equoria-jpvze). Split from canadianHorseCoatColors.test.mjs so each file
 * stays under about 90 seconds: the Black shade split needs a stream of 420,000 rolls.
 *
 * Old contract: plain Black 42.9066 percent of the breed (Black 44 of genotype draws). New contract
 * (Q-DESK-682 B, one 5-point step): Black 49 of draws, plain Black 47.7827 percent of the breed once
 * Grey (1.5) and Cream (1) are taken out. The shade split is unchanged: Nonfading Black and Fading
 * Black one half each, 23.89135 percent of the breed each.
 *
 * The stream forces E/E, a/a, Grey off and Cream off and rolls only the shade. Fixed arbitrary seed,
 * tolerance 0.15 points of the breed, at least about 4 standard deviations of sampling error (checked
 * on five other seeds in a scratch run).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Canadian horse.txt', import.meta.url);
const rolls = 420000;
const seed = 20261415;
const familyPercent = 47.7827;
const tolerance = 0.15;
const blackShadePercent = 23.89135;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Canadian horse Black shades (Equoria-jpvze)', () => {
  let name;
  let profile;
  const counts = new Map();

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Canadian horse.txt'));
    const forced = JSON.parse(JSON.stringify(profile));
    Object.assign(forced.alleleWeights, {
      E_Extension: { 'E/E': 1 },
      A_Agouti: { 'a/a': 1 },
      G_Gray: { 'g/g': 1 },
      Cr_Cream: { 'n/n': 1 },
    });
    const rng = seededRng(seed);
    for (let i = 0; i < rolls; i++) {
      const { colorName } = calculateBreedPhenotype(generateGenotype(forced, rng), forced, rng);
      counts.set(colorName, (counts.get(colorName) ?? 0) + 1);
    }
  }, 120000);

  const percentOfBreed = coat => ((counts.get(coat) ?? 0) / rolls) * familyPercent;

  it('reads the Canadian horse seed and its Black shade split', () => {
    expect(name).toBe('Canadian horse');
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('rolls a forced Black base only as Nonfading Black and Fading Black', () => {
    expect([...counts.keys()].sort()).toEqual([...blackNames].sort());
  });

  it('rolls each Black shade at its share of the whole breed', () => {
    for (const coat of blackNames) {
      expect([coat, Math.abs(percentOfBreed(coat) - blackShadePercent) < tolerance]).toEqual([coat, true]);
    }
  });

  it('keeps the shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const weights = profile.shadeBias.Black;
    const total = weights.standard + weights.faded;
    const base = (weights.standard / total) * familyPercent;
    for (const delta of [0.05, -0.05]) {
      const changed = weights.standard + delta;
      const shifted = (changed / (total - weights.standard + changed)) * familyPercent;
      expect(tolerance).toBeLessThan(Math.abs(shifted - base));
    }
  });
});
