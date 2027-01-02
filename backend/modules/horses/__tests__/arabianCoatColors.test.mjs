/**
 * Arabian white-marking gene carrier rates (Equoria-8vdqf, Q-DESK-683; Sabino 1 taken out by Equoria-jik0u).
 *
 * Sabino 1 (Equoria-jik0u, owner ruling Q-DESK-760: a breed has only the colors the pure breed has; it authorises changing
 * this test). Old contract (Equoria-8vdqf): the Arabian allows SB1/n, on 1.6 percent of starters (SB1/n 0.016), a ceiling
 * derived from 0 carriers in 186. New contract: the Arabian has no Sabino 1: only n/n is allowed or rolled, and no new
 * Arabian is flagged Sabino. Two studies tested 366 Arabians (186, Druml et al. 2018; 180, Avila et al. 2022; overlap
 * unknown) and found none with it. A named, registered purebred Arabian with a laboratory Sabino 1 result would reopen it.
 *
 * Unchanged:
 *   W20       W20/w 0.0247. 1.3 percent allele frequency in 38 sequenced Arabians and about 1.2 percent
 *             in 120 pooled-sequenced horses (diversity samples, not coat-test cohorts). Assumption:
 *             Hardy-Weinberg mating, allele frequency 0.0125, one-copy carriers 2 x 0.0125 x 0.9875.
 *             Two copies (0.016 percent) are left out. W20 only adds white to markings; it never makes
 *             a white horse, so no coat name changes.
 *   W3/w 0.002; Tobiano and Splash White stay out. One of the 180 tested horses had Tobiano, but it is an
 *             unnamed horse, so Tobiano waits like frame below: for a named, registered Arabian.
 *
 * Frame (Equoria-bbxnj, Q-DESK-1301 A, 2026-12-30; authorises changing this test). Old contract (Q-DESK-969 A): O/n on 1 in
 * 200 founders, one copy (1 of 180 tested carries it, PMC9498372). New contract: no frame at all, until a named, registered
 * Arabian with it is found. No other share moves.
 *
 * Targets are hard-coded percent of all starters. One stream of 400000 rolls on its own seed: every
 * tolerance is at least 4 sampling deviations (Grey 4.07, the carrier rates 4.8 to 9) and at most 0.3
 * points. Breeding keeps any non-lethal genotype whose alleles belong to the breed, so these are starting
 * rolls only.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old
 * contract: two W20 copies are left out of new horses. New contract: 0.1 percent have two, taken from the 2.47 percent with one
 * copy, so as many horses as before carry W20. Two copies make no white horse either.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/Arabian.txt', import.meta.url);
const rolls = 400000;

function roll(profile, seed) {
  const rng = seededRng(seed);
  const genotypes = new Map();
  const flags = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const locus of ['W_DominantWhite', 'SB1_Sabino1', 'O_FrameOvero']) {
      const key = `${locus}:${genotype[locus]}`;
      genotypes.set(key, (genotypes.get(key) ?? 0) + 1);
    }
    for (const flag of [
      'isGrey',
      'isWhite',
      'isAppaloosa',
      'isRoan',
      'hasSabino',
      'hasTobiano',
      'hasFrameOvero',
      'hasSplash',
      'isBrindle',
    ]) {
      if (phenotype[flag]) {
        flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
    }
  }
  return { genotypes, flags };
}

describe('Arabian white-marking gene carrier rates (Equoria-8vdqf)', () => {
  let name;
  let profile;
  let stream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Arabian.txt'));
    stream = roll(profile, 20261217);
  }, 90000);

  const genotypePercent = key => ((stream.genotypes.get(key) ?? 0) / rolls) * 100;
  const flagPercent = key => ((stream.flags.get(key) ?? 0) / rolls) * 100;
  const near = (label, actual, target, tolerance) =>
    expect([label, Math.abs(actual - target) < tolerance]).toEqual([label, true]);

  it('reads the Arabian seed and pins the carrier weights', () => {
    expect(name).toBe('Arabian');
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.9733,
      'W3/w': 0.002,
      'W20/w': 0.0237,
      'W20/W20': 0.001,
    });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W3/w', 'W20/w', 'W20/W20']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 1 });
  });

  it('rolls no Sabino 1, ever (was one copy on 1.6 percent), and no tobiano, frame or splash', () => {
    const met = [...stream.genotypes].filter(([key]) => key.startsWith('SB1_Sabino1:'));
    expect(met).toEqual([['SB1_Sabino1:n/n', rolls]]);
    for (const flag of [
      'hasSabino',
      'hasTobiano',
      'hasFrameOvero',
      'hasSplash',
      'isAppaloosa',
      'isRoan',
      'isBrindle',
    ]) {
      expect([flag, stream.flags.has(flag)]).toEqual([flag, false]);
    }
  });

  it('rolls no frame, ever (was one copy on 0.5 percent)', () => {
    const met = [...stream.genotypes].filter(([key]) => key.startsWith('O_FrameOvero:'));
    expect(met).toEqual([['O_FrameOvero:n/n', rolls]]);
  });

  it('rolls one-copy W20 on 2.37 percent of starters, two copies on 0.1 percent and W3 on 0.2 percent', () => {
    near('W20/w', genotypePercent('W_DominantWhite:W20/w'), 2.37, 0.15);
    near('W3/w', genotypePercent('W_DominantWhite:W3/w'), 0.2, 0.05);
    // 4.2 sampling deviations of 0.1 percent in this stream.
    near('W20/W20', genotypePercent('W_DominantWhite:W20/W20'), 0.1, 0.021);
  });

  it('keeps W20 from making a white horse: only the W3 carriers roll white (0.2 percent)', () => {
    near('isWhite', flagPercent('isWhite'), 0.2, 0.05);
  });

  it('leaves the Grey share where it was (32 percent)', () => {
    near('isGrey', flagPercent('isGrey'), 32, 0.3);
  });

  it('derives the W20 carrier share from the allele frequency, constants only', () => {
    // Hardy-Weinberg one-copy carriers for the 0.0125 W20 allele frequency
    expect(Math.round(2 * 0.0125 * (1 - 0.0125) * 10000) / 10000).toBe(0.0247);
  });
});
