/**
 * Garron coat colors (Equoria-9mkgj). The bead gives Bay 65% and Unknown 35%; the unknown share
 * follows the Q-DESK-660 default A (Bay 50 / Chestnut 25 / Black 15 / Gray 10 of the 35, pending the
 * owner's answer), so the exclusive categories, as shares of the whole generated breed, are:
 *   Bay 82.5%       the bead's 65 plus 17.5 of the unknown share, the bead's bay shade proportions kept:
 *                   Standard 40.425, Golden 7.425, Blood 9.9, Copper 7.425, Mahogany 13.2, Honey 4.125,
 *                   Wild 0
 *   Chestnut 8.75%  Standard 2.5375, Red 2.8, Light 0.9625, Golden 0.6125, Dark + Liver 1.8375
 *   Black 5.25%     Nonfading 4.0425, Fading 1.2075
 *   Gray 3.5%       every gray coat
 * Classified in the order gray, then the plain base coat; the seed file solves its loci in the same
 * order. The chestnut and black shade splits are the standard ones, a documented default.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At, so 14.67% of the
 * bay share (At/At and At/a) rolls as seal brown and the bay coats keep 85.33% (bayKept). The Bay 82.5
 * target is the bay + seal brown total. The breed has no dun, cream or roan, so no modifier can sit on the seal
 * brown base: every seal brown modifier name the namer has (sealBrownModifierNames.mjs)
 * has its own never-rolls check.
 *
 * No documented cost: the fit reaches every coat share above, so the rolled shares are pinned to those
 * targets themselves. The 17.5 / 8.75 / 5.25 / 3.5 split of the unknown 35 is the Q-DESK-660 default
 * and is pinned here as a documented constant. Dark and Liver Chestnut share one shade weight and split it evenly,
 * so the two are tested together. Wild Bay has no shade weight.
 *
 * Expected shares are hard-coded constants (never computed from the seed). The family categories and the
 * shade shares use their own seeded streams, so no shade tolerance exceeds 0.15 and each is smaller than
 * the shift a 0.05 change of its own weight would cause.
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
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Garron.txt');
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

// Hard-coded from the bead (Equoria-9mkgj) and the Q-DESK-660 default A, percent of all horses.
const bayKept = 0.8533; // seal brown takes 14.67% of the bay share (At/At 0.0125 + At/a 0.1254 of 0.9402)
const beadBay = 65;
const unknownBay = 17.5; // Q-DESK-660 default A: 50% of the unknown 35
const bayPlusSeal = 82.5;
const chestnutPercent = 8.75; // 25% of the unknown 35
const blackPercent = 5.25; // 15% of the unknown 35
const grayPercent = 3.5; // 10% of the unknown 35
const sealBrownPercent = bayPlusSeal * (1 - bayKept);
const shadeChecks = [
  // bay shades: share of all horses (bead proportions over 82.5) times the share bay keeps after seal brown
  { names: ['Standard Bay'], percent: 40.0713 * bayKept, family: 'Bay', key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], percent: 7.36 * bayKept, family: 'Bay', key: 'light', tolerance: 0.15 },
  { names: ['Blood Bay'], percent: 9.8134 * bayKept, family: 'Bay', key: 'blood', tolerance: 0.15 },
  { names: ['Copper Bay'], percent: 7.36 * bayKept, family: 'Bay', key: 'copper', tolerance: 0.15 },
  { names: ['Mahogany Bay'], percent: 13.0845 * bayKept, family: 'Bay', key: 'dark', tolerance: 0.15 },
  { names: ['Honey Bay'], percent: 4.0889 * bayKept, family: 'Bay', key: 'honey', tolerance: 0.15 },
  { names: ['Standard Chestnut'], percent: 2.5375, family: 'Chestnut', key: 'standard', tolerance: 0.15 },
  { names: ['Red Chestnut'], percent: 2.8, family: 'Chestnut', key: 'medium', tolerance: 0.15 },
  { names: ['Light Chestnut'], percent: 0.9625, family: 'Chestnut', key: 'light', tolerance: 0.15 },
  { names: ['Golden Chestnut'], percent: 0.6125, family: 'Chestnut', key: 'golden', tolerance: 0.15 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.8375, family: 'Chestnut', key: 'dark', tolerance: 0.15 },
  // black: a 0.05 weight change moves the standard share by only 0.058 points, so the tolerance is 0.05
  { names: ['Nonfading Black'], percent: 4.0425, family: 'Black', key: 'standard', tolerance: 0.05 },
  { names: ['Fading Black'], percent: 1.2075, family: 'Black', key: 'faded', tolerance: 0.05 },
];
// family totals (percent of all horses) that each shade key sits in, for the weight-sensitivity test
const familyPercent = {
  Bay: bayPlusSeal * bayKept,
  Chestnut: chestnutPercent,
  Black: blackPercent,
  'Seal Brown': sealBrownPercent,
};
// seal brown coats: six equal shades (documented default 1/6 each)
const sealShadeChecks = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map((key, index) => ({
  names: [sealBrownNames[index]],
  percent: sealBrownPercent / 6,
  tolerance: 0.15,
  family: 'Seal Brown',
  key,
}));

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isRoan',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
];

const roll = (profile, rolls, genotypeSeed, phenotypeSeed) => {
  const genotypeRng = seededRng(genotypeSeed);
  const phenotypeRng = seededRng(phenotypeSeed);
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray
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
    if (phenotype.isGrey) {
      bump(categories, 'gray');
    } else {
      bump(counts, phenotype.colorName);
    }
  }
  return { counts, categories, flags, offList, rolls };
};

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
const category = (sample, key) => ((sample.categories.get(key) ?? 0) / sample.rolls) * 100;

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Garron coat colors (Equoria-9mkgj)', () => {
  let profile;
  let breedName;
  let family;
  let shades;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Garron.txt'));
    family = roll(profile, familyRolls, 20261231, 20261232);
    shades = roll(profile, shadeRolls, 20261233, 20261234);
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Garron', () => {
    expect(breedName).toBe('Garron');
  });

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('keeps the bead bay share and the Q-DESK-660 default share of the unknown 35 (constants only)', () => {
    expect(beadBay + unknownBay).toBe(bayPlusSeal);
    expect(bayPlusSeal + chestnutPercent + blackPercent + grayPercent).toBeCloseTo(100, 6);
    expect(unknownBay + chestnutPercent + blackPercent + grayPercent).toBeCloseTo(35, 6);
  });

  it('rolls gray 3.5 near the Q-DESK-660 default target', () => {
    // 300,000 seeded rolls: one standard deviation of a 3.5% share is about 0.034 points.
    expect(Math.abs(category(family, 'gray') - grayPercent)).toBeLessThan(0.15);
  });

  it('rolls bay + seal brown 82.5, chestnut 8.75 and black 5.25 near the targets', () => {
    nearTarget(family, [...bayNames, ...sealBrownNames], bayPlusSeal, 0.25);
    nearTarget(family, chestnutNames, chestnutPercent, 0.25);
    nearTarget(family, blackNames, blackPercent, 0.25);
  });

  it('rolls seal brown at the At share of the bay families, and Wild Bay with the bays', () => {
    nearTarget(family, sealBrownNames, sealBrownPercent, 0.15);
    nearTarget(family, bayNames, bayPlusSeal * bayKept, 0.2);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls no modifier on the seal brown base: no dun, cream or roan name ever appears', () => {
    for (const sample of [family, shades]) {
      for (const name of ['Seal Dun', 'Seal Brown Dunskin', 'Seal Buckskin', 'Seal Brown Roan', 'Bay Roan']) {
        expect(sample.counts.has(name)).toBe(false);
      }
    }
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

  it('rolls only the named coats, never white, brindle, roan, tobiano, leopard, cream or an off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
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

  it('keeps the seed file honest: only gray overlays the base; no dun, roan, tobiano, cream, leopard, white, silver or champagne', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect([...profile.allowedAlleles.G_Gray].sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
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

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, family.counts.has(name) || shades.counts.has(name)]).toEqual([name, false]);
  });
});
