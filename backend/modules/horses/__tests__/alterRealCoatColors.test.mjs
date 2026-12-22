/**
 * Alter Real founder colors (Equoria-tta91, Q-DESK-675 under Q-DESK-682 B). Targets are game estimates, never shown to
 * players.
 *
 * Old contract (seed on master): G_Gray g/g 0.880, G/g 0.105, G/G 0.015 (12% of starters Grey); A_Agouti a/a 0.10,
 * A/A 0.3072. Visible starters: about 76.0% Bay, 12.0% Grey, 8.4% Black, 3.5% Chestnut.
 * New ruling (Q-DESK-675): move two percentage points toward Bay, one each from Grey and Black, and keep Chestnut.
 * Grey 12% -> 11% (g/g 0.890, G/g 0.097, G/G 0.013); Black 8.4% -> 7.4% (a/a 0.10 -> 0.087). The 0.013 goes to the A
 * family, split by the seal brown ruling (Q-DESK-672, which bayBreedsCarrySealBrown enforces): A/A 0.31552, A/At 0.15776,
 * At/At 0.01972; the derived mean follows by the generator's rule, 535 -> 534. Bay about 78.0%. Extension, A/a, At/a,
 * markings and every other key do not move. Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4) then moved one
 * in a hundred of A/A and A/a to the Wild Bay allele, and the derived mean to 532. Dot's colour list (all four families kept, no new dilutions) is unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Alter Real.txt');
const rolls = 200000;

describe('Alter Real coat colors (Equoria-tta91)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let grey = 0;
  let black = 0;
  let chestnut = 0;
  let bay = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Alter Real.txt'));
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.isGrey) {
        grey++;
      } else if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bay++;
      }
    }
  }, 120000);

  it('reads its own seed file and only listed genotypes roll', () => {
    expect(breedName).toBe('Alter Real');
    expect(offList).toBe(0);
  });

  it('moves Grey one point lower: 11% of starters', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.89, 'G/g': 0.097, 'G/G': 0.013 });
    expect(grey / rolls).toBeGreaterThan(0.105);
    expect(grey / rolls).toBeLessThan(0.115);
  });

  it('moves Black one point lower, the weight going to plain Bay (A/A)', () => {
    const agouti = profile.alleleWeights.A_Agouti;
    expect(agouti['a/a']).toBe(0.087);
    // One in a hundred of the A/A weight is now A+/A, the Wild Bay allele (Equoria-j6cg4).
    expect(agouti['A/A']).toBe(0.31232);
    expect(agouti['A+/A']).toBe(0.0032);
    expect(Object.values(agouti).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(black / rolls).toBeGreaterThan(0.069);
    expect(black / rolls).toBeLessThan(0.079);
  });

  it('gains two points of Bay and keeps Chestnut and all four families', () => {
    expect(bay / rolls).toBeGreaterThan(0.77);
    expect(bay / rolls).toBeLessThan(0.79);
    expect(chestnut / rolls).toBeGreaterThan(0.03);
    expect(chestnut / rolls).toBeLessThan(0.041);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.04, 'E/e': 0.36, 'E/E': 0.6 });
  });

  it('leaves At/a, markings and dilutions unchanged, and A/a less its one in a hundred for Wild Bay', () => {
    const agouti = profile.alleleWeights.A_Agouti;
    expect(agouti['A/a']).toBe(0.3326);
    expect(agouti['A+/a']).toBe(0.0034);
    expect(agouti['A/At']).toBe(0.15776);
    expect(agouti['At/At']).toBe(0.01972);
    expect(agouti['At/a']).toBe(0.084);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 532, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.11, blaze: 0.04, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.18);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });
});
