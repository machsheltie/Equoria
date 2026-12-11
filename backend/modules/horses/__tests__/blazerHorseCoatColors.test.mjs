/**
 * Blazer horse coat colors (Equoria-3hsla, Dot's color audit). Game estimates, never shown to players.
 * Owner-requested change: the Blazer horse gains Bay, Blue and Red Roan (Rn/rn on 3 percent of
 * starting horses) and Silver (Z/n on 4 percent). Old contract: no roan, no silver (both loci fixed
 * at the plain form). New contract: both present, gray still excluded.
 *
 * Silver shows only on a non-chestnut base, so a genetically chestnut horse never shows Silver:
 * predicted Silver share = 0.04 * (1 - 0.32 chestnut) = 2.7 percent (roan horses keep the Silver
 * name), checked with a 0.15 tolerance. Breeding keeps any non-lethal genotype whose alleles both
 * belong to the breed, so a foal can carry two Roan or two Silver copies and two Cream copies; this
 * test covers starting horses only.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown, so the
 * bay family below counts Seal Brown Roan with Bay Roan and Silver Seal with Silver Bay (seal brown
 * is the brown end of the bay range; the totals are unchanged).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a seeded
 * RNG, so every run checks the same reproducible sample.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Blazer horse.txt');
const rolls = 100000;

describe('Blazer horse coat colors (Equoria-3hsla)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Blazer horse.txt'));
    // Genotypes and phenotype shade rolls draw from separate seeded streams, so a change in how many
    // draws a coat's shade roll takes (seal brown, Q-DESK-672) cannot reshuffle the genotype sample.
    const rng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const names = predicate => [...counts.keys()].filter(predicate);
  const share = list => list.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (list, percent, tolerance) =>
    expect([list, Math.abs(share(list) * 100 - percent) < tolerance]).toEqual([list, true]);

  it('rolls Bay, Blue and Red Roan at about 3 percent together', () => {
    const roans = names(name => name.endsWith('Roan'));
    expect(roans).toEqual(expect.arrayContaining(['Bay Roan', 'Blue Roan', 'Red Roan']));
    near(roans, 3, 0.15);
    near(['Bay Roan', 'Seal Brown Roan'], 1.12, 0.12);
    near(['Red Roan'], 0.82, 0.12);
    near(['Blue Roan'], 0.55, 0.1);
  });

  it('rolls Silver on bay and black bases at about 2.7 percent, and Blue Silver (Silver Black) among them', () => {
    const silvers = names(name => name.includes('Silver'));
    expect(silvers).toEqual(expect.arrayContaining(['Silver Bay', 'Silver Seal', 'Silver Black']));
    near(silvers, 2.7, 0.15);
    near(['Silver Bay', 'Silver Seal'], 1.52, 0.12);
    near(['Silver Black'], 0.68, 0.1);
  });

  it('never shows Silver on a genetically chestnut horse', () => {
    expect(names(name => /Silver/.test(name) && /(Chestnut|Palomino)/.test(name))).toEqual([]);
  });

  it('keeps gray, pinto, leopard, champagne, white and other patterns out', () => {
    expect(names(name => name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    for (const locus of [
      'G_Gray',
      'TO_Tobiano',
      'O_FrameOvero',
      'SB1_Sabino1',
      'SW_SplashWhite',
      'LP_LeopardComplex',
      'Ch_Champagne',
      'W_DominantWhite',
    ]) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
  });
});
