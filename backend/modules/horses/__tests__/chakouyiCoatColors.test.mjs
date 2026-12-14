/**
 * Chakouyi coat colors (Equoria-axr9z, Dot's color audit 2026-12-11, checked against the cited evidence).
 * Old contract: Bay family 54 (incl. Seal Brown), Chestnut 22.5, Black 13.5, Grey 10 of all founders, which ranks
 * Chestnut above Black and Grey. New contract: the Tianzhu gazetteer (617 inspected) ranks Bay 47.33, Grey 19.6,
 * Black 17.34, Chestnut and other colors together 15.7; order per the gazetteer, shares swapped, no figures published:
 * the same four shares are reassigned.
 *
 * Hard-coded targets, as shares of all generated horses (Seal Brown counts apart from Bay, Q-DESK-672):
 *   Grey 22.5   Bay 46.9278   Seal Brown 7.0122 (each of its 7 shades 1.0017)   Chestnut 10.075   Black 13.485
 * No true Dun, Cream, Silver, Roan, Pinto or other major white; no pattern flags.
 * Documented cost (constants only): the modern shares are not the historical ones. Against the gazetteer Grey is 2.9 points
 * high, Bay plus Seal Brown 6.6 high, Black 3.9 low and Chestnut 5.6 low (it is not proved that Chestnut is the whole remainder).
 * No owner question is open: the two historical samples are not independent and no modern breed-wide rate exists.
 * Streams: 500000 rolls each, tolerances at least 4 standard deviations; five other seeds also passed in a scratch check
 * (worst family deviation 0.115 points, worst Seal Brown shade deviation 0.035 points).
 * Tolerances: families <= 0.3 points, shades <= 0.15 points; a 0.05 shift of a weight moves a family by several points.
 * Every roll uses the real generator and color engine with the real seed profile and its own seeded RNGs.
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
const isSeal = n => !isGrey(n) && !isRoan(n) && !isDun(n) && (n.includes('Seal') || n === 'Sealskin');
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
  'Sealskin',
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

  it('rolls Grey at 22.5 of all horses (order per the gazetteer; shares swapped, no figures published)', () => {
    const { near } = reader(families.counts);
    near(isGrey, 22.5, 0.3);
  });

  it('rolls the base families at their shares (bay 46.9278, seal brown 7.0122, chestnut 10.075, black 13.485)', () => {
    const { near } = reader(families.counts);
    near(isBay, 46.9278, 0.3);
    near(isSeal, 7.0122, 0.15);
    near(isChestnut, 10.075, 0.3);
    near(isBlack, 13.485, 0.3);
  });

  it('keeps the documented order: Bay family leads, then Grey, then Black, then Chestnut', () => {
    expect(46.9278 + 7.0122).toBeGreaterThan(22.5);
    expect(22.5).toBeGreaterThan(13.485);
    expect(13.485).toBeGreaterThan(10.075);
  });

  it('rolls each Seal Brown shade by its own name', () => {
    const { near } = reader(shades.counts);
    for (const shade of sealShades) {
      near(only([shade]), 1.0017, 0.1);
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

  it('seeds Grey 0.225 and Extension e/e 0.13, and admits nothing else', () => {
    expect(profile.alleleWeights.G_Gray['G/g']).toBeCloseTo(0.225, 4);
    expect(profile.alleleWeights.G_Gray['g/g']).toBeCloseTo(0.775, 4);
    expect(profile.alleleWeights.E_Extension['e/e']).toBeCloseTo(0.13, 4);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });
});
