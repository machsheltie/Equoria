/**
 * Medimurje founder colors (Equoria-n6i59, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract: A_Agouti a/a 0.40, A/a 0.32, At/a 0.08, so true Black was 29.64% of starters, Bay 37.9392% and Seal Brown
 * 6.5208%. New contract: a/a 0.336, A/a 0.3712, At/a 0.0928 (A/At only the Bay side, At/a and At/At the Seal Brown side),
 * so Black is 24.8976%, Bay 41.73312% and Seal Brown 7.46928%: one fixed 5-point step out of Black into Bay. A/a and
 * At/a keep the 0.8/0.2 split every bay breed holds (Q-DESK-672, bayBreedsCarrySealBrown). Evidence: the first Croatian
 * Medimurje studbook (section 1.3, chart 1, n=128) plots mostly Bay shades, fewer Black, fewer Chestnut shades and five
 * Grey, so Bay is too rare and Black and Chestnut too common in the game (about 44.5% Bay/Seal Brown, 29.6% Black, 20.9%
 * Chestnut, 5% Grey). Per Q-DESK-682 B the move follows the research direction only, one 5-point step per family, and never
 * targets a quoted number. Chestnut (20.9%) stays: taking a second step out of Chestnut into Bay would move Bay 10 points.
 * Grey stays uncommon at 5%. No other locus, marking rate, modifier or shade changes. The Bay shade map 0.25/0.4/0.35 is
 * an old contract that rolls on 11 slots (3:4:4, so Golden Bay 3/11, Standard and Mahogany Bay 4/11 each); it is unchanged.
 *
 * Every expected share below is hard-coded. Family shares are the allele weights times 0.95 (non-Grey); the six Grey
 * names are the exact weighted enumeration of the Grey founder genotypes through the real namer (deterministic over 30
 * streams). Chestnut rolls 3:4:3, Black 1:1, Seal Brown 1:7 each. The sampled streams use fixed arbitrary seeds. A
 * tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a coat name and 0.3 for a family.
 * The meta-test reads the same constants as the asserts.
 *
 * Coverage table:
 *   check                                  target                          stream (rolls)             cap    sd multiple
 *   every coat name                        0.1731-15.17568%                whole breed (1,050,000)    0.15   >= 4.0
 *   Chestnut/Bay/Seal Brown/Black/Grey     20.9/41.73312/7.46928/24.8976/5%  whole breed              0.30   >= 4.0
 *   six Seal Brown shades                16.6667% each                   forced family (1,000,000)    0.15   >= 4.0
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Medimurje.txt');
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
// A new horse's Grey rolls Rose 3, Dapple 2 and the other four 1 in nine (Grey is 5 percent).
const GREY = {
  white: 5 / 9,
  dapple: 10 / 9,
  rose: 15 / 9,
  lightDapple: 5 / 9,
  steel: 5 / 9,
  fleabitten: 5 / 9,
};
const shadeTargets = [
  { names: ['Standard Bay'], percent: 12.2433 },
  { names: ['Golden Bay'], percent: 7.6521 },
  { names: ['Mahogany Bay'], percent: 10.7129 },
  { names: ['Blood Bay'], percent: 4.9635 },
  { names: ['Copper Bay'], percent: 3.7226 },
  { names: ['Honey Bay'], percent: 2.0681 },
  { names: ['Wild Bay'], percent: 0.3705 },
  { names: ['Fading Black'], percent: 12.4488 },
  { names: ['Nonfading Black'], percent: 12.4488 },
  { names: ['Red Chestnut'], percent: 6.688 },
  { names: ['Light Chestnut'], percent: 2.299 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.389 },
  { names: ['Standard Chestnut'], percent: 6.061 },
  { names: ['Golden Chestnut'], percent: 1.463 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2449 })),
  { names: ['White Grey'], percent: GREY.white },
  { names: ['Dapple Grey'], percent: GREY.dapple },
  { names: ['Rose Grey'], percent: GREY.rose },
  { names: ['Steel Grey'], percent: GREY.steel },
  { names: ['Light Dapple Grey'], percent: GREY.lightDapple },
  { names: ['Fleabitten Grey'], percent: GREY.fleabitten },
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
    percent: 20.9,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 41.73312,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.46928 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 24.8976 },
  { label: 'Grey', names: greyNames, percent: 5 },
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
const knownNames = new Set(shadeTargets.flatMap(target => target.names));

describe('Medimurje coat colors (Equoria-n6i59)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let greyGenotypes = 0;
  let greyPhenotypes = 0;
  let sealMismatches = 0;
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealColorNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Medimurje.txt'));
    const wholeRng = seededRng(20261831);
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
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      if (phenotype.isGrey) {
        greyPhenotypes++;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const sealRng = seededRng(20261832);
    for (let i = 0; i < sealRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      const name = sealNameOfShade[shade];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20261833);
    const twinRng = seededRng(20261833);
    const genotypeRng = seededRng(20261834);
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

  it('reads the Medimurje seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Medimurje');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('keeps Grey at one copy and 5% of starters, with no G/G founder', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    near((greyGenotypes / wholeRolls) * 100, 5, wholeRolls, greyCap);
    near((greyPhenotypes / wholeRolls) * 100, 5, wholeRolls, greyCap);
  });

  it('moves Black to Bay by one 5-point step in the Agouti weights and nothing else in them', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.336,
      'A/a': 0.3675,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.0928,
      'A+/A': 0.0013,
      'A+/a': 0.0037,
    });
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
      ['Grey genotype', deviationsInTolerance(5, wholeRolls, greyCap)],
      ['Grey phenotype', deviationsInTolerance(5, wholeRolls, greyCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('leaves Roan, other color loci, markings, modifiers and shade maps unchanged', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.22, 'E/e': 0.45, 'E/E': 0.33 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.16, blaze: 0.1, snip: 0.1 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.1, pangare: 0.08, rabicano: 0.05 });
    expect(profile.shadeBias.Bay).toEqual({
      light: 0.185,
      standard: 0.296,
      dark: 0.259,
      blood: 0.12,
      copper: 0.09,
      honey: 0.05,
    });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
  });
});
// throwaway: run by name for Equoria-lvdh1
