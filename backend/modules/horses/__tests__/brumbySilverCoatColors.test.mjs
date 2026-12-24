/**
 * Brumby silver, called Taffy in Australia (Equoria-rviel).
 *
 * Owner ruling Q-DESK-762 B (2026-12-14): a very rare Silver roll among starting Brumbies, about 1 in 500
 * (0.2 per cent of founders; Dot's color audit found Taffy documented but gave no rate), single copy only (no Z/Z).
 * Hidden carriers on chestnut count, as for the Saddlebred (Q-DESK-644). Silver colors take the shade sets the
 * other breeds use for them (Silver Bay, Black, Buckskin and Grulla the common 30/40/30 and 50/50 sets; the rest
 * the sets the Saddlebred already carries). Nothing else about the Brumby changes.
 *
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they
 * authorise changing this test).
 * Old contract: Silver Seal, Silver Smoky Black, Silver Perlino and Silver Smoky Cream had the Saddlebred's older words.
 * New contract: three words each; Silver Seal keeps its even thirds and the other three take the common 30/40/30.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a seeded RNG.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, calculatePhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Brumby.txt');
const { profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Brumby.txt');

describe('Brumby silver (Equoria-rviel, Q-DESK-762 B)', () => {
  const rolls = 400000;
  let carriers = 0;
  let chestnutCarriers = 0;
  let chestnuts = 0;
  let homozygous = 0;

  beforeAll(() => {
    const rng = seededRng(20261217);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const isChestnut = genotype.E_Extension === 'e/e';
      if (isChestnut) {
        chestnuts++;
      }
      if (genotype.Z_Silver === 'Z/n') {
        carriers++;
        if (isChestnut) {
          chestnutCarriers++;
        }
      }
      if (genotype.Z_Silver === 'Z/Z') {
        homozygous++;
      }
    }
  });

  it('allows only n/n and Z/n, weighted 0.998 and 0.002', () => {
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.998, 'Z/n': 0.002 });
  });

  it('makes about 1 in 500 founders silver carriers, never Z/Z', () => {
    expect(homozygous).toBe(0);
    expect(carriers / rolls).toBeGreaterThan(0.0016);
    expect(carriers / rolls).toBeLessThan(0.0024);
  });

  it('counts hidden carriers on chestnut at the same rate as on any other base', () => {
    expect(chestnutCarriers).toBeGreaterThan(0);
    expect(chestnutCarriers / chestnuts).toBeGreaterThan(0.0012);
    expect(chestnutCarriers / chestnuts).toBeLessThan(0.0032);
    const chestnut = calculatePhenotype({ E_Extension: 'e/e', A_Agouti: 'A/a', Z_Silver: 'Z/n' });
    expect(chestnut.colorName).toBe('Standard Chestnut');
  });

  it('changes no other locus and no other allowed pair, beyond the Wild Bay pairs every bay breed now has', () => {
    expect(profile.allowedAlleles).toEqual({
      E_Extension: ['e/e', 'E/e', 'E/E'],
      A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
      Cr_Cream: ['n/n', 'n/Cr', 'Cr/Cr'],
      D_Dun: ['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
      Z_Silver: ['n/n', 'Z/n'],
      Ch_Champagne: ['n/n'],
      G_Gray: ['g/g', 'G/g', 'G/G'],
      Rn_Roan: ['rn/rn', 'Rn/rn'],
      W_DominantWhite: ['w/w'],
      TO_Tobiano: ['to/to', 'TO/to'],
      O_FrameOvero: ['n/n', 'O/n'],
      SB1_Sabino1: ['n/n', 'SB1/n'],
      SW_SplashWhite: ['n/n'],
      LP_LeopardComplex: ['lp/lp'],
      PATN1_Pattern1: ['patn1/patn1'],
      EDXW: ['n/n'],
      MFSD12_Mushroom: ['N/N'],
      Prl_Pearl: ['n/n'],
      BR1_Brindle1: ['n/n'],
    });
    const { Z_Silver: silver, ...others } = profile.alleleWeights;
    expect(silver).toEqual({ 'n/n': 0.998, 'Z/n': 0.002 });
    expect(others).toEqual({
      E_Extension: { 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 },
      A_Agouti: {
        'a/a': 0.35,
        'A/a': 0.3168,
        'A/A': 0.1584,
        'A/At': 0.08,
        'At/At': 0.01,
        'At/a': 0.08,
        'A+/A': 0.0016,
        'A+/a': 0.0032,
      },
      Cr_Cream: { 'n/n': 0.92, 'n/Cr': 0.07, 'Cr/Cr': 0.01 },
      D_Dun: { 'D/nd1': 0.04, 'D/nd2': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.14, 'nd2/nd2': 0.68 },
      Ch_Champagne: { 'n/n': 1 },
      G_Gray: { 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 },
      Rn_Roan: { 'rn/rn': 0.92, 'Rn/rn': 0.08 },
      W_DominantWhite: { 'w/w': 1 },
      TO_Tobiano: { 'to/to': 0.96, 'TO/to': 0.04 },
      O_FrameOvero: { 'n/n': 0.98, 'O/n': 0.02 },
      SB1_Sabino1: { 'n/n': 0.94, 'SB1/n': 0.06 },
      SW_SplashWhite: { 'n/n': 1 },
      LP_LeopardComplex: { 'lp/lp': 1 },
      PATN1_Pattern1: { 'patn1/patn1': 1 },
      EDXW: { 'n/n': 1 },
      MFSD12_Mushroom: { 'N/N': 1 },
      Prl_Pearl: { 'n/n': 1 },
      BR1_Brindle1: { 'n/n': 1 },
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.12, pangare: 0.12, rabicano: 0.08 });
  });
});

const bayShades = { light: 0.3, standard: 0.4, dark: 0.3 };
const sealShades = { light: 0.333, standard: 0.333, dark: 0.333 };
const blackShades = { light: 0.3, standard: 0.4, dark: 0.3 };
const silverBlackShades = { light: 0.3, standard: 0.4, dark: 0.3 };
const silverSets = {
  'Silver Bay': bayShades,
  'Silver Black': silverBlackShades,
  'Silver Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Seal': sealShades,
  'Silver Smoky Black': blackShades,
  'Silver Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Smoky Cream': { light: 0.3, standard: 0.4, dark: 0.3 },
};

// A genotype that makes each silver color (colorName before a family word is added).
const genotypes = {
  'Silver Bay': { A_Agouti: 'A/a' },
  'Silver Black': { A_Agouti: 'a/a' },
  'Silver Buckskin': { A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
  'Silver Grulla': { A_Agouti: 'a/a', D_Dun: 'D/nd2' },
  'Silver Seal': { A_Agouti: 'At/a' },
  'Silver Smoky Black': { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
  'Silver Perlino': { A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' },
  'Silver Smoky Cream': { A_Agouti: 'a/a', Cr_Cream: 'Cr/Cr' },
};

describe('Brumby silver shade sets (Equoria-rviel, Q-DESK-762 B)', () => {
  it.each(Object.keys(silverSets))('%s has the shade set other breeds use and rolls exactly it', colorName => {
    expect(profile.shadeBias[colorName]).toEqual(silverSets[colorName]);
    const genotype = { E_Extension: 'E/e', Z_Silver: 'Z/n', ...genotypes[colorName] };
    expect(calculatePhenotype(genotype, null, null).colorName).toBe(colorName);

    const shades = Object.keys(silverSets[colorName]);
    const rng = seededRng(20261217 + colorName.length);
    const total = 30000;
    const counts = new Map();
    for (let i = 0; i < total; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      expect(phenotype.colorName).toBe(colorName);
      counts.set(phenotype.shade, (counts.get(phenotype.shade) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual([...shades].sort());
    for (const [shade, count] of counts) {
      const expected = total * silverSets[colorName][shade];
      expect(count).toBeGreaterThan(expected * 0.9);
      expect(count).toBeLessThan(expected * 1.1);
    }
  });

  it('keeps every existing non-silver shade set and adds one for each combined coat (Equoria-j6cg4)', () => {
    expect(Object.keys(profile.shadeBias).filter(name => !name.startsWith('Silver '))).toEqual([
      'Chestnut',
      'Bay',
      'Seal Brown',
      'Black',
      'Palomino',
      'Buckskin',
      'Smoky Black',
      'Cremello',
      'Perlino',
      'Smoky Cream',
      'Grulla',
      'Red Dun',
      'Bay Dun',
      'Red Roan',
      'Blue Roan',
      'Seal Buckskin',
      'Red Dun Roan',
      'Dunalino',
      'Palomino Roan',
      'Cremello Dun',
      'Grulla Roan',
      'Smoky Grulla',
      'Smoky Cream Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Dunskin',
      'Buckskin Roan',
      'Perlino Dun',
      'Perlino Roan',
      'Seal Dun',
      'Seal Brown Roan',
      'Seal Brown Dunskin',
      'Seal Perlino',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
  });
});
