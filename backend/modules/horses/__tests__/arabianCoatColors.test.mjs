/**
 * Arabian white-marking gene carrier rates (Equoria-8vdqf, Q-DESK-683, Dot color batch 03).
 *
 * Old contract (seed before this bead): Sabino 1 on 15 percent of starters (SB1/n 0.15, no source),
 * no W20. New contract:
 *   Sabino 1  SB1/n 0.016. Zero carriers in 186 purebred Arabians (Druml et al.) and in 180 coat-tested
 *             Arabians (Avila et al. 2022). Owners test flashy horses, so a test cohort overstates a
 *             rate; Dot found no estimate of that bias, so the founder rate is the exact one-sided
 *             95 percent upper limit of 0 of 186 (1 - 0.05^(1/186) = 1.60 percent), not a measured rate.
 *   W20       W20/w 0.0247. 1.3 percent allele frequency in 38 sequenced Arabians and about 1.2 percent
 *             in 120 pooled-sequenced horses (diversity samples, not coat-test cohorts). Assumption:
 *             Hardy-Weinberg mating, allele frequency 0.0125, one-copy carriers 2 x 0.0125 x 0.9875.
 *             Two copies (0.016 percent) are left out. W20 only adds white to markings; it never makes
 *             a white horse, so no coat name changes.
 *   W3/w 0.002 unchanged; Tobiano and Splash White stay out (Dot on Tobiano: 1 of 180 in one cohort,
 *             pedigree confirmation needed before a founder change).
 *
 * Frame (Equoria-bbxnj, Q-DESK-969 A, 2026-12-29; authorises changing this test). Old contract: no frame, pedigree
 * confirmation needed first. New contract: O/n on 1 in 200 founders, one copy (1 of 180 tested carries it, PMC9498372), so
 * 0.499 percent of starters show the flag (0.5 x 0.998; a W3 white horse hides it). No other share moves.
 *
 * Targets are hard-coded percent of all starters. One stream of 400000 rolls on its own seed: every
 * tolerance is at least 4 sampling deviations (Grey 4.07, the carrier rates 4.8 to 9) and at most 0.3
 * points. Five other seeds (1-5) each passed before this seed was fixed, worst deviation 0.152 points
 * (Grey; the carrier rates 0.038). Breeding keeps any non-lethal genotype whose alleles belong to the
 * breed, so these are starting rolls only.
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

  it('reads the Arabian seed and pins the new carrier weights', () => {
    expect(name).toBe('Arabian');
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.984, 'SB1/n': 0.016 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.9733, 'W3/w': 0.002, 'W20/w': 0.0247 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W3/w', 'W20/w']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n', 'SB1/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.995, 'O/n': 0.005 });
  });

  it('rolls Sabino 1 on 1.6 percent of starters (was 15), and no tobiano or splash', () => {
    near('SB1/n', genotypePercent('SB1_Sabino1:SB1/n'), 1.6, 0.15);
    near('hasSabino', flagPercent('hasSabino'), 1.6, 0.15);
    for (const flag of ['hasTobiano', 'hasSplash', 'isAppaloosa', 'isRoan', 'isBrindle']) {
      expect([flag, stream.flags.has(flag)]).toEqual([flag, false]);
    }
  });

  it('rolls one-copy frame on 0.5 percent of starters (was 0), and never two copies', () => {
    // 0.05 is 4.4 sampling deviations here, and a tenth of the share.
    near('O/n', genotypePercent('O_FrameOvero:O/n'), 0.5, 0.05);
    near('hasFrameOvero', flagPercent('hasFrameOvero'), 0.499, 0.05);
    expect(stream.genotypes.has('O_FrameOvero:O/O')).toBe(false);
  });

  it('rolls one-copy W20 on 2.47 percent of starters and W3 on 0.2 percent, and no two-copy W20', () => {
    near('W20/w', genotypePercent('W_DominantWhite:W20/w'), 2.47, 0.15);
    near('W3/w', genotypePercent('W_DominantWhite:W3/w'), 0.2, 0.05);
    expect(stream.genotypes.has('W_DominantWhite:W20/W20')).toBe(false);
  });

  it('keeps W20 from making a white horse: only the W3 carriers roll white (0.2 percent)', () => {
    near('isWhite', flagPercent('isWhite'), 0.2, 0.05);
  });

  it('leaves the Grey share where it was (32 percent)', () => {
    near('isGrey', flagPercent('isGrey'), 32, 0.3);
  });

  it('derives the Sabino 1 ceiling from the sample counts, constants only', () => {
    // exact one-sided 95 percent upper limit for 0 events in n trials is 1 - 0.05^(1/n)
    expect(Math.round((1 - 0.05 ** (1 / 186)) * 1000) / 1000).toBe(0.016);
    // Hardy-Weinberg one-copy carriers for the 0.0125 W20 allele frequency
    expect(Math.round(2 * 0.0125 * (1 - 0.0125) * 10000) / 10000).toBe(0.0247);
  });
});
