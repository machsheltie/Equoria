/**
 * North Swedish Horse coat colors (Equoria-hxur5). The bead's targets (game estimates from the
 * Foreningen Nordsvenska Hasten breeding plan and Agria; never shown to players), as shares of the
 * whole generated breed, in exclusive categories that sum to 100:
 *   Bay 43%        Standard 21.07, Golden 3.87, Blood 5.16, Copper 3.87, Mahogany 6.88, Honey 2.15, Wild 0
 *   Black 31%      Nonfading 23.87, Fading 7.13
 *   Chestnut 19%   Standard 5.51, Red 6.08, Light 2.09, Golden 1.33, Dark 2.85 + Liver 1.14
 *   Dun 4%         every dun coat together, on any base (Bay Dun, Grulla, Red Dun, Seal Dun and the
 *                  cream duns)
 *   Buckskin 2%    Classic 0.9, Golden 0.56, Buttermilk 0.34, Copper 0.2
 *   Palomino 1%    Classic .35, Golden .25, Light .15, Dark .12, Chocolate .08, Isabella .05
 * Solved in order: dun (D/nd2 0.04), then the E locus (e/e 0.2083), the A locus (a/a 0.4079) and cream
 * (n/Cr 0.0454, least squares) on the remaining 96 percent. No gray, roan, silver, champagne, pinto or
 * leopard.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the A
 * copies are At: A/A 0.2653, A/At 0.1326, At/At 0.0166, A/a 0.1421, At/a 0.0355, a/a 0.4079. Seal brown
 * is At/At and At/a, 8.8 percent of the non-black, non-chestnut horses, and counts inside the bay
 * family (inside buckskin as Seal Buckskin, and inside dun as Seal Dun or Seal Brown Dunskin, which
 * are counted in the dun family). The bay coats keep the other 91.2 percent (bayKept) of each bead
 * shade. Modifiers on the seal brown base have their own names and are never bay: cream is Seal
 * Buckskin, dun is Seal Dun.
 *
 * KNOWN COST (owner question Q-DESK-711): cream rolls independently of base colour, so palomino 1 beside
 * buckskin 2 cannot both hold exactly (palomino : buckskin follows chestnut : bay). The fit gives bay
 * 42.959 (target 43), chestnut 19.089 (19), palomino 0.908 (1), buckskin 2.043 (2) and a black family
 * of 31 made of plain black 29.594 and Smoky Black 1.407 (cream on black). Dark Chestnut never rolls
 * on its own: the engine names it Liver Chestnut by genotype, so the two are tested together. Wild Bay
 * has no shade weight, so it never rolls.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-hxur5), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed or the
 * migration fails here. Family and overlay shares are counted on a stream of their own (genotypes, one
 * million rolls); the horses of each family are named on a stream of their own per family. The last
 * test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own weight
 * would cause, and that none is above 0.15 points.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'North Swedish Horse.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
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
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const dunName = name => /Dun|Grulla/.test(name);

// Seal brown (At/At 0.0166 and At/a 0.0355) is 0.0521 / 0.5921 of the non-black, non-chestnut horses.
const sealShare = 0.0521 / 0.5921;
const bayKept = 1 - sealShare;

// Family shares of the whole breed at the shipped fit (dun 0.04, e/e 0.2083, a/a 0.4079, n/Cr 0.0454 on
// the remaining 96 percent). Bay and Buckskin include their seal brown horses.
const fitPercent = {
  Bay: 42.959,
  Chestnut: 19.089,
  Black: 29.594,
  Palomino: 0.908,
  Buckskin: 2.043,
  SmokyBlack: 1.407,
};
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-hxur5 ("Equoria profile targets": named shade targets are
// percentages of all generated horses).
const beadShade = {
  'Standard Bay': 21.07,
  'Golden Bay': 3.87,
  'Blood Bay': 5.16,
  'Copper Bay': 3.87,
  'Mahogany Bay': 6.88,
  'Honey Bay': 2.15,
  'Standard Chestnut': 5.51,
  'Red Chestnut': 6.08,
  'Light Chestnut': 2.09,
  'Golden Chestnut': 1.33,
  'Dark Chestnut': 2.85,
  'Liver Chestnut': 1.14,
  'Nonfading Black': 23.87,
  'Fading Black': 7.13,
  'Classic Palomino': 0.35,
  'Golden Palomino': 0.25,
  'Light Palomino': 0.15,
  'Dark Palomino': 0.12,
  'Chocolate Palomino': 0.08,
  'Isabella Palomino': 0.05,
  'Classic Buckskin': 0.9,
  'Golden Buckskin': 0.56,
  'Buttermilk Buckskin': 0.34,
  'Copper Buckskin': 0.2,
};
const beadFamilyTotal = { Bay: 43, Chestnut: 19, Black: 31, Palomino: 1, Buckskin: 2 };
// Whole-breed percent of a shade: its share of the bead family, kept by the seal brown split, times the
// family's fitted percent of the whole breed.
const shadePercent = (names, family) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family]) *
  keptOfGroup[family] *
  fitPercent[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the
// tolerance in points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', tolerance: 0.1 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', tolerance: 0.1 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', tolerance: 0.1 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', tolerance: 0.12 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', tolerance: 0.06 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.1 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.1 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.08 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.05 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.08 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.15 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.15 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.02 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.02 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.02 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.02 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.02 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.02 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.04 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.05 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.05 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.05 },
];

const isDun = genotype => genotype.D_Dun.includes('D');
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackAgouti = genotype => genotype.A_Agouti === 'a/a';
// The non-dun horses that make up each family; the dun horses of any base are the dun family.
const inFamily = {
  Bay: genotype => !isDun(genotype) && !chestnutBase(genotype) && !blackAgouti(genotype) && !creamed(genotype),
  Buckskin: genotype => !isDun(genotype) && !chestnutBase(genotype) && !blackAgouti(genotype) && creamed(genotype),
  Chestnut: genotype => !isDun(genotype) && chestnutBase(genotype) && !creamed(genotype),
  Palomino: genotype => !isDun(genotype) && chestnutBase(genotype) && creamed(genotype),
  Black: genotype => !isDun(genotype) && !chestnutBase(genotype) && blackAgouti(genotype) && !creamed(genotype),
  SmokyBlack: genotype => !isDun(genotype) && !chestnutBase(genotype) && blackAgouti(genotype) && creamed(genotype),
};

describe('North Swedish Horse coat colors (Equoria-hxur5)', () => {
  let profile;
  const counts = new Map();
  const dunCounts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let dunWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'North Swedish Horse.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214620);
    const shadeRng = seededRng(20261214621);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasSplash',
        'isBrindle',
        'hasFrameOvero',
        'hasTobiano',
        'isGrey',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (dunName(phenotype.colorName) !== isDun(genotype)) {
        categoryMismatches++;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214622);
    const dunRng = seededRng(20261214629);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214623 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isDun(genotype)) {
        dunWhole++;
        if (i % 10 === 0) {
          const name = calculateBreedPhenotype(genotype, profile, dunRng).colorName;
          dunCounts.set(name, (dunCounts.get(name) ?? 0) + 1);
        }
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
  }, 900000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
  // Whole-breed share of a shade: its share of the horses of the family times the family percent.
  const measuredShade = ({ names, family }) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
    fitPercent[family];
  const checkFamily = family => {
    for (const check of shadeChecks.filter(c => c.family === family)) {
      expect([
        check.names,
        Math.abs(measuredShade(check) - shadePercent(check.names, family)) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats, with the dun category matching the engine and no other pattern', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
      'Smoky Black',
    ]);
    const unknown = [...counts.keys()].filter(name => !known.has(name) && !dunName(name));
    expect(unknown).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    // the dun group holds the dun coats of every base, seal brown included
    for (const name of ['Bay Dun', 'Grulla', 'Red Dun']) {
      expect([name, dunCounts.has(name)]).toEqual([name, true]);
    }
    expect([...dunCounts.keys()].some(name => /Seal/.test(name))).toBe(true);
  });

  it('rolls dun 4 of the whole breed, on any base', () => {
    expect(Math.abs((dunWhole / familyRolls) * 100 - 4)).toBeLessThan(0.1);
  });

  it('rolls bay, chestnut and the black family at the targets, the rest at the documented fit', () => {
    expect(Math.abs(wholePercent('Bay') - 42.959)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Bay') - 43)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Chestnut') - 19.089)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - 19)).toBeLessThan(0.3);
    // black family = plain black plus Smoky Black (cream on black)
    expect(Math.abs(wholePercent('Black') - 29.594)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('SmokyBlack') - 1.407)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Black') + wholePercent('SmokyBlack') - 31)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Palomino') - 0.908)).toBeLessThan(0.05);
    expect(Math.abs(wholePercent('Buckskin') - 2.043)).toBeLessThan(0.1);
    // the documented cream cost keeps palomino and buckskin within a quarter point of the bead
    expect(Math.abs(wholePercent('Palomino') - 1)).toBeLessThan(0.25);
    expect(Math.abs(wholePercent('Buckskin') - 2)).toBeLessThan(0.25);
  });

  it('rolls seal brown inside bay and buckskin (8.8 percent of each)', () => {
    const sealOf = (family, names) =>
      (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
      fitPercent[family];
    expect(Math.abs(sealOf('Bay', sealBrownNames) - 42.959 * sealShare)).toBeLessThan(0.1);
    expect(Math.abs(sealOf('Buckskin', ['Seal Buckskin']) - 2.043 * sealShare)).toBeLessThan(0.05);
    // no black coat is a seal brown: At/a is seal brown, only a/a is black
    expect([...families.Black.counts.keys()].every(name => blackNames.includes(name))).toBe(true);
  });

  it('rolls the seven seal brown shades evenly (each 1/7 of the seal brown share)', () => {
    const each = (42.959 * sealShare) / 7;
    for (const name of sealBrownNames) {
      const share = ((families.Bay.counts.get(name) ?? 0) / families.Bay.horses) * 42.959;
      expect([name, Math.abs(share - each) < 0.05]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(300000);
    checkFamily('Bay');
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(false);
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 3.99)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(150000);
    checkFamily('Chestnut');
  });

  it('rolls the black shades at 0.77 / 0.23 of the plain black horses (Smoky Black takes the cream share)', () => {
    expect(families.Black.horses).toBeGreaterThan(250000);
    checkFamily('Black');
    expect([...families.SmokyBlack.counts.keys()]).toEqual(['Smoky Black']);
  });

  it("rolls the palomino shades at the bead's split of the fitted palomino family", () => {
    expect(families.Palomino.horses).toBeGreaterThan(7000);
    checkFamily('Palomino');
  });

  it("rolls the buckskin shades at the bead's split of the fitted buckskin family", () => {
    expect(families.Buckskin.horses).toBeGreaterThan(15000);
    checkFamily('Buckskin');
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[family];
      const scale = fitPercent[family] * keptOfGroup[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, cream and dun, with no gray, roan or pinto', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual(['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'D/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Buckskin',
      'Chestnut',
      'Grulla',
      'Palomino',
      'Red Dun',
      'Seal Brown',
    ]);
  });
});
