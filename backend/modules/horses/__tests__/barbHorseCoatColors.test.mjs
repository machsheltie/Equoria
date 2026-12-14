/**
 * Barb horse: rare Palomino (Equoria-1ipcy, Q-DESK-681 A). Targets are game estimates, never shown to players.
 *
 * Old contract: Cream locked to n/n, so the breed could never be born Palomino although the French Barbe stud book
 * lists a pure Barbe Palomino stallion (Ridwan du Verseau) and the SIRE color tally lists rare isabelle and creme.
 * New contract (Q-DESK-681 A, one or a few registered horses with a known gene = about 1 in 200 founders): one Cream
 * copy (n/Cr) on 1 in 200 founders, never a double copy. Palomino follows on a chestnut base; the same single copy
 * turns a bay founder Buckskin and a black founder Smoky Black, which is an open point for the owner. Every other
 * locus and the plain coat weights are unchanged. Dun, Roan, Sabino and the other rare claims in Dot's audit need
 * more evidence and are not touched.
 *
 * Tolerance is at least 5 standard deviations of the sampling error (400000 rolls, sd 0.011 points at 0.5 per cent).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Barb horse.txt');
const rolls = 400000;

describe('Barb horse rare Palomino (Equoria-1ipcy)', () => {
  let profile;
  let parsedName;
  const counts = new Map();
  let creamNames = 0;
  let notCreamCarrier = 0;
  let offList = 0;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Barb horse.txt');
    ({ profile } = parsed);
    parsedName = parsed.name ?? 'Barb horse';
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
      bump(`cream:${genotype.Cr_Cream}`);
      if (/Palomino/.test(phenotype.colorName)) {
        bump('palomino');
      }
      if (/Palomino|Buckskin|Smoky/.test(phenotype.colorName)) {
        creamNames++;
        if (genotype.Cr_Cream !== 'n/Cr') {
          notCreamCarrier++;
        }
      }
    }
  }, 120000);

  const share = count => (count / rolls) * 100;

  it('is the Barb horse seed', () => {
    expect(parsedName).toBe('Barb horse');
  });

  it('stores the new list and weights exactly', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.005 });
  });

  it('rolls only genotypes the seed lists, never a double Cream copy', () => {
    expect(offList).toBe(0);
    expect(counts.get('cream:Cr/Cr') ?? 0).toBe(0);
  });

  it('rolls one-copy Cream on 1 in 200 horses (was none)', () => {
    expect(Math.abs(share(counts.get('cream:n/Cr') ?? 0) - 0.5)).toBeLessThan(0.06);
  });

  it('can be born Palomino (was impossible)', () => {
    expect(counts.get('palomino') ?? 0).toBeGreaterThan(0);
    // Chestnut base 28 per cent, 55 per cent not Grey: about 0.5 x 0.28 x 0.55 = 0.077 per cent of founders.
    expect(Math.abs(share(counts.get('palomino') ?? 0) - 0.077)).toBeLessThan(0.04);
  });

  it('shows a Cream color (palomino, buckskin, smoky) only on a one-copy carrier', () => {
    expect(creamNames).toBeGreaterThan(0);
    expect(notCreamCarrier).toBe(0);
  });

  it.each([
    ['Palomino', { E_Extension: 'e/e', A_Agouti: 'a/a' }],
    ['Buckskin', { E_Extension: 'E/e', A_Agouti: 'A/a' }],
    ['Smoky Black', { E_Extension: 'E/E', A_Agouti: 'a/a' }],
  ])('names a one-copy Cream horse %s on the matching base', (name, loci) => {
    const genotype = {
      ...generateGenotype(profile, () => 0.5),
      ...loci,
      G_Gray: 'g/g',
      D_Dun: 'nd2/nd2',
      Rn_Roan: 'rn/rn',
      Cr_Cream: 'n/Cr',
    };
    const phenotype = calculateBreedPhenotype(genotype, profile, seededRng(1));
    expect(phenotype.colorName).toMatch(new RegExp(name));
  });

  it('gives Palomino, Buckskin and Smoky Black their own shade sets', () => {
    for (const color of ['Palomino', 'Buckskin', 'Smoky Black']) {
      expect(Object.keys(profile.shadeBias[color]).length).toBeGreaterThan(1);
    }
  });

  it('adds no other white, dilution or dun change and leaves the plain coat weights alone', () => {
    for (const locus of [
      'Z_Silver',
      'Ch_Champagne',
      'TO_Tobiano',
      'SW_SplashWhite',
      'O_FrameOvero',
      'W_DominantWhite',
    ]) {
      expect(profile.allowedAlleles[locus]).toHaveLength(1);
    }
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.44, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.55, 'G/g': 0.35, 'G/G': 0.1 });
    expect(profile.alleleWeights.D_Dun['D/nd1']).toBe(0.04);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
  });
});
