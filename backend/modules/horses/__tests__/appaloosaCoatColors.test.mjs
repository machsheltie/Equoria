/**
 * Appaloosa white-marking gene carrier rates (Equoria-62z0l, Q-DESK-683, Dot color batch 03).
 *
 * Source: the Avila et al. 2022 commercial coat-test cohort of 221 Appaloosas. Owners test flashy
 * horses, so the cohort overstates each rate; Dot found no estimate of that bias. A founder rate may
 * not exceed the exact one-sided 95 percent upper limit of the cohort count, so a rate above its
 * limit is set to the limit (not a measured rate) and a rate already below the cohort figure stays.
 *   Old contract: Sabino 1 SB1/n 0.08, Frame Overo O/n 0.03, Splash White 1 SW1/n 0.03.
 *   New contract: SB1/n 0.0135 (0 of 221 carry it; limit 1.35 percent), O/n 0.0213 (1 of 221; limit
 *   2.13 percent). SW1/n 0.03 stays (12 of 204 carry it, 5.88 percent, so 0.03 is already below).
 * W20 (Equoria-0nmvf, Q-DESK-969 A, 2026-12-28; authorises changing this test). Old contract: no W20 (w/w 1).
 *   New contract: W20/w on 1 in 200 founders (w/w 0.995; 68 of 221 in the cohort carry it). It never makes a white horse.
 * Two copies of Splash White 1 and of W20 (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 *   changing this test). Old contract: one copy only in a new horse. New contract: 0.1 percent have two splash genes and 0.1
 *   percent two copies of W20, taken from the horses with one copy, so as many horses as before carry each gene.
 * Not changed, Dot has no breed-wide estimate: Leopard Complex and Pattern 1 (pattern genes, not white-marking genes; 192 and 92 of 221 any copy).
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed.
 *
 * Targets are hard-coded percent of all starters. One stream of 400000 rolls on its own seed: every
 * tolerance is at least 4 sampling deviations (rates 6 to 9, Leopard Complex 4.7) and at most 0.3
 * points. Five other seeds (1-5) each passed before this seed was fixed, worst deviation 0.103 points
 * (Leopard Complex; the carrier rates 0.026).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Appaloosa.txt', import.meta.url);
const rolls = 400000;

function roll(profile, seed) {
  const rng = seededRng(seed);
  const genotypes = new Map();
  const flags = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const locus of ['SB1_Sabino1', 'O_FrameOvero', 'SW_SplashWhite', 'W_DominantWhite']) {
      const key = `${locus}:${genotype[locus]}`;
      genotypes.set(key, (genotypes.get(key) ?? 0) + 1);
    }
    for (const flag of ['isAppaloosa', 'isWhite', 'hasSabino', 'hasTobiano', 'hasFrameOvero', 'hasSplash']) {
      if (phenotype[flag]) {
        flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
    }
  }
  return { genotypes, flags };
}

describe('Appaloosa white-marking gene carrier rates (Equoria-62z0l)', () => {
  let name;
  let profile;
  let stream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Appaloosa.txt'));
    stream = roll(profile, 20261217);
  }, 90000);

  const genotypePercent = key => ((stream.genotypes.get(key) ?? 0) / rolls) * 100;
  const flagPercent = key => ((stream.flags.get(key) ?? 0) / rolls) * 100;
  const near = (label, actual, target, tolerance) =>
    expect([label, Math.abs(actual - target) < tolerance]).toEqual([label, true]);

  it('reads the Appaloosa seed and pins the white-marking weights', () => {
    expect(name).toBe('Appaloosa');
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.9865, 'SB1/n': 0.0135 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.9787, 'O/n': 0.0213 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.97, 'SW1/n': 0.029, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
  });

  it('rolls Sabino 1 on 1.35 percent of starters (was 8)', () => {
    near('SB1/n', genotypePercent('SB1_Sabino1:SB1/n'), 1.35, 0.15);
    near('hasSabino', flagPercent('hasSabino'), 1.35, 0.15);
  });

  it('rolls Frame Overo on 2.13 percent of starters (was 3)', () => {
    near('O/n', genotypePercent('O_FrameOvero:O/n'), 2.13, 0.15);
    near('hasFrameOvero', flagPercent('hasFrameOvero'), 2.13, 0.15);
  });

  it('keeps Splash White 1 at 3 percent and rolls no tobiano or white horse', () => {
    near('SW1/n', genotypePercent('SW_SplashWhite:SW1/n'), 2.9, 0.15);
    // 4.0 sampling deviations of 0.1 percent in this stream.
    near('SW1/SW1', genotypePercent('SW_SplashWhite:SW1/SW1'), 0.1, 0.02);
    near('W20/W20', genotypePercent('W_DominantWhite:W20/W20'), 0.1, 0.02);
    near('hasSplash', flagPercent('hasSplash'), 3, 0.15);
    for (const flag of ['hasTobiano', 'isWhite']) {
      expect([flag, stream.flags.has(flag)]).toEqual([flag, false]);
    }
  });

  it('keeps the Leopard Complex share where it was (80 percent any copy)', () => {
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.2, 'LP/lp': 0.55, 'LP/LP': 0.25 });
    expect(profile.alleleWeights.PATN1_Pattern1).toEqual({
      'patn1/patn1': 0.4,
      'PATN1/patn1': 0.45,
      'PATN1/PATN1': 0.15,
    });
    near('isAppaloosa', flagPercent('isAppaloosa'), 80, 0.3);
  });

  it('derives the two ceilings from the sample counts, constants only', () => {
    // exact one-sided 95 percent upper limit for 0 events in n trials is 1 - 0.05^(1/n)
    expect(Math.round((1 - 0.05 ** (1 / 221)) * 10000) / 10000).toBe(0.0135);
    // the one-event limit for 1 of 221 solves (1-p)^221 + 221 p (1-p)^220 = 0.05
    const p = 0.0213;
    const tail = (1 - p) ** 221 + 221 * p * (1 - p) ** 220;
    expect(Math.abs(tail - 0.05) < 0.0005).toBe(true);
  });
});
