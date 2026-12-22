/**
 * Batak pony coat colors (Equoria-lkcx0). The bead's targets (game estimates; never shown to
 * players), as shares of all generated horses, in exclusive categories that sum to 100:
 *   Bay 51%        Standard 22.95, Golden 2.04, Blood 4.08, Copper 3.06, Mahogany 17.34, Honey 1.53, Wild 0
 *   Chestnut 19%   Standard 5.51, Red 6.08, Light 2.09, Golden 1.33, Dark 2.85 + Liver 1.14
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Gray 9%        every gray coat together
 *   Dun 6%         every dun coat together (Bay Dun, Seal Dun, Grulla, Red Dun)
 *   Unknown 5%     an unresolved phenotype: never rolled, so every other target is divided by 0.95
 * The breed therefore rolls bay 53.68, chestnut 20, black 10.53, gray 9.47 and dun 6.32 of all horses
 * and each shade at its bead share divided by 0.95. Solved in order: gray (G/g 0.0947 = 9 / 95), dun
 * (D/nd2 0.0698 = 6 / 95 of the horses that are not gray; gray hides dun), then on the 80 resolved
 * points the non-dun horses are e/e 0.2375 (19 / 80) and a/a 0.1639 (10 / 61 of the non-chestnut
 * horses). Dun shows on every base, so the dun horses split like the base mix: Bay Dun and Seal Dun
 * 51 / 80, Red Dun 19 / 80, Grulla 10 / 80.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 20 percent of the A copies are At (A/A 0.2675, A/At 0.1338,
 * At/At 0.0168, A/a 0.3344, At/a 0.0836, a/a 0.1639). Seal brown is At/At and At/a: 12 percent of the
 * bay family, counted inside Bay; the named bay shades keep 0.88 of each target. Dun on a seal brown
 * base is Seal Dun (its own name), counted in the dun family and tested here as 0.12 of the bay-based
 * dun horses. Gray hides the base coat. No cream, roan, tobiano, silver or champagne, so no coat the
 * bead does not list can roll. Dark Chestnut never rolls on its own: the engine names it Liver
 * Chestnut by genotype, so the two are tested together. Wild Bay has no shade weight, so it never
 * rolls. The research gives no dun shade split, so each dun coat has one shade.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-lkcx0), the 0.95
 * resolved share and the ruled 0.88 / 0.12 seal split, never read from the shadeBias or alleleWeights
 * under test, so a wrong weight copied into the seed and migration fails here. Category shares are
 * counted on a stream of their own (one million rolls); dun names are drawn on a stream of their own;
 * shade names are drawn on a stream of their own per family (the plain horses of the family only). The
 * last test proves every shade tolerance is at most 0.15 and smaller than the shift a 0.05 change in
 * that shade's own weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Batak pony.txt');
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
const dunNames = ['Bay Dun', 'Seal Dun', 'Grulla', 'Red Dun'];

// The bead's Unknown 5 percent is never rolled: every other target is divided by this share.
const resolved = 0.95;
// Whole-breed family percents from the bead (Bay includes its seal brown horses).
const familyPercent = { Bay: 51 / resolved, Chestnut: 19 / resolved, Black: 10 / resolved };
const grayPercent = 9 / resolved;
const dunPercent = 6 / resolved;
// Ruled seal brown split of the bay family (Equoria-2raf5): the named bay shades keep 0.88.
const bayKept = 0.88;
const sealFamilyPercent = familyPercent.Bay * (1 - bayKept);

// Hard-coded shade targets from bead Equoria-lkcx0 (percentages of all generated horses, Unknown included).
const beadShade = {
  'Standard Bay': 22.7622,
  'Golden Bay': 2.0233,
  'Blood Bay': 4.0466,
  'Copper Bay': 3.035,
  'Mahogany Bay': 17.1981,
  'Honey Bay': 1.5175,
  'Standard Chestnut': 5.51,
  'Red Chestnut': 6.08,
  'Light Chestnut': 2.09,
  'Golden Chestnut': 1.33,
  'Dark Chestnut': 1.995,
  'Liver Chestnut': 1.995,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
};
// Each shade check: the names counted, the family stream, the shadeBias map and key whose weight sets
// it, the expected percent of the whole breed and the tolerance in points (none above 0.15).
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
    percent: (beadShade[name] / resolved) * bayKept,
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
    percent: names.reduce((sum, name) => sum + beadShade[name], 0) / resolved,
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
    percent: beadShade[name] / resolved,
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
const isDun = genotype => genotype.D_Dun.includes('D');
const isPool = genotype => !isGray(genotype) && !isDun(genotype);
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
const inFamily = {
  Bay: genotype => isPool(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => isPool(genotype) && chestnutBase(genotype),
  Black: genotype => isPool(genotype) && blackBase(genotype),
};

describe('Batak pony coat colors (Equoria-lkcx0)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let offList = 0;
  let grayWhole = 0;
  let dunWhole = 0;
  const dunCounts = new Map();
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Batak pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214740);
    const shadeRng = seededRng(20261214741);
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
        'hasSplash',
        'isBrindle',
        'hasFrameOvero',
        'hasSabino',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const category = phenotype.isGrey ? 'gray' : dunNames.includes(phenotype.colorName) ? 'dun' : 'plain';
      const expected = isGray(genotype) ? 'gray' : isDun(genotype) ? 'dun' : 'plain';
      if (category !== expected) {
        categoryMismatches++;
      }
      if (category === 'plain') {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families, shades and dun names: genotypes from one stream, the horses of each family named on a
    // stream of their own.
    const familyRng = seededRng(20261214742);
    const dunRng = seededRng(20261214743);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214744 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      if (isDun(genotype)) {
        dunWhole++;
        const name = calculateBreedPhenotype(genotype, profile, dunRng).colorName;
        dunCounts.set(name, (dunCounts.get(name) ?? 0) + 1);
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
  }, 170000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
  const dunPart = names => (names.reduce((sum, name) => sum + (dunCounts.get(name) ?? 0), 0) / familyRolls) * 100;
  // Whole-breed share of some names: their share of the horses of the family times the family percent.
  const measured = (names, family, scale) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) * scale;
  const checkShades = family => {
    for (const check of shadeChecks.filter(c => c.family === family)) {
      expect([
        check.names,
        Math.abs(measured(check.names, family, familyPercent[family]) - check.percent) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats, with the genotype categories matching the engine and no other pattern', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    expect(offList).toBe(0);
    expect([...dunCounts.keys()].sort()).toEqual([...dunNames].sort());
  });

  it('rolls gray 9 and dun 6 of the resolved breed (9.47 and 6.32 of all horses)', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - grayPercent)).toBeLessThan(0.1);
    expect(Math.abs((dunWhole / familyRolls) * 100 - dunPercent)).toBeLessThan(0.1);
  });

  it('rolls bay (with seal brown) 51, chestnut 19 and black 10 of the bead, 53.68, 20 and 10.53 of all horses', () => {
    expect(Math.abs(wholePercent('Bay') - familyPercent.Bay)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - familyPercent.Chestnut)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Black') - familyPercent.Black)).toBeLessThan(0.1);
  });

  it('counts seal brown inside bay (12 percent of the family) and Seal Dun inside the dun family', () => {
    expect(Math.abs(measured(sealBrownNames, 'Bay', familyPercent.Bay) - sealFamilyPercent)).toBeLessThan(0.1);
    // Dun splits like the base mix (bay 51, chestnut 19, black 10 of 80); the seal brown bases are 0.12 of the bay part.
    const bayDun = dunPercent * (51 / 80);
    expect(Math.abs(dunPart(['Seal Dun']) - bayDun * 0.12)).toBeLessThan(0.05);
    expect(Math.abs(dunPart(['Bay Dun']) - bayDun * 0.88)).toBeLessThan(0.1);
    expect(Math.abs(dunPart(['Red Dun']) - dunPercent * (19 / 80))).toBeLessThan(0.1);
    expect(Math.abs(dunPart(['Grulla']) - dunPercent * (10 / 80))).toBeLessThan(0.1);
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

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.99 of the bead)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkShades('Chestnut');
  });

  it('rolls the black shades at 7.7 nonfading and 2.3 fading of the bead', () => {
    expect(families.Black.horses).toBeGreaterThan(50000);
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

  it('keeps the seed file to base color, gray and dun, with At and no cream, roan, pinto or other modifier', () => {
    const open = ['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.disallowedCombinations ?? {}).toEqual({});
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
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
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
