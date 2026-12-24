/**
 * Gayoe coat colors (Equoria-a8ol3). The bead lists Chestnut 39 / Black 39 / Gray 6 / Unknown 16 (game
 * estimates, never shown to players). The unknown 16 follows the owner-question default Q-DESK-660
 * option A (pending the owner's answer): Bay 50 / Chestnut 25 / Black 15 / Gray 10 of the 16, so the
 * fitted shares of ALL horses (four exclusive categories, sum 100) are:
 *   Bay + seal brown 8   Chestnut 43   Black 41.4   Gray 7.6
 * Classified in the order gray, then the plain base coat; the seed file solves its loci in the same order.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At, so about 14.7% of the
 * bay share (At/At and At/a) rolls as seal brown and the bay coats keep 85.3% (bayKept). The Bay 8 total
 * is the bay + seal brown total. The breed has no dun, roan or cream, so no modifier can sit on the seal
 * brown base: every seal brown modifier name the namer has (sealBrownModifierNames.mjs) is
 * checked by its own name and never rolls, and no roan is ever called Bay Roan.
 *
 * Documented cost: none against the bead's listed families; the only gap is the Q-DESK-660 default for
 * the unknown share, checked below as a constants-only comparison (bead constants plus the default split
 * equal the fitted constants). Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together. Wild Bay has no shade weight.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Gayoe.txt');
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
// every modifier on the seal brown base, each checked by its own name (none can roll in this breed)
// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const sealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

// Hard-coded from the bead (Equoria-a8ol3), percent of all horses.
const beadChestnut = 39;
const beadBlack = 39;
const beadGray = 6;
const beadUnknown = 16;
const bayPlusSeal = 8; // Q-DESK-660 default A: 50% of the unknown 16
const chestnutTotal = 43; // 39 + 25% of 16
const blackTotal = 41.4; // 39 + 15% of 16
const grayTotal = 7.6; // 6 + 10% of 16
const bayKept = 0.853; // seal brown takes 14.7% of the bay share (At/At 0.0022 + At/a 0.0216 of 0.1619)
const sealBrownPercent = bayPlusSeal * (1 - bayKept);
const shadeChecks = [
  // bay shades: standard default split (documented) times the bay + seal total times what bay keeps
  { names: ['Standard Bay'], percent: bayPlusSeal * 0.49 * bayKept, family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], percent: bayPlusSeal * 0.09 * bayKept, family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], percent: bayPlusSeal * 0.12 * bayKept, family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], percent: bayPlusSeal * 0.09 * bayKept, family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], percent: bayPlusSeal * 0.16 * bayKept, family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], percent: bayPlusSeal * 0.05 * bayKept, family: 'Bay', key: 'honey' },
  // chestnut and black shades: the bead's shares over its family total of 39, scaled to the fitted totals
  { names: ['Standard Chestnut'], percent: chestnutTotal * 0.29, family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], percent: chestnutTotal * 0.32, family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], percent: chestnutTotal * 0.11, family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], percent: chestnutTotal * 0.07, family: 'Chestnut', key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: chestnutTotal * 0.21, family: 'Chestnut', key: 'dark' },
  { names: ['Nonfading Black'], percent: blackTotal * 0.77, family: 'Black', key: 'standard' },
  { names: ['Fading Black'], percent: blackTotal * 0.23, family: 'Black', key: 'faded' },
].map(check => ({ ...check, tolerance: 0.15 }));
// family totals (percent of all horses) that each shade key sits in, for the weight-sensitivity test
const familyPercent = {
  Bay: bayPlusSeal * bayKept,
  Chestnut: chestnutTotal,
  Black: blackTotal,
  'Seal Brown': sealBrownPercent,
};
// seal brown coats: six equal shades (documented default 1/6 each). The family is small (about 1.2
// percent of all horses), so the tolerance is 0.04, below the 0.05 shift a 0.05 weight change causes.
const sealShadeChecks = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map((key, index) => ({
  names: [sealBrownNames[index]],
  percent: sealBrownPercent / 6,
  tolerance: 0.04,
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

describe('Gayoe coat colors (Equoria-a8ol3)', () => {
  let profile;
  let breedName;
  let family;
  let shades;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Gayoe.txt'));
    family = roll(profile, familyRolls, 20261231, 20261232);
    shades = roll(profile, shadeRolls, 20261233, 20261234);
  }, 100000);

  it('reads its own seed file: the parsed breed name is exactly Gayoe', () => {
    expect(breedName).toBe('Gayoe');
  });

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('keeps the fitted constants equal to the bead plus the Q-DESK-660 default A split of the unknown 16', () => {
    // constants only: bead chestnut 39, black 39, gray 6, unknown 16 -> Bay 50 / Chestnut 25 / Black 15 / Gray 10
    expect(beadChestnut + beadBlack + beadGray + beadUnknown).toBe(100);
    expect(bayPlusSeal).toBeCloseTo(beadUnknown * 0.5, 2);
    expect(chestnutTotal).toBeCloseTo(beadChestnut + beadUnknown * 0.25, 2);
    expect(blackTotal).toBeCloseTo(beadBlack + beadUnknown * 0.15, 2);
    expect(grayTotal).toBeCloseTo(beadGray + beadUnknown * 0.1, 2);
    expect(bayPlusSeal + chestnutTotal + blackTotal + grayTotal).toBeCloseTo(100, 2);
  });

  it('rolls gray 7.6 near the fitted target', () => {
    // 300,000 seeded rolls: one standard deviation of a 7.6% share is about 0.05 points.
    expect(Math.abs(category(family, 'gray') - grayTotal)).toBeLessThan(0.15);
  });

  it('rolls bay + seal brown 8, chestnut 43 and black 41.4 near the fitted targets', () => {
    nearTarget(family, [...bayNames, ...sealBrownNames], bayPlusSeal, 0.25);
    nearTarget(family, chestnutNames, chestnutTotal, 0.25);
    nearTarget(family, blackNames, blackTotal, 0.25);
  });

  it('rolls seal brown at the At share of the bay families, and Wild Bay with the bays', () => {
    nearTarget(family, sealBrownNames, sealBrownPercent, 0.15);
    nearTarget(family, bayNames, bayPlusSeal * bayKept, 0.2);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it.each(sealModifierNames)('never rolls the seal brown base modifier %s (no dun, roan or cream here)', name => {
    expect(family.counts.has(name)).toBe(false);
    expect(shades.counts.has(name)).toBe(false);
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

  it('rolls only the named coats, never white, roan, dun, pinto, leopard, cream or an off-list genotype', () => {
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

  it('keeps the seed file honest: no dun, roan, cream, pinto, leopard, white, silver or champagne is allowed', () => {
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
});
