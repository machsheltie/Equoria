/**
 * Peruvian Paso founder colors (Equoria-ybnd1, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.42, E/E 0.28, so before Grey, Cream and Dun masking about
 * 30% of starters were Chestnut, 52.5% Bay family and 17.5% Black.
 * New ruling (Q-DESK-682 B): the home studbook (ANCPCPP, 39,354 coat-recorded entries, MDPI Animals 2025, Fig. 2B)
 * shows visible Chestnut rising from about 25-30% of 1970s registrations to nearly 75% by 2020. The research shows
 * Chestnut too rare, so it takes one 5-point step, never the quoted 75%: e/e 0.30 -> 0.35. The 0.05 comes from the
 * Bay and Black families in proportion (E/e 0.42 -> 0.39, E/E 0.28 -> 0.26): about 35% Chestnut, 48.75% Bay family,
 * 16.25% Black. Agouti (so the derived mean 543), Cream, Dun, Grey, Roan, markings and modifiers do not move.
 * Documented cost: the shares stay well short of the recent recorded Chestnut majority; later steps await Stacey
 * (the 75% figure is one country and era, so no universal number is set).
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream. Tolerance 0.3
 * points is about 4.4 standard deviations of the sampling error; the same checks passed on 6 different seeds, worst
 * deviation 0.07 points. Expected values are hard-coded.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Peruvian Paso.txt');
const rolls = 500000;
const tolerance = 0.003;

describe('Peruvian Paso coat colors (Equoria-ybnd1)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peruvian Paso.txt'));
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Peruvian Paso, and only listed genotypes roll', () => {
    expect(breedName).toBe('Peruvian Paso');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut in the Extension weights', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.39, 'E/E': 0.26 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('rolls Chestnut about 35% of starters (was 30%), never the quoted 75%', () => {
    expect(Math.abs(chestnut / rolls - 0.35)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 48.75% and Black about 16.25%, each one proportional share lower', () => {
    expect(Math.abs(bayFamily / rolls - 0.4875)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.1625)).toBeLessThan(tolerance);
  });

  it('leaves Agouti, the derived mean, Cream, Dun, Grey, Roan and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.36,
      'A/A': 0.192,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.91, 'n/Cr': 0.09 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });
});
