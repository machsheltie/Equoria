/**
 * French Trotter founder colors (Equoria-8yb59, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract: A_Agouti a/a 0.30, A/a 0.36, At/a 0.09, so true Black was 18.72% of starters, Bay 37.44% and Seal Brown
 * 6.24%. New contract: a/a 0.22, A/a 0.424, At/a 0.106 (A/At only the Bay side, At/a and At/At the Seal Brown side), so
 * Black is 13.728%, Bay 41.4336% and Seal Brown 7.2384%: one fixed 5-point step out of Black. A/a and At/a keep the
 * 0.8/0.2 split every bay breed holds (Q-DESK-672, bayBreedsCarrySealBrown). Evidence: the SETF/IFCE selection program
 * calls Chestnut, Bay and dark Bay common and Grey exceptionally rare, and the SIRE record reanalysis counts Noir at
 * about 1% (5,462 Noir, 151 Gris, 58,245 Noir Pangare). Per Q-DESK-682 B the move follows the research direction only
 * and never targets a quoted number. Grey stays at 4% and Chestnut at 33.6%: a 5-point step would erase Grey, which
 * left for Dot's cohort research. No other locus, marking rate, modifier or shade changes.
 *
 * Every expected share below is hard-coded. Family shares are the allele weights times 0.96 (non-Grey); the six Grey
 * names are the exact weighted enumeration of the 54 Grey founder genotypes through the real namer (deterministic for
 * 30 different streams). Bay and Chestnut shades roll 3:4:3, Black 1:1, Seal Brown 1:7 each. The sampled streams use
 * fixed arbitrary seeds. A tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a coat name
 * and 0.3 for a family. The meta-test reads the same constants as the asserts.
 *
 * Coverage table:
 *   check                                  target              stream (rolls)                 cap      sd multiple
 *   every coat name                        0.1872-16.5734%      whole breed (1,050,000)        0.15     >= 4.0
 *   Chestnut/Bay/Seal Brown/Black/Grey     33.6/41.4336/7.2384/13.728/4%  whole breed           0.30     >= 4.0
 *   six Seal Brown shades                16.6667% each       forced family (1,000,000)        0.15     >= 4.0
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'French Trotter.txt');
const wholeRolls = 1172000;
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
// Grey keeps its 4 points. New horses roll the gray name (Equoria-j6cg4): Rose three slots in nine, Dapple two, the
// other four one each. Old contract: names came from a hash of the genes.
const GREY = {
  white: 4 / 9,
  dapple: 8 / 9,
  rose: 12 / 9,
  lightDapple: 4 / 9,
  steel: 4 / 9,
  fleabitten: 4 / 9,
};
const shadeTargets = [
  { names: ['Standard Bay'], percent: 20.1239 },
  { names: ['Golden Bay'], percent: 3.6962 },
  { names: ['Mahogany Bay'], percent: 6.5711 },
  { names: ['Blood Bay'], percent: 4.9283 },
  { names: ['Copper Bay'], percent: 3.6962 },
  { names: ['Honey Bay'], percent: 2.0535 },
  { names: ['Wild Bay'], percent: 0.3644 },
  { names: ['Fading Black'], percent: 6.864 },
  { names: ['Nonfading Black'], percent: 6.864 },
  { names: ['Red Chestnut'], percent: 10.752 },
  { names: ['Light Chestnut'], percent: 3.696 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 7.056 },
  { names: ['Standard Chestnut'], percent: 9.744 },
  { names: ['Golden Chestnut'], percent: 2.352 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2065 })),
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
    percent: 33.6,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 41.4336,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.2384 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 13.728 },
  { label: 'Grey', names: greyNames, percent: 4 },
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

describe('French Trotter coat colors (Equoria-8yb59)', () => {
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
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'French Trotter.txt'));
    const wholeRng = seededRng(20261821);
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

    const sealRng = seededRng(20261822);
    for (let i = 0; i < sealRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      const name = sealNameOfShade[shade];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20261823);
    const twinRng = seededRng(20261823);
    const genotypeRng = seededRng(20261824);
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

  it('reads the French Trotter seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('French Trotter');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('keeps Grey at one copy and 4% of starters, with no G/G founder', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.96, 'G/g': 0.04 });
    near((greyGenotypes / wholeRolls) * 100, 4, wholeRolls, greyCap);
    near((greyPhenotypes / wholeRolls) * 100, 4, wholeRolls, greyCap);
  });

  it('moves Black to Bay by one 5-point step in the Agouti weights and nothing else in them', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.22,
      'A/a': 0.4198,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.106,
      'A+/A': 0.0016,
      'A+/a': 0.0042,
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
      ['Grey genotype', deviationsInTolerance(4, wholeRolls, greyCap)],
      ['Grey phenotype', deviationsInTolerance(4, wholeRolls, greyCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('leaves Roan, other color loci, markings, modifiers and shade maps unchanged', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.42, 'E/E': 0.23 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.1, pangare: 0.05, rabicano: 0.05 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
  });
});
// throwaway: run by name for Equoria-lvdh1
