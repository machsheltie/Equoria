/**
 * Noma horse founder coats (Equoria-nixgi, Q-DESK-682 B; replaces the Equoria-kea7f targets). Game estimates,
 * never shown to players.
 *
 * Direction evidence only: Kawabe et al. 2020 (Nihon Chikusan Gakkaishi 91(3), Tables 1 and 2), 78 genotyped
 * horses of the Noma conservation cohort: Grey G/G 4, G/g 25, g/g 49; Extension E/E 10, E/e 35, e/e 33;
 * Agouti a/a 39 of 78. They are genotype counts, not visible coat shares, and no weight equals a count.
 * Old contract (Equoria-kea7f): the quoted counts rounded, Grey 0.63 / 0.32 / 0.05, Extension 0.42 / 0.45 / 0.13,
 * Agouti a/a 0.50, giving Grey 37, Chestnut 26.46, Black 18.27, Bay family 18.27.
 * New contract: one fixed step per family from the seed before kea7f (Grey 8, Chestnut 18.4, Black 18.4, Bay
 * family 55.2 whole-breed shares) in the counts' direction, taking the points from the Bay family that the counts
 * say is far too common: Grey 13, Chestnut 23.49, Black 18.418, Bay family 45.091.
 *
 * Expected values are hard-coded constants. Whole-breed shares (non-grey 0.87, E_ 0.73, a/a 0.29, A-class 0.71):
 *   Chestnut 0.87 * 0.27 = 23.49   Black 0.87 * 0.73 * 0.29 = 18.418   Bay family 0.87 * 0.73 * 0.71 = 45.091
 *   Seal Brown = 0.87 * 0.73 * 0.100 = 6.351 (At/At 0.012 + At/a 0.088), Bay 38.740.
 *   Chestnut shades 0.3 / 0.4 / 0.3, Bay shades 0.3 / 0.4 / 0.3, Black shades 0.5 / 0.5 and the seven Seal
 *   Brown shades one seventh each, all unchanged.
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

// Stream sizes are unchanged from Equoria-kea7f. They keep the family tolerances (0.3) at about 3.7 standard
// deviations of the sampling error or more (bay family 45.091 is the tightest, about 3.7) and the shade tolerance
// (0.15) at about 3.2 (Standard Bay 15.496 on the 600000-roll stream), so a seed is never picked to fit. Seven
// different seeds were swept in a scratch script before the fixed seeds below were committed: the worst deviation
// was 0.66 of a tolerance. Larger streams would push the file past its 90 second budget.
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

describe('Noma horse founder coats (Equoria-nixgi)', () => {
  it('parses the Noma horse seed and carries the stepped weights', () => {
    expect(name).toBe('Noma horse');
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.87, 'G/g': 0.12, 'G/G': 0.01 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.27, 'E/e': 0.42, 'E/E': 0.31 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.29,
      'A/a': 0.34,
      'A/A': 0.18,
      'A/At': 0.09,
      'At/At': 0.012,
      'At/a': 0.088,
    });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.shadeBias.Bay).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias.Chestnut).toEqual({ light: 0.3, medium: 0.4, dark: 0.3 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('documents the step and the remaining gap to the published counts (Q-DESK-682 B, constants only)', () => {
    // Whole-breed percent shares: before Equoria-kea7f, after this step, and implied by the counts (direction only).
    const families = {
      grey: { before: 8, after: 13, counts: (29 / 78) * 100 },
      chestnut: { before: 18.4, after: 23.49, counts: (49 / 78) * (33 / 78) * 100 },
      black: { before: 18.4, after: 18.418, counts: (49 / 78) * (45 / 78) * 0.5 * 100 },
      bay: { before: 55.2, after: 45.091, counts: (49 / 78) * (45 / 78) * 0.5 * 100 },
    };
    for (const [family, { before, after, counts }] of Object.entries(families)) {
      if (family === 'black') {
        // The counts agree with the starting share (18.1 against 18.4), so Black takes no step; the 0.018 is
        // rounding of the weights that pay for the other two families.
        expect(Math.abs(after - before)).toBeLessThan(0.05);
        continue;
      }
      const direction = Math.sign(counts - before);
      // Never past the counts, and never away from them.
      expect([family, direction * (after - before) >= 0, direction * (counts - after) >= 0]).toEqual([
        family,
        true,
        true,
      ]);
      // One 5-point step, except Bay, which pays for both rises (Grey 5 + Chestnut 5.09).
      expect(Math.abs(after - before)).toBeLessThanOrEqual(family === 'bay' ? 10.2 : 5.1);
    }
    // Documented cost: gaps that remain to the count-implied shares, in points (owner question Q-DESK-682).
    expect(families.grey.counts - families.grey.after).toBeGreaterThan(24);
    expect(families.chestnut.counts - families.chestnut.after).toBeGreaterThan(3);
    expect(families.bay.after - families.bay.counts).toBeGreaterThan(26);
  });

  it('rolls the families at the targets: grey 13, chestnut 23.49, black 18.418, bay and seal brown 45.091', () => {
    const { counts, flags } = roll(profile, 20261214, familyRolls);
    within(counts, greyNames(counts), 13, familyTolerance);
    within(counts, chestnutNames, 23.49, familyTolerance);
    within(counts, blackNames, 18.418, familyTolerance);
    within(counts, [...bayNames, ...sealBrownNames], 45.091, familyTolerance);
    within(counts, sealBrownNames, 6.351, 0.2);
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(Object.keys(counts).filter(key => !known.has(key) && !key.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  }, 46000);

  it('rolls each bay, chestnut and black shade at its share of the whole breed', () => {
    const { counts } = roll(profile, 20261217, shadeRolls);
    within(counts, ['Golden Bay'], 11.622, shadeTolerance);
    within(counts, ['Standard Bay'], 15.496, shadeTolerance);
    within(counts, ['Mahogany Bay'], 11.622, shadeTolerance);
    within(counts, ['Light Chestnut'], 7.047, shadeTolerance);
    within(counts, ['Red Chestnut'], 9.396, shadeTolerance);
    within(counts, ['Dark Chestnut', 'Liver Chestnut'], 7.047, shadeTolerance);
    within(counts, ['Nonfading Black'], 9.209, shadeTolerance);
    within(counts, ['Fading Black'], 9.209, shadeTolerance);
  }, 72000);

  it('rolls the seal brown family and each of its shades on a forced non-grey, non-red stream', () => {
    // Forced loci: every horse is E/E and g/g, so the Agouti weights alone decide Black, Bay and Seal Brown.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/E': 1 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const { counts } = roll(forced, 20261216, forcedRolls);
    within(counts, blackNames, 29, familyTolerance);
    within(counts, bayNames, 61, familyTolerance);
    within(counts, sealBrownNames, 10, 0.2);
    for (const shade of sealBrownNames) {
      within(counts, [shade], 10 / 7, shadeTolerance);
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
