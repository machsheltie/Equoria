/**
 * Lusitano very rare Silver (Equoria-ah1vv, Q-DESK-681 A). Targets are game estimates, never shown.
 *
 * Old contract: Z_Silver was n/n only (weight 1.0), so no Lusitano founder carried Silver. Avila et al. 2022 (PMC9498372,
 * Table 2) report molecular PMEL Silver in genotyped purebred Lusitanos, a submitted sample and not a breed census, so
 * Q-DESK-681 A gives one-copy Silver (Z/n) one very rare founder roll of about 1 in 200: n/n 0.995, Z/n 0.005. No
 * two-copy founder is seeded. Double Cream stays out (a named Cr/Cr horse with a genotype record is unconfirmed).
 * W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test). Old contract: w/w only.
 * New contract: W20/w on 1 in 200 founders (w/w 0.995); it only adds white to the markings. Every other weight, the 55% Grey family (g/g 0.45, G/g 0.40, G/G 0.15) and the white markings
 * are unchanged.
 *
 * Every expected value is a hard-coded constant. Sampled streams use fixed arbitrary seeds. A tolerance is the smaller of
 * its cap and 4.2 sampling deviations of its own share; a meta-test proves every tolerance is at least 4 deviations.
 *
 * Coverage table (founder shares measured on a 1,000,000 founder stream, seed 20262001; Silver names are 0.15% of founders,
 * taken from the black-based Bay, Black and Seal Brown coats they replace):
 *   family (shadeBias entry)   founder share  stream                          rolls    tolerance  sd multiple
 *   Chestnut                   11.60%         forced family selectShade      1,800,000  0.15       >= 4.0
 *   Bay                        18.03%         forced family selectShade      1,800,000  0.15       >= 4.0
 *   Seal Brown (7 shades)      2.82%          forced family selectShade       1,000,000  0.15       >= 4.0
 *   Black                      8.91%          forced family selectShade      1,800,000  0.15       >= 4.0
 *   Smoky Black (1 shade)      0.35%          forced family selectShade      1,800,000  every roll is 'standard' (exact)
 *   Grulla (5 shades)          0.37%          forced family selectShade      1,800,000  0.15       >= 4.0
 *   Red Dun, Bay Dun           0.50%, 0.74%   forced family selectShade      1,800,000  0.15       >= 4.0
 *   Palomino, Buckskin         0.45%, 0.70%   forced family selectShade      1,800,000  0.15       >= 4.0
 *   Smoky Black/Buckskin/Palomino Pearl  0.011-0.022%   forced family selectShade 1,800,000  0.15   >= 4.0
 *   Bay, Chestnut, Black Pearl  0.018, 0.012, 0.009% (two prl)   forced family selectShade 1,800,000  0.15   >= 4.0
 *   two Creams, two Pearls, two W20  0.1% each   whole breed genotypes   1,000,000  0.013  4.2
 *   Z/n Silver founders        0.5%           whole breed genotypes           1,000,000 0.05      7.1
 *   Grey family (phenotype)    55%            whole breed phenotypes          500,000   0.30      >= 4.0
 * Halving or doubling the Silver weight moves its share by 0.25 points, five times the tolerance, so it fails.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin, and only some shades of each color. New contract: six even plain seal browns,
 * because Sealskin needs cream, and every shade of each color rolls.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams, two Pearls and two copies of W20 (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it
 * authorizes changing this test). Old contract: one copy only in a new horse; double Cream stayed out and the plain Pearl
 * coats came only in foals. New contract: 0.1 percent of new horses have two Creams, 0.1 percent two Pearls and 0.1 percent
 * two copies of W20, taken from the horses with one copy, so as many as before carry each gene. That adds 15 names with two
 * Creams and 11 with two Pearls. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesWithPearls } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lusitano.txt');
const genotypeRolls = 1000000;
const phenotypeRolls = 500000;
const familyRolls = 1800000;
const sealRolls = 1000000;
const inheritanceRolls = 60000;
const forcedRolls = 300;
const sigmas = 4.2;
const rareCap = 0.05;
const familyCap = 0.3;
const shadeCap = 0.15;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Every family with a shadeBias entry in the seed and the hard-coded shade shares (percent of the family).
const third = [
  ['light', 30],
  ['standard', 40],
  ['dark', 30],
];
const families = {
  // Equoria-j6cg4: every shade of each color; Dark and Liver Chestnut share the one dark shade.
  Chestnut: [
    ['standard', 29],
    ['medium', 32],
    ['light', 11],
    ['golden', 7],
    ['dark', 21],
  ],
  Bay: [
    ['standard', 49],
    ['light', 9],
    ['blood', 12],
    ['copper', 9],
    ['dark', 16],
    ['honey', 5],
  ],
  'Seal Brown': ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(s => [s, 16.6667]),
  Black: [
    ['standard', 50],
    ['faded', 50],
  ],
  Palomino: [
    ['standard', 35],
    ['golden', 25],
    ['light', 15],
    ['dark', 12],
    ['chocolate', 8],
    ['isabella', 5],
  ],
  Buckskin: [
    ['standard', 45],
    ['golden', 28],
    ['cream', 17],
    ['copper', 10],
  ],
  'Smoky Black': [['standard', 100]],
  Grulla: ['light', 'standard', 'mouse', 'slate', 'dark'].map(s => [s, 20]),
  'Red Dun': [
    ['light', 40],
    ['standard', 30],
    ['dark', 30],
  ],
  'Bay Dun': third,
  'Bay Pearl': third,
  'Chestnut Pearl': third,
  'Black Pearl': third,
  'Palomino Pearl': third,
  'Buckskin Pearl': third,
  'Smoky Black Pearl': third,
};
const sealShareOfShade = 1 / 6;

// Forced-locus founders: every black-based Silver coat and every modifier on the seal brown base the profile can produce.
const forcedBase = {
  E_Extension: 'E/e',
  A_Agouti: 'a/a',
  G_Gray: 'g/g',
  Z_Silver: 'n/n',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Prl_Pearl: 'n/n',
};
const twoCopies = { Cr_Cream: 'Cr/Cr', Prl_Pearl: 'prl/prl', W_DominantWhite: 'W20/W20' };
const twoCopyPercent = 0.1;
const forcedNames = [
  ['Silver Black', { E_Extension: 'E/E', Z_Silver: 'Z/n' }],
  ['Silver Bay', { A_Agouti: 'A/a', Z_Silver: 'Z/n' }],
  ['Silver Seal', { A_Agouti: 'At/a', Z_Silver: 'Z/n' }],
  ['Silver Seal', { A_Agouti: 'At/At', Z_Silver: 'Z/n' }],
  ['Seal Buckskin', { A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }],
  ['Seal Dun', { A_Agouti: 'At/a', D_Dun: 'D/nd1' }],
  ['Seal Brown Dunskin', { A_Agouti: 'At/a', D_Dun: 'D/nd1', Cr_Cream: 'n/Cr' }],
  ['Seal Brown Pearl Cream', { A_Agouti: 'At/a', Cr_Cream: 'n/Cr', Prl_Pearl: 'n/prl' }],
  ['Silver Seal Brown Dun', { A_Agouti: 'At/a', D_Dun: 'D/nd1', Z_Silver: 'Z/n' }],
];

describe('Lusitano coat colors (Equoria-ah1vv)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let silverFounders = 0;
  let twoCopySilverFounders = 0;
  let greyPhenotypes = 0;
  const twoCopyFounders = { Cr_Cream: 0, Prl_Pearl: 0, W_DominantWhite: 0 };
  const familyCounts = {};

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lusitano.txt'));
    const rng = seededRng(20262011);
    for (let i = 0; i < genotypeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const [locus, pair] of Object.entries(twoCopies)) {
        twoCopyFounders[locus] += genotype[locus] === pair ? 1 : 0;
      }
      if (genotype.Z_Silver === 'Z/n') {
        silverFounders++;
      } else if (genotype.Z_Silver !== 'n/n') {
        twoCopySilverFounders++;
      }
    }
    const phenotypeRng = seededRng(20262012);
    for (let i = 0; i < phenotypeRolls; i++) {
      const genotype = generateGenotype(profile, phenotypeRng);
      if (calculateBreedPhenotype(genotype, profile, phenotypeRng).isGrey) {
        greyPhenotypes++;
      }
    }
    const familyRng = seededRng(20262013);
    for (const [family, shades] of Object.entries(families)) {
      const rolls = family === 'Seal Brown' ? sealRolls : familyRolls;
      const counts = new Map();
      for (let i = 0; i < rolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        counts.set(shade, (counts.get(shade) ?? 0) + 1);
      }
      familyCounts[family] = { counts, rolls, expected: shades };
    }
  }, 240000);

  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Lusitano seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Lusitano');
    expect(offList).toBe(0);
  });

  it('stores one-copy Silver at 0.995 / 0.005, and every other gene at its ruled weights', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.45, 'G/g': 0.4, 'G/G': 0.15 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.42, 'E/E': 0.3 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.97, 'n/prl': 0.029, 'prl/prl': 0.001 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n', 'n/prl', 'prl/prl']);
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.14, blaze: 0.1, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.08, pangare: 0.05, rabicano: 0.04 });
  });

  it('rolls one-copy Silver at about 1 in 200 founders (0.5%)', () => {
    near((silverFounders / genotypeRolls) * 100, 0.5, genotypeRolls, rareCap);
  });

  it('seeds no two-copy Silver founder', () => {
    expect(twoCopySilverFounders).toBe(0);
  });

  it.each(Object.keys(twoCopies))('rolls two copies at %s on 1 founder in 1,000', locus => {
    near((twoCopyFounders[locus] / genotypeRolls) * 100, twoCopyPercent, genotypeRolls, rareCap);
  });

  it('sells exactly the colors two Creams and two Pearls give', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Cremello Pearl',
      'Perlino',
      'Perlino Dun',
      'Perlino Pearl',
      'Seal Perlino',
      'Seal Perlino Pearl',
      'Silver Perlino',
      'Silver Smoky Cream',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Smoky Cream Pearl',
      'Wild Perlino',
      'Wild Perlino Pearl',
    ]);
    expect(namesWithPearls(profile, 'prl/prl')).toEqual([
      'Bay Pearl',
      'Bay Pearl Dun',
      'Black Pearl',
      'Black Pearl Dun',
      'Chestnut Pearl',
      'Chestnut Pearl Dun',
      'Seal Pearl',
      'Seal Pearl Dun',
      'Silver Bay Pearl',
      'Silver Black Pearl',
      'Wild Bay Pearl',
    ]);
  });

  it('keeps the Grey family at 55% of founders', () => {
    near((greyPhenotypes / phenotypeRolls) * 100, 55, phenotypeRolls, familyCap);
  });

  it('names every Silver and seal brown modifier coat the profile can produce', () => {
    const rng = seededRng(20262014);
    for (const [name, loci, names = [name]] of forcedNames) {
      const seen = new Set();
      for (let i = 0; i < forcedRolls; i++) {
        const genotype = { ...generateGenotype(profile, rng), ...forcedBase, ...loci };
        seen.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
      expect([name, [...seen].sort()]).toEqual([name, names]);
    }
  });

  it('shows Silver only on black-based coats: a Silver chestnut stays a Chestnut', () => {
    const rng = seededRng(20262015);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, E_Extension: 'e/e', Z_Silver: 'Z/n' };
      expect(calculateBreedPhenotype(genotype, profile, rng).colorName).toMatch(/Chestnut$/);
    }
  });

  it.each(Object.keys(families))('keeps every %s shade within 0.15 points of its seed share', family => {
    const { counts, rolls, expected } = familyCounts[family];
    expect([...counts.keys()].sort()).toEqual(expected.map(([shade]) => shade).sort());
    for (const [shade, percent] of expected) {
      if (percent === 100) {
        expect(counts.get(shade)).toBe(rolls);
        continue;
      }
      const target = family === 'Seal Brown' ? sealShareOfShade * 100 : percent;
      near(((counts.get(shade) ?? 0) / rolls) * 100, target, rolls, shadeCap);
    }
  });

  it('keeps two-copy Silver viable for foals of two Silver carriers', () => {
    const rng = seededRng(20262016);
    const parent = { ...generateGenotype(profile, seededRng(20262017)), Z_Silver: 'Z/n' };
    let doubles = 0;
    for (let i = 0; i < inheritanceRolls; i++) {
      if (inheritColorGenotype(parent, parent, profile, rng).Z_Silver === 'Z/Z') {
        doubles++;
      }
    }
    expect(doubles).toBeGreaterThan(inheritanceRolls * 0.22);
    expect(doubles).toBeLessThan(inheritanceRolls * 0.28);
  });

  it('sizes every statistical assertion at four sampling deviations or more', () => {
    const multiples = [
      ['two-copy founder', deviationsInTolerance(twoCopyPercent, genotypeRolls, rareCap)],
      ['Silver founder', deviationsInTolerance(0.5, genotypeRolls, rareCap)],
      ['Grey family', deviationsInTolerance(55, phenotypeRolls, familyCap)],
      ['Seal Brown shade', deviationsInTolerance(100 / 6, sealRolls, shadeCap)],
      ...Object.entries(families)
        .filter(([family]) => family !== 'Seal Brown')
        .flatMap(([family, shades]) =>
          shades
            .filter(([, percent]) => percent < 100)
            .map(([shade, percent]) => [`${family} ${shade}`, deviationsInTolerance(percent, familyRolls, shadeCap)]),
        ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });
});
