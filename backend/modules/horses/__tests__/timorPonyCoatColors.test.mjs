/**
 * Timor Pony coat colors (Equoria-053k3). The bead's targets (proposed starter estimates from
 * broad historical occurrence, never shown to players), as shares of the whole generated breed in
 * seven exclusive categories that sum to 100:
 *   Bay 31%        Standard 15.19, Golden 2.79, Blood 3.72, Copper 2.79, Mahogany 4.96, Honey 1.55, Wild 0
 *   Chestnut 25%   Standard 7.25, Red 8, Light 2.75, Golden 1.75, Dark 3.75, Liver 1.5
 *   Black 16%      Nonfading 12.32, Fading 3.68
 *   Gray 12%       every gray coat that is not tobiano
 *   Dun 8%         every true dun coat (D/nd2) that is not tobiano or gray
 *   Pinto 5%       tobiano, over any other coat
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 * Classified in the order tobiano, gray, dun, then the plain base coat; the seed file solves its loci
 * in the same order. Dun counts every dun name: Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky
 * Grulla and, on the seal brown base, Seal Dun and Seal Brown Dunskin.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At, so 14.66% of the
 * bay share (At/At and At/a) rolls as seal brown and the bay coats keep 85.34% (bayKept). The Bay 31
 * target is the bay + seal brown total. Modifiers on the seal brown base have their own names and are
 * counted here: Seal Buckskin (cream on At) in Buckskin, Seal Dun and Seal Brown Dunskin (dun on At)
 * in Dun. No roan exists in this breed, so there is no Seal Brown Roan.
 *
 * KNOWN COST (documented, one owner question queued): the bead lists Palomino but no Buckskin and no
 * Smoky Black, yet cream (n/Cr 0.047) is independent of base colour, so it also gives Buckskin on bay
 * and Smoky Black on black. The least-squares fit over Chestnut 25 / Palomino 3 / Bay 31 / Buckskin 0 /
 * Black 16 (Smoky Black counted in Black) leaves Palomino 1.24 (target 3), Buckskin 1.53 and Smoky
 * Black 0.75 (neither in the bead), Chestnut 25.16, Bay + seal brown 31.02 and plain black 15.29.
 * The shade fractions inside each family stay the bead's exact fractions, so the black shades are
 * 0.77 / 0.23 of plain black (11.78 / 3.52, not 12.32 / 3.68). Dark Chestnut never rolls on its own
 * (the engine names it Liver Chestnut), so Dark and Liver are tested together. Wild Bay has no shade
 * weight (no sourced low black-point evidence).
 *
 * Expected shares are hard-coded constants from the bead targets (never computed from the seed). The
 * family categories, the shade shares and the rare cream shades each use their own seeded streams, so
 * no shade tolerance exceeds 0.15 and each is smaller than the shift a 0.05 change of its own weight
 * would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Timor Pony.txt');
const familyRolls = 300000;
const shadeRolls = 500000;
const rareRolls = 400000;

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
const dunNames = [
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
];

// Hard-coded from the bead (Equoria-053k3) and the cream fit documented above (percent of all horses).
const bayKept = 0.8534; // seal brown takes 14.66% of the bay share (At/At 0.0089 + At/a 0.0893 of 0.6698)
const fit = { bayPlusSeal: 31.0223, chestnut: 25.1592, blackPlain: 15.2935, palomino: 1.2408, buckskinAll: 1.53 };
const fitPlainBuckskin = 1.3056;
const shadeChecks = [
  // bay shades: bead share / 31 of the bay + seal brown total, times the share bay keeps
  { names: ['Standard Bay'], percent: (15.19 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], percent: (2.79 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], percent: (3.72 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], percent: (2.79 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], percent: (4.96 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], percent: (1.55 / 31) * fit.bayPlusSeal * bayKept, family: 'Bay', key: 'honey' },
  // chestnut shades: bead share / 25 of the chestnut family
  { names: ['Standard Chestnut'], percent: (7.25 / 25) * fit.chestnut, family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], percent: (8 / 25) * fit.chestnut, family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], percent: (2.75 / 25) * fit.chestnut, family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], percent: (1.75 / 25) * fit.chestnut, family: 'Chestnut', key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: (5.25 / 25) * fit.chestnut, family: 'Chestnut', key: 'dark' },
  // black shades: bead share / 16 of plain black
  { names: ['Nonfading Black'], percent: (12.32 / 16) * fit.blackPlain, family: 'Black', key: 'standard' },
  { names: ['Fading Black'], percent: (3.68 / 16) * fit.blackPlain, family: 'Black', key: 'faded' },
  // palomino shades: bead share / 3 of the palomino family
  {
    names: ['Classic Palomino'],
    percent: (1.05 / 3) * fit.palomino,
    family: 'Palomino',
    key: 'standard',
    tolerance: 0.02,
  },
  {
    names: ['Golden Palomino'],
    percent: (0.75 / 3) * fit.palomino,
    family: 'Palomino',
    key: 'golden',
    tolerance: 0.02,
  },
  { names: ['Light Palomino'], percent: (0.45 / 3) * fit.palomino, family: 'Palomino', key: 'light', tolerance: 0.02 },
  { names: ['Dark Palomino'], percent: (0.36 / 3) * fit.palomino, family: 'Palomino', key: 'dark', tolerance: 0.02 },
  {
    names: ['Chocolate Palomino'],
    percent: (0.24 / 3) * fit.palomino,
    family: 'Palomino',
    key: 'chocolate',
    tolerance: 0.02,
  },
  {
    names: ['Isabella Palomino'],
    percent: (0.15 / 3) * fit.palomino,
    family: 'Palomino',
    key: 'isabella',
    tolerance: 0.02,
  },
].map(check => ({ ...check, tolerance: check.tolerance ?? 0.15 }));
// family totals (percent of all horses) that each shade key sits in, for the weight-sensitivity test
const familyPercent = {
  Bay: fit.bayPlusSeal * bayKept,
  Chestnut: fit.chestnut,
  Black: fit.blackPlain,
  Palomino: fit.palomino,
  'Seal Brown': fit.bayPlusSeal * (1 - bayKept),
  Buckskin: fitPlainBuckskin,
};
// seal brown coats: seven equal shades of the 4.55 seal brown share (documented default 1/7 each)
const sealBrownPercent = fit.bayPlusSeal * (1 - bayKept);
const sealShadeChecks = ['standard', 'dark', 'light', 'sealskin', 'black', 'mahogany', 'chocolate'].map(
  (key, index) => ({
    names: [sealBrownNames[index]],
    percent: sealBrownPercent / 7,
    tolerance: 0.15,
    family: 'Seal Brown',
    key,
  }),
);
// default shade maps of the unlisted buckskin coat (documented default; plain buckskin 1.3056)
const buckskinShadeChecks = [
  ['Classic Buckskin', 0.45, 'standard', 0.025],
  ['Golden Buckskin', 0.28, 'golden', 0.04],
  ['Buttermilk Buckskin', 0.17, 'cream', 0.04],
  ['Copper Buckskin', 0.1, 'copper', 0.04],
].map(([name, fraction, key, tolerance]) => ({
  names: [name],
  percent: fraction * fitPlainBuckskin,
  tolerance,
  family: 'Buckskin',
  key,
}));

const flagNames = ['isAppaloosa', 'isWhite', 'isRoan', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map(); // plain base coats (not tobiano, gray or dun) by colour name
  const categories = new Map(); // tobiano / gray / dun
  const flags = new Set();
  let offList = 0;
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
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
    const name = phenotype.colorName;
    if (phenotype.hasTobiano) {
      bump(categories, 'tobiano');
    } else if (phenotype.isGrey) {
      bump(categories, 'gray');
    } else if (name.includes('Dun') || name.includes('Grulla')) {
      bump(categories, 'dun');
      bump(counts, name);
    } else {
      bump(counts, name);
    }
  }
  return { counts, categories, flags, offList, rolls };
};

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
const category = (sample, key) => ((sample.categories.get(key) ?? 0) / sample.rolls) * 100;

describe('Timor Pony coat colors (Equoria-053k3)', () => {
  let profile;
  let family;
  let shades;
  let rare;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Timor Pony.txt'));
    family = roll(profile, familyRolls, 20261215, 20261216);
    shades = roll(profile, shadeRolls, 20261217, 20261218);
    rare = roll(profile, rareRolls, 20261219, 20261220);
  }, 170000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls tobiano 5, gray 12 and dun 8 near the bead targets', () => {
    // 300,000 seeded rolls: one standard deviation of a 12% share is about 0.06 points.
    expect(Math.abs(category(family, 'tobiano') - 5)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'gray') - 12)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'dun') - 8)).toBeLessThan(0.15);
  });

  it('rolls bay + seal brown 31, chestnut 25 and black 16 (with Smoky Black) near the bead targets', () => {
    nearTarget(family, [...bayNames, ...sealBrownNames], 31, 0.25);
    nearTarget(family, chestnutNames, 25, 0.25);
    nearTarget(family, [...blackNames, 'Smoky Black'], 16, 0.25);
  });

  it('rolls seal brown at the At share of the bay families, and Wild Bay never', () => {
    nearTarget(family, sealBrownNames, sealBrownPercent, 0.15);
    nearTarget(family, bayNames, fit.bayPlusSeal * bayKept, 0.2);
    expect(family.counts.has('Wild Bay')).toBe(false);
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('shows the documented cream cost: palomino 1.24 (target 3) plus unlisted Buckskin 1.53 and Smoky Black 0.75', () => {
    nearTarget(family, palominoNames, fit.palomino, 0.1);
    nearTarget(family, [...buckskinNames, 'Seal Buckskin'], fit.buckskinAll, 0.1);
    nearTarget(family, ['Seal Buckskin'], 0.2243, 0.06);
    nearTarget(family, ['Smoky Black'], 0.7542, 0.1);
    // palomino stays below the bead's 3 percent and above 1 percent: one n/Cr rate serves all bases
    expect(sharePercent(family, palominoNames)).toBeLessThan(1.5);
    expect(sharePercent(family, palominoNames)).toBeGreaterThan(1.0);
  });

  it('counts the dun modifier on the seal brown base under its own names', () => {
    expect(family.counts.get('Seal Dun')).toBeGreaterThan(0);
    expect(shades.counts.get('Seal Brown Dunskin')).toBeGreaterThan(0);
    // every dun name is inside the 8 percent dun category, never in the plain base families
    nearTarget(family, dunNames, 8, 0.15);
  });

  it('rolls each bay, chestnut, black and palomino shade at its share of the whole breed (own streams)', () => {
    for (const { names, percent, tolerance, family: shadeFamily } of shadeChecks) {
      const sample = shadeFamily === 'Palomino' ? rare : shades;
      nearTarget(sample, names, percent, tolerance);
    }
  });

  it('rolls the seven seal brown shades equally and the default buckskin shades', () => {
    for (const { names, percent, tolerance } of sealShadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
    for (const { names, percent, tolerance } of buckskinShadeChecks) {
      nearTarget(rare, names, percent, tolerance);
    }
  });

  it('rolls only the named coats, never white, brindle, roan, leopard or an off-list genotype', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...chestnutNames,
      ...blackNames,
      ...palominoNames,
      ...buckskinNames,
      ...dunNames,
      'Seal Buckskin',
      'Smoky Black',
    ]);
    for (const sample of [family, shades, rare]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key } of [
      ...shadeChecks,
      ...sealShadeChecks,
      ...buckskinShadeChecks,
    ]) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent[shadeFamily];
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent[shadeFamily] - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: no roan, leopard, white, silver, champagne or lethal overlay is allowed', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
