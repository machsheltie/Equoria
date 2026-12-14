/**
 * Noma horse founder coats (Equoria-kea7f, from Dot's color audit). Game estimates, never shown to players.
 *
 * Source: Kawabe et al. 2020 (Nihon Chikusan Gakkaishi 91(3), Tables 1 and 2), 78 genotyped horses of the
 * Noma conservation cohort: Grey G/G 4, G/g 25, g/g 49; Extension E/E 10, E/e 35, e/e 33; Agouti a/a 39 of 78.
 * These are genotype counts, so the hidden base color under Grey is never compared with a visible solid color.
 * Old contract: Grey 8 percent with one copy only, Extension E/E 0.38, E/e 0.42, e/e 0.20, Agouti a/a 0.25.
 * New contract: the rounded counts below, per the recommended default of Q-DESK-682 (still open).
 *
 * Expected values are hard-coded constants. Whole-breed shares (non-grey 0.63):
 *   Grey 37        Chestnut 0.63 * 0.42 = 26.46   Black 0.63 * 0.58 * 0.50 = 18.27   Bay family 18.27
 *   Seal Brown = 18.27 * 0.092 / 0.50 = 3.3617, Bay 14.9083 (the At/At and At/a share of the A-class horses).
 *   Chestnut shades 0.3 / 0.4 / 0.3, Bay shades 0.3 / 0.4 / 0.3, Black shades 0.5 / 0.5 and the seven Seal
 *   Brown shades one seventh each, all unchanged by this correction.
 * Not added: Cream, true Dun, Roan and body spotting. The single older pale horse (kawarage) has no genotype,
 * so it is not evidence of any color in the breed; nothing is admitted at the Q-DESK-752 rare default.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two G/g parents can
 * foal G/G. The checks below cover starting horses and that one breeding case.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';

const file = new URL('../../../data/breeds/Noma horse.txt', import.meta.url);
const { name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Noma horse.txt');

// Stream sizes keep every tolerance at about 3.8 standard deviations of the sampling error or more, so any seed
// passes (a seed was never picked to fit): grey 37 (family 0.3) needs about 355000 whole-breed rolls, red chestnut
// 10.584 (shade 0.15) about 580000, and black 50 on the forced stream (0.3) about 380000. A full 4 deviations would
// need 414000 / 673000 / 444000 rolls and push the file past its 90 second budget.
const familyRolls = 380000;
const shadeRolls = 600000;
const forcedRolls = 400000;
const familyTolerance = 0.3;
const shadeTolerance = 0.15;
const sealBrownNames = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
  'Sealskin',
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay'];
const chestnutNames = ['Light Chestnut', 'Red Chestnut', 'Dark Chestnut', 'Liver Chestnut'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const forbiddenFlags = [
  'isAppaloosa',
  'isWhite',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'hasTobiano',
  'isDun',
];

const roll = (rollProfile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = {};
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(rollProfile, rng), rollProfile, rng);
    counts[phenotype.colorName] = (counts[phenotype.colorName] ?? 0) + 1;
    for (const flag of forbiddenFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags };
};
const share = (counts, names) => (names.reduce((sum, key) => sum + (counts[key] ?? 0), 0) / total(counts)) * 100;
const total = counts => Object.values(counts).reduce((sum, value) => sum + value, 0);
const greyNames = counts => Object.keys(counts).filter(key => key.endsWith('Grey'));
const within = (counts, names, percent, tolerance) =>
  expect([names, Math.abs(share(counts, names) - percent) < tolerance]).toEqual([names, true]);

describe('Noma horse founder coats (Equoria-kea7f)', () => {
  it('parses the Noma horse seed and carries the published genotype weights', () => {
    expect(name).toBe('Noma horse');
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.63, 'G/g': 0.32, 'G/G': 0.05 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.42, 'E/e': 0.45, 'E/E': 0.13 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.5,
      'A/a': 0.37,
      'A/A': 0.026,
      'A/At': 0.012,
      'At/At': 0.002,
      'At/a': 0.09,
    });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.shadeBias.Bay).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias.Chestnut).toEqual({ light: 0.3, medium: 0.4, dark: 0.3 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('documents the rounding cost against the published counts (Q-DESK-682, constants only)', () => {
    // Counts out of 78 genotyped horses; rounded game weights stay within half a point of each.
    const published = [
      [0.63, 49 / 78],
      [0.32, 25 / 78],
      [0.05, 4 / 78],
      [0.42, 33 / 78],
      [0.45, 35 / 78],
      [0.13, 10 / 78],
      [0.5, 39 / 78],
    ];
    for (const [weight, count] of published) {
      expect(Math.abs(weight - count)).toBeLessThan(0.005);
    }
  });

  it('rolls the families at the targets: grey 37, chestnut 26.46, black 18.27, bay and seal brown 18.27', () => {
    const { counts, flags } = roll(profile, 20261214, familyRolls);
    within(counts, greyNames(counts), 37, familyTolerance);
    within(counts, chestnutNames, 26.46, familyTolerance);
    within(counts, blackNames, 18.27, familyTolerance);
    within(counts, [...bayNames, ...sealBrownNames], 18.27, familyTolerance);
    within(counts, sealBrownNames, 3.3617, 0.2);
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(Object.keys(counts).filter(key => !known.has(key) && !key.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  }, 46000);

  it('rolls each bay, chestnut and black shade at its share of the whole breed', () => {
    const { counts } = roll(profile, 20261217, shadeRolls);
    within(counts, ['Golden Bay'], 4.4725, shadeTolerance);
    within(counts, ['Standard Bay'], 5.9633, shadeTolerance);
    within(counts, ['Mahogany Bay'], 4.4725, shadeTolerance);
    within(counts, ['Light Chestnut'], 7.938, shadeTolerance);
    within(counts, ['Red Chestnut'], 10.584, shadeTolerance);
    within(counts, ['Dark Chestnut', 'Liver Chestnut'], 7.938, shadeTolerance);
    within(counts, ['Nonfading Black'], 9.135, shadeTolerance);
    within(counts, ['Fading Black'], 9.135, shadeTolerance);
  }, 72000);

  it('rolls the seal brown family and each of its shades on a forced non-grey, non-red stream', () => {
    // Forced loci: every horse is E/E and g/g, so the Agouti weights alone decide Black, Bay and Seal Brown.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/E': 1 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const { counts } = roll(forced, 20261216, forcedRolls);
    within(counts, blackNames, 50, familyTolerance);
    within(counts, bayNames, 40.8, familyTolerance);
    within(counts, sealBrownNames, 9.2, 0.2);
    for (const shade of sealBrownNames) {
      within(counts, [shade], 9.2 / 7, shadeTolerance);
    }
    // No modifier on the seal brown base can roll: no roan, dun, buckskin or dunskin coat exists.
    for (const absent of ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin']) {
      expect(counts[absent] ?? 0).toBe(0);
    }
    expect(greyNames(counts)).toEqual([]);
  }, 46000);

  it('allows two single-copy Grey parents to foal a two-copy Grey that rolls as a Grey coat', () => {
    const carrier = { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'G/g' };
    // A draw of 0 takes the first allele of each parent, which is G, from both.
    const foal = inheritColorGenotype(carrier, { ...carrier }, profile, () => 0);
    expect(foal.G_Gray).toBe('G/G');
    expect(calculateBreedPhenotype(foal, profile, seededRng(7)).colorName.endsWith('Grey')).toBe(true);
  });
});
