/**
 * Bashkir horse coat colors (Equoria-ewu0q, Dot's color audit 2026-12-11). Progressive Grey was
 * absent from the seed (G/G locus fixed at g/g). The audit gives no Grey rate, so the documented
 * default is G/g 0.05, g/g 0.95 (game estimate, never shown to players). Every other weight is
 * unchanged: Roan (Rn/rn 0.15), true Dun and the E/A base mix keep their odds among non-grey
 * horses. Grey hides roan and dun, so those families read 95% of their former shares.
 *
 * Targets, as shares of the whole generated breed (a classifier by color name; the engine names
 * dun-plus-roan horses "<Dun> Roan", counted here with Roan):
 *   Grey 5.0      every "* Grey" coat
 *   Roan 14.2     Bay/Red/Blue/Seal Brown Roan and the Dun Roans
 *   Dun 8.1       Bay Dun, Red Dun, Grulla, Seal Dun (no roan)
 *   Bay 33.05     every bay and seal brown coat (Q-DESK-672: seal brown joined the bay family)
 *   Chestnut 25.45 (Dark and Liver together)     Black 14.2 (plain black, not Black Seal Brown)
 * Tolerances are far smaller than the shift a 0.05 change of the Grey, Roan or base weights would
 * cause (Grey 0.05 weight = 5 points; Roan 0.05 weight = about 4 points).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bashkir horse.txt');
const rolls = 100000;

describe('Bashkir horse coat colors (Equoria-ewu0q)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bashkir horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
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

  const names = test => [...counts.keys()].filter(test);
  const isGrey = n => n.endsWith('Grey');
  const isRoan = n => !isGrey(n) && n.includes('Roan');
  const isDun = n => !isGrey(n) && !isRoan(n) && /Dun|Grulla/.test(n);
  const isBay = n => !isGrey(n) && !isRoan(n) && !isDun(n) && (n.includes('Bay') || n.includes('Seal'));
  const isChestnut = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Chestnut');
  const isBlack = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Black') && !n.includes('Seal');
  const percent = list => (list.reduce((sum, name) => sum + counts.get(name), 0) / rolls) * 100;
  const near = (test, target, tolerance) =>
    expect([target, Math.abs(percent(names(test)) - target) < tolerance]).toEqual([target, true]);

  it('rolls progressive Grey at about 5 percent (the documented default)', () => {
    near(isGrey, 5.0, 0.35);
    expect(names(isGrey).length).toBeGreaterThan(0);
  });

  it('keeps Roan, true Dun and the base families at their shares among non-grey horses', () => {
    near(isRoan, 14.2, 0.4);
    near(isDun, 8.1, 0.4);
    near(isBay, 33.05, 0.5);
    near(isChestnut, 25.45, 0.5);
    near(isBlack, 14.2, 0.4);
  });

  it('still rolls Grulla, mouse-family dun and classic Roan (nothing replaced)', () => {
    expect(counts.get('Grulla')).toBeGreaterThan(0);
    expect(counts.get('Bay Roan')).toBeGreaterThan(0);
    expect(counts.get('Red Roan')).toBeGreaterThan(0);
    expect(counts.get('Blue Roan')).toBeGreaterThan(0);
  });

  it('rolls every coat as one of the named families and no pattern flags', () => {
    const other = names(n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isBay(n) && !isChestnut(n) && !isBlack(n));
    expect(other).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('seeds Grey as G/g 0.05 and g/g 0.95 and leaves cream, silver and champagne out', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.05, 4);
    expect(profile.alleleWeights.G_Gray['g/g']).toBeCloseTo(0.95, 4);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
  });
});
