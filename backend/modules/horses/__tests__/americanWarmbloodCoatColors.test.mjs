/**
 * American Warmblood: documented one-copy Champagne (Equoria-emkrd, Q-DESK-681 A), from Dot's color audit.
 * Targets are game estimates, never shown to players.
 *
 * Old contract (seed before this bead): Ch_Champagne locked to n/n, so Champagne could never roll.
 * Evidence: the AWSSR registry lists Cloud 9's I Woke Up Like This (AWSSR #2023040), described and photographed as
 * Classic Champagne, and AWSSR-registered offspring of a one-copy Champagne sire. It is known only from one or a few
 * registered horses, so it is a very rare roll of 1 in 200 founders (Q-DESK-681 A): Ch/n 0.005, never Ch/Ch. The audit's
 * other points are not applied here: Leopard Complex (genotype unknown, owner question), Camarillo White W4 and W22
 * (tracked by Q-DESK-612), and no other locus or weight changes.
 *
 * Each tolerance is at least 5 standard deviations of the sampling error of its stream (400000 rolls, sd 0.011 points
 * at 0.5 per cent). Drives the real generator and color engine with the real seed profile and a fixed seed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Warmblood.txt');
const rolls = 400000;

describe('American Warmblood one-copy Champagne (Equoria-emkrd)', () => {
  let profile;
  const counts = new Map();
  let champagneNames = 0;
  let notChampagneCarrier = 0;
  let missingShade = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Warmblood.txt'));
    const rng = seededRng(20261218);
    const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      bump(`champagne:${genotype.Ch_Champagne}`);
      if (/Champagne/.test(phenotype.colorName)) {
        champagneNames++;
        if (genotype.Ch_Champagne !== 'Ch/n') {
          notChampagneCarrier++;
        }
        if (!/Dun|Roan/.test(phenotype.colorName) && !profile.shadeBias[phenotype.colorName]) {
          missingShade++;
        }
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.005 });
  });

  it('rolls only genotypes the seed lists, never a double copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('champagne:Ch/Ch') ?? 0).toBe(0);
  });

  it('rolls one-copy Champagne on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('champagne:Ch/n') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('shows a Champagne color only on a one-copy carrier, with a shade set for each plain name', () => {
    expect(champagneNames).toBeGreaterThan(0);
    expect(notChampagneCarrier).toBe(0);
    expect(missingShade).toBe(0);
  });

  it('names the documented Classic Champagne on a one-copy carrier with a black base', () => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      E_Extension: 'E/e',
      A_Agouti: 'a/a',
      G_Gray: 'g/g',
      Cr_Cream: 'n/n',
      Z_Silver: 'n/n',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Ch_Champagne: 'Ch/n',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toBe('Classic Champagne');
  });

  it('adds no other new locus and leaves coat weights, white genes and markings alone', () => {
    for (const locus of [
      'LP_LeopardComplex',
      'PATN1_Pattern1',
      'Prl_Pearl',
      'EDXW',
      'BR1_Brindle1',
      'MFSD12_Mushroom',
    ]) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W4/w', 'W20/w', 'W20/W20', 'W22/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({
      'w/w': 0.988,
      'W4/w': 0.004,
      'W20/w': 0.004,
      'W22/w': 0.004,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.88, 'n/Cr': 0.1, 'Cr/Cr': 0.02 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.78, 'G/g': 0.18, 'G/G': 0.04 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.6);
  });
});
