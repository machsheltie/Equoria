/**
 * Latvian horse founder colors (Equoria-4f9dv, Q-DESK-680/681/684). Targets are game estimates, never shown to players.
 *
 * Old contract: Grey could not occur (G_Gray g/g 1.0). The Latvian breed association names Grey as characteristic;
 * registered purebred examples cover both the driving type (Lando, through Grey Levo's record) and sport type (Corrneta
 * I. J.). Those occurrences establish the color in the home-country main studbook, but not a population rate or a
 * homozygous founder. Q-DESK-681 therefore gives starters one rare one-copy Grey roll, about 1 in 200: g/g 0.995 and
 * G/g 0.005. G/G is not a founder roll, but two G/g parents can produce a viable G/G foal because both genes are in the
 * breed. The cited `rudi salna` label is not evidence for classic Roan, so Rn_Roan stays rn/rn only. No other locus,
 * marking rate, modifier or shade moves.
 *
 * Every expected share below is hard-coded. The non-Grey family shares are the old base shares times 0.995; the six Grey
 * names are the exact weighted enumeration of all 108 founder genotypes through the real namer. The sampled streams use
 * fixed arbitrary seeds. A tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a coat name,
 * 0.3 for a family, and 0.05 for the rare Grey genotype/phenotype. The meta-test reads the same constants as the asserts.
 *
 * Coverage table:
 *   check                                  target              stream (rolls)                 cap      sd multiple
 *   Standard/Mahogany Bay (largest names) 15.7139% each      whole breed (1,050,000)        0.15     >= 4.0
 *   every other coat name                  0.0194-13.5818%     whole breed (1,050,000)        0.15     >= 4.0
 *   Chestnut/Bay/Seal Brown/Black/Grey     21.89/43.21/7.23/27.16/0.5% whole breed            0.30     >= 4.0
 *   G/g genotype and Grey phenotype        0.5%                whole breed                    0.05     4.2
 *   six Seal Brown shades                16.6667% each       forced family (1,000,000)        0.15     >= 4.0
 *   viable G/G foals from G/g x G/g        25%                 inheritance (60,000)           0.80     >= 4.0
 * Bay shades roll 3:4:4 (Golden:Standard:Mahogany) because the 0.25/0.4/0.35 weights are all multiples of 0.05 and the
 * shade picker rounds them to 10 slots (coatShade.mjs, Equoria-n67nc); the seed weights themselves are unchanged.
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
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Latvian horse.txt');
const wholeRolls = 1050000;
const sealRolls = 1000000;
const lockstepRolls = 20000;
const inheritanceRolls = 60000;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const greyCap = 0.05;
const inheritanceCap = 0.8;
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
  { names: ['Standard Bay'], percent: 12.6801 },
  { names: ['Mahogany Bay'], percent: 11.0951 },
  { names: ['Fading Black'], percent: 13.5818 },
  { names: ['Nonfading Black'], percent: 13.5818 },
  { names: ['Golden Bay'], percent: 7.9251 },
  { names: ['Blood Bay'], percent: 5.1406 },
  { names: ['Copper Bay'], percent: 3.8554 },
  { names: ['Honey Bay'], percent: 2.1419 },
  { names: ['Wild Bay'], percent: 0.375 },
  { names: ['Red Chestnut'], percent: 7.0048 },
  { names: ['Light Chestnut'], percent: 2.4079 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.5969 },
  { names: ['Standard Chestnut'], percent: 6.3481 },
  { names: ['Golden Chestnut'], percent: 1.5323 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2055 })),
  { names: ['White Grey'], percent: 0.0556 },
  { names: ['Dapple Grey'], percent: 0.1111 },
  { names: ['Rose Grey'], percent: 0.1667 },
  { names: ['Steel Grey'], percent: 0.0556 },
  { names: ['Light Dapple Grey'], percent: 0.0556 },
  { names: ['Fleabitten Grey'], percent: 0.0556 },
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
    percent: 21.89,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 43.2132,
  },
  { label: 'Seal Brown', names: sealNames, percent: 7.2333 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 27.1635 },
  { label: 'Grey', names: greyNames, percent: 0.5 },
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

describe('Latvian horse coat colors (Equoria-4f9dv)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let greyGenotypes = 0;
  let greyPhenotypes = 0;
  let doubleGreyFounders = 0;
  let doubleGreyFoals = 0;
  let sealMismatches = 0;
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealColorNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Latvian horse.txt'));
    const wholeRng = seededRng(20261921);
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
      if (genotype.G_Gray === 'G/G') {
        doubleGreyFounders++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      if (phenotype.isGrey) {
        greyPhenotypes++;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const sealRng = seededRng(20261922);
    for (let i = 0; i < sealRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      const name = sealNameOfShade[shade];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20261923);
    const twinRng = seededRng(20261923);
    const genotypeRng = seededRng(20261924);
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

    const parentRng = seededRng(20261925);
    const inheritanceRng = seededRng(20261926);
    const parent = { ...generateGenotype(profile, parentRng), G_Gray: 'G/g' };
    for (let i = 0; i < inheritanceRolls; i++) {
      if (inheritColorGenotype(parent, parent, profile, inheritanceRng).G_Gray === 'G/G') {
        doubleGreyFoals++;
      }
    }
  }, 180000);

  const shareOf = (counts, rolls, names) =>
    (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Latvian seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Latvian horse');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('adds only a one-copy Grey founder roll at about 1 in 200; no G/G founder dose is claimed', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
    near((greyGenotypes / wholeRolls) * 100, 0.5, wholeRolls, greyCap);
    near((greyPhenotypes / wholeRolls) * 100, 0.5, wholeRolls, greyCap);
    expect(doubleGreyFounders).toBe(0);
  });

  it('keeps G/G viable for foals of two G/g parents even though G/G is not a founder roll', () => {
    near((doubleGreyFoals / inheritanceRolls) * 100, 25, inheritanceRolls, inheritanceCap);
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
      ['Grey genotype', deviationsInTolerance(0.5, wholeRolls, greyCap)],
      ['Grey phenotype', deviationsInTolerance(0.5, wholeRolls, greyCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
      ['G/G foals', deviationsInTolerance(25, inheritanceRolls, inheritanceCap)],
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('leaves Roan, other color loci, markings, modifiers and shade maps unchanged', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.22, 'E/e': 0.45, 'E/E': 0.33 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3326,
      'A/A': 0.1457,
      'A/At': 0.0736,
      'At/At': 0.0092,
      'At/a': 0.084,
      'A+/A': 0.0015,
      'A+/a': 0.0034,
    });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.26, strip: 0.16, blaze: 0.12, snip: 0.11 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.08, pangare: 0.05, rabicano: 0.04 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown'].sort());
  });
});
// throwaway: run by name for Equoria-lvdh1
