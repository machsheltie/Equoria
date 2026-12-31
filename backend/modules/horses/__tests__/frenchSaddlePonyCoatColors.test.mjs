/**
 * French Saddle Pony coat colors (Equoria-j07dj). The bead's targets (game estimates; never shown to
 * players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Bay 32%        Standard 15.68, Golden 2.88, Blood 3.84, Copper 2.88, Mahogany 5.12, Honey 1.6, Wild 0
 *   Chestnut 26%   Standard 7.54, Red 8.32, Light 2.86, Golden 1.82, Dark 3.9 + Liver 1.56
 *   Grey 15%       every gray coat together
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Palomino 6%    Classic 2.1, Golden 1.5, Light 0.9, Dark 0.72, Chocolate 0.48, Isabella 0.3
 *   Buckskin 5%    Classic 2.25, Golden 1.4, Buttermilk 0.85, Copper 0.5
 *   Tobiano 4%     (a pattern on top of any coat; tobiano horses are counted first and apart)
 *   Roan 2%        roan (Rn/rn) on a plain coat: Bay, Red, Blue, Buckskin, Palomino and Seal Brown Roan
 * Solved in order: tobiano (TO/to 0.04), gray (G/g 0.1563 = 15 / 96 of the non-tobiano horses),
 * roan (Rn/rn 0.0247 = 2 / 81 of the rest), then the E locus (e/e 0.3911), the A locus (a/a 0.2079)
 * and cream (n/Cr 0.158) on the remaining 79 percent.
 *
 * KNOWN COST: cream rolls independently of base colour, so palomino : buckskin follows chestnut : bay
 * (about 1 : 1.2 here) and the bead's palomino 6 / buckskin 5 cannot both hold. The least-squares fit
 * gives Palomino 4.90 (target 6) and Buckskin 6.02 (target 5), with Chestnut 26.00 (26) and Bay
 * 32.10 (32). Cream on a black base is Smoky Black (1.58), counted in the black family, so plain
 * Nonfading and Fading Black are 8.42 of the 10. The bay group includes its seal brown horses (At/At
 * and At/a, 8.80 percent of the bay family, Q-DESK-672), so the named bay shades keep 0.912 of each
 * target; cream on a seal base is Seal Buckskin, counted in the buckskin family; a roan on a seal
 * base is Seal Brown Roan, counted in the roan family. Dark and Liver Chestnut share one shade weight and split it
 * evenly, so the two are tested together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-j07dj) and the
 * documented fit, never read from the shadeBias or alleleWeights under test, so a wrong weight copied
 * into the seed and migration fails here. Category shares are counted on a stream of their own (one
 * million rolls); the horses of each family are named on a shade stream of their own per family. The
 * last test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own
 * weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'French Saddle Pony.txt');
const rolls = 100000;
const familyRolls = 1000000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the
// breed's A copies are At: A/A 0.3549, A/At 0.1774, At/At 0.0222, A/a 0.1901, At/a 0.0475, a/a 0.2079.
// Seal brown is At/At and At/a: 0.0697 of all horses, 0.0697 / 0.7921 = 8.80 percent of the bay
// family, so the named bay and buckskin shades keep 0.912 of each target.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.912;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Buckskin Roan', 'Palomino Roan', 'Seal Brown Roan'];

// Family shares of the whole breed at the shipped fit (tobiano 0.04, gray 0.1563, roan 0.0247, then
// e/e 0.3911, a/a 0.2079 and one Cream 0.1512 on the remaining 79 percent). Bay includes its seal brown
// horses and Buckskin its Seal Buckskin; Black is the plain (cream-free) black horses.
const fitPercent = { Bay: 32.1, Chestnut: 26.0, Black: 8.42, Smoky: 1.51, Palomino: 4.67, Buckskin: 5.76 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Hard-coded targets from bead Equoria-j07dj ("Equoria profile targets": named shade targets are
// percentages of all generated horses).
const beadShade = {
  'Standard Bay': 15.5617,
  'Golden Bay': 2.8583,
  'Blood Bay': 3.811,
  'Copper Bay': 2.8583,
  'Mahogany Bay': 5.0814,
  'Honey Bay': 1.5879,
  'Standard Chestnut': 7.54,
  'Red Chestnut': 8.32,
  'Light Chestnut': 2.86,
  'Golden Chestnut': 1.82,
  'Dark Chestnut': 2.73,
  'Liver Chestnut': 2.73,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
  'Classic Palomino': 2.1,
  'Golden Palomino': 1.5,
  'Light Palomino': 0.9,
  'Dark Palomino': 0.72,
  'Chocolate Palomino': 0.48,
  'Isabella Palomino': 0.3,
  'Classic Buckskin': 2.25,
  'Golden Buckskin': 1.4,
  'Buttermilk Buckskin': 0.85,
  'Copper Buckskin': 0.5,
};
const beadFamilyTotal = { Bay: 32, Chestnut: 26, Black: 10, Palomino: 6, Buckskin: 5 };
// Whole-breed percent of a shade: its share of the bead family (the plain black horses are all of
// Black), kept by the seal brown split, times the family's fitted percent of the whole breed.
const shadePercent = (names, family) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family]) *
  keptOfGroup[family] *
  fitPercent[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the
// tolerance in points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', tolerance: 0.12 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', tolerance: 0.08 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', tolerance: 0.08 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', tolerance: 0.08 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', tolerance: 0.1 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', tolerance: 0.06 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.12 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.12 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.08 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.06 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.1 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.05 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.05 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.1 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.08 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.06 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.05 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.04 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.03 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.1 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.08 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.06 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.05 },
];

const isPinto = genotype => genotype.TO_Tobiano.includes('TO');
const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isPool = genotype => !isPinto(genotype) && !isGray(genotype) && !isRoan(genotype);
const noCream = genotype => genotype.Cr_Cream === 'n/n';
const oneCream = genotype => genotype.Cr_Cream === 'n/Cr';
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
// With two Creams only a bay base shows its roan in the name (Perlino Roan).
const namedByCreamsOnly = genotype =>
  genotype.Cr_Cream === 'Cr/Cr' && (chestnutBase(genotype) || ['a/a', 'At/a', 'At/At'].includes(genotype.A_Agouti));
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
// The plain (pinto-free, non-gray, non-roan) horses that make up each family.
const inFamily = {
  Bay: genotype => isPool(genotype) && noCream(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => isPool(genotype) && noCream(genotype) && chestnutBase(genotype),
  Black: genotype => isPool(genotype) && noCream(genotype) && blackBase(genotype),
  Palomino: genotype => isPool(genotype) && oneCream(genotype) && chestnutBase(genotype),
  Buckskin: genotype => isPool(genotype) && oneCream(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Smoky: genotype => isPool(genotype) && oneCream(genotype) && blackBase(genotype),
  TwoCreams: genotype => isPool(genotype) && genotype.Cr_Cream === 'Cr/Cr',
};
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('French Saddle Pony coat colors (Equoria-j07dj)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let pintoWhole = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  const families = Object.fromEntries(
    [...Object.keys(inFamily), 'Roan'].map(family => [family, { counts: new Map(), horses: 0 }]),
  );

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'French Saddle Pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214640);
    const shadeRng = seededRng(20261214641);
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
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own.
    const familyRng = seededRng(20261214642);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214643 + index)]),
    );
    const roanRng = seededRng(20261214650);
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
        const name = namedBreedPhenotype(genotype, profile, roanRng).colorName;
        families.Roan.horses++;
        families.Roan.counts.set(name, (families.Roan.counts.get(name) ?? 0) + 1);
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
  }, 240000);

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
      'Wild Buckskin', // a buckskin with the Wild Bay allele (Equoria-j6cg4)
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...plainBlackNames,
      ...palominoNames,
      ...buckskinNames,
      ...roanNames,
      'Smoky Black',
      'Seal Buckskin',
    ]);
    expect(
      [...counts.keys()].filter(
        name => !known.has(name) && !name.endsWith('Grey') && !/Tobiano|Pinto|Paint/.test(name),
      ),
    ).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    expect([...families.Smoky.counts.keys()]).toEqual(['Smoky Black']);
    for (const name of families.Roan.counts.keys()) {
      // a roan that two Creams hide has the name its Creams give
      expect([...roanNames, 'Perlino Roan', 'Cremello', 'Smoky Cream', 'Seal Perlino']).toContain(name);
    }
  });

  it('rolls tobiano 4, gray 15 and roan 2 of the whole breed', () => {
    expect(Math.abs((pintoWhole / familyRolls) * 100 - 4)).toBeLessThan(0.1);
    expect(Math.abs((grayWhole / familyRolls) * 100 - 15)).toBeLessThan(0.1);
    expect(Math.abs((roanWhole / familyRolls) * 100 - 2)).toBeLessThan(0.07);
  });

  it('rolls bay 32 and chestnut 26 within 0.15 points of the bead, black 10 with Smoky Black', () => {
    const bay = wholePercent('Bay');
    const chestnut = wholePercent('Chestnut');
    expect(Math.abs(bay - 32.1)).toBeLessThan(0.15);
    expect(Math.abs(bay - 32)).toBeLessThan(0.25);
    expect(Math.abs(chestnut - 26)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Black') - 8.42)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Smoky') - 1.51)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Black') + wholePercent('Smoky') - 10)).toBeLessThan(0.15);
  });

  it('rolls palomino and buckskin at the documented cream fit (cost: 4.67 vs 6 and 5.76 vs 5)', () => {
    expect(Math.abs(wholePercent('Palomino') - 4.67)).toBeLessThan(0.1);
    expect(Math.abs(wholePercent('Buckskin') - 5.76)).toBeLessThan(0.1);
  });

  // The documented cost (owner question Q-DESK-667, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['palomino', 6, fitPercent.Palomino, -1.33],
    ['buckskin with Seal Buckskin', 5, fitPercent.Buckskin, 0.76],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-667): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls seal brown inside bay (8.80 percent of the group) and Seal Buckskin inside buckskin', () => {
    const sealShare = (family, names) =>
      (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
      fitPercent[family];
    expect(Math.abs(sealShare('Bay', sealBrownNames) - 32.1 * 0.088)).toBeLessThan(0.1);
    expect(Math.abs(sealShare('Buckskin', ['Seal Buckskin']) - 5.76 * 0.088)).toBeLessThan(0.1);
  });

  it('rolls Seal Brown Roan, Buckskin Roan and Palomino Roan inside the roan family', () => {
    for (const name of ['Bay Roan', 'Red Roan', 'Blue Roan', 'Buckskin Roan', 'Palomino Roan', 'Seal Brown Roan']) {
      expect([name, families.Roan.counts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(300000);
    checkFamily('Bay');
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.46)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(250000);
    checkFamily('Chestnut');
  });

  it('rolls the plain black shades at 7.7 : 2.3 of the plain black horses', () => {
    expect(families.Black.horses).toBeGreaterThan(80000);
    checkFamily('Black');
  });

  it('rolls the palomino shades at their share of the palomino horses', () => {
    expect(families.Palomino.horses).toBeGreaterThan(45000);
    checkFamily('Palomino');
  });

  it('rolls the buckskin shades at their share of the buckskin horses, less the seal brown share', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(55000);
    checkFamily('Buckskin');
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const weightKey = { Bay: 'Bay', Chestnut: 'Chestnut', Black: 'Black', Palomino: 'Palomino', Buckskin: 'Buckskin' };
    for (const { names, tolerance, family, key } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[weightKey[family]];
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

  it('keeps the seed file to base color, cream, gray, roan and tobiano, with At and no dun', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.842, 'n/Cr': 0.1512, 'Cr/Cr': 0.0068 });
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
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Buckskin',
      'Buckskin Roan',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Palomino Roan',
      'Perlino',
      'Perlino Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no gray, tobiano or roan covers, a group of their own
    expect(Math.abs(wholePercent('TwoCreams') - 0.537)).toBeLessThan(0.04);
    expect([...families.TwoCreams.counts.keys()].sort()).toEqual(twoCreamNames.filter(name => name !== 'Perlino Roan'));
  });
});
