/**
 * Haflinger rare Sabino 1 (Equoria-5cv5r, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract: SB1_Sabino1 was n/n only (weight 1.0), so no Haflinger founder carried Sabino 1. Druml et al. 2018 (PMC6001536,
 * Tables 1 and 2) found the variant in 14 of 98 tested Haflingers, all chestnut and none meeting the classic sabino description
 * (12 of 13 scored had head and leg marks only). The sampling method and registry source are not stated and no horse is named, so
 * it is a few known carriers, not a breed rate: Q-DESK-681 A gives one-copy SB1/n one very rare founder roll of about 1 in 200,
 * n/n 0.995, SB1/n 0.005. No two-copy founder is seeded. Every other weight, the shade tables and every white marking are
 * unchanged (Q-DESK-783 A needs counted smaller-marking evidence and none was found). Chestnut stays the only coat family
 * (E_Extension is e/e only), so Sabino 1 adds no new coat name: it sets the engine's sabino flag and the founder's colour name
 * stays its Chestnut shade name.
 *
 * Every expected value is a hard-coded constant. Sampled streams use fixed arbitrary seeds picked before any run. A tolerance is
 * the smaller of its cap and 4.2 sampling deviations of its own share; a meta-test proves every tolerance is at least 4 deviations.
 *
 * MEASURED coverage table (founder shares measured on a 1,000,000 founder stream, seed 20262501; every family with a shadeBias
 * entry in the seed is listed; the worst deviation is the largest |measured - expected| over five other seeds 11001, 22002, 33003,
 * 44004, 55005 (sabino stream seed+1, shade stream seed+2), in points and in sd):
 *   family (shadeBias entry)   founder share  stream                       rolls      tolerance  sd multiple  worst deviation, five other seeds
 *   Chestnut (3 shades)        100%           forced family selectShade    1,800,000  0.15       4.0 light, 4.2 medium, 5.2 dark   0.0648 points (1.8 sd, light shade); main seed 0.0135 points
 *   Seal Brown (7 shades)      0%             not producible: E_Extension is e/e only; named check below (no coat name carries Seal)
 *   SB1/n Sabino 1 founders    0.5%           whole breed genotypes        1,000,000  0.05       4.2        0.0106 points (1.5 sd); main seed 0.0021 points
 *   hasSabino flag             0.5%           whole breed phenotypes         500,000  0.05       4.2        0.0158 points (1.6 sd); main seed 0.0006 points
 * Chestnut shade shares are 5/11, 4/11, 2/11 (engine slot rounding of 0.45, 0.40, 0.15, unchanged by this bead). Halving or
 * doubling the Sabino 1 weight moves its share by 0.25 points, five times the tolerance, so it fails; on the old seed (no SB1/n)
 * the founder check, the sabino flag check, and the stored-weight check fail.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; this breed is all chestnut, so none rolls.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Haflinger.txt');
const genotypeRolls = 1000000;
const phenotypeRolls = 500000;
const familyRolls = 1800000;
const inheritanceRolls = 60000;
const forcedRolls = 300;
const sigmas = 4.2;
const rareCap = 0.05;
const shadeCap = 0.15;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// The one family with a rolled shade table that founders can reach (hard-coded percent of the family).
// The engine scales weights 0.45, 0.40, 0.15 to 10 slots and rounds: 5, 4 and 2 of 11 slots.
const chestnutShades = [
  // Standard joins at 29 and Golden at 7 in a hundred; the researched 45 / 40 / 15 keep their proportions in the rest.
  ['standard', 29],
  ['golden', 7],
  ['light', 28.8],
  ['medium', 25.6],
  ['dark', 9.6],
];
const chestnutNames = [
  'Dark Chestnut',
  'Light Chestnut',
  'Liver Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];

// Forced-locus founders: every genotype that could bring a seal brown or sabino coat to a Haflinger.
const forcedBase = {
  E_Extension: 'e/e',
  A_Agouti: 'a/a',
  G_Gray: 'g/g',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Rn_Roan: 'rn/rn',
  SB1_Sabino1: 'n/n',
};

describe('Haflinger coat colors (Equoria-5cv5r)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sabinoFounders = 0;
  let twoCopySabinoFounders = 0;
  let sabinoFlags = 0;
  let sealNamed = 0;
  const founderNames = new Set();
  let shadeCounts;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Haflinger.txt'));
    const rng = seededRng(20262501);
    for (let i = 0; i < genotypeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.SB1_Sabino1 === 'SB1/n') {
        sabinoFounders++;
      } else if (genotype.SB1_Sabino1 !== 'n/n') {
        twoCopySabinoFounders++;
      }
    }
    const phenotypeRng = seededRng(20262502);
    for (let i = 0; i < phenotypeRolls; i++) {
      const genotype = generateGenotype(profile, phenotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      founderNames.add(phenotype.colorName);
      if (phenotype.hasSabino) {
        sabinoFlags++;
      }
      if (/Seal/.test(phenotype.colorName)) {
        sealNamed++;
      }
    }
    const shadeRng = seededRng(20262503);
    shadeCounts = new Map();
    for (let i = 0; i < familyRolls; i++) {
      const shade = selectShade('Chestnut', profile.shadeBias, 0, shadeRng);
      shadeCounts.set(shade, (shadeCounts.get(shade) ?? 0) + 1);
    }
  }, 240000);

  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Haflinger seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Haflinger');
    expect(offList).toBe(0);
  });

  it('stores one-copy Sabino 1 at 0.995 / 0.005 and nothing else changed', () => {
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.995, 'SB1/n': 0.005 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 1 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.34,
      'A/a': 0.264,
      'A/A': 0.2112,
      'A/At': 0.1056,
      'At/At': 0.0132,
      'At/a': 0.066,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.26, strip: 0.18, blaze: 0.14, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.markingBias.maxLegsMarked).toBe(1);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.98, pangare: 0.1, rabicano: 0.03 });
    expect(profile.shadeBias.Chestnut).toEqual({
      light: 0.288,
      medium: 0.256,
      dark: 0.096,
      standard: 0.29,
      golden: 0.07,
    });
  });

  it('rolls one-copy Sabino 1 at about 1 in 200 founders (0.5%)', () => {
    near((sabinoFounders / genotypeRolls) * 100, 0.5, genotypeRolls, rareCap);
  });

  it('seeds no two-copy Sabino 1 founder', () => {
    expect(twoCopySabinoFounders).toBe(0);
  });

  it('sets the sabino flag on about 1 in 200 founder horses (0.5%)', () => {
    near((sabinoFlags / phenotypeRolls) * 100, 0.5, phenotypeRolls, rareCap);
  });

  it('keeps every founder a Chestnut with the six Chestnut shade names and no Seal Brown coat', () => {
    expect([...founderNames].sort()).toEqual([...chestnutNames].sort());
    expect(sealNamed).toBe(0);
  });

  it('names a Sabino 1 carrier by its Chestnut shade, never a sabino coat name', () => {
    const rng = seededRng(20262504);
    const seen = new Set();
    for (let i = 0; i < forcedRolls * 10; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, SB1_Sabino1: 'SB1/n' };
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      expect(phenotype.hasSabino).toBe(true);
      seen.add(phenotype.colorName);
    }
    expect(seen.size).toBeGreaterThan(0);
    expect([...seen].filter(name => !chestnutNames.includes(name))).toEqual([]);
  });

  it('shows no Seal Brown, Seal Dun, Seal Buckskin or Seal Perlino coat: the E locus is e/e only, so every agouti and dun genotype stays Chestnut', () => {
    const rng = seededRng(20262505);
    for (const loci of [
      { A_Agouti: 'At/At' },
      { A_Agouti: 'At/a' },
      { A_Agouti: 'At/At', D_Dun: 'nd1/nd2' },
      { A_Agouti: 'At/a', D_Dun: 'nd1/nd1' },
      { A_Agouti: 'A/A' },
    ]) {
      for (let i = 0; i < forcedRolls; i++) {
        const genotype = { ...generateGenotype(profile, rng), ...forcedBase, ...loci };
        expect(calculateBreedPhenotype(genotype, profile, rng).colorName).toMatch(/Chestnut$/);
      }
    }
  });

  it('keeps every Chestnut shade within 0.15 points of its seed share', () => {
    expect([...shadeCounts.keys()].sort()).toEqual(chestnutShades.map(([shade]) => shade).sort());
    for (const [shade, percent] of chestnutShades) {
      near(((shadeCounts.get(shade) ?? 0) / familyRolls) * 100, percent, familyRolls, shadeCap);
    }
  });

  it('keeps two-copy Sabino 1 viable for foals of two carriers (about one in four)', () => {
    const rng = seededRng(20262506);
    const parent = { ...generateGenotype(profile, seededRng(20262507)), SB1_Sabino1: 'SB1/n' };
    let doubles = 0;
    for (let i = 0; i < inheritanceRolls; i++) {
      if (inheritColorGenotype(parent, parent, profile, rng).SB1_Sabino1 === 'SB1/SB1') {
        doubles++;
      }
    }
    expect(doubles).toBeGreaterThan(inheritanceRolls * 0.22);
    expect(doubles).toBeLessThan(inheritanceRolls * 0.28);
  });

  it('sizes every statistical assertion at four sampling deviations or more', () => {
    const multiples = [
      ['Sabino 1 founder', deviationsInTolerance(0.5, genotypeRolls, rareCap)],
      ['hasSabino flag', deviationsInTolerance(0.5, phenotypeRolls, rareCap)],
      ...chestnutShades.map(([shade, percent]) => [
        `Chestnut ${shade}`,
        deviationsInTolerance(percent, familyRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });
});
