/**
 * Fleuve founder colors (Equoria-oa8ic, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract: G_Gray g/g 0.78, G/g 0.18, G/G 0.04, so Grey was 22% of starters (18% one copy, 4% two) and non-Grey 78%
 * (Chestnut 24.96%, Bay 32.07%, Seal Brown 5.05%, Black 15.91%). New contract: g/g 0.73, G/g 0.22, G/G 0.05, so Grey is
 * 27% and the 5 points come proportionally out of every other family: Chestnut 23.36%, Bay 30.022272%, Seal Brown
 * 4.725728%, Black 14.892%. One fixed 5-point step toward Grey. Evidence: Ndiaye's Senegal veterinary thesis (1978, p. 22)
 * describes the Fleuve as generally Fleabitten, dark or light Grey, and the African breed synthesis (section 11.2.2.1.19)
 * also describes shades of Grey, so Grey is too rare. The sources give no percentage and no ban on solid colors, so per
 * Q-DESK-682 B the move follows the research direction only and never targets a quoted number. A/a and At/a keep the
 * 0.8/0.2 split every bay breed holds (Q-DESK-672, bayBreedsCarrySealBrown). No other locus, marking rate, modifier or
 * shade changes. The Bay shade map 0.3/0.4/0.3 and the Chestnut map 0.3/0.4/0.3 roll on 10 slots (3:4:3); Black 1:1; Seal
 * Brown 1:7 each; Grey names are counted as one family.
 *
 * Every expected share below is hard-coded. Non-Grey family shares are the allele weights times 0.73; a coat name is its
 * slot share of its family. The sampled streams use fixed arbitrary seeds. A tolerance is 4.2 sampling deviations of its
 * own share, capped at 0.15 points for a coat name and 0.3 for a family. The meta-test reads the same constants as the asserts.
 *
 * Coverage table:
 *   check                                  target                              stream (rolls)             cap    sd multiple
 *   every non-Grey coat name               0.675104-12.0089088%                whole breed (1,050,000)    0.15   >= 4.0
 *   Chestnut/Bay/Seal Brown/Black/Grey     23.36/30.022272/4.725728/14.892/27%  whole breed               0.30   >= 4.0
 *   one-copy Grey (G/g) and G/G genotypes  22% and 5%                          whole breed                0.30 / 0.15   >= 4.0
 *   six Seal Brown shades                16.6667% each                       forced family (1,000,000)    0.15   >= 4.0
 * Real-namer lockstep: 20,000 forced Seal Brown horses, zero shade/name mismatches. All 33 possible Seal Brown modifier
 * names have individual zero checks and an exhaustive namer-set lock. Runtime target: about 90 seconds.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Fleuve.txt');
const wholeRolls = 1050000;
const sealRolls = 1000000;
const lockstepRolls = 20000;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const greyCap = 0.15;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const shadeTargets = [
  { names: ['Golden Bay'], percent: 2.679 },
  { names: ['Standard Bay'], percent: 14.5856 },
  { names: ['Mahogany Bay'], percent: 4.7626 },
  { names: ['Blood Bay'], percent: 3.572 },
  { names: ['Copper Bay'], percent: 2.679 },
  { names: ['Honey Bay'], percent: 1.4883 },
  { names: ['Wild Bay'], percent: 0.2557 },
  { names: ['Fading Black'], percent: 7.446 },
  { names: ['Nonfading Black'], percent: 7.446 },
  { names: ['Light Chestnut'], percent: 2.5696 },
  { names: ['Red Chestnut'], percent: 7.4752 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.9056 },
  { names: ['Standard Chestnut'], percent: 6.7744 },
  { names: ['Golden Chestnut'], percent: 1.6352 },
  ...sealNames.map(name => ({ names: [name], percent: 0.7876 })),
];
const familyTargets = [
  {
    label: 'Chestnut',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 23.36,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 30.022272,
  },
  { label: 'Seal Brown', names: sealNames, percent: 4.725728 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 14.892 },
  { label: 'Grey', names: greyNames, percent: 27 },
];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Seal Brown Roan',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set([...shadeTargets.flatMap(target => target.names), ...greyNames]);

describe('Fleuve coat colors (Equoria-oa8ic)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let greyGenotypes = 0;
  let oneCopyGrey = 0;
  let twoCopyGrey = 0;
  let greyPhenotypes = 0;
  let sealMismatches = 0;
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealColorNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Fleuve.txt'));
    const wholeRng = seededRng(20262101);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, wholeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.G_Gray.includes('G')) {
        greyGenotypes++;
      }
      if (genotype.G_Gray === 'G/g') {
        oneCopyGrey++;
      }
      if (genotype.G_Gray === 'G/G') {
        twoCopyGrey++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      if (phenotype.isGrey) {
        greyPhenotypes++;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const sealRng = seededRng(20262102);
    for (let i = 0; i < sealRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      const name = sealNameOfShade[shade];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20262103);
    const twinRng = seededRng(20262103);
    const genotypeRng = seededRng(20262104);
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, genotypeRng),
        E_Extension: 'E/e',
        A_Agouti: 'At/a',
        G_Gray: 'g/g',
      };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const expectedShade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      sealColorNames.add(phenotype.colorName);
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[expectedShade]) {
        sealMismatches++;
      }
    }
  }, 180000);

  const shareOf = (counts, rolls, names) =>
    (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Fleuve seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Fleuve');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('steps Grey up by 5 points: 22% one copy, 5% two copies, 27% in all, from the hard-coded weights', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.73, 'G/g': 0.22, 'G/G': 0.05 });
    near((oneCopyGrey / wholeRolls) * 100, 22, wholeRolls, familyCap);
    near((twoCopyGrey / wholeRolls) * 100, 5, wholeRolls, greyCap);
    near((greyGenotypes / wholeRolls) * 100, 27, wholeRolls, familyCap);
    near((greyPhenotypes / wholeRolls) * 100, 27, wholeRolls, familyCap);
  });

  it('leaves every Agouti and Extension weight as it was', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3326,
      'A/A': 0.1774,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
      'A+/A': 0.0018,
      'A+/a': 0.0034,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.32, 'E/e': 0.42, 'E/E': 0.26 });
  });

  it('rolls every coat name within its own tolerance of the hard-coded whole-breed share', () => {
    for (const { names, percent } of shadeTargets) {
      near(shareOf(shadeCounts, wholeRolls, names), percent, wholeRolls, shadeCap);
    }
  });

  it('rolls every family within 0.3 points of its hard-coded whole-breed share', () => {
    for (const { names, percent } of familyTargets) {
      near(shareOf(shadeCounts, wholeRolls, names), percent, wholeRolls, familyCap);
    }
  });

  it('locks all six Seal Brown shade names to the real namer and keeps each within 0.15 points of the family', () => {
    expect([...sealColorNames].sort()).toEqual([...sealNames].sort());
    expect(sealMismatches).toBe(0);
    for (const name of sealNames) {
      near(shareOf(sealCounts, sealRolls, [name]), 16.6667, sealRolls, shadeCap);
    }
  });

  it.each(absentSealModifierNames)('never rolls the unsupported Seal Brown modifier %s', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('checks every Seal Brown modifier name the real namer can produce', () => {
    const named = new Set();
    const choices = {
      A_Agouti: ['At/a', 'At/At'],
      Cr_Cream: ['n/n', 'Cr/n', 'Cr/Cr'],
      Prl_Pearl: ['n/n', 'n/prl', 'prl/prl'],
      Sdp_Snowdrop: ['n/n', 'n/sdp', 'sdp/sdp'],
      Sun_Sunshine: ['n/n', 'n/sun', 'sun/sun'],
      D_Dun: ['nd2/nd2', 'D/nd2'],
      Z_Silver: ['n/n', 'Z/n'],
      Ch_Champagne: ['n/n', 'Ch/n'],
      MFSD12_Mushroom: ['N/N', 'M/N', 'M/M'],
    };
    let genotypes = [{ E_Extension: 'E/e' }];
    for (const [locus, pairs] of Object.entries(choices)) {
      genotypes = genotypes.flatMap(genotype => pairs.map(pair => ({ ...genotype, [locus]: pair })));
    }
    for (const genotype of genotypes) {
      expect(getBaseColor(genotype)).toBe('sealBrown');
      for (const roanShows of [false, true]) {
        named.add(dilutedColorName(genotype, roanShows));
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames]);
    expect(absentSealModifierNames).toHaveLength(33);
    expect(checked.size).toBe(34);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it('sizes every statistical assertion at four sampling deviations or more from the same constants the asserts use', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...familyTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ['Grey one copy', deviationsInTolerance(22, wholeRolls, familyCap)],
      ['Grey two copies', deviationsInTolerance(5, wholeRolls, greyCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('leaves Roan, other color loci, markings, modifiers and shade maps unchanged', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.14, blaze: 0.1, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.08, pangare: 0.1, rabicano: 0.05 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
  });
});
// throwaway: run by name for Equoria-lvdh1
