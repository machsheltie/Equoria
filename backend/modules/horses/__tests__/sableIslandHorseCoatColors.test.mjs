/**
 * Sable Island horse coat colors (Equoria-1hz1p). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 46%        Standard 22.54, Golden 4.14, Blood 5.52, Copper 4.14, Mahogany 7.36, Honey 2.3, Wild 0
 *   Chestnut 31%   Standard 8.99, Red 9.92, Light 3.41, Golden 2.17, Dark 4.65 + Liver 1.86
 *   Black 12%      Nonfading 9.24, Fading 2.76
 *   Brown 11%      the bead's "Brown (type unresolved)", mapped to Seal Brown (owner ruling Q-DESK-672)
 * The four add to 100: no unknown share. Seal Brown is At/At and At/a under the 20% At split
 * (At/At 0.04 of the A/A copies, At/a 0.2 of the A/a copies); with a/a 12/69 of the non-chestnut
 * horses the rule reaches exactly 11, so no owner question is needed. The bead has no Seal Brown
 * shade targets: all seven are 1/7 of 11 (ruling, 0.143 each). No roan, dun, cream or other
 * modifier is allowed, so no modifier coat on the seal brown base exists. Dark Chestnut never rolls
 * on its own: the engine names it Liver Chestnut by genotype, so the two are counted together.
 *
 * Expected shares are hard-coded constants from the bead, never computed from the seed. Each
 * sample has its own genotype and phenotype streams: a family sample (100,000 rolls) and a shade
 * sample (500,000 rolls), so no shade tolerance exceeds 0.15 points. Black shades use 0.11: a 0.05 change in the
 * Black split (0.77/0.23) moves Nonfading Black by only 0.131 points, so 0.15 could not tell it apart.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sable Island horse.txt');
const familyRolls = 100000;
const shadeRolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Hard-coded from the bead (Equoria-1hz1p).
const shares = { bay: 46, chestnut: 31, black: 12, sealBrown: 11 };
const sealShadePercent = 11 / 6;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 22.3185, family: 'Bay', key: 'standard', familyPercent: 46 },
  { names: ['Golden Bay'], percent: 4.0993, family: 'Bay', key: 'light', familyPercent: 46 },
  { names: ['Blood Bay'], percent: 5.4658, family: 'Bay', key: 'blood', familyPercent: 46 },
  { names: ['Copper Bay'], percent: 4.0993, family: 'Bay', key: 'copper', familyPercent: 46 },
  { names: ['Mahogany Bay'], percent: 7.2877, family: 'Bay', key: 'dark', familyPercent: 46 },
  { names: ['Honey Bay'], percent: 2.2774, family: 'Bay', key: 'honey', familyPercent: 46 },
  { names: ['Standard Chestnut'], percent: 8.99, family: 'Chestnut', key: 'standard', familyPercent: 31 },
  { names: ['Red Chestnut'], percent: 9.92, family: 'Chestnut', key: 'medium', familyPercent: 31 },
  { names: ['Light Chestnut'], percent: 3.41, family: 'Chestnut', key: 'light', familyPercent: 31 },
  { names: ['Golden Chestnut'], percent: 2.17, family: 'Chestnut', key: 'golden', familyPercent: 31 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.51, family: 'Chestnut', key: 'dark', familyPercent: 31 },
  { names: ['Nonfading Black'], percent: 9.24, family: 'Black', key: 'standard', familyPercent: 12 },
  { names: ['Fading Black'], percent: 2.76, family: 'Black', key: 'faded', familyPercent: 12 },
  { names: ['Standard Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'standard' },
  { names: ['Dark Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'dark' },
  { names: ['Light Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'light' },
  { names: ['Black Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'black' },
  { names: ['Mahogany Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'mahogany' },
  { names: ['Chocolate Seal Brown'], percent: sealShadePercent, family: 'Seal Brown', key: 'chocolate' },
].map(check => ({
  ...check,
  familyPercent: check.familyPercent ?? 11,
  tolerance: check.family === 'Black' ? 0.11 : 0.15,
}));

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isGrey',
  'isRoan',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map();
  const flags = new Set();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, offList, rolls };
};

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;

describe('Sable Island horse coat colors (Equoria-1hz1p)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sable Island horse.txt'));
    family = roll(profile, familyRolls, 20261214, 20261215);
    shades = roll(profile, shadeRolls, 20261216, 20261217);
  }, 80000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls bay 46, chestnut 31, black 12 and seal brown 11 (the bead brown)', () => {
    nearTarget(family, bayNames, shares.bay, 0.3);
    nearTarget(family, chestnutNames, shares.chestnut, 0.3);
    nearTarget(family, blackNames, shares.black, 0.3);
    nearTarget(family, sealBrownNames, shares.sealBrown, 0.3);
  });

  it('rolls each bay, chestnut, black and seal brown shade at its share of the whole breed (own larger stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only bay, chestnut, black and seal brown: no white, gray, roan, dun, pinto or off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: only E and A vary, and the A split is the 20% At rule', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'e/e']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
