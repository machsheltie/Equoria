/**
 * Lipizzan rare founder colors (Equoria-l3r4r, Q-DESK-680/681, Q-DESK-760). Targets are game estimates, never shown.
 *
 * Old contract: Cream, W20, SB1 and SW2 could not occur (each locus n/n or w/w only, weight 1.0). Registered purebred
 * Lipizzans at the Austrian state stud carry single Cream (three Bay-base G/g horses), W20 (heterozygotes, plus mare
 * Cantata W20/W20), SB1 (one horse, Druml et al.) and SW2 (carriers in both cohorts). Each is known from only a few
 * horses, so Q-DESK-681 A gives each one one-copy founder roll of about 1 in 200 (0.005; the other copy 0.995). No
 * two-copy founder is seeded. Grey stays 88% (g/g 0.12, G/g 0.55, G/G 0.33); every other weight is unchanged.
 *
 * Every expected value is a hard-coded constant. Sampled streams use fixed arbitrary seeds. A tolerance is the smaller
 * of its cap and 4.2 sampling deviations of its own share; a meta-test proves every tolerance is at least 4 deviations.
 *
 *   check                               target     stream (rolls)              cap    sd multiple
 *   n/Cr, W20/w, SB1/n, SW2/n founders  0.5% each  whole breed genotypes (1,000,000)  0.05   7.1
 *   Grey family (phenotype)             88%        whole breed (300,000)       0.30   4.2
 *   six Seal Brown shades             16.6667%   forced family (1,000,000)     0.15   >= 4.0
 *   Seal Buckskin (Seal Brown + Cream)  100% of forced n/Cr At/a E/e g/g horses (named check)
 * Halving or doubling any rare weight moves its share by 0.25 points, five times the tolerance, so it fails.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * no two-copy founder. New contract: 0.1 percent each have two copies of Cream, W20 and SW2, taken from the 0.5 percent with
 * one; no more horses carry any of them, and Grey stays as it is. SB1 stays at one copy. This replaces any line above that
 * says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lipizzan.txt');
const genotypeRolls = 1000000;
const phenotypeRolls = 300000;
const sealRolls = 1000000;
const forcedRolls = 2000;
const inheritanceRolls = 60000;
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

const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const rareLoci = [
  { locus: 'Cr_Cream', pair: 'n/Cr', two: 'Cr/Cr', percent: 0.4 },
  { locus: 'W_DominantWhite', pair: 'W20/w', two: 'W20/W20', percent: 0.4 },
  { locus: 'SB1_Sabino1', pair: 'SB1/n', two: null, percent: 0.5 },
  { locus: 'SW_SplashWhite', pair: 'SW2/n', two: 'SW2/SW2', percent: 0.4 },
];

describe('Lipizzan coat colors (Equoria-l3r4r)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let greyPhenotypes = 0;
  let sealBuckskin = 0;
  const rareCounts = Object.fromEntries(rareLoci.map(({ locus }) => [locus, 0]));
  const twoCopyCounts = Object.fromEntries(rareLoci.map(({ locus }) => [locus, 0]));
  const sealCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lipizzan.txt'));
    const rng = seededRng(20261931);
    for (let i = 0; i < genotypeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const { locus, pair, two } of rareLoci) {
        if (genotype[locus] === pair) {
          rareCounts[locus]++;
        } else if (genotype[locus] === two) {
          twoCopyCounts[locus]++;
        }
      }
    }
    const phenotypeRng = seededRng(20261932);
    for (let i = 0; i < phenotypeRolls; i++) {
      const genotype = generateGenotype(profile, phenotypeRng);
      if (calculateBreedPhenotype(genotype, profile, phenotypeRng).isGrey) {
        greyPhenotypes++;
      }
    }
    const sealRng = seededRng(20261933);
    for (let i = 0; i < sealRolls; i++) {
      const name = sealNameOfShade[selectShade('Seal Brown', profile.shadeBias, 0, sealRng)];
      sealCounts.set(name, (sealCounts.get(name) ?? 0) + 1);
    }
    const forcedRng = seededRng(20261934);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, forcedRng),
        E_Extension: 'E/e',
        A_Agouti: 'At/a',
        G_Gray: 'g/g',
        Cr_Cream: 'n/Cr',
      };
      if (calculateBreedPhenotype(genotype, profile, forcedRng).colorName === 'Seal Buckskin') {
        sealBuckskin++;
      }
    }
  }, 180000);

  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads the Lipizzan seed and rolls only listed founder genotypes', () => {
    expect(breedName).toBe('Lipizzan');
    expect(offList).toBe(0);
  });

  it('stores exactly the four rare genes at 0.005 in all, a fifth of it two copies except for SB1, and nothing else changed', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.995, 'SB1/n': 0.005 });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n', 'SW2/n', 'SW2/SW2']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.995, 'SW2/n': 0.004, 'SW2/SW2': 0.001 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.12, 'G/g': 0.55, 'G/G': 0.33 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.35, 'E/E': 0.6 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4,
      'A/a': 0.3168,
      'A/A': 0.1267,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.08,
      'A+/A': 0.0013,
      'A+/a': 0.0032,
    });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.markingBias.face).toEqual({ none: 0.45, star: 0.24, strip: 0.14, blaze: 0.08, snip: 0.09 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.05, pangare: 0.05, rabicano: 0.04 });
  });

  it.each(rareLoci.map(r => [r.locus, r.pair, r.percent]))(
    '%s %s rolls on %s percent of founders',
    (locus, _, percent) => {
      near((rareCounts[locus] / genotypeRolls) * 100, percent, genotypeRolls, rareCap);
    },
  );

  it('seeds two copies of Cream, W20 and SW2 on 0.1 percent of founders each, and never two of SB1', () => {
    for (const { locus, two } of rareLoci.filter(r => r.two)) {
      expect([two, twoCopyCounts[locus] > 0]).toEqual([two, true]);
      near((twoCopyCounts[locus] / genotypeRolls) * 100, 0.1, genotypeRolls, rareCap);
    }
    expect(twoCopyCounts.SB1_Sabino1).toBe(0);
  });

  it('keeps the Grey family at 88% of founders', () => {
    near((greyPhenotypes / phenotypeRolls) * 100, 88, phenotypeRolls, familyCap);
  });

  it('names a single-Cream Seal Brown founder Seal Buckskin', () => {
    expect(sealBuckskin).toBe(forcedRolls);
  });

  it('keeps all six Seal Brown shades within 0.15 points of an even split of the family', () => {
    expect([...sealCounts.keys()].sort()).toEqual(Object.values(sealNameOfShade).sort());
    for (const count of sealCounts.values()) {
      near((count / sealRolls) * 100, 16.6667, sealRolls, shadeCap);
    }
  });

  it('keeps two-copy rare genotypes viable for foals of two carrier parents', () => {
    const rng = seededRng(20261935);
    const parentRng = seededRng(20261936);
    const parent = {
      ...generateGenotype(profile, parentRng),
      Cr_Cream: 'n/Cr',
      W_DominantWhite: 'W20/w',
      SB1_Sabino1: 'SB1/n',
      SW_SplashWhite: 'SW2/n',
    };
    const seen = { Cr_Cream: 0, W_DominantWhite: 0, SB1_Sabino1: 0, SW_SplashWhite: 0 };
    for (let i = 0; i < inheritanceRolls; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      if (foal.Cr_Cream === 'Cr/Cr') {
        seen.Cr_Cream++;
      }
      if (foal.W_DominantWhite === 'W20/W20') {
        seen.W_DominantWhite++;
      }
      if (foal.SB1_Sabino1 === 'SB1/SB1') {
        seen.SB1_Sabino1++;
      }
      if (foal.SW_SplashWhite === 'SW2/SW2') {
        seen.SW_SplashWhite++;
      }
    }
    // Only a fatal combination re-rolls (q422); SB1/SB1 and the W20 and SW2 doubles live. Cream doubles live too.
    for (const [locus, count] of Object.entries(seen)) {
      expect([locus, count > inheritanceRolls * 0.2 && count < inheritanceRolls * 0.3]).toEqual([locus, true]);
    }
  });

  it('sizes every statistical assertion at four sampling deviations or more', () => {
    const multiples = [
      ...[0.5, 0.4, 0.1].map(percent => ['rare founder', deviationsInTolerance(percent, genotypeRolls, rareCap)]),
      ['Grey family', deviationsInTolerance(88, phenotypeRolls, familyCap)],
      ['Seal Brown shade', deviationsInTolerance(16.6667, sealRolls, shadeCap)],
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });
});
