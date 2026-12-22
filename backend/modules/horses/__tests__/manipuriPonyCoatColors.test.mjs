/**
 * Manipuri pony coat colors (Equoria-knqir). The bead's targets (game estimates; never shown to
 * players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Bay 58%        Standard 28.42, Golden 5.22, Blood 6.96, Copper 5.22, Mahogany 9.28, Honey 2.9, Wild 0
 *   Chestnut 16%   Standard 4.64, Red 5.12, Light 1.76, Golden 1.12, Dark 2.4 + Liver 0.96
 *   Gray 11%       every gray coat together
 *   Black 8%       Nonfading 6.16, Fading 1.84
 *   Pinto 5%       tobiano (TO/to), counted first; the other families are read on the rest
 *   Roan 2%        roan (Rn/rn): Bay, Red and Blue Roan and Seal Brown Roan
 * Solved in order: tobiano (TO/to 0.05), gray (G/g 0.1158 = 11 / 95), roan (Rn/rn 0.0238 = 2 / 84),
 * then on the 82 percent left e/e 0.1951 (16 / 82) and a/a 0.1212 (8 / 66 of the non-chestnut
 * horses). No cream, dun, silver or champagne, so no coat the bead does not list can roll.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 20 percent of the A copies are At (A/A 0.2812, A/At 0.1406,
 * At/At 0.0176, A/a 0.3515, At/a 0.0879, a/a 0.1212). Seal brown is At/At and At/a: 12 percent of the
 * bay family, counted inside Bay (6.96 of the 58 points); the named bay shades keep 0.88 of each
 * target. Roan on a seal brown base is Seal Brown Roan, counted in the roan family; gray hides the
 * base coat and tobiano is a flag counted as Pinto. Dark Chestnut never rolls on its own: the
 * engine names it Liver Chestnut by genotype, so the two are tested together. Wild Bay has no shade
 * weight, so it never rolls.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-knqir) and the ruled
 * 0.88 / 0.12 seal split, never read from the shadeBias or alleleWeights under test, so a wrong weight
 * copied into the seed and migration fails here. Category shares are counted on a stream of their own
 * (one million rolls); shade names are drawn on a stream of their own per family (the plain horses of
 * the family only). The last test proves every shade tolerance is at most 0.15 and smaller than the
 * shift a 0.05 change in that shade's own weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Manipuri pony.txt');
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
const familyPercent = { Bay: 58, Chestnut: 16, Black: 8 };
// Ruled seal brown split of the bay family (Equoria-2raf5): the named bay shades keep 0.88.
const bayKept = 0.88;
const sealFamilyPercent = 58 * (1 - bayKept);

// Hard-coded shade targets from bead Equoria-knqir (percentages of all generated horses).
const beadShade = {
  'Standard Bay': 28.1875,
  'Golden Bay': 5.1773,
  'Blood Bay': 6.9031,
  'Copper Bay': 5.1773,
  'Mahogany Bay': 9.2041,
  'Honey Bay': 2.8763,
  'Standard Chestnut': 4.64,
  'Red Chestnut': 5.12,
  'Light Chestnut': 1.76,
  'Golden Chestnut': 1.12,
  'Dark Chestnut': 1.68,
  'Liver Chestnut': 1.68,
  'Nonfading Black': 6.16,
  'Fading Black': 1.84,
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

const isPinto = genotype => genotype.TO_Tobiano.includes('TO');
const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isPool = genotype => !isPinto(genotype) && !isGray(genotype) && !isRoan(genotype);
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
const inFamily = {
  Bay: genotype => isPool(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => isPool(genotype) && chestnutBase(genotype),
  Black: genotype => isPool(genotype) && blackBase(genotype),
};

describe('Manipuri pony coat colors (Equoria-knqir)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let offList = 0;
  let pintoWhole = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  const roanNames = new Map();
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Manipuri pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214700);
    const shadeRng = seededRng(20261214701);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasSabino']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const category = phenotype.hasTobiano
        ? 'pinto'
        : phenotype.isGrey
          ? 'gray'
          : /Roan/.test(phenotype.colorName)
            ? 'roan'
            : 'plain';
      const expected = isPinto(genotype) ? 'pinto' : isGray(genotype) ? 'gray' : isRoan(genotype) ? 'roan' : 'plain';
      if (category !== expected) {
        categoryMismatches++;
      }
      if (category === 'plain') {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families, shades and roan names: genotypes from one stream, the horses of each family named on a
    // stream of their own.
    const familyRng = seededRng(20261214702);
    const roanRng = seededRng(20261214703);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214704 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isPinto(genotype)) {
        pintoWhole++;
        continue;
      }
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      if (isRoan(genotype)) {
        roanWhole++;
        const name = calculateBreedPhenotype(genotype, profile, roanRng).colorName;
        roanNames.set(name, (roanNames.get(name) ?? 0) + 1);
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
  }, 160000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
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
    expect([...roanNames.keys()].sort()).toEqual(['Bay Roan', 'Blue Roan', 'Red Roan', 'Seal Brown Roan']);
  });

  it('rolls pinto 5, gray 11 and roan 2 of the whole breed', () => {
    expect(Math.abs((pintoWhole / familyRolls) * 100 - 5)).toBeLessThan(0.1);
    expect(Math.abs((grayWhole / familyRolls) * 100 - 11)).toBeLessThan(0.1);
    expect(Math.abs((roanWhole / familyRolls) * 100 - 2)).toBeLessThan(0.07);
  });

  it('rolls bay (with seal brown) 58, chestnut 16 and black 8 of the whole breed', () => {
    expect(Math.abs(wholePercent('Bay') - 58)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - 16)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Black') - 8)).toBeLessThan(0.1);
  });

  it('counts seal brown inside bay (12 percent of the family) and Seal Brown Roan inside the roan family', () => {
    expect(Math.abs(measured(sealBrownNames, 'Bay', familyPercent.Bay) - sealFamilyPercent)).toBeLessThan(0.1);
    // 2 points of roan, of which the seal brown bases are 0.12 of the bay family (0.7073 of the pool)
    const sealRoan = (roanNames.get('Seal Brown Roan') / familyRolls) * 100;
    expect(Math.abs(sealRoan - 2 * 0.12 * 0.7073)).toBeLessThan(0.05);
    expect(roanNames.get('Bay Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Red Roan')).toBeGreaterThan(0);
    expect(roanNames.get('Blue Roan')).toBeGreaterThan(0);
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

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.36)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkShades('Chestnut');
  });

  it('rolls the black shades at 6.16 nonfading and 1.84 fading', () => {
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

  it('keeps the seed file to base color, roan, tobiano and gray, with At and no cream, dun or other modifier', () => {
    const open = ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.disallowedCombinations ?? {}).toEqual({});
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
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
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
