/**
 * Arenberg-Nordkirchen founder colors (Equoria-pkflz, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.32, E/e 0.42, E/E 0.26 (32% Chestnut, 46.24% Bay family, 21.76%
 * Black before masking) and independent Grey 15% (g/g 0.85, G/g 0.13, G/G 0.02).
 * New ruling (Q-DESK-682 B): the German conservation society (GEH) names Bay and Dark Bay as the typical colors and
 * describes Chestnut and Grey as less frequent. The research shows Chestnut and Grey too common and Bay too rare, so
 * each of Chestnut and Grey takes one 5-point step down, never a quoted number. Chestnut 32% -> 27%: the 0.05 goes to
 * the bay-capable base in proportion (E/e 0.45, E/E 0.28), so the Bay family reaches 49.64% and Black 23.36% before
 * masking. Grey 15% -> 10% (g/g 0.90, G/g 0.087, G/G 0.013). Agouti (so Dark Bay and the derived mean 545), Dun, shades,
 * modifiers and markings do not move.
 * Documented cost: Black also gains about 1.6 points because it shares the bay-capable base with Bay; the research
 * says nothing about Black, so it is not banned and not separately steered. The shares stay modest steps from the
 * description of Bay and Dark Bay as the characteristic colors; later steps await Stacey. Dun, Cream and Pinto
 * stay off: the cited ancestry (Dulmen, Welsh, riding ponies) does not establish them in this population.
 *
 * Drives the real generator with the real seed profile and fixed seeds: 1,000,000 rolls in one stream for the
 * Extension, Agouti and Grey genotype shares and the visible coat names below, plus an exhaustive check that every weighted genotype is allowed and 20,000 full-profile rolls that list
 * only allowed genotypes. Tolerance 0.3 points is at least 7 standard deviations of the sampling error for these shares.
 * Expected values are hard-coded.
 *
 * Visible stored shades (Codex round-1214d). Coverage table: every family with a shadeBias entry in the seed and its
 * founder share, per cent of all founders, Grey horses excluded (Grey is 10): Chestnut 24.3, Bay 38.4739, Black 21.024,
 * Seal Brown 6.20208. No family is under 5 per cent, so none needs a forced-loci stream; all ride one whole-breed stream
 * (loci Grey, Extension, Agouti, Dun through the real generator and namer, 1,000,000 rolls). Seal Brown is the smallest
 * family and is checked by each of its 7 shades by name. Every number below was measured by script. Tolerances are in
 * percentage points; "sd x" is tolerance divided by the sampling sd of that check at 1,000,000 rolls; "worst" is the
 * largest deviation over 6 other seed sets (20261902, 20261904 to 20261908), all within tolerance. This file's own seed
 * (20261903) also passes.
 *
 *   check                                 share            tol   sd x    worst
 *   Grey coat                             10               0.3   10.0    0.076
 *   Grey genotypes G/g, G/G               8.7 / 1.3        0.15  5.3 / 13.2   0.068 / 0.018
 *   Chestnut family                       24.3             0.3   7.0     0.097
 *   Bay family                            38.4739          0.3   6.2     0.105
 *   Black family                          21.024           0.3   7.4     0.079
 *   Seal Brown family                     6.20208           0.15  6.2     0.031
 *   Chestnut Light / Red / Dark+Liver     7.29 / 9.72 / 7.29       0.15  5.8 / 5.1 / 5.8   0.026 / 0.051 / 0.038
 *   Bay Golden / Standard / Mahogany      11.5422 / 15.3896 / 11.5422  0.15  4.7 / 4.2 / 4.7   0.021 / 0.077 / 0.059
 *   Black Fading / Nonfading              10.512 each      0.15  4.9     0.063 / 0.086
 *   Seal Brown, each of 7 shades          0.886 each      0.15  16.0    0.017
 *
 * No seal brown modifier coat can roll in this seed (Roan rn/rn only, Dun nd1/nd2 only, no Cream);
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Arenberg-Nordkirchen.txt');
const offListRolls = 20000;
const tolerance = 0.003;
const shadeRolls = 1000000;
const nameLoci = ['G_Gray', 'E_Extension', 'A_Agouti', 'D_Dun'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Seal Brown modifiers this profile cannot roll: Roan is rn/rn only, Dun is nd1/nd2 only, there is no Cream.
const sealModifiersThatCannotRoll = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];
const onlyLoci = (profile, loci) => ({
  ...profile,
  allowedAlleles: Object.fromEntries(loci.map(locus => [locus, profile.allowedAlleles[locus]])),
  alleleWeights: Object.fromEntries(loci.map(locus => [locus, profile.alleleWeights[locus]])),
});
const within = (actual, expected, tol) => expect(Math.abs(actual - expected)).toBeLessThan(tol);

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Arenberg-Nordkirchen coat colors (Equoria-pkflz)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;
  const shadeNames = new Map();
  let shadeGrey = 0;
  const greyGenotypes = new Map();
  const greyCoatNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Arenberg-Nordkirchen.txt'));
    // Only listed genotypes roll from the full seed profile.
    const listRng = seededRng(20261301);
    for (let i = 0; i < offListRolls; i++) {
      for (const [locus, pair] of Object.entries(generateGenotype(profile, listRng))) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
    }

    // Visible stored coat names, rolled through the real generator and namer: every locus that changes a coat name
    // (Grey, Extension, Agouti, Dun) together. Every other locus of this breed has one allowed value.
    const shadeProfile = onlyLoci(profile, nameLoci);
    const shadeRng = seededRng(20261903);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(shadeProfile, shadeRng);
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
      if (genotype.G_Gray !== 'g/g') {
        grey++;
      }
      greyGenotypes.set(genotype.G_Gray, (greyGenotypes.get(genotype.G_Gray) ?? 0) + 1);
      const phenotype = calculateBreedPhenotype(genotype, shadeProfile, shadeRng);
      if (phenotype.isGrey) {
        shadeGrey++;
        greyCoatNames.add(phenotype.colorName);
      } else {
        shadeNames.set(phenotype.colorName, (shadeNames.get(phenotype.colorName) ?? 0) + 1);
      }
    }
  }, 240000);

  const shade = names => (names.reduce((sum, name) => sum + (shadeNames.get(name) ?? 0), 0) / shadeRolls) * 100;

  it('reads its own seed file: the parsed breed name is exactly Arenberg-Nordkirchen, and only listed genotypes roll', () => {
    expect(breedName).toBe('Arenberg-Nordkirchen');
    expect(offList).toBe(0);
    // Exhaustive, not sampled: every genotype the seed gives any weight to is on its locus's allowed list, so no
    // off-list genotype can roll at any rate (the 20k-roll loop above only exercises the real generator).
    const weightedOffList = Object.entries(profile.alleleWeights).flatMap(([locus, weights]) =>
      Object.entries(weights)
        .filter(
          ([pair, weight]) =>
            weight > 0 && profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair),
        )
        .map(([pair]) => `${locus} ${pair}`),
    );
    expect(weightedOffList).toEqual([]);
  });

  it('takes one 5-point step in the Extension and Grey weights', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.27, 'E/e': 0.45, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.087, 'G/G': 0.013 });
    for (const locus of ['E_Extension', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('rolls Chestnut about 27% of starters (was 32%)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.27)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 49.64% (was 46.24%) and Black about 23.36% (was 21.76%)', () => {
    expect(Math.abs(bayFamily / shadeRolls - 0.4964)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.2336)).toBeLessThan(tolerance);
  });

  it('rolls Grey about 10% of starters (was 15%)', () => {
    expect(Math.abs(grey / shadeRolls - 0.1)).toBeLessThan(tolerance);
  });

  it('leaves Agouti (Dark Bay), the derived mean, Dun, Cream, modifiers and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.32,
      'A/a': 0.3326,
      'A/A': 0.1647,
      'A/At': 0.0832,
      'At/At': 0.0104,
      'At/a': 0.084,
      'A+/A': 0.0017,
      'A+/a': 0.0034,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.12, pangare: 0.1, rabicano: 0.05 });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.26, strip: 0.18, blaze: 0.12, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });

  it('rolls Grey 10 per cent on the visible coat and the Grey genotypes at their weights; every Grey genotype is named Grey', () => {
    within((shadeGrey / shadeRolls) * 100, 10, 0.3);
    within(((greyGenotypes.get('G/g') ?? 0) / shadeRolls) * 100, 8.7, 0.15);
    within(((greyGenotypes.get('G/G') ?? 0) / shadeRolls) * 100, 1.3, 0.15);
    expect(greyCoatNames.size).toBeGreaterThan(0);
    expect([...greyCoatNames].every(name => name.endsWith('Grey'))).toBe(true);
  });

  it('visible base families of the non-Grey horses: Chestnut 24.3, Bay 38.4739, Black 21.024, Seal Brown 6.20208', () => {
    within(
      shade([
        'Light Chestnut',
        'Red Chestnut',
        'Dark Chestnut',
        'Liver Chestnut',
        'Standard Chestnut',
        'Golden Chestnut',
      ]),
      24.3,
      0.3,
    );
    within(
      shade(['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay']),
      38.4739,
      0.3,
    );
    within(shade(['Fading Black', 'Nonfading Black']), 21.024, 0.3);
    within(shade(sealNames), 6.20208, 0.15);
  });

  it('Chestnut shades at 0.15 points of the whole breed: every shade of the 24.3', () => {
    within(shade(['Standard Chestnut']), 7.047, 0.15);
    within(shade(['Red Chestnut']), 7.776, 0.15);
    within(shade(['Light Chestnut']), 2.673, 0.15);
    within(shade(['Golden Chestnut']), 1.701, 0.15);
    within(shade(['Dark Chestnut', 'Liver Chestnut']), 5.103, 0.15);
  });

  it('Bay shades at 0.15 points of the whole breed: every shade of the 38.474, Wild Bay included', () => {
    within(shade(['Standard Bay']), 18.6881, 0.15);
    within(shade(['Golden Bay']), 3.4325, 0.15);
    within(shade(['Blood Bay']), 4.5767, 0.15);
    within(shade(['Copper Bay']), 3.4325, 0.15);
    within(shade(['Mahogany Bay']), 6.1022, 0.15);
    within(shade(['Honey Bay']), 1.9069, 0.15);
    within(shade(['Wild Bay']), 0.3351, 0.03);
  });

  it('Black shades at 0.15 points of the whole breed: Fading 10.512, Nonfading 10.512', () => {
    within(shade(['Fading Black']), 10.512, 0.15);
    within(shade(['Nonfading Black']), 10.512, 0.15);
  });

  it('rolls every Seal Brown shade by its own name at one sixth of the family, 1.0337 points of the whole breed', () => {
    for (const name of sealNames) {
      expect(shadeNames.has(name)).toBe(true);
      within(shade([name]), 1.0337, 0.15);
    }
  });

  it('no Seal Brown Roan, Seal Dun, Seal Buckskin or Seal Brown Dunskin rolls, and no coat name outside the listed ones', () => {
    for (const name of sealModifiersThatCannotRoll) {
      expect(shadeNames.has(name)).toBe(false);
    }
    const known = new Set([
      'Light Chestnut',
      'Red Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
      'Golden Bay',
      'Standard Bay',
      'Mahogany Bay',
      'Blood Bay',
      'Copper Bay',
      'Honey Bay',
      'Wild Bay',
      'Fading Black',
      'Nonfading Black',
      ...sealNames,
    ]);
    expect([...shadeNames.keys()].filter(name => !known.has(name))).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeNames.has(name)]).toEqual([name, false]);
  });
});
