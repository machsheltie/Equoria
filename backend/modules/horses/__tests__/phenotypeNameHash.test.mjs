/**
 * Names picked from the genotype hash (Equoria-mgw17). The hash used to ignore the case of an
 * allele (upper and lower case letters differ by 32, and 32 * 33^k is a multiple of 8), so a breed
 * whose genotypes differ only by case got one Appaloosa pattern name, a few grey names and one of
 * the two Chestnut dark names. These tests drive the real generator and color engine with each
 * breed's real seed file profile and a seeded RNG, so every run checks the same reproducible sample.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import {
  calculatePhenotype,
  calculateBreedPhenotype,
  greyColorNames,
} from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { thirteenNames, leopardGroup } from './leopardSpellings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');
const rolls = 20000;

function rollBreed(fileName, seed) {
  const { profile } = parseBreedSourceFile(readFileSync(join(breedsDir, fileName), 'utf8'), fileName);
  const rng = seededRng(seed);
  const names = new Map();
  const genotypes = [];
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    names.set(phenotype.colorName, (names.get(phenotype.colorName) ?? 0) + 1);
    if (i < 200) {
      genotypes.push(genotype);
    }
  }
  return { names, genotypes };
}

describe('names picked from the genotype hash (Equoria-mgw17)', () => {
  it('names every Appaloosa pattern for an LP + PATN1 breed', () => {
    const { names } = rollBreed('AraAppaloosa.txt', 20261211);
    // Equoria-yew2m: the two lists are gone from the game, so the names are written out by hand.
    for (const name of thirteenNames) {
      expect(names.get(name) ?? 0).toBeGreaterThan(0);
    }
    // Q-DESK-1252 (Equoria-2shnm; it authorises changing this check). Old contract: the hash spread the
    // patterned names, none above 40 in 100. New: the genes do. Of the 86 leopards in 100, 70 have one
    // LP copy and 16 two, and 85 in 100 have PATN1.
    // Equoria-yew2m, the LP dosage plan Codex approved on 2026-12-29 (D1; it authorises the Snowcap number). Old
    // contract: 70 in 100 of two copies without PATN1. New: 60, as Blanket has for one copy.
    const share = name => ((names.get(name) ?? 0) / rolls) * 100;
    for (const [name, percent] of [
      // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
      // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
      ['Leopard', 0.7 * 70 * (0.85 * 0.8 + 0.15 * 0.05)],
      ['Near Leopard', 0.25 * 70 * (0.85 * 0.8 + 0.15 * 0.05)],
      ['Peacock Leopard', 0.05 * 70 * (0.85 * 0.8 + 0.15 * 0.05)],
      ['Blanket', 70 * (0.85 * 0.15 + 0.15 * 0.6)],
      ['Fewspot Leopard', 16 * (0.85 * 0.8 + 0.15 * 0.05)],
      ['Snowcap', 16 * (0.85 * 0.15 + 0.15 * 0.6)],
    ]) {
      expect([name, Math.abs(share(name) - percent) < 1.5]).toEqual([name, true]);
    }
    const together = leopardGroup.reduce((sum, name) => sum + share(name), 0);
    expect(Math.abs(together - 70 * (0.85 * 0.8 + 0.15 * 0.05))).toBeLessThan(1.5);
  });

  it('names every grey of the list', () => {
    const { names } = rollBreed('Lipizzan.txt', 20261211);
    const greys = new Set(greyColorNames);
    const total = [...greys].reduce((sum, name) => sum + (names.get(name) ?? 0), 0);
    for (const name of greys) {
      expect(names.get(name) ?? 0).toBeGreaterThan(0);
      expect(names.get(name) / total).toBeLessThan(0.4);
    }
  });

  it('picks both Chestnut names for the dark shade', () => {
    const { names } = rollBreed('American Saddlebred.txt', 20261211);
    const dark = names.get('Dark Chestnut') ?? 0;
    const liver = names.get('Liver Chestnut') ?? 0;
    expect(dark).toBeGreaterThan(0);
    expect(liver).toBeGreaterThan(0);
    expect(dark / (dark + liver)).toBeGreaterThan(0.1);
    expect(dark / (dark + liver)).toBeLessThan(0.9);
  });

  it('is deterministic: the same genotype gives the same phenotype', () => {
    const { genotypes } = rollBreed('AraAppaloosa.txt', 77);
    for (const genotype of genotypes) {
      expect(calculatePhenotype(genotype)).toEqual(calculatePhenotype({ ...genotype }));
    }
    const appaloosa = { LP_LeopardComplex: 'LP/lp', PATN1_Pattern1: 'PATN1/patn1' };
    expect(calculatePhenotype(appaloosa).colorName).toBe(calculatePhenotype(appaloosa).colorName);
  });
});
