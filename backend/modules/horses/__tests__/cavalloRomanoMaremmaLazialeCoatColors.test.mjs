/**
 * Cavallo Romano della Maremma Laziale coat colors (Equoria-wusnv). The bead's targets are game
 * estimates (never observations, never shown to players), as shares of the whole generated breed
 * in exclusive categories:
 *   Bay 52%        Standard 25.48, Golden 4.68, Blood 6.24, Copper 4.68, Mahogany 8.32, Honey 2.6, Wild 0
 *   Black 21%      Nonfading 16.17, Fading 4.83
 *   Chestnut 15%   Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.25 + Liver 0.9
 *   Grey 12%       every gray coat together
 * Loci are solved in order: gray G/g 0.12 (hides every base coat), then the E and A loci on the
 * other 88 percent (e/e 0.1705, a/a 0.2877), so every family is exact. No cream, dun, roan, pinto,
 * white, splash or leopard: those loci have one allowed pair.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE Bay (At/a 0.06 and At/At 0.0165 over the non-a/a 0.7123 = 10.74% of bay, 5.585 of
 * the whole breed). The seven Seal Brown shades are each 1/7 of the seal coats. The bead's Bay
 * shade shares apply to the A/A, A/At and A/a rest (46.415 of the whole breed, so Standard Bay is
 * 25.48 x 0.8926 = 22.74). No roan, dun, cream or other modifier is allowed on At, so there is no
 * Seal Brown Roan, Seal Dun or Seal Buckskin; no coat outside the bead's list is produced.
 *
 * Expected shares are hard-coded constants from the bead's targets, never computed from the seed's
 * weights. The family shares and the shades each roll on their own seeded stream; every shade
 * tolerance is at most 0.15 points, and the last tests prove each one is smaller than the shift a
 * 0.05 change in that shade's own weight would cause (so a wrong weight cannot pass).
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
const breedName = 'Cavallo Romano della Maremma Laziale';
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', `${breedName}.txt`);
const rolls = 1000000;
const tolerance = 0.15;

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
const sealBrownKeys = ['standard', 'dark', 'light', 'sealskin', 'black', 'mahogany', 'chocolate'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Bead targets (percent of the whole breed).
const grayTarget = 12;
const bayTarget = 52;
const blackTarget = 21;
const chestnutTarget = 15;
// Seal brown inside bay: 0.0765 / 0.7123 of the bay horses; the rest keep the bead's bay shades.
const sealBrownTarget = 5.585;
const bayKept = 46.415;

// Each shade check: the names counted, the percent of the whole breed, the family and shadeBias
// key whose weight sets it, and the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 22.74, family: 'Bay', key: 'standard', familyPercent: bayKept },
  { names: ['Golden Bay'], percent: 4.18, family: 'Bay', key: 'light', familyPercent: bayKept },
  { names: ['Blood Bay'], percent: 5.57, family: 'Bay', key: 'blood', familyPercent: bayKept },
  { names: ['Copper Bay'], percent: 4.18, family: 'Bay', key: 'copper', familyPercent: bayKept },
  { names: ['Mahogany Bay'], percent: 7.43, family: 'Bay', key: 'dark', familyPercent: bayKept },
  { names: ['Honey Bay'], percent: 2.32, family: 'Bay', key: 'honey', familyPercent: bayKept },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: sealBrownTarget / 7,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealBrownTarget,
  })),
  { names: ['Nonfading Black'], percent: 16.17, family: 'Black', key: 'standard', familyPercent: blackTarget },
  { names: ['Fading Black'], percent: 4.83, family: 'Black', key: 'faded', familyPercent: blackTarget },
  { names: ['Standard Chestnut'], percent: 4.35, family: 'Chestnut', key: 'standard', familyPercent: chestnutTarget },
  { names: ['Red Chestnut'], percent: 4.8, family: 'Chestnut', key: 'medium', familyPercent: chestnutTarget },
  { names: ['Light Chestnut'], percent: 1.65, family: 'Chestnut', key: 'light', familyPercent: chestnutTarget },
  { names: ['Golden Chestnut'], percent: 1.05, family: 'Chestnut', key: 'golden', familyPercent: chestnutTarget },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 3.15,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutTarget,
  },
];

// One seeded stream: tally every phenotype colour name; gray is counted apart, with the count of
// anything outside the named coats and of genotypes outside the starting list.
function tally(profile, seed) {
  const counts = new Map();
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;
  const rng = seededRng(seed);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isGrey) {
      grays++;
      continue;
    }
    if (
      phenotype.isWhite ||
      phenotype.isBrindle ||
      phenotype.isRoan ||
      phenotype.isAppaloosa ||
      phenotype.hasTobiano ||
      phenotype.hasFrameOvero ||
      phenotype.hasSabino ||
      phenotype.hasSplash
    ) {
      unexpected.add(phenotype.colorName);
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, unexpected, offList, grays };
}

describe('Cavallo Romano della Maremma Laziale coat colors (Equoria-wusnv)', () => {
  let profile;
  let families; // seeded stream for the family shares
  let shades; // its own seeded stream for the shade shares

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), `${breedName}.txt`));
    families = tally(profile, 20261214);
    shades = tally(profile, 20261215);
  }, 300000);

  const share = (stream, names) => names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (stream, names, percent) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls gray at the bead target 12 of the whole breed', () => {
    expect(Math.abs((families.grays / rolls) * 100 - grayTarget)).toBeLessThan(tolerance);
  });

  it('rolls bay (seal brown inside it) at 52, black at 21 and chestnut at 15', () => {
    near(families, [...bayNames, ...sealBrownNames], bayTarget);
    near(families, sealBrownNames, sealBrownTarget);
    near(families, blackNames, blackTarget);
    near(families, chestnutNames, chestnutTarget);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(shades, names, percent);
    }
  });

  it('rolls each of the seven seal brown shades at one seventh of the seal brown coats', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Seal Brown')) {
      near(shades, names, percent);
    }
  });

  it('never rolls Wild Bay (the bead gives it 0)', () => {
    expect(families.counts.has('Wild Bay')).toBe(false);
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades 16.17 : 4.83', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(shades, names, percent);
    }
  });

  it('rolls each chestnut shade at its bead share (Dark and Liver together 3.15)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(shades, names, percent);
    }
  });

  it('rolls only the named coats, never dun, cream, white, roan, pinto or a seal modifier, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    for (const stream of [families, shades]) {
      expect([...stream.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...stream.unexpected]).toEqual([]);
      expect(stream.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance at 0.15 or less', () => {
    expect(tolerance).toBeLessThanOrEqual(0.15);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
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

  it('keeps the seed file honest: gray and the base loci only', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.disallowedCombinations).toEqual({});
  });
});
