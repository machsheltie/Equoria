/**
 * Shire horse founder colors (Equoria-sa91s, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Sabino 1 carriers 20% (n/n 0.80, SB1/n 0.20). Unchanged: E_Extension e/e 0.05, E/e
 * 0.35, E/E 0.60; A_Agouti a/a 0.45, A/a 0.32, A/A 0.096, A/At 0.048, At/At 0.006, At/a 0.08 (5% Chestnut, 52.25% Bay
 * family, 42.75% Black before overlays); Grey carriers 14% (G/g, no G/G); Roan carriers 6%.
 * New ruling (Q-DESK-682 B): Dot's audit (Brooks and Bailey 2005, Reissmann et al. 2016 and Druml et al. 2018 found no
 * molecular Sabino 1 in the Shires they examined, despite sabino-like white) shows the Sabino 1 share too high. It takes
 * one 5-point step in that direction, never to a quoted number: SB1/n carriers 20% -> 15% (n/n 0.80 -> 0.85, SB1/n
 * 0.20 -> 0.15). The white markings (blaze, stockings), Grey, Roan, the base colors, Dun (nd only), Cream and
 * modifiers do not move.
 *
 * Sabino 1 never changes a color name by itself; it sets the sabino flag, and it is part of the genotype the engine
 * hashes to pick the Grey name. So the six Grey name shares below (enumerated by script over every genotype of the real
 * generator through the real namer) moved with this step: Dapple Grey, Steel Grey, Rose Grey, White Grey, Fleabitten
 * Grey and Light Dapple Grey are pinned by hard-coded constants, and a wrong Sabino 1 weight fails them.
 *
 * Colors by name (the engine names them; grey hides roan and everything under it): Chestnut shades, Black shades, Bay
 * shades, six Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan (a roan on the seal
 * brown base gets its own name, never counted as Bay Roan) and six Grey names that a new horse rolls. No Dun (nd only),
 * Cream, Silver, Champagne, pattern or white coat can roll.
 * Seal Brown Roan, the one seal brown modifier name the profile
 * can produce, has its own share check; every other modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check.
 *
 * Shade families (every family with a shadeBias entry in the seed, listed by script from the seed: Bay, Seal Brown,
 * Black, Chestnut, Red Roan and Blue Roan). Every expected share in this file is a hard-coded percent of the whole breed
 * (or of the family on a forced stream), enumerated by script over every genotype combination of the real generator and
 * namer and never read from the seed. Shade splits are 0.4/0.3/0.3 Bay and Chestnut, 0.5/0.5 Black and 1/6 Seal Brown.
 * Every shade and family tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade and
 * 0.3 for a family; the check is limited by the cap only for the two Black shades (17.28% each: 4.16 deviations) and
 * the forced shares of Chestnut medium (4.11), Red Roan light (4.04) and Red Roan standard (4.18). The six genotype shares use a fixed 0.3 points (at least 6.3 deviations;
 * Sabino 1 carriers 15% are 8.4). The six shade weight maps are also pinned exactly, so any weight moved by 0.05 fails
 * even where the engine's slot rounding would roll the same shades.
 *
 * Coverage table (rolls and tolerances in points, every number measured by script; "worst" is the largest deviation, in
 * sampling deviations, over the committed seeds and six more (offsets 11, 22, 33, 44, 55 and 66 added to every seed),
 * against a limit of 4.2 deviations):
 * family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst
 * Chestnut             4.0420%       whole-breed shade, 3 shades (1.1M)    0.0438-0.0505   4.20         2.68
 *                                    whole-breed family, plain (1.1M)      0.0789          4.20         1.04
 *                                    forced loci, within family (1.8M)     0.1435-0.1500   4.11-4.20    2.54
 * Bay                 35.6343%       whole-breed shade, 3 shades (1.1M)    0.1237-0.1400   4.20         1.61
 *                                    whole-breed family, plain (1.1M)      0.1918          4.20         2.06
 * Seal Brown           6.6046%       whole-breed shade, 7 names (1.1M)     0.0387          4.20         3.30
 *                                    whole-breed family, plain (1.1M)      0.0995          4.20         1.52
 *                                    forced loci, within family (1.0M)     0.1470          4.20         1.99
 * Black               34.5591%       whole-breed shade, 2 shades (1.1M)    0.1500          4.16         1.37
 *                                    whole-breed family, plain (1.1M)      0.1904          4.20         2.16
 * Red Roan             0.2580%       whole-breed name (1.1M)               0.0203          4.20         2.35
 *                                    whole-breed stored shades, 3 (1.1M)   0.0087-0.0137   4.20         2.05
 *                                    forced loci, within family (1.8M)     0.1207-0.1500   4.04-4.20    1.30
 * Blue Roan            2.2059%       whole-breed name (1.1M)               0.0588          4.20         1.03
 *                                    whole-breed stored shades, 3 (1.1M)   0.0265-0.0375   4.20         2.13
 *                                    forced loci, within family (1.9M)     0.1219-0.1493   4.20         2.15
 * (no shadeBias entry) Bay Roan 2.2745%: 0.0597, 4.20, worst 1.06. Seal Brown Roan 0.4216%: 0.0259, 4.20, 2.35.
 * Six Grey names, 14.0000% in all: 0.0326-0.0946, 4.20, 2.16; Grey family 14%: 0.1390, 4.20, 1.68. Roan family (four
 * roans) 5.16%: 0.0886, 4.20, 1.55.
 * Genotype shares on the same 1.1M stream, fixed 0.3 points (deviations / worst): Chestnut carriers (e/e) 5% 14.0 / 0.98,
 * Black 42.75% 6.36 / 2.57, Bay family 52.25% 6.31 / 2.79, Grey carriers 14% 8.65 / 1.68, Roan carriers 6% 12.6 / 1.33,
 * Sabino 1 carriers 15% 8.40 / 2.38 (worst 2.79 over all genotype shares).
 * Families under 5% of founders: Chestnut (4.04%), Red Roan (0.26%) and Blue Roan (2.21%). Seal Brown (6.60%) sits just
 * above and gets a forced stream as well. A forced stream fixes the family (Chestnut e/e with A/A, Red Roan e/e with
 * Rn/rn, Blue Roan E/e with a/a and Rn/rn, Seal Brown E/e with At/a; g/g everywhere) and checks shares within the
 * family at most 0.15 points. Its shades come from the engine's own selectShade on the seed's weights (the call the
 * namer makes for that family); a lockstep check of 30,000 horses per family, each drawn by the real generator with the
 * loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same
 * random numbers (zero mismatches). Chestnut rolls Light Chestnut 30%, Red Chestnut 40% and Dark or Liver Chestnut 30% of
 * the family; the Red Roan and Blue Roan stored shades are slot-rounded by the engine (Red Roan light 0.45, standard
 * 0.35, dark 0.20 rolls 5, 4, 2 of 11 slots: 45.4545, 36.3636, 18.1818% of the family; Blue Roan 0.4, 0.4, 0.2 rolls 4, 4,
 * 2 of 10); the six seal brown names roll 1/6 each (16.6667%).
 * Seeds: whole-breed stream 20261230, forced streams 20261231 (Red Roan), 20261232 (Blue Roan), 20261233 (Seal Brown)
 * and 20261234 (Chestnut), fixed before any run and not chosen to pass. Every check passed on the committed seeds and on
 * the six other seeds; the worst deviation anywhere was 3.30 sampling deviations (Black Seal Brown shade, offset 66),
 * against a limit of 4.2.
 *
 * Documented cost: no published figure sets the Sabino 1 share of the Shire, and Shire white (blaze, stockings) is
 * a separate trait that this step leaves exactly as it was; 15% is still a game estimate and later steps await Stacey.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Shire horse.txt');
const tolerance = 0.003;
const shadeRolls = 1100000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const sigmas = 4.2;
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Equoria-sa91s: forced-loci streams for the shade families the whole-breed stream cannot pin to 0.15 points of
// the family. Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the
// family's seed weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for
// lockstepRolls horses drawn by the real generator and named by the real namer, that the namer's shade and name
// equal the direct roll's on the same random numbers. Chestnut (4.04% of founders, under 5%) has five shades whose
// names are listed in names; Red Roan and Blue Roan keep their family name; Seal Brown is named by shade.
const forcedStreams = [
  {
    family: 'Chestnut',
    seed: 20261234,
    count: 1800000,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/A', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'shade',
    shares: { standard: 29, medium: 32, light: 11, golden: 7, dark: 21 },
    names: {
      standard: ['Standard Chestnut'],
      medium: ['Red Chestnut'],
      light: ['Light Chestnut'],
      golden: ['Golden Chestnut'],
      dark: ['Dark Chestnut', 'Liver Chestnut'],
    },
  },
  {
    family: 'Red Roan',
    seed: 20261231,
    count: 1800000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261232,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261233,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: {
      'Standard Seal Brown': 16.6667,
      'Dark Seal Brown': 16.6667,
      'Light Seal Brown': 16.6667,
      'Black Seal Brown': 16.6667,
      'Mahogany Seal Brown': 16.6667,
      'Chocolate Seal Brown': 16.6667,
    },
  },
];
// Stored shades of the two roans, percent of the whole breed (family share x within-family share), hard-coded.
const roanStoredShadeTargets = [
  { family: 'Red Roan', shade: 'light', percent: 0.1173 },
  { family: 'Red Roan', shade: 'standard', percent: 0.0938 },
  { family: 'Red Roan', shade: 'dark', percent: 0.0469 },
  { family: 'Blue Roan', shade: 'light', percent: 0.8824 },
  { family: 'Blue Roan', shade: 'standard', percent: 0.8824 },
  { family: 'Blue Roan', shade: 'dark', percent: 0.4412 },
];

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
// Seal brown modifier names this breed's own seed genes can roll (Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Brown Roan'];
// Every name the namer gives a seal brown base with a modifier the Shire profile has no gene for.
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-sa91s: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 17.3043 },
  { names: ['Golden Bay'], percent: 3.1783 },
  { names: ['Mahogany Bay'], percent: 5.6504 },
  { names: ['Blood Bay'], percent: 4.2378 },
  { names: ['Copper Bay'], percent: 3.1783 },
  { names: ['Honey Bay'], percent: 1.7657 },
  { names: ['Wild Bay'], percent: 0.3195 },
  { names: ['Red Chestnut'], percent: 1.2934 },
  { names: ['Light Chestnut'], percent: 0.4446 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.8488 },
  { names: ['Standard Chestnut'], percent: 1.1722 },
  { names: ['Golden Chestnut'], percent: 0.2829 },
  { names: ['Nonfading Black'], percent: 17.2796 },
  { names: ['Fading Black'], percent: 17.2796 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1007 })),
  { names: ['Bay Roan'], percent: 2.2745 },
  { names: ['Red Roan'], percent: 0.258 },
  { names: ['Blue Roan'], percent: 2.2059 },
  { names: ['Seal Brown Roan'], percent: 0.4216 },
  { names: ['Dapple Grey'], percent: 3.1111 },
  { names: ['Steel Grey'], percent: 1.5556 },
  { names: ['Rose Grey'], percent: 4.6667 },
  { names: ['White Grey'], percent: 1.5556 },
  { names: ['Fleabitten Grey'], percent: 1.5556 },
  { names: ['Light Dapple Grey'], percent: 1.5556 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 4.042,
  },
  {
    label: 'Bay (plain, no roan)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 35.6343,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 6.6046 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 34.5591 },
  { label: 'Grey (all names)', names: greyNames, percent: 14 },
  { label: 'Roan (all four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 5.16 },
];
// Genotype shares of the whole-breed stream, percent: Chestnut (e/e), Black (E_ with a/a), Bay family (the rest),
// Grey carriers, Roan carriers and Sabino 1 carriers (the step of this bead).
const genotypeShares = [5, 42.75, 52.25, 14, 6, 15];

describe('Shire horse coat colors (Equoria-sa91s)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;
  let roan = 0;
  let sabino = 0;
  const shadeCounts = new Map();
  const roanStoredShadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Shire horse.txt'));
    const shadeRng = seededRng(20261230);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
      if (genotype.G_Gray.includes('G')) {
        grey++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        roan++;
      }
      if (genotype.SB1_Sabino1.includes('SB1')) {
        sabino++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Red Roan' || phenotype.colorName === 'Blue Roan') {
        const key = `${phenotype.colorName}|${phenotype.shade}`;
        roanStoredShadeCounts.set(key, (roanStoredShadeCounts.get(key) ?? 0) + 1);
      }
    }
    for (const { family, seed, count, loci, by, names } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < count; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = by === 'name' ? sealNameOfShade[shade] : shade;
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed
      // feeds the direct roll. Equal rolls prove the direct stream above is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(family, profile.shadeBias, 0, twinRng);
        colorNames.add(phenotype.colorName);
        const expectedNames = by === 'name' ? [sealNameOfShade[shade]] : (names?.[shade] ?? [family]);
        if (
          phenotype.shade !== (by === 'name' || names ? 'standard' : shade) ||
          !expectedNames.includes(phenotype.colorName)
        ) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 200000);

  it('reads its own seed file: the parsed breed name is exactly Shire horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Shire horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step down in Sabino 1 only and leaves every other weight map as it was', () => {
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.85, 'SB1/n': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.45,
      'A/a': 0.3168,
      'A/A': 0.095,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.08,
      'A+/A': 0.001,
      'A+/a': 0.0032,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.86, 'G/g': 0.14 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.94, 'Rn/rn': 0.06 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 548, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'SB1_Sabino1']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('keeps the six shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Black: { standard: 0.5, faded: 0.5 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  it('rolls Chestnut about 5%, Black about 42.75% and the Bay family about 52.25% (all unchanged)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.05)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.4275)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.5225)).toBeLessThan(tolerance);
  });

  it('rolls Sabino 1 carriers about 15% (was 20%), Grey carriers about 14% and Roan carriers about 6% (unchanged)', () => {
    expect(Math.abs(sabino / shadeRolls - 0.15)).toBeLessThan(tolerance);
    expect(Math.abs(grey / shadeRolls - 0.14)).toBeLessThan(tolerance);
    expect(Math.abs(roan / shadeRolls - 0.06)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Roan; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each stored shade of Red Roan and Blue Roan within its tolerance of the breed', () => {
    for (const { family, shade, percent } of roanStoredShadeTargets) {
      const share = ((roanStoredShadeCounts.get(`${family}|${shade}`) ?? 0) / shadeRolls) * 100;
      const limit = shareTolerance(percent, shadeRolls, shadeCap);
      expect([family, shade, Math.abs(share - percent) < limit]).toEqual([family, shade, true]);
    }
  });

  for (const { family, by, shares, count } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
      const { colorNames, mismatches } = forcedCounts.get(family);
      // The loci fix the family: every horse of the lockstep stream is that family, nothing else.
      const expectedNames =
        by === 'name'
          ? Object.keys(shares).sort()
          : family === 'Chestnut'
            ? [
                'Dark Chestnut',
                'Light Chestnut',
                'Liver Chestnut',
                'Red Chestnut',
                'Standard Chestnut',
                'Golden Chestnut',
              ]
            : [family];
      if (family === 'Chestnut') {
        // Dark Chestnut and Liver Chestnut share the dark shade; each horse rolls one
        expect(colorNames.every(name => expectedNames.includes(name))).toBe(true);
        expect(colorNames).toEqual(expect.arrayContaining(expectedNames));
      } else {
        expect([family, colorNames]).toEqual([family, expectedNames]);
      }
      expect([family, mismatches]).toEqual([family, 0]);
    });

    it(`rolls ${family} shares within 0.15 points of the family on its own forced-loci stream (${count} rolls)`, () => {
      const { tallies } = forcedCounts.get(family);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / count) * 100;
        const limit = shareTolerance(percent, count, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeShares.map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...roanStoredShadeTargets.map(({ family, shade, percent }) => [
        `${family} ${shade}`,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...forcedStreams.flatMap(({ family, shares, count }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, count, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('names a roan on the seal brown base Seal Brown Roan, apart from Bay Roan (Equoria-sa91s)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Seal Brown Roan'], 0.4216, shadeCap);
    near(['Bay Roan'], 2.2745, shadeCap);
    // The Roan family is the four named roans; none of them is counted twice or under another name.
    near(['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], 5.16, familyCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, white markings and modifiers unchanged (Shire white is a separate trait)', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.22, star: 0.22, strip: 0.16, blaze: 0.22, snip: 0.18 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.5);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.22,
      pastern: 0.24,
      sock: 0.27,
      stocking: 0.27,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.06, rabicano: 0.06 });
  });
});
