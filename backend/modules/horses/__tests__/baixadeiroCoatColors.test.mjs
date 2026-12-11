/**
 * Baixadeiro coat colors (Equoria-blj1u). The research counts visible coats of the Maranhao
 * wetland horse (a 2016 study plus a later review: gray predominant, no verified pampa, persa or
 * leopard pattern). The bead's targets are game estimates, never observations and never shown to
 * players, as shares of the whole generated breed in exclusive categories:
 *   Gray 52%       every gray coat (age progressions are the engine's own)
 *   Bay 28%        Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Roan 8%
 *   Buckskin 6%    Classic 2.7, Golden 1.68, Buttermilk 1.02, Copper 0.6
 *   Chestnut 3%    Standard 0.87, Red 0.96, Light 0.33, Golden 0.21, Dark 0.45 + Liver 0.18
 *   Unknown 3%
 * The 3 percent Unknown (visually white and miscellaneous coats, no allele assigned) is a
 * documented game default (spread in proportion): no white or pattern locus is used, so every
 * target is divided by 0.97 and the measured shares are x / 0.97: gray 53.61, bay 28.87, roan 8.25,
 * buckskin 6.19, chestnut 3.09. The categories are classified in the order gray, roan, then the
 * plain base coat, and the seed file solves its loci in the same order (gray, roan 8/45 of the
 * rest, then the base and cream mix). A roan horse can carry cream, which keeps it in the roan
 * category. Seal brown (owner ruling 2026-12-11, Q-DESK-672) is the At/At horse, 0.04 of the base
 * pool, and rolls inside the bay and buckskin families (Seal Buckskin); bayKept is the rest.
 *
 * KNOWN COST: cream is independent of base colour, so it also turns about 17 percent of the
 * chestnut horses into Palomino (about 0.6 of the breed, not in the bead's list), and chestnut,
 * buckskin and bay land at 0.91, 0.97 and 1.00 of their targets (the least-squares fit). Each
 * chestnut shade is therefore tested at 0.9105 of its share, and each buckskin shade at 0.968.
 * Dark Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark and Liver are
 * tested together. Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a
 * statement about the fit, and the last tests prove every shade tolerance is smaller than the shift
 * a 0.05 change in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Baixadeiro.txt');
const rolls = 100000;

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
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Measured targets are the bead's x / 0.97. At/At (seal brown) is 0.04 of the A pool; the
// least-squares fit lands each family at the ratio of its target named in the header.
const unknownScale = 1 / 0.97;
const bayKept = 0.96;
const bayRatio = 0.996;
const buckskinRatio = 0.968;
const chestnutRatio = 0.9105;

// Each shade check: the names counted, the percent of the whole breed, the tolerance, the family
// and the shadeBias key whose weight sets it (the dark chestnut shade is one weight).
const bay = (names, bead, key, tolerance) => ({
  names,
  percent: bead * unknownScale * bayRatio * bayKept,
  tolerance,
  family: 'Bay',
  key,
  familyPercent: 28 * unknownScale * bayRatio * bayKept,
});
const buckskin = (names, bead, key, tolerance) => ({
  names,
  percent: bead * unknownScale * buckskinRatio * bayKept,
  tolerance,
  family: 'Buckskin',
  key,
  familyPercent: 6 * unknownScale * buckskinRatio * bayKept,
});
const chestnut = (names, bead, key, tolerance) => ({
  names,
  percent: bead * unknownScale * chestnutRatio,
  tolerance,
  family: 'Chestnut',
  key,
  familyPercent: 3 * unknownScale * chestnutRatio,
});
const shadeChecks = [
  bay(['Standard Bay'], 13.72, 'standard', 0.3),
  bay(['Golden Bay'], 2.52, 'light', 0.3),
  bay(['Blood Bay'], 3.36, 'blood', 0.3),
  bay(['Copper Bay'], 2.52, 'copper', 0.3),
  bay(['Mahogany Bay'], 4.48, 'dark', 0.3),
  bay(['Honey Bay'], 1.4, 'honey', 0.3),
  buckskin(['Classic Buckskin'], 2.7, 'standard', 0.14),
  buckskin(['Golden Buckskin'], 1.68, 'golden', 0.18),
  buckskin(['Buttermilk Buckskin'], 1.02, 'cream', 0.2),
  buckskin(['Copper Buckskin'], 0.6, 'copper', 0.2),
  chestnut(['Standard Chestnut'], 0.87, 'standard', 0.09),
  chestnut(['Red Chestnut'], 0.96, 'medium', 0.09),
  chestnut(['Light Chestnut'], 0.33, 'light', 0.09),
  chestnut(['Golden Chestnut'], 0.21, 'golden', 0.09),
  chestnut(['Dark Chestnut', 'Liver Chestnut'], 0.63, 'dark', 0.09),
];

describe('Baixadeiro coat colors (Equoria-blj1u)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Baixadeiro.txt'));
    const rng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'isBrindle',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const name = phenotype.colorName;
      if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 52 and roan 8 of all horses (x / 0.97)', () => {
    expect(Math.abs(category('gray') - 52 * unknownScale)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 8 * unknownScale)).toBeLessThan(0.15);
  });

  it('rolls bay, buckskin and chestnut at the targets within the documented cream cost', () => {
    nearTarget([...bayNames, ...sealBrownNames], 28 * unknownScale, 0.3);
    nearTarget(sealBrownNames, 28 * unknownScale * bayRatio * (1 - bayKept), 0.15);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 6 * unknownScale, 0.3);
    nearTarget(['Seal Buckskin'], 6 * unknownScale * buckskinRatio * (1 - bayKept), 0.1);
    // cream also turns chestnut into palomino, so chestnut is 0.9105 of its target
    nearTarget(chestnutNames, 3 * unknownScale, 0.35);
    nearTarget(palominoNames, 0.63, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Bay')) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each buckskin shade at its share of the whole breed', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Buckskin')) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('rolls each chestnut shade near its share of the whole breed (Dark and Liver together)', () => {
    for (const { names, percent, tolerance } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      nearTarget(names, percent, tolerance);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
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

  it('rolls only the named plain coats, never black, white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no black allele, no dun, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A/A', 'A/At', 'At/At']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.64, 'A/At': 0.32, 'At/At': 0.04 });
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
