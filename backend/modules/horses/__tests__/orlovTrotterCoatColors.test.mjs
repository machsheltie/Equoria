/**
 * Orlov Trotter founder colors (Equoria-eiarx, Q-DESK-680/681). Targets are game estimates, never shown to players.
 *
 * Old contract: Cream could not occur (Cr_Cream n/n 1.0). Gritsenko and Sorokin typed six selected, related
 * Boltik-line Orlov Trotters and found Cream in five of them, and Zadorova and Khabarova's pedigree study corroborates
 * rare cream-colored stock in the breed. That establishes Cream in the home-country studbook but not a population
 * rate, so Q-DESK-681 gives starters one rare one-copy Cream roll, about 1 in 200: n/n 0.995 and n/Cr 0.005. Double
 * Cream is not a founder roll (no double-cream horse is named in the sources); two n/Cr parents can still produce a
 * viable Cr/Cr foal because both genes are in the breed. Grey (0.5/0.42/0.08), Roan, Pinto, Silver, markings,
 * modifiers and shade maps do not move. Before this bead the breed had no coat test; this file is its first.
 *
 * Every expected share below is hard-coded: the exact weighted enumeration of all 108 founder genotypes (3 Extension x
 * 6 Agouti x 2 Cream x 3 Dun x 3 Grey) through the real namer and shade picker, taken by script. Grey names come from
 * the genotype hash, so they are exact too. The sampled streams use fixed arbitrary seeds. A tolerance is 4.0 sampling
 * deviations of its own share, capped at 0.15 points for a coat name, 0.3 for a family and 0.05 for the Cream gene.
 * The meta-test reads the same constants as the asserts.
 *
 * Coverage table (every family with a shadeBias entry, founder share before Grey; rolls and sd multiples measured):
 *   family       founder share   stream                         rolls      cap
 *   Chestnut     4.975%          whole breed (names)            1,250,000  0.15
 *   Bay          44.616%         whole breed (names)            1,250,000  0.15
 *   Seal Brown   7.3730%         whole breed + forced family    1,250,000 / 1,000,000  0.15
 *   Black        42.5362%        whole breed (names)            1,250,000  0.15
 *   Cream names  0.5% of founders whole breed                   1,250,000  tolerance tight enough that halving fails
 * Seal Brown's six shades also roll in a forced family stream (1,000,000 rolls, 16.6667% each, cap 0.15).
 * Seed robustness (scratch, 1,250,000 rolls each): five other seeds and the committed seed all land within 0.67 of
 * their tolerance at worst (worst name deviation 66% of its tolerance; Cream gene 24%).
 * Real-namer lockstep: 20,000 forced Seal Brown horses, zero shade/name mismatches. Every Seal Brown modifier name
 * the namer can produce has its own check (rolled Seal Buckskin, or absent with its own zero check) and an exhaustive
 * namer-set lock. Runtime target: about 90 seconds.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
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
import { namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Orlov Trotter.txt');
const wholeRolls = 1250000;
const sealRolls = 1000000;
const lockstepRolls = 20000;
const inheritanceRolls = 60000;
const sigmas = 4.0;
const shadeCap = 0.15;
const familyCap = 0.3;
const creamCap = 0.05;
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
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
];
const creamNames = [...buckskinNames, ...palominoNames, 'Smoky Black', 'Seal Buckskin'];
const shadeTargets = [
  { names: ['White Grey'], percent: 5.5556 },
  { names: ['Rose Grey'], percent: 16.6667 },
  { names: ['Nonfading Black'], percent: 10.6341 },
  { names: ['Fading Black'], percent: 10.6341 },
  { names: ['Standard Bay'], percent: 10.8359 },
  { names: ['Dapple Grey'], percent: 11.1111 },
  { names: ['Golden Bay'], percent: 1.9903 },
  { names: ['Mahogany Bay'], percent: 3.5383 },
  { names: ['Blood Bay'], percent: 2.6537 },
  { names: ['Copper Bay'], percent: 1.9903 },
  { names: ['Honey Bay'], percent: 1.1057 },
  { names: ['Wild Bay'], percent: 0.1938 },
  { names: ['Steel Grey'], percent: 5.5556 },
  { names: ['Fleabitten Grey'], percent: 5.5556 },
  { names: ['Light Dapple Grey'], percent: 5.5556 },
  { names: ['Red Chestnut'], percent: 0.796 },
  { names: ['Light Chestnut'], percent: 0.2736 },
  { names: ['Dark Chestnut'], percent: 0.2612 },
  { names: ['Liver Chestnut'], percent: 0.2612 },
  { names: ['Standard Chestnut'], percent: 0.7214 },
  { names: ['Golden Chestnut'], percent: 0.1741 },
  { names: ['Standard Seal Brown'], percent: 0.6144 },
  { names: ['Light Seal Brown'], percent: 0.6144 },
  { names: ['Black Seal Brown'], percent: 0.6144 },
  { names: ['Chocolate Seal Brown'], percent: 0.6144 },
  { names: ['Dark Seal Brown'], percent: 0.6144 },
  { names: ['Mahogany Seal Brown'], percent: 0.6144 },
  { names: ['Classic Buckskin'], percent: 0.04 },
  { names: ['Smoky Black'], percent: 0.0855 },
  { names: ['Golden Buckskin'], percent: 0.0249 },
  { names: ['Buttermilk Buckskin'], percent: 0.0151 },
  // The rarest names are checked together: one alone would need far more rolls.
  { names: ['Copper Buckskin', 'Wild Buckskin'], percent: 0.0097 },
  { names: ['Seal Buckskin'], percent: 0.0148 },
  { names: palominoNames, percent: 0.01 },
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
    percent: 2.4875,
  },
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 22.308,
  },
  { label: 'Seal Brown', names: sealNames, percent: 3.6865 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 21.2682 },
  { label: 'Grey', names: greyNames, percent: 50 },
  { label: 'Cream', names: creamNames, percent: 0.2 },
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
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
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
const absentCreamNames = ['Palomino Dunskin', 'Buckskin Roan'];
// Two Creams: too rare to ask the stream for each name, so they may appear there and are proven from the genes.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const knownNames = new Set([...shadeTargets.flatMap(target => target.names), ...twoCreamNames]);

describe('Orlov Trotter coat colors (Equoria-eiarx)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let creamGenotypes = 0;
  let doubleCreamFounders = 0;
  let doubleCreamFoals = 0;
  let sealMismatches = 0;
  const shadeCounts = new Map();
  const sealCounts = new Map();
  const sealColorNames = new Set();
  const wrongCreamNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Orlov Trotter.txt'));
    const wholeRng = seededRng(20261931);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, wholeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        creamGenotypes++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        doubleCreamFounders++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const sealRng = seededRng(20261932);
    for (let i = 0; i < sealRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      const name = sealNameOfShade[shade];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(20261933);
    const twinRng = seededRng(20261933);
    const genotypeRng = seededRng(20261934);
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, genotypeRng),
        E_Extension: 'E/e',
        A_Agouti: 'At/a',
        Cr_Cream: 'n/n',
        G_Gray: 'g/g',
      };
      const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
      const expectedShade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      sealColorNames.add(phenotype.colorName);
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[expectedShade]) {
        sealMismatches++;
      }
    }

    const parentRng = seededRng(20261935);
    const inheritanceRng = seededRng(20261936);
    const parent = { ...generateGenotype(profile, parentRng), Cr_Cream: 'n/Cr' };
    for (let i = 0; i < inheritanceRolls; i++) {
      if (inheritColorGenotype(parent, parent, profile, inheritanceRng).Cr_Cream === 'Cr/Cr') {
        doubleCreamFoals++;
      }
    }
  }, 240000);

  const shareOf = (counts, rolls, names) =>
    (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Orlov Trotter seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Orlov Trotter');
    expect(offList).toBe(0);
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
  });

  it('rolls Cream in about 1 in 200 founders, with two copies in 1 in 1,000', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    near((creamGenotypes / wholeRolls) * 100, 0.5, wholeRolls, creamCap);
    near((doubleCreamFounders / wholeRolls) * 100, 0.1, wholeRolls, creamCap);
  });

  it('keeps Cr/Cr viable for foals of two n/Cr parents where Cr/Cr is a rare founder roll', () => {
    near((doubleCreamFoals / inheritanceRolls) * 100, 25, inheritanceRolls, inheritanceCap);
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

  it('rolls the four one-copy Cream names, each its own tight share, and no name the breed cannot have', () => {
    for (const name of creamNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
    for (const name of absentCreamNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, false]);
    }
    near(shareOf(shadeCounts, wholeRolls, creamNames), 0.2, wholeRolls, creamCap);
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
    const wrongSealNames = new Set();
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
        const name = dilutedColorName(genotype, roanShows);
        noteWrongCreamName(wrongSealNames, genotype, name);
        named.add(name);
      }
    }
    expect([...wrongSealNames]).toEqual([]);
    const checked = new Set(['Seal Brown', 'Seal Buckskin', 'Seal Perlino', ...absentSealModifierNames]);
    expect(absentSealModifierNames).toHaveLength(31);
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
      ['Cream genotype', deviationsInTolerance(0.5, wholeRolls, creamCap)],
      ['two Creams', deviationsInTolerance(0.1, wholeRolls, creamCap)],
      ['Cream names', deviationsInTolerance(0.2, wholeRolls, creamCap)],
      ...sealNames.map(name => [name, deviationsInTolerance(16.6667, sealRolls, shadeCap)]),
      ['Cr/Cr foals', deviationsInTolerance(25, inheritanceRolls, inheritanceCap)],
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it('leaves Grey, Roan, other color loci, markings, modifiers and shade maps unchanged', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.5, 'G/g': 0.42, 'G/G': 0.08 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.3, 'E/E': 0.65 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.45,
      'A/a': 0.2772,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.07,
      'A+/A': 0.0013,
      'A+/a': 0.0028,
    });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0.06, pangare: 0.05, rabicano: 0.04 });
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        'Bay',
        'Black',
        'Buckskin',
        'Chestnut',
        'Cremello',
        'Palomino',
        'Perlino',
        'Seal Brown',
        'Seal Buckskin',
        'Seal Perlino',
        'Smoky Cream',
        'Wild Buckskin',
        'Wild Perlino',
      ].sort(),
    );
  });
});
// throwaway: run by name for Equoria-lvdh1
