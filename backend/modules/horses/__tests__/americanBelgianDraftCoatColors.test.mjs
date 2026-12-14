/**
 * American Belgian Draft white-marking gene carrier rates (Equoria-qy920, Q-DESK-683, Dot color
 * batch 03).
 *
 * Source: Durward-Akhurst et al. 2024 whole-genome sequencing of 20 Belgian-labeled horses chosen
 * for diversity, not for flashy markings (owner testing bias does not apply, but the group is small
 * and not necessarily from the American registry).
 *   Old contract: Sabino 1 SB1/n 0.20 (no source), no W20.
 *   New contract: SB1/n 0.139 (0 of 20 horses carry it; 0.8^20 is 1.2 percent so 20 percent is ruled
 *   out; the founder rate is the exact one-sided 95 percent upper limit, 1 - 0.05^(1/20) = 13.9
 *   percent, not a measured rate). W20/w 0.18 and W20/W20 0.01: the published 10.0 percent W20 allele
 *   frequency under Hardy-Weinberg mating (2 x 0.10 x 0.90 and 0.10 x 0.10); Dot's any-copy range
 *   from the same counts is 10 to 20 percent. W20 only adds white to markings; it never makes a white
 *   horse, and two-copy W20 horses live (owner q399).
 * Not added: W31 (the sequencing text names it but the marker is W32) and W32 (2.5 percent allele,
 * phenotype unknown). Ordinary blazes and stockings stay in the markings table, not in these genes.
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed.
 *
 * Targets are hard-coded percent of all starters. One stream of 400000 rolls on its own seed: every
 * tolerance is at least 4 sampling deviations (SB1 5.5, one-copy W20 4.9, two-copy W20 9.5, Roan 6.4)
 * and at most 0.3 points. Five other seeds (1-5) each passed before this seed was fixed, worst
 * deviation 0.125 points (one-copy W20; Sabino 1 0.079, Roan 0.104).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const file = new URL('../../../data/breeds/American Belgian Draft.txt', import.meta.url);
const rolls = 400000;

function roll(profile, seed) {
  const rng = seededRng(seed);
  const genotypes = new Map();
  const flags = new Map();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const locus of ['W_DominantWhite', 'SB1_Sabino1']) {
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

describe('American Belgian Draft white-marking gene carrier rates (Equoria-qy920)', () => {
  let name;
  let profile;
  let stream;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'American Belgian Draft.txt'));
    stream = roll(profile, 20261217);
  }, 90000);

  const genotypePercent = key => ((stream.genotypes.get(key) ?? 0) / rolls) * 100;
  const flagPercent = key => ((stream.flags.get(key) ?? 0) / rolls) * 100;
  const near = (label, actual, target, tolerance) =>
    expect([label, Math.abs(actual - target) < tolerance]).toEqual([label, true]);

  it('reads the American Belgian Draft seed and pins the new carrier weights', () => {
    expect(name).toBe('American Belgian Draft');
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.861, 'SB1/n': 0.139 });
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.81, 'W20/w': 0.18, 'W20/W20': 0.01 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
  });

  it('rolls Sabino 1 on 13.9 percent of starters (was 20)', () => {
    near('SB1/n', genotypePercent('SB1_Sabino1:SB1/n'), 13.9, 0.3);
    near('hasSabino', flagPercent('hasSabino'), 13.9, 0.3);
  });

  it('rolls W20 on one copy for 18 percent and two copies for 1 percent of starters', () => {
    near('W20/w', genotypePercent('W_DominantWhite:W20/w'), 18, 0.3);
    near('W20/W20', genotypePercent('W_DominantWhite:W20/W20'), 1, 0.15);
  });

  it('keeps W20 from making a white horse and rolls no other white pattern', () => {
    for (const flag of ['isWhite', 'hasTobiano', 'hasFrameOvero', 'hasSplash', 'isAppaloosa', 'isGrey', 'isBrindle']) {
      expect([flag, stream.flags.has(flag)]).toEqual([flag, false]);
    }
  });

  it('keeps the Roan share where it was (Rn/rn 10 percent)', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9, 'Rn/rn': 0.1 });
    near('isRoan', flagPercent('isRoan'), 10, 0.3);
  });

  it('derives the Sabino 1 ceiling and the W20 carriers from the sample numbers, constants only', () => {
    expect(Math.round((1 - 0.05 ** (1 / 20)) * 1000) / 1000).toBe(0.139);
    expect(Math.round(2 * 0.1 * 0.9 * 100) / 100).toBe(0.18);
    expect(Math.round(0.1 * 0.1 * 100) / 100).toBe(0.01);
  });
});
