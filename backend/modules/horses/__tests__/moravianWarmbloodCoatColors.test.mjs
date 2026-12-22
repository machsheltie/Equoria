/**
 * Moravian Warmblood coat colors (Equoria-skpgf). The bead's targets (the Moravsky teplokrevnik
 * studbook; game estimates, never observations, never shown to players), as shares of all generated
 * horses, in exclusive categories that sum to 100:
 *   Bay 47%        Standard 23.03, Golden 4.23, Blood 5.64, Copper 4.23, Mahogany 7.52, Honey 2.35, Wild 0
 *   Chestnut 40%   Standard 11.6, Red 12.8, Light 4.4, Golden 2.8, Dark 6 + Liver 2.4
 *   Gray 7%        every gray coat together
 *   Black 6%       Nonfading 4.62, Fading 1.38
 * Loci are solved in order, each from the horses the earlier ones left: gray (G/g 0.07; gray hides the
 * base coat), then on the other 93 points e/e 40 / 93 and a/a 6 / 53 of the non-chestnut horses.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 20 percent of the A copies are At. Seal brown is At/At and
 * At/a: 12 percent of the bay family, counted inside Bay (5.64 of the 47); the named bay shades keep
 * 0.88 of each target. No roan, dun, cream, silver, champagne, pinto or leopard allele is allowed, so
 * no modifier coat on the seal brown base (Seal Brown Roan, Seal Dun ...) can occur; the test proves
 * only the named coats roll. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut
 * by genotype, so the two are tested together. Wild Bay has no shade weight, so it never rolls.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-skpgf) and the ruled
 * 0.88 / 0.12 seal split, never read from the shadeBias or alleleWeights under test, so a wrong weight
 * copied into the seed and migration fails here. One sample of 100,000 rolls checks the named coats and
 * flags; family shares are counted on a stream of their own (one million rolls) and the shade names of
 * each family are drawn on a stream of their own per family. Every shade tolerance is at most 0.15 and
 * smaller than the shift a 0.05 change in that shade's own weight would cause (the last test proves it).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Moravian Warmblood.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Whole-breed family percents from the bead (Bay includes its seal brown horses).
const familyPercent = { Bay: 47, Chestnut: 40, Black: 6 };
const grayPercent = 7;
// Ruled seal brown split of the bay family (Equoria-2raf5): the named bay shades keep 0.88.
const bayKept = 0.88;
const sealFamilyPercent = familyPercent.Bay * (1 - bayKept);

// Hard-coded shade targets from bead Equoria-skpgf (percentages of all generated horses).
const beadShade = {
  'Standard Bay': 22.8416,
  'Golden Bay': 4.1954,
  'Blood Bay': 5.5939,
  'Copper Bay': 4.1954,
  'Mahogany Bay': 7.4585,
  'Honey Bay': 2.3308,
  'Standard Chestnut': 11.6,
  'Red Chestnut': 12.8,
  'Light Chestnut': 4.4,
  'Golden Chestnut': 2.8,
  'Dark Chestnut': 4.2,
  'Liver Chestnut': 4.2,
  'Nonfading Black': 4.62,
  'Fading Black': 1.38,
};
// Each shade check: the names counted, the family stream, the shadeBias map and key whose weight sets
// it, the expected percent of the whole breed, the family scale and the tolerance in points (none above
// 0.15; the proof test checks each is smaller than a 0.05 weight change would shift it).
const shadeChecks = [
  ...[
    ['Standard Bay', 'standard'],
    ['Golden Bay', 'light'],
    ['Blood Bay', 'blood'],
    ['Copper Bay', 'copper'],
    ['Mahogany Bay', 'dark'],
    ['Honey Bay', 'honey'],
  ].map(([name, key]) => ({
    names: [name],
    family: 'Bay',
    map: 'Bay',
    key,
    percent: beadShade[name] * bayKept,
    scale: familyPercent.Bay * bayKept,
    tolerance: 0.1,
  })),
  ...[
    [['Standard Chestnut'], 'standard'],
    [['Red Chestnut'], 'medium'],
    [['Light Chestnut'], 'light'],
    [['Golden Chestnut'], 'golden'],
    [['Dark Chestnut', 'Liver Chestnut'], 'dark'],
  ].map(([names, key]) => ({
    names,
    family: 'Chestnut',
    map: 'Chestnut',
    key,
    percent: names.reduce((sum, name) => sum + beadShade[name], 0),
    scale: familyPercent.Chestnut,
    tolerance: 0.1,
  })),
  ...[
    ['Nonfading Black', 'standard'],
    ['Fading Black', 'faded'],
  ].map(([name, key]) => ({
    names: [name],
    family: 'Black',
    map: 'Black',
    key,
    percent: beadShade[name],
    scale: familyPercent.Black,
    tolerance: 0.05,
  })),
  ...sealBrownNames.map((name, index) => ({
    names: [name],
    family: 'Bay',
    map: 'Seal Brown',
    key: sealKeys[index],
    percent: sealFamilyPercent / 6,
    scale: sealFamilyPercent,
    tolerance: 0.05,
  })),
];

const isGray = genotype => genotype.G_Gray.includes('G');
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
const inFamily = {
  Bay: genotype => !isGray(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => !isGray(genotype) && chestnutBase(genotype),
  Black: genotype => !isGray(genotype) && blackBase(genotype),
};

describe('Moravian Warmblood coat colors (Equoria-skpgf)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let offList = 0;
  let grayWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Moravian Warmblood.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214841);
    const shadeRng = seededRng(20261214842);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'isRoan',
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
      if (Boolean(phenotype.isGrey) !== isGray(genotype)) {
        categoryMismatches++;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214843);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214844 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      for (const [family, belongs] of Object.entries(inFamily)) {
        if (belongs(genotype)) {
          const name = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
          families[family].horses++;
          families[family].counts.set(name, (families[family].counts.get(name) ?? 0) + 1);
        }
      }
    }
  }, 180000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
  // Whole-breed share of some names: their share of the horses of the family times the family percent.
  const measured = (names, family, scale) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) * scale;
  const checkShades = family => {
    for (const check of shadeChecks.filter(c => c.family === family && c.map === family)) {
      expect([
        check.names,
        Math.abs(measured(check.names, family, familyPercent[family]) - check.percent) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats and the grays, with no pattern flags and every genotype on the allowed list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    expect(offList).toBe(0);
  });

  it('rolls gray 7, bay (with seal brown) 47, chestnut 40 and black 6 of all horses', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - grayPercent)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Bay') - familyPercent.Bay)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - familyPercent.Chestnut)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Black') - familyPercent.Black)).toBeLessThan(0.15);
  });

  it('counts seal brown inside bay (12 percent of the family, 5.64 of all horses)', () => {
    expect(Math.abs(measured(sealBrownNames, 'Bay', familyPercent.Bay) - sealFamilyPercent)).toBeLessThan(0.1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(400000);
    checkShades('Bay');
  });

  it('rolls each seal brown shade at one sixth of the seal brown share', () => {
    for (const check of shadeChecks.filter(c => c.map === 'Seal Brown')) {
      expect([
        check.names,
        Math.abs(measured(check.names, 'Bay', familyPercent.Bay) - check.percent) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 8.4 of the bead)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(300000);
    checkShades('Chestnut');
  });

  it('rolls the black shades at 4.62 nonfading and 1.38 fading of the bead', () => {
    expect(families.Black.horses).toBeGreaterThan(40000);
    checkShades('Black');
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, map, key, scale } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[map];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color and gray, with At and no roan, dun, cream or pinto', () => {
    const open = ['E_Extension', 'A_Agouti', 'G_Gray'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
