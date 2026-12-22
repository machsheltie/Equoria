/**
 * Narragansett Pacer coat colors (Equoria-ynvft). The bead's targets (game estimates for an Equoria
 * reconstruction of an extinct population, never observations, never shown to players), as shares
 * of the whole generated breed:
 *   Chestnut 90%   Standard 18, Red 30.6, Light 23.4, Golden 9.9, Dark 6.3 + Liver 1.8
 *   Unknown 10%    colors the accounts do not document. Documented default: no coat of its own;
 *                  these horses roll E/E and show as plain Bay (one owner question queued, since a
 *                  bay coat is not in the bead).
 * Chestnut is e/e at 0.90. Dark Chestnut never rolls on its own: the engine names the dark shade
 * Dark or Liver by genotype, so the two are counted together (8.1).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At (A/A 0.64,
 * A/At 0.32, At/At 0.04). Chestnut hides the A locus, so only the 10 percent Unknown bays can show
 * it: Seal Brown is 10 x 0.04 = 0.4 and plain Bay is 9.6. No roan, dun, cream or other modifier is
 * allowed, so no modifier coat on the seal brown base exists. The bead has no bay shade targets, so
 * the bay shades use the standard split (documented default): Standard 0.49, Golden 0.09,
 * Blood 0.12, Copper 0.09, Mahogany 0.16, Honey 0.05 of 9.6 (Wild 0).
 *
 * Expected shares below are hard-coded constants from the bead targets, never computed from the
 * seed. Each stream has its own seed: the family sample (genotype and phenotype streams) and a
 * larger shade sample (its own genotype and phenotype streams), so no shade tolerance exceeds 0.15.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Narragansett Pacer.txt');
const familyRolls = 100000;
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

// Hard-coded from the bead (Equoria-ynvft): chestnut 90, unknown 10 (plain bay), At/At 4 percent of bays.
const shares = { chestnut: 90, bay: 9.6, sealBrown: 0.4 };
// Shade checks: names counted, percent of the whole breed, tolerance, family, shadeBias key,
// and the family's percent of the whole breed (for the weight-sensitivity test).
const shadeChecks = [
  { names: ['Standard Chestnut'], percent: 18, family: 'Chestnut', key: 'standard', familyPercent: 90 },
  { names: ['Red Chestnut'], percent: 30.6, family: 'Chestnut', key: 'medium', familyPercent: 90 },
  { names: ['Light Chestnut'], percent: 23.4, family: 'Chestnut', key: 'light', familyPercent: 90 },
  { names: ['Golden Chestnut'], percent: 9.9, family: 'Chestnut', key: 'golden', familyPercent: 90 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 8.1, family: 'Chestnut', key: 'dark', familyPercent: 90 },
  { names: ['Standard Bay'], percent: 4.6726, family: 'Bay', key: 'standard', familyPercent: 9.6 },
  { names: ['Golden Bay'], percent: 0.8582, family: 'Bay', key: 'light', familyPercent: 9.6 },
  { names: ['Blood Bay'], percent: 1.1443, family: 'Bay', key: 'blood', familyPercent: 9.6 },
  { names: ['Copper Bay'], percent: 0.8582, family: 'Bay', key: 'copper', familyPercent: 9.6 },
  { names: ['Mahogany Bay'], percent: 1.5258, family: 'Bay', key: 'dark', familyPercent: 9.6 },
  { names: ['Honey Bay'], percent: 0.4768, family: 'Bay', key: 'honey', familyPercent: 9.6 },
].map(check => ({ ...check, tolerance: 0.15 }));

const flagNames = [
  'isAppaloosa',
  'isWhite',
  'isGrey',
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
  const counts = new Map();
  const flags = new Set();
  let offList = 0;
  let atAt = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (genotype.A_Agouti === 'At/At') {
      atAt++;
    }
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, offList, atAt, rolls };
};

const sharePercent = (sample, names) =>
  (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;

describe('Narragansett Pacer coat colors (Equoria-ynvft)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Narragansett Pacer.txt'));
    family = roll(profile, familyRolls, 20261214, 20261215);
    shades = roll(profile, shadeRolls, 20261216, 20261217);
  });

  const nearTarget = (sample, names, target, tolerance) =>
    expect([names, Math.abs(sharePercent(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls chestnut near 90 percent, with the rest an unnamed plain bay base', () => {
    // 100,000 seeded rolls: one standard deviation of a 90% share is about 0.095 points.
    nearTarget(family, chestnutNames, shares.chestnut, 0.3);
    nearTarget(family, [...bayNames, ...sealBrownNames], 100 - shares.chestnut, 0.3);
  });

  it('rolls plain bay at 9.6 and seal brown at 0.4 (At/At on the unknown bays)', () => {
    nearTarget(family, bayNames, shares.bay, 0.3);
    nearTarget(family, sealBrownNames, shares.sealBrown, 0.1);
    expect(Math.abs((family.atAt / familyRolls) * 100 - 4)).toBeLessThan(0.15);
  });

  it('rolls each chestnut and bay shade at its share of the whole breed (own larger stream)', () => {
    for (const { names, percent, tolerance } of shadeChecks) {
      nearTarget(shades, names, percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(shades.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only chestnut, bay and seal brown: no black, white, gray, roan, dun, pinto or off-list genotype', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames]);
    for (const sample of [family, shades]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family: shadeFamily, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: only E and A vary, no overlay or pattern gene is allowed', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'e/e']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A+/A', 'A+/A+', 'A+/At', 'A/A', 'A/At', 'At/At']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Chestnut', 'Seal Brown']);
  });
});
