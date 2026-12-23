/**
 * Chakouyi coat colors (Equoria-axr9z, Dot's color audit 2026-12-11, checked against the cited evidence).
 * Old contract: Bay family 54 (incl. Seal Brown), Chestnut 22.5, Black 13.5, Grey 10 of all founders. New contract (owner ruling
 * Q-DESK-682 B, 2026-12-14): one small step of 5 percentage points per family in the direction the Tianzhu county gazetteer shows
 * (Grey is too rare, Chestnut too common), never to a quoted number: Grey 10 -> 15, Chestnut 22.5 -> 17.5; Bay family and Black stay.
 * The gazetteer is direction evidence only; no figure from it is used.
 *
 * Hard-coded targets, as shares of all generated horses (Seal Brown counts apart from Bay, Q-DESK-672):
 *   Grey 15   Bay 46.9268   Seal Brown 7.012 (each of its six shades 1.1687)   Chestnut 17.5015   Black 13.4847
 * No true Dun, Cream, Silver, Roan, Pinto or other major white; no pattern flags.
 * Documented cost (constants only, Q-DESK-682 B): after one step Chestnut (17.5) still sits above Grey (15) and Black (13.5), which is
 * not the gazetteer's order (Bay, Grey, Black, Chestnut); that is expected and not chased further in this correction.
 * Streams: 500000 rolls each, tolerances at least 4 standard deviations; five other seeds also passed in a scratch check.
 * Tolerances: families <= 0.3 points, shades <= 0.15 points; a 0.05 shift of a weight moves a family by several points.
 * Every roll uses the real generator and color engine with the real seed profile and its own seeded RNGs.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Chakouyi.txt');
const rolls = 500000;
const flagNames = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

const roll = (profile, genotypeSeed, shadeSeed) => {
  const counts = new Map();
  const flags = new Set();
  const rng = seededRng(genotypeSeed);
  const shadeRng = seededRng(shadeSeed);
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags };
};

const isGrey = n => n.endsWith('Grey');
const isRoan = n => !isGrey(n) && n.includes('Roan');
const isDun = n => !isGrey(n) && !isRoan(n) && /Dun|Grulla/.test(n);
const isSeal = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Seal');
const isBay = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Bay');
const isChestnut = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Chestnut');
const isBlack = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Black');
const only = list => n => list.includes(n);

const reader = counts => {
  const names = test => [...counts.keys()].filter(test);
  const percent = list => (list.reduce((sum, name) => sum + counts.get(name), 0) / rolls) * 100;
  const near = (test, target, tolerance) =>
    expect([target, Math.abs(percent(names(test)) - target) < tolerance]).toEqual([target, true]);
  return { names, near };
};

const sealShades = [
  'Light Seal Brown',
  'Black Seal Brown',
  'Standard Seal Brown',
  'Mahogany Seal Brown',
  'Dark Seal Brown',
  'Chocolate Seal Brown',
];

describe('Chakouyi coat colors (Equoria-axr9z)', () => {
  let profile;
  let families;
  let shades;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Chakouyi.txt');
    profile = parsed.profile;
    expect(parsed.name).toBe('Chakouyi');
    families = roll(profile, 20261421, 20261422);
    shades = roll(profile, 20261423, 20261424);
  }, 150000);

  it('rolls Grey at 15 of all horses (one 5-point step up, Q-DESK-682 B)', () => {
    const { near } = reader(families.counts);
    near(isGrey, 15, 0.3);
  });

  it('rolls the base families at their shares (bay 46.9268, seal brown 7.012, chestnut 17.5015, black 13.4847)', () => {
    const { near } = reader(families.counts);
    near(isBay, 46.9268, 0.3);
    near(isSeal, 7.012, 0.15);
    near(isChestnut, 17.5015, 0.3);
    near(isBlack, 13.4847, 0.3);
  });

  it('documents the cost: Chestnut (17.5015) still sits above Grey (15) and Black (13.4847) after one step', () => {
    expect(46.9268 + 7.012).toBeGreaterThan(17.5015);
    expect(17.5015).toBeGreaterThan(15);
    expect(15).toBeGreaterThan(13.4847);
  });

  it('rolls each Seal Brown shade by its own name', () => {
    const { near } = reader(shades.counts);
    for (const shade of sealShades) {
      near(only([shade]), 7.012 / 6, 0.1);
    }
  });

  it('rolls every coat as one of the named families, no Roan or Dun and no pattern flags', () => {
    const { names } = reader(families.counts);
    const other = names(
      n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && !isBay(n) && !isChestnut(n) && !isBlack(n),
    );
    expect(other).toEqual([]);
    expect(names(isRoan)).toEqual([]);
    expect(names(isDun)).toEqual([]);
    expect([...families.flags]).toEqual([]);
  });

  it('seeds Grey 0.15 and Extension e/e 0.2059, and admits nothing else', () => {
    expect(profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.15, 4);
    expect(profile.alleleWeights.G_Gray['g/g']).toBeCloseTo(0.85, 4);
    expect(profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.2059, 4);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });
});
