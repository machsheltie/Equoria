/**
 * Swedish Ardennes very rare Silver (Equoria-b45iw, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract: Z_Silver was n/n only (weight 1.0), so no Swedish Ardennes founder carried Silver. The breed's origin programme
 * (Ardennerforeningen, Avelsprogram section 10.1) recognizes Silver Bay and Silver Black, and Brunberg et al. 2006 (PMC1617113,
 * Table 1) found one PMEL-positive horse among four Ardenne-labelled horses: known from a few horses and a programme list, not a
 * census, so Q-DESK-681 A gives one-copy Silver (Z/n) one very rare founder roll of about 1 in 200: n/n 0.995, Z/n 0.005. No
 * two-copy founder is seeded. Every other weight (E 0.25/0.42/0.33, Grey G/g 0.05, Roan Rn/rn 0.12), the shade tables and the white
 * markings are unchanged (nothing shows a family needs a move, so Q-DESK-682 B's five-point step is not used: the 0.5 point Silver
 * takes from Bay, Black and the roans is far inside one step for every colour).
 *
 * Every expected value is a hard-coded constant. Sampled streams use fixed arbitrary seeds picked before any run. A tolerance is the
 * smaller of its cap and 4.2 sampling deviations of its own share; a meta-test proves every tolerance is at least 4 deviations.
 *
 * MEASURED coverage table (founder shares measured on a 1,000,000 founder stream, seed 20262221, percent of the whole breed; every
 * family with a shadeBias entry in the seed is listed; Silver names are 0.35% of founders, taken from the Bay, Black, Seal Brown and
 * roan coats they replace; the worst deviation is the largest |measured - expected| over five other seeds 11001, 22002, 33003, 44004, 55005 (silver and grey streams seed+1, shade streams seed+2), in points and in sd):
 *   family (shadeBias entry)   founder share  stream                         rolls      tolerance  sd multiple  worst deviation, five other seeds
 *   Chestnut (3 shades)        20.90%         forced family selectShade      1,800,000  0.15       >= 4.0       0.0932 points (2.7 sd)
 *   Bay (3 shades)             40.40%         forced family selectShade      1,800,000  0.15       >= 4.0       0.0985 points (2.7 sd)
 *   Seal Brown (7 shades)      6.39%          forced family selectShade        1,000,000  0.15       >= 4.0       0.1206 points (3.3 sd)
 *   Black (2 shades)           15.56%         forced family selectShade      1,800,000  0.15       >= 4.0       0.0506 points (1.4 sd)
 *   Red Roan (3 shades)        2.86%          forced family selectShade      1,800,000  0.15       >= 4.0       0.0968 points (2.6 sd)
 *   Blue Roan (3 shades)       2.13%          forced family selectShade      1,800,000  0.15       >= 4.0       0.0461 points (1.5 sd)
 *   Z/n Silver founders        0.5%           whole breed genotypes          1,000,000  0.05       7.1          0.0173 points (2.5 sd)
 *   Grey family (phenotype)    5%             whole breed phenotypes           500,000  0.30       >= 4.0       0.0388 points (1.3 sd)
 * Red Roan shares are 5/11, 4/11, 2/11 (engine slot rounding of 0.45/0.35/0.20, unchanged by this bead). Roan on Bay (Bay Roan 5.50%) and Seal Brown Roan (0.89%) have no shadeBias entry, so they have no shade rolls; both are named
 * checks below, as is every Silver coat the profile can produce. Halving or doubling the Silver weight moves its share by 0.25
 * points, five times the tolerance, so it fails; on the old seed (no Silver) the Silver founder check, the stored-weight check and
 * every Silver profile check fail.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin, and only some shades of each color. New contract: six even plain seal browns,
 * because Sealskin needs cream, and every shade of each color rolls.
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
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Swedish Ardennes.txt');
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
  // The engine scales a weight map of multiples of 0.05 to 10 slots and rounds: 0.45, 0.35, 0.20 become 5, 4, 2 of 11 slots.
  'Red Roan': [
    ['light', 45.4545],
    ['standard', 36.3636],
    ['dark', 18.1818],
  ],
  'Blue Roan': [
    ['light', 40],
    ['standard', 40],
    ['dark', 20],
  ],
};
const sealShareOfShade = 1 / 6;

// Forced-locus founders: every black-based Silver coat and every seal brown or roan coat the profile can produce.
const forcedBase = {
  E_Extension: 'E/e',
  A_Agouti: 'a/a',
  G_Gray: 'g/g',
  Z_Silver: 'n/n',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Rn_Roan: 'rn/rn',
  Prl_Pearl: 'n/n',
};
const forcedNames = [
  ['Silver Black', { E_Extension: 'E/E', Z_Silver: 'Z/n' }],
  ['Silver Bay', { A_Agouti: 'A/a', Z_Silver: 'Z/n' }],
  ['Silver Seal', { A_Agouti: 'At/At', Z_Silver: 'Z/n' }],
  ['Silver Seal', { A_Agouti: 'At/a', Z_Silver: 'Z/n' }],
  ['Silver Bay Roan', { A_Agouti: 'A/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }],
  ['Silver Blue Roan', { Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }],
  ['Silver Seal', { A_Agouti: 'At/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }],
  ['Seal Brown Roan', { A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' }],
  ['Bay Roan', { A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' }],
  ['Blue Roan', { Rn_Roan: 'Rn/rn' }],
  ['Red Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn', Z_Silver: 'Z/n' }],
];

describe('Swedish Ardennes coat colors (Equoria-b45iw)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let silverFounders = 0;
  let twoCopySilverFounders = 0;
  let greyPhenotypes = 0;
  const familyCounts = {};

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Swedish Ardennes.txt'));
    const rng = seededRng(20262221);
    for (let i = 0; i < genotypeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Z_Silver === 'Z/n') {
        silverFounders++;
      } else if (genotype.Z_Silver !== 'n/n') {
        twoCopySilverFounders++;
      }
    }
    const phenotypeRng = seededRng(20262222);
    for (let i = 0; i < phenotypeRolls; i++) {
      const genotype = generateGenotype(profile, phenotypeRng);
      if (calculateBreedPhenotype(genotype, profile, phenotypeRng).isGrey) {
        greyPhenotypes++;
      }
    }
    const familyRng = seededRng(20262223);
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

  it('reads the Swedish Ardennes seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Swedish Ardennes');
    expect(offList).toBe(0);
  });

  it('stores one-copy Silver at 0.995 / 0.005 and nothing else changed', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.42, 'E/E': 0.33 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.1901,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.0019,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.88, 'Rn/rn': 0.12 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.1, pangare: 0.06, rabicano: 0.06 });
  });

  it('rolls one-copy Silver at about 1 in 200 founders (0.5%)', () => {
    near((silverFounders / genotypeRolls) * 100, 0.5, genotypeRolls, rareCap);
  });

  it('seeds no two-copy Silver founder', () => {
    expect(twoCopySilverFounders).toBe(0);
  });

  it('keeps the Grey family at 5% of founders', () => {
    near((greyPhenotypes / phenotypeRolls) * 100, 5, phenotypeRolls, familyCap);
  });

  it('names every Silver, seal brown and roan coat the profile can produce', () => {
    const rng = seededRng(20262224);
    for (const [name, loci] of forcedNames) {
      const seen = new Set();
      for (let i = 0; i < forcedRolls; i++) {
        const genotype = { ...generateGenotype(profile, rng), ...forcedBase, ...loci };
        seen.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
      expect([name, [...seen]]).toEqual([name, [name]]);
    }
  });

  it('shows Silver only on black-based coats: a Silver chestnut stays a Chestnut', () => {
    const rng = seededRng(20262225);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, E_Extension: 'e/e', Z_Silver: 'Z/n' };
      expect(calculateBreedPhenotype(genotype, profile, rng).colorName).toMatch(/Chestnut$/);
    }
  });

  it('hides Silver under Grey: a Grey Silver horse is named by its Grey coat', () => {
    const rng = seededRng(20262226);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, G_Gray: 'G/g', Z_Silver: 'Z/n' };
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      expect(phenotype.isGrey).toBe(true);
      expect(phenotype.colorName).toMatch(/Grey$/);
    }
  });

  it.each(Object.keys(families))('keeps every %s shade within 0.15 points of its seed share', family => {
    const { counts, rolls, expected } = familyCounts[family];
    expect([...counts.keys()].sort()).toEqual(expected.map(([shade]) => shade).sort());
    for (const [shade, percent] of expected) {
      const target = family === 'Seal Brown' ? sealShareOfShade * 100 : percent;
      near(((counts.get(shade) ?? 0) / rolls) * 100, target, rolls, shadeCap);
    }
  });

  it('keeps two-copy Silver viable for foals of two Silver carriers', () => {
    const rng = seededRng(20262227);
    const parent = { ...generateGenotype(profile, seededRng(20262228)), Z_Silver: 'Z/n' };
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
      ['Silver founder', deviationsInTolerance(0.5, genotypeRolls, rareCap)],
      ['Grey family', deviationsInTolerance(5, phenotypeRolls, familyCap)],
      ['Seal Brown shade', deviationsInTolerance(100 / 6, sealRolls, shadeCap)],
      ...Object.entries(families)
        .filter(([family]) => family !== 'Seal Brown')
        .flatMap(([family, shades]) =>
          shades.map(([shade, percent]) => [
            `${family} ${shade}`,
            deviationsInTolerance(percent, familyRolls, shadeCap),
          ]),
        ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });
});
