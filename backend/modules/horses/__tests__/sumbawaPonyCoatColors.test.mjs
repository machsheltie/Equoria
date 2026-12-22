/**
 * Sumbawa Pony coat colors (Equoria-zp3pm). The bead's targets (proposed starter estimates, never
 * shown to players; dun and pinto are provisional), as shares of the whole generated breed in six
 * exclusive categories that sum to 100:
 *   Bay 38%        Standard 18.62, Golden 3.42, Blood 4.56, Copper 3.42, Mahogany 6.08, Honey 1.9, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3, Liver 1.32
 *   Black 15%      Nonfading 11.55, Fading 3.45
 *   Gray 13%       every gray coat that is not tobiano
 *   Dun 7%         every true dun coat (D/nd2) that is not tobiano or gray
 *   Pinto 5%       tobiano, over any other coat
 * Classified in the order tobiano, gray, dun, then the plain base coat; the seed file solves its loci
 * in the same order. Dun counts every dun name: Bay Dun, Red Dun, Grulla and, on the seal brown base,
 * Seal Dun (Seal Brown Dunskin needs cream, which this breed lacks).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At, so 14.67% of the
 * bay share (At/At and At/a) rolls as seal brown and the bay coats keep 85.33% (bayKept). The Bay 38
 * target is the bay + seal brown total. Modifiers on the seal brown base have their own names: Seal
 * Dun (dun on At) is counted in Dun. The breed has no cream and no roan, so there is no Seal Brown Dunskin,
 * no Seal Buckskin and no Seal Brown Roan.
 *
 * No documented cost: the fit reaches every listed coat, so the rolled shares are pinned to the
 * bead's targets themselves. Dark Chestnut never rolls on its own (the engine names it Liver
 * Chestnut), so Dark and Liver are tested together. Wild Bay has no shade weight (no sourced low
 * black-point evidence).
 *
 * Expected shares are hard-coded constants from the bead targets (never computed from the seed). The
 * family categories and the shade shares use their own seeded streams, so no shade tolerance exceeds
 * 0.15 and each is smaller than the shift a 0.05 change of its own weight would cause.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Sumbawa Pony.txt');
const familyRolls = 300000;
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
const dunNames = ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun'];

// Hard-coded from the bead (Equoria-zp3pm), percent of all horses.
const bayKept = 0.8533; // seal brown takes 14.67% of the bay share (At/At 0.0096 + At/a 0.0956 of 0.717)
const bayPlusSeal = 38;
const sealBrownPercent = bayPlusSeal * (1 - bayKept);
const shadeChecks = [
  // bay shades: bead share (percent of all horses) times the share bay keeps after seal brown
  { names: ['Standard Bay'], percent: 18.4571 * bayKept, family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], percent: 3.3901 * bayKept, family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], percent: 4.5201 * bayKept, family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], percent: 3.3901 * bayKept, family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], percent: 6.0268 * bayKept, family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], percent: 1.8834 * bayKept, family: 'Bay', key: 'honey' },
  { names: ['Standard Chestnut'], percent: 6.38, family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], percent: 7.04, family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], percent: 2.42, family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], percent: 1.54, family: 'Chestnut', key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 4.62, family: 'Chestnut', key: 'dark' },
  { names: ['Nonfading Black'], percent: 11.55, family: 'Black', key: 'standard' },
  { names: ['Fading Black'], percent: 3.45, family: 'Black', key: 'faded' },
].map(check => ({ ...check, tolerance: 0.15 }));
// family totals (percent of all horses) that each shade key sits in, for the weight-sensitivity test
const familyPercent = { Bay: bayPlusSeal * bayKept, Chestnut: 22, Black: 15, 'Seal Brown': sealBrownPercent };
// seal brown coats: seven equal shades (documented default 1/7 each)
const sealShadeChecks = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map((key, index) => ({
  names: [sealBrownNames[index]],
  percent: sealBrownPercent / 6,
  tolerance: 0.15,
  family: 'Seal Brown',
  key,
}));

const flagNames = ['isAppaloosa', 'isWhite', 'isRoan', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map(); // plain base coats and dun coats by colour name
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

describe('Sumbawa Pony coat colors (Equoria-zp3pm)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Sumbawa Pony.txt'));
    family = roll(profile, familyRolls, 20261221, 20261222);
    shades = roll(profile, shadeRolls, 20261223, 20261224);
  }, 120000);

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls tobiano 5, gray 13 and dun 7 near the bead targets', () => {
    // 300,000 seeded rolls: one standard deviation of a 13% share is about 0.06 points.
    expect(Math.abs(category(family, 'tobiano') - 5)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'gray') - 13)).toBeLessThan(0.15);
    expect(Math.abs(category(family, 'dun') - 7)).toBeLessThan(0.15);
  });

  it('rolls bay + seal brown 38, chestnut 22 and black 15 near the bead targets', () => {
    nearTarget(family, [...bayNames, ...sealBrownNames], 38, 0.25);
    nearTarget(family, chestnutNames, 22, 0.25);
    nearTarget(family, blackNames, 15, 0.25);
  });

  it('rolls seal brown at the At share of the bay families, and Wild Bay with the bays', () => {
    nearTarget(family, sealBrownNames, sealBrownPercent, 0.15);
    nearTarget(family, bayNames, bayPlusSeal * bayKept, 0.2);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('counts the dun modifier on the seal brown base under its own names', () => {
    expect(family.counts.get('Seal Dun')).toBeGreaterThan(0);
    expect(shades.counts.has('Seal Brown Dunskin')).toBe(false); // needs cream, which this breed lacks
    // every dun name is inside the 7 percent dun category, never in the plain base families
    nearTarget(family, dunNames, 7, 0.15);
  });

  it('rolls each bay, chestnut and black shade at its share of the whole breed (own stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls the six seal brown shades equally', () => {
    for (const { names, percent, tolerance } of sealShadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls only the named coats, never white, brindle, roan, leopard, cream or an off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key } of [...shadeChecks, ...sealShadeChecks]) {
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

  it('keeps the seed file honest: no roan, cream, leopard, white, silver, champagne or lethal overlay is allowed', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect([...profile.allowedAlleles.D_Dun].sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect([...profile.allowedAlleles.G_Gray].sort()).toEqual(['G/g', 'g/g']);
    expect([...profile.allowedAlleles.TO_Tobiano].sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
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
