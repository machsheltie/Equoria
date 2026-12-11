/**
 * Bosnian Mountain Horse coat colors (Equoria-6q7fq, Dot's color audit 2026-12-11).
 * Old contract: 26% progressive Grey, true Dun only as D/nd1 at 3% (about 3% of horses).
 * New contract: no Grey (both breed standards contradict it) and the documented true-Dun route restored:
 * about 15% of horses carry one true Dun allele, 13 points paired with the non-dun allele that lacks
 * primitive markings (D/nd2) and 2 points with the primitive-marking non-dun (D/nd1). Chestnut,
 * markings and the dark-base reweight are untouched (owner ruling and Q-DESK-682 pending), so the
 * other families only rescale with the Grey that left.
 *
 * Targets, as shares of the whole generated breed (a classifier by color name; Seal Brown counts apart
 * from Bay, Q-DESK-672):
 *   Grey 0      Dun 15.0 (Bay Dun 7.2, Grulla 3.7, Red Dun 3.0, Seal Dun 1.15)
 *   Bay 40.75   Seal Brown 6.8   Chestnut 17.0 (Dark and Liver together)   Black 20.4
 * Tolerances are far smaller than the shift a 0.05 change of the Dun weight causes (about 5 points).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs,
 * so every run checks the same reproducible sample. Genotypes and shade rolls use separate streams.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bosnian Mountain Horse.txt');
const rolls = 100000;

describe('Bosnian Mountain Horse coat colors (Equoria-6q7fq)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bosnian Mountain Horse.txt'));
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

  const names = test => [...counts.keys()].filter(test);
  const isGrey = n => n.endsWith('Grey');
  const isRoan = n => !isGrey(n) && n.includes('Roan');
  const isDun = n => !isGrey(n) && !isRoan(n) && /Dun|Grulla/.test(n);
  const isSeal = n => !isGrey(n) && !isRoan(n) && !isDun(n) && (n.includes('Seal') || n === 'Sealskin');
  const isBay = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Bay');
  const isChestnut = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Chestnut');
  const isBlack = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Black');
  const percent = list => (list.reduce((sum, name) => sum + counts.get(name), 0) / rolls) * 100;
  const near = (test, target, tolerance) =>
    expect([target, Math.abs(percent(names(test)) - target) < tolerance]).toEqual([target, true]);
  const only = list => n => list.includes(n);

  it('rolls no Grey at all (both breed standards contradict it)', () => {
    expect(names(isGrey)).toEqual([]);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
  });

  it('rolls true Dun in about 15 of 100 horses', () => {
    near(isDun, 15.0, 0.3);
    near(only(['Bay Dun']), 7.2, 0.3);
    near(only(['Grulla']), 3.7, 0.25);
    near(only(['Red Dun']), 3.0, 0.25);
    near(only(['Seal Dun']), 1.15, 0.15);
  });

  it('rolls the base families at their shares (bay 40.75, seal brown 6.8, chestnut 17.0, black 20.4)', () => {
    near(isBay, 40.75, 0.5);
    near(isSeal, 6.8, 0.3);
    near(isChestnut, 17.0, 0.4);
    near(isBlack, 20.4, 0.4);
  });

  it('rolls every coat as one of the named families and no pattern flags', () => {
    const other = names(
      n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && !isBay(n) && !isChestnut(n) && !isBlack(n),
    );
    expect(other).toEqual([]);
    expect(names(isRoan)).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('seeds true Dun as D/nd1 0.02 and D/nd2 0.13, with no two-copy Dun and the non-dun pairs sharing 0.85', () => {
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    const weights = profile.alleleWeights.D_Dun;
    expect(weights['D/nd1']).toBeCloseTo(0.02, 4);
    expect(weights['D/nd2']).toBeCloseTo(0.13, 4);
    expect(weights['nd1/nd1'] + weights['nd1/nd2'] + weights['nd2/nd2']).toBeCloseTo(0.85, 4);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });
});
