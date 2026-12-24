/**
 * Noma horse founder coats (Equoria-nixgi, Q-DESK-682 B; replaces the Equoria-kea7f and first-redo targets). Game estimates,
 * never shown to players.
 *
 * Direction evidence only: Kawabe et al. 2020 (Nihon Chikusan Gakkaishi 91(3), Tables 1 and 2), 78 genotyped
 * horses of the Noma conservation cohort: Grey G/G 4, G/g 25, g/g 49; Extension E/E 10, E/e 35, e/e 33;
 * Agouti a/a 39 of 78. They are genotype counts, not visible coat shares, and no weight equals a count.
 * Older contract (Equoria-kea7f): the quoted counts rounded, Grey 0.63 / 0.32 / 0.05, Extension 0.42 / 0.45 / 0.13,
 * Agouti a/a 0.50. Old contract (first redo, d19b34704): Grey 13, Chestnut 23.49, Black 18.418, Bay family 45.091,
 * which moved Bay by 10.1 points in one correction.
 * New contract: one correction from the seed before kea7f (Grey 8, Chestnut 18.4, Black 18.4, Bay family 55.2
 * whole-breed shares) in the counts' direction in which no family moves more than 5 points. Bay, the one family
 * the counts say is far too common, gives up 4.754 points; Grey and Chestnut, which the counts say are too rare,
 * rise by 2.5 and 2.185: Grey 10.5, Chestnut 20.585, Black 18.469, Bay family 50.446.
 *
 * Expected values are hard-coded constants. Whole-breed shares (non-grey 0.895, E_ 0.77, a/a 0.268, A-class 0.732):
 *   Chestnut 0.895 * 0.23 = 20.585   Black 0.895 * 0.77 * 0.268 = 18.469   Bay family 0.895 * 0.77 * 0.732 = 50.446
 *   Seal Brown = 0.895 * 0.77 * 0.100 = 6.8915 (At/At 0.0116 + At/a 0.0884), Bay 43.5545.
 *   Agouti pairs follow the Seal Brown split ruling (Q-DESK-672) exactly: A/A 0.64p, A/At 0.32p, At/At 0.04p with
 *   p = 0.29; A/a 0.8q, At/a 0.2q with q = 0.442 (migration 20261217460000).
 *   Chestnut shades 0.3 / 0.4 / 0.3, Bay shades 0.3 / 0.4 / 0.3, Black shades 0.5 / 0.5 and the six Seal
 *   Brown shades one sixth each, all unchanged.
 * Not added: Cream, true Dun, Roan and body spotting. The single older pale horse (kawarage) has no genotype,
 * so it is not evidence of any color in the breed; nothing is admitted at the Q-DESK-752 rare default.
 * Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so two G/g parents can
 * foal G/G. The checks below cover starting horses and that one breeding case.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Noma horse.txt', import.meta.url);
const { name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Noma horse.txt');

// Stream sizes are unchanged from Equoria-kea7f. They keep the family tolerances (0.3) at about 3.7 standard
// deviations of the sampling error or more (bay family 50.446 is the tightest, about 3.7) and the shade tolerance
// (0.15) at about 3.2 (Standard Bay 17.422 on the 600000-roll stream), so a seed is never picked to fit. Seven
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
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Light Chestnut',
  'Red Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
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

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Noma horse founder coats (Equoria-nixgi)', () => {
  it('parses the Noma horse seed and carries the stepped weights', () => {
    expect(name).toBe('Noma horse');
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.895, 'G/g': 0.095, 'G/G': 0.01 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.23, 'E/e': 0.42, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.268,
      'A/a': 0.3501,
      'A/A': 0.1837,
      'A/At': 0.0928,
      'At/At': 0.0116,
      'At/a': 0.0884,
      'A+/A': 0.0019,
      'A+/a': 0.0035,
    });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
  });

  it('documents the step and the remaining gap to the published counts (Q-DESK-682 B, constants only)', () => {
    // Whole-breed percent shares: before Equoria-kea7f, after this step, and implied by the counts (direction only).
    const families = {
      grey: { before: 8, after: 10.5, counts: (29 / 78) * 100 },
      chestnut: { before: 18.4, after: 20.585, counts: (49 / 78) * (33 / 78) * 100 },
      black: { before: 18.4, after: 18.469, counts: (49 / 78) * (45 / 78) * 0.5 * 100 },
      bay: { before: 55.2, after: 50.446, counts: (49 / 78) * (45 / 78) * 0.5 * 100 },
    };
    for (const [family, { before, after, counts }] of Object.entries(families)) {
      if (family === 'black') {
        // The counts agree with the starting share (18.1 against 18.4), so Black takes no step; the 0.069 is
        // rounding of the weights that pay for the other two families.
        expect(Math.abs(after - before)).toBeLessThan(0.1);
        continue;
      }
      const direction = Math.sign(counts - before);
      // Never past the counts, and never away from them.
      expect([family, direction * (after - before) >= 0, direction * (counts - after) >= 0]).toEqual([
        family,
        true,
        true,
      ]);
      // Q-DESK-682 B: no family, donor included, moves more than 5 points in one correction.
      expect(Math.abs(after - before)).toBeLessThanOrEqual(5);
    }
    // The rises are funded by the Bay family alone: what Bay gives up equals what Grey and Chestnut gain
    // (Black's 0.069 is rounding).
    expect(
      Math.abs(55.2 - families.bay.after - (families.grey.after - 8) - (families.chestnut.after - 18.4) - 0.069),
    ).toBeLessThan(0.005);
    // Documented cost: gaps that remain to the count-implied shares, in points (owner question Q-DESK-682).
    expect(families.grey.counts - families.grey.after).toBeGreaterThan(24);
    expect(families.chestnut.counts - families.chestnut.after).toBeGreaterThan(3);
    expect(families.bay.after - families.bay.counts).toBeGreaterThan(26);
  });

  it('rolls the families at the targets: grey 10.5, chestnut 20.585, black 18.469, bay and seal brown 50.446', () => {
    const { counts, flags } = roll(profile, 20261214, familyRolls);
    within(counts, greyNames(counts), 10.5, familyTolerance);
    within(counts, chestnutNames, 20.585, familyTolerance);
    within(counts, blackNames, 18.469, familyTolerance);
    within(counts, [...bayNames, ...sealBrownNames], 50.446, familyTolerance);
    within(counts, sealBrownNames, 6.8915, 0.2);
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect(Object.keys(counts).filter(key => !known.has(key) && !key.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
  }, 46000);

  it('rolls each bay, chestnut and black shade at its share of the whole breed', () => {
    const { counts } = roll(profile, 20261217, shadeRolls);
    within(counts, ['Standard Bay'], 21.1592, shadeTolerance);
    within(counts, ['Golden Bay'], 3.8864, shadeTolerance);
    within(counts, ['Blood Bay'], 5.1819, shadeTolerance);
    within(counts, ['Copper Bay'], 3.8864, shadeTolerance);
    within(counts, ['Mahogany Bay'], 6.9091, shadeTolerance);
    within(counts, ['Honey Bay'], 2.1591, shadeTolerance);
    within(counts, ['Standard Chestnut'], 5.9696, shadeTolerance);
    within(counts, ['Red Chestnut'], 6.5872, shadeTolerance);
    within(counts, ['Light Chestnut'], 2.2643, shadeTolerance);
    within(counts, ['Golden Chestnut'], 1.4409, shadeTolerance);
    within(counts, ['Dark Chestnut', 'Liver Chestnut'], 4.3228, shadeTolerance);
    // Wild Bay is rare: its own tight tolerance, five sampling deviations at this many rolls.
    within(counts, ['Wild Bay'], 0.3721, 0.04);
    within(counts, ['Nonfading Black'], 9.2346, shadeTolerance);
    within(counts, ['Fading Black'], 9.2346, shadeTolerance);
  }, 72000);

  it('rolls the seal brown family and each of its shades on a forced non-grey, non-red stream', () => {
    // Forced loci: every horse is E/E and g/g, so the Agouti weights alone decide Black, Bay and Seal Brown.
    const forced = JSON.parse(JSON.stringify(profile));
    forced.alleleWeights.E_Extension = { 'E/E': 1 };
    forced.alleleWeights.G_Gray = { 'g/g': 1 };
    const { counts } = roll(forced, 20261216, forcedRolls);
    within(counts, blackNames, 26.8, familyTolerance);
    within(counts, bayNames, 63.2, familyTolerance);
    within(counts, sealBrownNames, 10, 0.2);
    for (const shade of sealBrownNames) {
      within(counts, [shade], 10 / 6, shadeTolerance);
    }
    // No modifier on the seal brown base can roll: no roan, dun, buckskin or dunskin coat exists.
    for (const absent of absentSealModifierNames) {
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
