/**
 * Mountain Pleasure founder colors (Equoria-1hhja), from Dot's color audit.
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Cr_Cream n/n 0.88, n/Cr 0.12, no double Cream. Raw Chestnut-plus-one-Cream
 * share 0.30 * 0.12 = 3.6 per cent of starting horses.
 * Research direction (never copied as a target): the living MPHA registry reports Palomino far above that (the
 * published labels run well over three times the game's share), and the breed's history names Cremello and Perlino.
 * Both are registry labels, not DNA results, so no number is copied from them.
 * New contract: (1) Q-DESK-682 B: one step toward single Cream, capped at 5 points of starting horses:
 * n/n 0.88 -> 0.83 (5.0 points), n/Cr 0.12 -> 0.165 (4.5 points); (2) Q-DESK-681 A: double Cream (Cr/Cr) becomes a
 * very rare roll known from a few registered horses, about 1 in 200 founders (0.005, 0.5 points).
 * Whole-breed shares: Chestnut with one Cream (Palomino family) 0.30 * 0.165 = 4.95; double Cream 0.5.
 * Not changed here: Champagne, Dun, Silver and Chocolate labels (registry labels without DNA or named records), white
 * markings (no ruling), the Agouti weights and the derived tendency means. Each tolerance is at least 4 standard
 * deviations of the sampling error at 410000 rolls.
 *
 * Drives the real generator and color engine with the real seed profile and a fixed seed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mountain Pleasure.txt');
const rolls = 410000;

// The old contract's constants (the seed before Equoria-1hhja).
const old = { Cr: { 'n/n': 0.88, 'n/Cr': 0.12 } };
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream', 'Seal Perlino', 'Silver Perlino', 'Silver Smoky Cream'];

describe('Mountain Pleasure coat colors (Equoria-1hhja)', () => {
  let profile;
  const creamCounts = new Map();
  const names = new Map();
  let chestnutOneCream = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mountain Pleasure.txt'));
    const rng = seededRng(20261217);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(creamCounts, genotype.Cr_Cream);
      bump(names, phenotype.colorName);
      if (genotype.E_Extension === 'e/e' && genotype.Cr_Cream === 'n/Cr') {
        chestnutOneCream++;
      }
    }
  }, 180000);

  const creamShare = key => ((creamCounts.get(key) ?? 0) / rolls) * 100;
  const nameShare = list => (list.reduce((sum, key) => sum + (names.get(key) ?? 0), 0) / rolls) * 100;

  it('parses the Mountain Pleasure seed and rolls only genotypes it lists', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(offList).toBe(0);
  });

  it('stores the Cream weights exactly and leaves Agouti, Extension and the derived means alone', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.83, 'n/Cr': 0.165, 'Cr/Cr': 0.005 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3168,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.08,
      'A+/A': 0.0016,
      'A+/a': 0.0032,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
  });

  it('rolls the Cream genotypes at their weights, with double Cream about 1 in 200', () => {
    expect(Math.abs(creamShare('n/n') - 83)).toBeLessThan(0.3);
    expect(Math.abs(creamShare('n/Cr') - 16.5)).toBeLessThan(0.3);
    expect(Math.abs(creamShare('Cr/Cr') - 0.5)).toBeLessThan(0.06);
    expect(creamShare('Cr/Cr')).toBeGreaterThan(0);
  });

  it('rolls Chestnut with one Cream (the Palomino family) above the old 3.6 per cent share', () => {
    const share = (chestnutOneCream / rolls) * 100;
    expect(Math.abs(share - 4.95)).toBeLessThan(0.15);
    expect(share).toBeGreaterThan(3.6 + 1);
  });

  it('shows Cremello, Perlino and the other double-Cream coats at about 0.5 per cent, never as a named coat before', () => {
    expect(names.get('Cremello') ?? 0).toBeGreaterThan(0);
    expect(names.get('Perlino') ?? 0).toBeGreaterThan(0);
    // Double Cream shown as a named coat, plus double Cream hidden under Grey or Roan, is at most the 0.5 per cent.
    expect(nameShare(doubleCreamNames)).toBeLessThan(0.5 + 0.06);
    expect(nameShare(doubleCreamNames)).toBeGreaterThan(0.3);
  });

  it('moves no Cream genotype more than 5 points of the starting horses from the old contract (Q-DESK-682 B)', () => {
    const cap = 0.05 + 1e-12;
    const cream = profile.alleleWeights.Cr_Cream;
    for (const key of Object.keys(old.Cr)) {
      expect([key, Math.abs(cream[key] - old.Cr[key]) <= cap]).toEqual([key, true]);
    }
    expect(cream['Cr/Cr']).toBeLessThanOrEqual(cap);
    // Direction: toward single Cream only, never away.
    expect(cream['n/Cr']).toBeGreaterThan(old.Cr['n/Cr']);
    expect(Object.values(cream).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });

  it('adds no gene the research does not support', () => {
    for (const locus of [
      'Ch_Champagne',
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'SB1_Sabino1',
      'W_DominantWhite',
    ]) {
      expect(profile.allowedAlleles[locus].length).toBe(1);
    }
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.85, 'Z/n': 0.15 });
  });

  it('leaves the white marking data alone (no ruling)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
  });
});
