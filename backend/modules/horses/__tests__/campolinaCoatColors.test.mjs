/**
 * Campolina coat colors (Equoria-gsb9w). The bead's targets (game estimates; never shown to players),
 * as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Dun 46%        dun (D/nd2) on a non-black base: Red Dun, Bay Dun and Seal Dun
 *   Chestnut 27%   Standard 7.83, Red 8.64, Light 2.97, Golden 1.89, Dark 4.05 + Liver 1.62
 *   Bay 12%        Standard 5.88, Golden 1.08, Blood 1.44, Copper 1.08, Mahogany 1.92, Honey 0.6, Wild 0
 *   Pinto 5%       tobiano (TO/to), counted first; the other families are read on the rest
 *   Grullo 4%      dun on a black base (Grulla)
 *   Black 3%       Nonfading 2.31, Fading 0.69
 *   Gray 2%        every gray coat together
 *   Roan 1%        roan (Rn/rn): Bay, Red and Blue Roan and Seal Brown Roan
 * Solved in order: tobiano (TO/to 0.05), gray (G/g 0.0211), roan (Rn/rn 0.0108), then dun (D/nd2
 * 0.542), the E locus (e/e 0.64) and the A locus (a/a 0.213) by least squares on the remaining 91.99
 * percent. No cream, so no palomino or buckskin.
 *
 * KNOWN COST: dun rolls independently of base colour, so grulla : black follows dun : plain and the
 * bead's Grullo 4 beside Black 3 cannot both hold. The fit gives Dun about 46.04 (target 46),
 * Chestnut 26.96 (27), Bay 11.94 (12), Black 3.23 (3) and Grullo 3.82 (4), all within 0.25 points of
 * the bead. The bay group includes its seal brown horses (At/At and At/a, 8.79 percent of the bay
 * family, Q-DESK-672); a dun on a seal brown base is Seal Dun and is counted in the Dun family, and a
 * roan on it is Seal Brown Roan, counted in the roan category. Dark Chestnut never rolls on its own:
 * the engine names it Liver Chestnut by genotype, so the two are tested together. Wild Bay has no
 * shade weight, so it never rolls.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-gsb9w), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Category shares are counted on a stream of their own (one million rolls);
 * shades are measured on a stream of their own per family (the plain horses of the family only). The
 * last test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own
 * weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Campolina.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At: A/A 0.3526, A/At 0.1763, At/At 0.022, A/a 0.1889, At/a 0.0472, a/a 0.213.
// Seal brown is At/At and At/a: 0.0692 of all horses, 0.0692 / 0.787 = 8.79 percent of the bay family,
// so the named bay shades keep 0.9121 of each target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.9121;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Red Dun', 'Seal Dun'];

// Family shares of the whole breed at the shipped fit (tobiano 0.05, gray 0.0211, roan 0.0108, then
// dun 0.542, e/e 0.64 and a/a 0.213 on the remaining 91.99 percent). The bay group includes its seal
// brown horses.
const fitPercent = { Bay: 11.94, Chestnut: 26.96, Black: 3.23, Dun: 46.04, Grullo: 3.82 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1 };

// Hard-coded targets from bead Equoria-gsb9w ("Equoria profile targets": named shade targets are
// percentages of all generated horses).
const beadShade = {
  'Standard Bay': 5.8356,
  'Golden Bay': 1.0719,
  'Blood Bay': 1.4291,
  'Copper Bay': 1.0719,
  'Mahogany Bay': 1.9055,
  'Honey Bay': 0.5955,
  'Standard Chestnut': 7.83,
  'Red Chestnut': 8.64,
  'Light Chestnut': 2.97,
  'Golden Chestnut': 1.89,
  'Dark Chestnut': 2.835,
  'Liver Chestnut': 2.835,
  'Nonfading Black': 2.31,
  'Fading Black': 0.69,
};
const beadFamilyTotal = { Bay: 12, Chestnut: 27, Black: 3 };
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
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.15 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.15 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.1 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.08 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.12 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.03 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.03 },
];

const isPinto = genotype => genotype.TO_Tobiano.includes('TO');
const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isDun = genotype => genotype.D_Dun.includes('D');
const isPool = genotype => !isPinto(genotype) && !isGray(genotype) && !isRoan(genotype);
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
// The plain (pinto-free, non-gray, non-roan) horses that make up each family; the dun groups are the
// dun horses of the pool on a non-black base (Dun) and on a black base (Grullo).
const inFamily = {
  Bay: genotype => isPool(genotype) && !isDun(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => isPool(genotype) && !isDun(genotype) && chestnutBase(genotype),
  Black: genotype => isPool(genotype) && !isDun(genotype) && blackBase(genotype),
  Dun: genotype => isPool(genotype) && isDun(genotype) && !blackBase(genotype),
  Grullo: genotype => isPool(genotype) && isDun(genotype) && blackBase(genotype),
};

describe('Campolina coat colors (Equoria-gsb9w)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let pintoWhole = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Campolina.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214610);
    const shadeRng = seededRng(20261214611);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero']) {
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
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214612);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214613 + index)]),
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

  it('rolls only the named coats, with the genotype categories matching the engine and no other pattern', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames, 'Grulla']);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    for (const name of families.Dun.counts.keys()) {
      expect(dunNames).toContain(name);
    }
    expect([...families.Grullo.counts.keys()]).toEqual(['Grulla']);
  });

  it('rolls pinto 5, gray 2 and roan 1 of the whole breed', () => {
    expect(Math.abs((pintoWhole / familyRolls) * 100 - 5)).toBeLessThan(0.1);
    expect(Math.abs((grayWhole / familyRolls) * 100 - 2)).toBeLessThan(0.1);
    expect(Math.abs((roanWhole / familyRolls) * 100 - 1)).toBeLessThan(0.07);
  });

  it('rolls every family at the documented fit and within 0.3 points of the bead target', () => {
    expect(Math.abs(wholePercent('Dun') - 46.04)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Dun') - 46)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Chestnut') - 26.96)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - 27)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Bay') - 11.94)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Bay') - 12)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Black') - 3.23)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Black') - 3)).toBeLessThan(0.3);
    expect(Math.abs(wholePercent('Grullo') - 3.82)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Grullo') - 4)).toBeLessThan(0.3);
  });

  it('rolls dun on both a chestnut and a bay base, and never a cream or palomino coat', () => {
    expect(families.Dun.counts.get('Red Dun')).toBeGreaterThan(200000);
    expect(families.Dun.counts.get('Bay Dun')).toBeGreaterThan(50000);
    expect(families.Dun.counts.get('Seal Dun')).toBeGreaterThan(3000);
    expect([...counts.keys()].filter(name => /Palomino|Buckskin|Cremello|Perlino|Smoky/.test(name))).toEqual([]);
  });

  it('rolls seal brown inside bay: 8.79 percent of the group, and Seal Dun inside the dun family', () => {
    const sealShare = names =>
      (names.reduce((sum, name) => sum + (families.Bay.counts.get(name) ?? 0), 0) / families.Bay.horses) *
      fitPercent.Bay;
    expect(Math.abs(sealShare(sealBrownNames) - 11.94 * 0.0879)).toBeLessThan(0.1);
    expect(
      Math.abs(((families.Dun.counts.get('Seal Dun') ?? 0) / families.Dun.horses) * fitPercent.Dun - 1.26),
    ).toBeLessThan(0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(100000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.67)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(200000);
    checkFamily('Chestnut');
  });

  it('rolls the black shades at 2.31 nonfading and 0.69 fading', () => {
    expect(families.Black.horses).toBeGreaterThan(25000);
    checkFamily('Black');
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

  it('keeps the seed file to base color, dun, roan, tobiano and gray, with At and no cream', () => {
    const open = ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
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
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'D/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Grulla',
      'Grulla Roan',
      'Red Dun',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Dun',
    ]);
  });
});
