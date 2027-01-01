/**
 * Pantaneiro coat colors (Equoria-f2n3s). The bead's targets (game estimates from Embrapa's 754
 * approximate colour observations; never shown to players), as shares of the whole generated breed, in
 * exclusive categories that sum to 100:
 *   Gray 35.54%      every gray coat together
 *   Bay 27.99%       Standard 13.7151, Golden 2.5191, Blood 3.3588, Copper 2.5191, Mahogany 4.4784,
 *                    Honey 1.3995, Wild 0
 *   Baia 20.29%      read as buckskin (cream on bay); no sourced shade split, common default 45/28/17/10
 *   Chestnut 6.37%   Standard 1.8473, Red 2.0384, Light 0.7007, Golden 0.4459, Dark 0.9555 + Liver 0.3822
 *   Palomino 1.19%   Classic .4165, Golden .2975, Light .1785, Dark .1428, Chocolate .0952, Isabella .0595
 *   Roan-like 3.71%  roan (Rn/rn): Bay, Red and Blue Roan and the dun/cream roans
 *   Lobuna 4.25%     read as dun on a bay base (Bay Dun, Dunskin, Seal Dun, Seal Brown Dunskin)
 *   Pinto 0.66%      tobiano (TO/to), counted first; the other families are read on the rest
 * Solved in order: tobiano (TO/to 0.0066), gray (G/g 0.3578), roan (Rn/rn 0.0582), then dun (D/nd2
 * 0.076), cream (n/Cr 0.412) and the E locus (e/e 0.14) by least squares on the remaining 60.09 percent.
 * The A locus has no a allele (the bead has no black): A/A, A/At and At/At.
 *
 * KNOWN COST (owner question Q-DESK-707): dun and cream roll independently of base colour, so the
 * bead's palomino 1.19 beside buckskin 20.29 cannot both hold. The fit gives bay about 28.07 (target
 * 27.99), buckskin about 19.67 (20.29), chestnut about 4.57 (6.37), palomino about 3.20 (1.19), lobuna
 * about 3.93 (4.25) and two leak coats the bead does not list: Red Dun about 0.38 and Dunalino about
 * 0.26 (dun on chestnut). The bay and buckskin groups include their seal brown horses (At/At, 4 percent
 * of each, Q-DESK-672). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-f2n3s), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed and
 * migration fails here. Family and overlay shares are counted on a stream of their own (genotypes, one
 * million rolls); shades are measured on a stream of their own per family (the plain horses of the
 * family only). The last test proves every shade tolerance is smaller than the shift a 0.05 change in
 * that shade's own weight would cause.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Pantaneiro.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At and this breed has no a allele, so A/A 0.64, A/At 0.32, At/At 0.04: only
// At/At horses are seal brown, so the bay and buckskin coats keep 0.96 (bayKept) of each target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.96;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const lobunaNames = ['Bay Dun', 'Dunskin', 'Seal Dun', 'Seal Brown Dunskin'];
const chestnutDunNames = ['Red Dun', 'Dunalino'];

// Family shares of the whole breed at the shipped fit (tobiano 0.0066, gray 0.3578, roan 0.0582, then
// dun 0.076, one Cream 0.3576, two 0.0544 and e/e 0.14 on the remaining 60.09 percent). The bay and buckskin groups
// include their seal brown horses.
const fitPercent = { Bay: 28.07, Chestnut: 4.57, Palomino: 2.78, Buckskin: 17.07, Lobuna: 3.71, ChestnutDun: 0.6 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-f2n3s ("Equoria profile targets": named shade targets are
// percentages of all generated horses). The buckskin figures are the documented default split (shares of
// the buckskin family out of 100, no bead target).
const beadShade = {
  'Standard Bay': 13.6237,
  'Golden Bay': 2.5023,
  'Blood Bay': 3.3364,
  'Copper Bay': 2.5023,
  'Mahogany Bay': 4.4485,
  'Honey Bay': 1.3902,
  'Standard Chestnut': 1.8473,
  'Red Chestnut': 2.0384,
  'Light Chestnut': 0.7007,
  'Golden Chestnut': 0.4459,
  'Dark Chestnut': 0.6688,
  'Liver Chestnut': 0.6688,
  'Classic Palomino': 0.4165,
  'Golden Palomino': 0.2975,
  'Light Palomino': 0.1785,
  'Dark Palomino': 0.1428,
  'Chocolate Palomino': 0.0952,
  'Isabella Palomino': 0.0595,
  'Classic Buckskin': 45,
  'Golden Buckskin': 28,
  'Buttermilk Buckskin': 17,
  'Copper Buckskin': 10,
};
const beadFamilyTotal = { Bay: 27.99, Chestnut: 6.37, Palomino: 1.19, Buckskin: 100 };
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
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.05 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.05 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.05 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.05 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.05 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.05 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.1 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.1 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.08 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.05 },
];

const isPinto = genotype => genotype.TO_Tobiano.includes('TO');
const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isDun = genotype => genotype.D_Dun.includes('D');
const isPool = genotype => !isPinto(genotype) && !isGray(genotype) && !isRoan(genotype);
const noCream = genotype => genotype.Cr_Cream === 'n/n';
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
// With two Creams only a bay base without dun shows its roan in the name (Perlino Roan); with dun it is a Perlino Dun.
const namedByCreamsOnly = genotype =>
  genotype.Cr_Cream === 'Cr/Cr' &&
  (isDun(genotype) || chestnutBase(genotype) || ['a/a', 'At/a', 'At/At'].includes(genotype.A_Agouti));
const hasTwoCreams = genotype => genotype.Cr_Cream === 'Cr/Cr';
// The plain (pinto-free, non-gray, non-roan, non-dun) horses that make up each family; the dun groups
// are the dun horses of the pool, on a bay base (lobuna) or a chestnut base.
// Horses with two Creams, dun or not, are a group of their own.
const inFamily = {
  Bay: genotype => isPool(genotype) && !isDun(genotype) && !chestnutBase(genotype) && noCream(genotype),
  Chestnut: genotype => isPool(genotype) && !isDun(genotype) && chestnutBase(genotype) && noCream(genotype),
  Palomino: genotype => isPool(genotype) && !isDun(genotype) && chestnutBase(genotype) && creamed(genotype),
  Buckskin: genotype => isPool(genotype) && !isDun(genotype) && !chestnutBase(genotype) && creamed(genotype),
  Lobuna: genotype => isPool(genotype) && isDun(genotype) && !chestnutBase(genotype) && !hasTwoCreams(genotype),
  ChestnutDun: genotype => isPool(genotype) && isDun(genotype) && chestnutBase(genotype) && !hasTwoCreams(genotype),
  TwoCreams: genotype => isPool(genotype) && hasTwoCreams(genotype),
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Wild Perlino',
];

describe('Pantaneiro coat colors (Equoria-f2n3s)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let pintoWhole = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Pantaneiro.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214560);
    const shadeRng = seededRng(20261214561);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, shadeRng);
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
      const expected = isPinto(genotype)
        ? 'pinto'
        : isGray(genotype)
          ? 'gray'
          : isRoan(genotype) && !namedByCreamsOnly(genotype)
            ? 'roan'
            : 'plain';
      if (category !== expected) {
        categoryMismatches++;
      }
      if (category === 'plain') {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214562);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214563 + index)]),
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
          const name = namedBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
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
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      ...lobunaNames,
      ...chestnutDunNames,
      'Seal Buckskin',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    for (const name of families.Lobuna.counts.keys()) {
      expect(lobunaNames).toContain(name);
    }
    for (const name of families.ChestnutDun.counts.keys()) {
      expect(chestnutDunNames).toContain(name);
    }
  });

  it('rolls pinto 0.66, gray 35.54 and roan 3.71 of the whole breed', () => {
    expect(Math.abs((pintoWhole / familyRolls) * 100 - 0.66)).toBeLessThan(0.05);
    expect(Math.abs((grayWhole / familyRolls) * 100 - 35.54)).toBeLessThan(0.15);
    expect(Math.abs((roanWhole / familyRolls) * 100 - 3.71)).toBeLessThan(0.1);
  });

  it('rolls every family at the documented fit', () => {
    expect(Math.abs(wholePercent('Bay') - fitPercent.Bay)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Buckskin') - fitPercent.Buckskin)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - fitPercent.Chestnut)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Palomino') - fitPercent.Palomino)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Lobuna') - fitPercent.Lobuna)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('ChestnutDun') - fitPercent.ChestnutDun)).toBeLessThan(0.1);
    // no black coat is ever rolled
    expect([...counts.keys()].filter(name => /Black|Smoky/.test(name) && !/Seal Brown/.test(name))).toEqual([]);
  });

  // The documented cost (owner question Q-DESK-707): the bead target against the fitted share pinned
  // above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled share is compared
  // with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay', 27.99, fitPercent.Bay, 0.08],
    ['baia (buckskin)', 20.29, fitPercent.Buckskin, -3.22],
    ['chestnut', 6.37, fitPercent.Chestnut, -1.8],
    ['palomino', 1.19, fitPercent.Palomino, 1.59],
    ['lobuna', 4.25, fitPercent.Lobuna, -0.54],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-707): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls seal brown inside bay and buckskin: 4 percent of each group', () => {
    const sealShare = (family, names) =>
      (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
      fitPercent[family];
    expect(Math.abs(sealShare('Bay', sealBrownNames) - 28.07 * 0.04)).toBeLessThan(0.1);
    expect(Math.abs(sealShare('Buckskin', ['Seal Buckskin']) - 17.07 * 0.04)).toBeLessThan(0.1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(200000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 1.34)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(30000);
    checkFamily('Chestnut');
  });

  it("rolls the palomino shades at the bead's split", () => {
    expect(families.Palomino.horses).toBeGreaterThan(20000);
    checkFamily('Palomino');
  });

  it('rolls the buckskin shades at the documented default (45, 28, 17, 10 of the family)', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(100000);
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

  it('keeps the seed file to base color, cream, dun, roan, tobiano and gray, with no black allele', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At', 'A+/A+', 'A+/A', 'A+/At']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.588, 'n/Cr': 0.3576, 'Cr/Cr': 0.0544 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'D/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Cremello Dun',
      'Dunalino',
      'Dunskin',
      'Grulla',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Dun',
      'Perlino Roan',
      'Red Dun',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Dunskin',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Dun',
      'Seal Perlino',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no gray, tobiano or roan covers, a group of their own
    expect(Math.abs(wholePercent('TwoCreams') - 3.2685)).toBeLessThan(0.1);
    expect([...families.TwoCreams.counts.keys()].sort()).toEqual(twoCreamNames.filter(name => name !== 'Perlino Roan'));
  });
});
