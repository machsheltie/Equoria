/**
 * Bhirum Pony coat colors (Equoria-fmeua). The bead's targets (low-confidence game estimates, the coat
 * list is thinly sourced; never shown to players), as shares of the whole generated breed, in
 * exclusive categories that sum to 100:
 *   Bay 37%        Standard 18.13, Golden 3.33, Blood 4.44, Copper 3.33, Mahogany 5.92, Honey 1.85, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Black 20%      Nonfading 15.4, Fading 4.6
 *   Gray 11%       every gray coat
 *   Roan 5%        roan (Rn/rn) on any base: Bay, Red, Blue, Seal Brown, Buckskin and Palomino Roan
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 * Solved in order: gray (G/g 0.11), roan (Rn/rn 0.0562 = 5 / 89), then the E locus (e/e 0.30), the A
 * locus (a/a 0.343) and cream (n/Cr 0.04) by least squares on the remaining 84 percent.
 *
 * Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of the A
 * copies are At: A/A 0.2943, A/At 0.1472, At/At 0.0184, A/a 0.1577, At/a 0.0394, a/a 0.343. Seal brown
 * is At/At and At/a, 8.8 percent of the non-black horses, and counts inside the bay family (and inside
 * buckskin as Seal Buckskin, and inside roan as Seal Brown Roan, which is counted on its own below).
 * The bay coats keep the other 91.2 percent (bayKept) of each bead shade.
 *
 * KNOWN COST (owner question queued): cream rolls independently of base colour, so the bead's palomino
 * 3 beside no buckskin cannot hold: palomino : buckskin follows chestnut : bay. The least-squares fit
 * gives bay 37.09 (target 37), chestnut 24.19 (24), black 19.36 (plain black; target 20), palomino 1.01
 * (3) and two leak coats the bead does not list: buckskin 1.55 (seal brown inside it) and Smoky Black
 * 0.81 (cream on black). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Every expected shade share below is a constant taken from the bead's targets (Equoria-fmeua), never
 * read from the shadeBias or alleleWeights under test, so a wrong weight copied into the seed or the
 * migration fails here. Family and overlay shares are counted on a stream of their own (genotypes, one
 * million rolls); the horses of each family are named on a stream of their own per family. The last
 * test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own weight
 * would cause, and that none is above 0.15 points.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Bhirum Pony.txt');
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
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan', 'Buckskin Roan', 'Palomino Roan'];

// The names of roan horses with two Creams: roan shows on a bay only, the others have the plain name of their color.
const roanTwoCreamNames = ['Perlino Roan', 'Cremello', 'Seal Perlino', 'Smoky Cream'];

// Seal brown (At/At 0.0184 and At/a 0.0394) is 0.0578 / 0.657 of the non-black horses.
const sealShare = 0.0578 / 0.657;
const bayKept = 1 - sealShare;

// Family shares of the whole breed at the shipped fit (gray 0.11, roan 0.0562, e/e 0.30, a/a 0.343,
// n/Cr 0.039 on the remaining 83.9982 percent). Bay and Buckskin include their seal brown horses.
const fitPercent = {
  Bay: 37.0855,
  Chestnut: 24.1915,
  Black: 19.3612,
  Palomino: 0.9828,
  Buckskin: 1.5066,
  SmokyBlack: 0.7865,
};

// Hard-coded targets from bead Equoria-fmeua ("Equoria profile targets": named shade targets are
// percentages of all generated horses). The buckskin figures are the documented default split (shares
// of the buckskin family out of 100, no bead target).
const beadShade = {
  'Standard Bay': 17.9932,
  'Golden Bay': 3.3049,
  'Blood Bay': 4.4065,
  'Copper Bay': 3.3049,
  'Mahogany Bay': 5.8753,
  'Honey Bay': 1.836,
  'Standard Chestnut': 6.96,
  'Red Chestnut': 7.68,
  'Light Chestnut': 2.64,
  'Golden Chestnut': 1.68,
  'Dark Chestnut': 2.52,
  'Liver Chestnut': 2.52,
  'Nonfading Black': 15.4,
  'Fading Black': 4.6,
  'Classic Palomino': 1.05,
  'Golden Palomino': 0.75,
  'Light Palomino': 0.45,
  'Dark Palomino': 0.36,
  'Chocolate Palomino': 0.24,
  'Isabella Palomino': 0.15,
  'Classic Buckskin': 45,
  'Golden Buckskin': 28,
  'Buttermilk Buckskin': 17,
  'Copper Buckskin': 10,
};
const beadFamilyTotal = { Bay: 37, Chestnut: 24, Black: 20, Palomino: 3, Buckskin: 100 };
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };
// Whole-breed percent of a shade: its share of the bead family, kept by the seal brown split, times
// the family's fitted percent of the whole breed.
const shadePercent = (names, family) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family]) *
  keptOfGroup[family] *
  fitPercent[family];

// Each shade check: the names counted, the family, the shadeBias map and key whose weight sets it, and
// the tolerance in points of the whole breed (none above 0.15).
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', tolerance: 0.1 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', tolerance: 0.1 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', tolerance: 0.1 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', tolerance: 0.12 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', tolerance: 0.08 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', tolerance: 0.1 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', tolerance: 0.1 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', tolerance: 0.08 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', tolerance: 0.06 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', tolerance: 0.08 },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', tolerance: 0.15 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', tolerance: 0.1 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', tolerance: 0.02 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', tolerance: 0.02 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', tolerance: 0.02 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', tolerance: 0.02 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', tolerance: 0.02 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', tolerance: 0.02 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', tolerance: 0.03 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', tolerance: 0.03 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', tolerance: 0.03 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', tolerance: 0.03 },
];

const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isPool = genotype => !isGray(genotype) && !isRoan(genotype);
const creamed = genotype => genotype.Cr_Cream === 'n/Cr';
const noCream = genotype => genotype.Cr_Cream === 'n/n';
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackAgouti = genotype => genotype.A_Agouti === 'a/a';
// Under two Creams roan shows in the name of a bay horse only (Perlino Roan). A chestnut, black or seal brown one has the
// plain name of its color.
const namesRoan = genotype =>
  isRoan(genotype) &&
  (genotype.Cr_Cream !== 'Cr/Cr' || (!chestnutBase(genotype) && !['a/a', 'At/At', 'At/a'].includes(genotype.A_Agouti)));
// The plain (non-gray, non-roan) horses that make up each family. A horse with two Creams is in none of them.
const inFamily = {
  Bay: genotype => isPool(genotype) && !chestnutBase(genotype) && !blackAgouti(genotype) && noCream(genotype),
  Buckskin: genotype => isPool(genotype) && !chestnutBase(genotype) && !blackAgouti(genotype) && creamed(genotype),
  Chestnut: genotype => isPool(genotype) && chestnutBase(genotype) && noCream(genotype),
  Palomino: genotype => isPool(genotype) && chestnutBase(genotype) && creamed(genotype),
  Black: genotype => isPool(genotype) && !chestnutBase(genotype) && blackAgouti(genotype) && noCream(genotype),
  SmokyBlack: genotype => isPool(genotype) && !chestnutBase(genotype) && blackAgouti(genotype) && creamed(genotype),
};

describe('Bhirum Pony coat colors (Equoria-fmeua)', () => {
  let profile;
  const counts = new Map();
  const roanCounts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Bhirum Pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214590);
    const shadeRng = seededRng(20261214591);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasTobiano']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const category = phenotype.isGrey ? 'gray' : /Roan/.test(phenotype.colorName) ? 'roan' : 'plain';
      const expected = isGray(genotype) ? 'gray' : namesRoan(genotype) ? 'roan' : 'plain';
      if (category !== expected) {
        categoryMismatches++;
      }
      if (category === 'plain') {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families and shades: genotypes from one stream, the horses of each family named on a stream of
    // their own. The roan horses are named on a stream of their own too.
    const familyRng = seededRng(20261214592);
    const roanRng = seededRng(20261214593);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214594 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      if (isRoan(genotype)) {
        roanWhole++;
        const name = calculateBreedPhenotype(genotype, profile, roanRng).colorName;
        roanCounts.set(name, (roanCounts.get(name) ?? 0) + 1);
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
      // Two Creams: rare, so they may appear and are proven from the genes below.
      'Cremello',
      'Perlino',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
      'Smoky Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    expect([...roanCounts.keys()].filter(name => ![...roanNames, ...roanTwoCreamNames].includes(name))).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Perlino',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Perlino',
    ]);
  });

  it('rolls gray 11 and roan 5 of the whole breed', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - 11)).toBeLessThan(0.1);
    expect(Math.abs((roanWhole / familyRolls) * 100 - 5)).toBeLessThan(0.1);
  });

  it('rolls every family at the documented fit', () => {
    expect(Math.abs(wholePercent('Bay') - fitPercent.Bay)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('Chestnut') - fitPercent.Chestnut)).toBeLessThan(0.15);
    // black family = plain black plus Smoky Black (cream on black)
    expect(Math.abs(wholePercent('Black') - fitPercent.Black)).toBeLessThan(0.15);
    expect(Math.abs(wholePercent('SmokyBlack') - fitPercent.SmokyBlack)).toBeLessThan(0.05);
    expect(Math.abs(wholePercent('Palomino') - fitPercent.Palomino)).toBeLessThan(0.05);
    expect(Math.abs(wholePercent('Buckskin') - fitPercent.Buckskin)).toBeLessThan(0.05);
  });

  // The documented cost (owner question Q-DESK-709, still open): the bead target against the fitted
  // share pinned above, both hard-coded, so the gap is stated and cannot grow unnoticed. No rolled
  // share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 37, fitPercent.Bay, 0.09],
    ['chestnut', 24, fitPercent.Chestnut, 0.19],
    ['black with Smoky Black', 20, fitPercent.Black + fitPercent.SmokyBlack, 0.15],
    ['palomino', 3, fitPercent.Palomino, -2.02],
    ['unlisted buckskin', 0, fitPercent.Buckskin, 1.51],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-709): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls seal brown inside bay and buckskin (8.8 percent of each) and inside roan', () => {
    const sealOf = (family, names) =>
      (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) *
      fitPercent[family];
    expect(Math.abs(sealOf('Bay', sealBrownNames) - 37.0855 * sealShare)).toBeLessThan(0.1);
    expect(Math.abs(sealOf('Buckskin', ['Seal Buckskin']) - 1.5066 * sealShare)).toBeLessThan(0.02);
    // roan on a seal brown base (At/At or At/a on a non-chestnut base) is named Seal Brown Roan: the
    // roan family 5.0018 percent times 0.7 times 0.0578
    expect(
      Math.abs(((roanCounts.get('Seal Brown Roan') ?? 0) / familyRolls) * 100 - 5.0018 * 0.7 * 0.0578),
    ).toBeLessThan(0.03);
    // the other roan names are all rolled
    for (const name of roanNames) {
      expect([name, roanCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls the six seal brown shades evenly (each 1/6 of the 3.26 percent)', () => {
    const each = (37.0855 * sealShare) / 6;
    const sealHorses = sealBrownNames.map(name => families.Bay.counts.get(name) ?? 0);
    for (const [index, name] of sealBrownNames.entries()) {
      expect([name, Math.abs((sealHorses[index] / families.Bay.horses) * 37.0855 - each) < 0.05]).toEqual([name, true]);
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

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 5.04)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(200000);
    checkFamily('Chestnut');
  });

  it('rolls the black shades at 0.77 / 0.23 of the plain black horses (Smoky Black takes the cream share)', () => {
    expect(families.Black.horses).toBeGreaterThan(150000);
    checkFamily('Black');
    expect([...families.SmokyBlack.counts.keys()]).toEqual(['Smoky Black']);
  });

  it("rolls the palomino shades at the bead's split of the fitted palomino family", () => {
    expect(families.Palomino.horses).toBeGreaterThan(8000);
    checkFamily('Palomino');
  });

  it('rolls the buckskin shades at the documented default (45, 28, 17, 10 of the family)', () => {
    expect(families.Buckskin.horses).toBeGreaterThan(12000);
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

  it('keeps the seed file to base color, cream, roan and gray, with the ruled seal brown split', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'G_Gray', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.343,
      'A/a': 0.1561,
      'A/A': 0.2914,
      'A/At': 0.1472,
      'At/At': 0.0184,
      'At/a': 0.0394,
      'A+/A': 0.0029,
      'A+/a': 0.0016,
    });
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
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
  });
});
