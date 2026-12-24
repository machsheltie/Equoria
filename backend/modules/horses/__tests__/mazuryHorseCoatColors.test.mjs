/**
 * Mazury horse coat colors (Equoria-549xy, step Equoria-mnqtd). The bead gives Unknown 100%, so the coat
 * starts from the Q-DESK-660 default A (Bay 50 / Chestnut 25 / Black 15 / Gray 10, pending the owner's
 * answer) and takes one five-point step toward chestnut, the direction Dot's batch 01 research gives
 * (Q-DESK-682 B). Old contract: Bay 50 / Chestnut 25. New contract (owner-requested step): Bay 45 /
 * Chestnut 30; Black 15 and Gray 10 do not move. The exclusive categories, as shares of the whole
 * generated breed, are:
 *   Bay 45%        bay + seal brown, with the standard bay shade proportions kept: Standard 22.05, Golden 4.05,
 *                  Blood 5.4, Copper 4.05, Mahogany 7.2, Honey 2.25, Wild 0
 *   Chestnut 30%   Standard 8.7, Red 9.6, Light 3.3, Golden 2.1, Dark + Liver 6.3
 *   Black 15%      Nonfading 11.55, Fading 3.45
 *   Gray 10%       every gray coat
 * Classified in the order gray, then the plain base coat; the seed file solves its loci in the same
 * order. The chestnut and black shade splits are the standard ones, a documented default.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At, so 14.67% of the
 * bay share (At/At and At/a) rolls as seal brown and the bay coats keep 85.33% (bayKept). The Bay 45
 * target is the bay + seal brown total. The breed has no dun, cream or roan, so no modifier can sit on the seal
 * brown base: every seal brown modifier name the namer has (sealBrownModifierNames.mjs)
 * has its own never-rolls check.
 *
 * No documented cost: the fit reaches every coat share above, so the rolled shares are pinned to those
 * targets themselves. The 50 / 25 / 15 / 10 split is the Q-DESK-660 default and is pinned here as a
 * documented constant. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mazury horse.txt');
const familyRolls = 500000; // sd of the 45% share is 0.07 points, so the 0.25 tolerance is 3.5 sd; five other seeds at 640k rolls stayed under 0.09 worst shade deviation
const shadeRolls = 900000; // five other seeds at 1.1M rolls: worst shade deviation 0.059 against the 0.15 tolerance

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

// Hard-coded from the bead (Equoria-549xy), the Q-DESK-660 default A and the Q-DESK-682 B step, percent of all horses.
const bayKept = 0.85333; // seal brown takes 14.67% of the bay share (At/At 0.01 + At/a 0.1 of 0.75)
const beadUnknown = 100;
const bayPlusSeal = 45; // Q-DESK-660 default A 50, one five-point step toward chestnut (Q-DESK-682 B)
const chestnutPercent = 30; // default A 25 plus the step
const blackPercent = 15;
const grayPercent = 10;
const sealBrownPercent = bayPlusSeal * (1 - bayKept);
const shadeChecks = [
  // bay shades: share of all horses (standard proportions over 45) times the share bay keeps after seal brown
  { names: ['Standard Bay'], percent: 21.8571 * bayKept, family: 'Bay', key: 'standard', tolerance: 0.15 },
  { names: ['Golden Bay'], percent: 4.0146 * bayKept, family: 'Bay', key: 'light', tolerance: 0.15 },
  { names: ['Blood Bay'], percent: 5.3527 * bayKept, family: 'Bay', key: 'blood', tolerance: 0.15 },
  { names: ['Copper Bay'], percent: 4.0146 * bayKept, family: 'Bay', key: 'copper', tolerance: 0.15 },
  { names: ['Mahogany Bay'], percent: 7.137 * bayKept, family: 'Bay', key: 'dark', tolerance: 0.15 },
  { names: ['Honey Bay'], percent: 2.2303 * bayKept, family: 'Bay', key: 'honey', tolerance: 0.15 },
  { names: ['Standard Chestnut'], percent: 8.7, family: 'Chestnut', key: 'standard', tolerance: 0.15 },
  { names: ['Red Chestnut'], percent: 9.6, family: 'Chestnut', key: 'medium', tolerance: 0.15 },
  { names: ['Light Chestnut'], percent: 3.3, family: 'Chestnut', key: 'light', tolerance: 0.15 },
  { names: ['Golden Chestnut'], percent: 2.1, family: 'Chestnut', key: 'golden', tolerance: 0.15 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.3, family: 'Chestnut', key: 'dark', tolerance: 0.15 },
  // black: a 0.05 weight change moves the standard share by only 0.164 points, so the tolerance is 0.15
  { names: ['Nonfading Black'], percent: 11.55, family: 'Black', key: 'standard', tolerance: 0.15 },
  { names: ['Fading Black'], percent: 3.45, family: 'Black', key: 'faded', tolerance: 0.15 },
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

describe('Mazury horse coat colors (Equoria-549xy)', () => {
  let profile;
  let breedName;
  let family;
  let shades;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mazury horse.txt'));
    family = roll(profile, familyRolls, 20261231, 20261232);
    shades = roll(profile, shadeRolls, 20261233, 20261234);
  }, 200000);

  it('reads its own seed file: the parsed breed name is exactly Mazury horse', () => {
    expect(breedName).toBe('Mazury horse');
  });

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('pins the default A split after the Q-DESK-682 B step: bay -5, chestnut +5, nothing else (constants only)', () => {
    expect(bayPlusSeal + chestnutPercent + blackPercent + grayPercent).toBeCloseTo(beadUnknown, 6);
    expect(bayPlusSeal).toBe(45);
    expect(chestnutPercent).toBe(30);
    expect(50 - bayPlusSeal).toBe(5);
    expect(chestnutPercent - 25).toBe(5);
    expect(blackPercent).toBe(15);
    expect(grayPercent).toBe(10);
  });

  it('rolls gray 10 near the unchanged default target', () => {
    // 500,000 seeded rolls: one standard deviation of a 10% share is about 0.042 points.
    expect(Math.abs(category(family, 'gray') - grayPercent)).toBeLessThan(0.25);
  });

  it('rolls bay + seal brown 45, chestnut 30 and black 15 near the targets', () => {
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
