/**
 * Belgian Riding Pony coat colors (Equoria-vxs6e). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed in exclusive
 * categories:
 *   Bay 38%        Standard 18.62, Golden 3.42, Blood 4.56, Copper 3.42, Mahogany 6.08, Honey 1.9, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Black 16%      Nonfading 12.32, Fading 3.68
 *   Grey 14%       every gray coat together
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Unknown 2%     a documented game default: spread in proportion over the other families, so
 *                  every target above is divided by 0.98 (gray 14.29)
 * Loci are solved in order: gray G/g 0.1429 (hides every base coat and cream), then the E, A and
 * cream loci on the other 85.71 percent by least squares (e/e 0.314, a/a 0.2785, n/Cr 0.086). No
 * pinto, white, dun, roan, splash or leopard: those loci have one allowed pair.
 *
 * KNOWN COST (queued as an owner question): the loci roll independently, so cream lands on every
 * base colour at the same rate and palomino : buckskin follows chestnut : bay (about 1 : 1.6), not
 * the bead's 1 : 1. The shipped fit is: Bay 38.78 (of the 38.78 target), Chestnut 24.60 (24.49),
 * Black 16.38 (16.33) of which Smoky Black 1.41 (an unlisted name, counted in the black family),
 * Buckskin 3.65 (3.06) and Palomino 2.31 (3.06).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE Bay (At/a 0.06 and At/At 0.0169 over the non-a/a 0.7215 = 10.66%). Cream on that
 * base is named Seal Buckskin and counted with Buckskin; the seven Seal Brown shades are each 1/7
 * of the seal coats. The bead's Bay and Buckskin shade shares apply to the A/A, A/At and A/a rest
 * (bayKept 89.34%). No roan, dun or other modifier is allowed on At, so there is no Seal Brown
 * Roan or Seal Dun; cream on seal (Seal Buckskin) is the only modifier and it is named and
 * counted here.
 *
 * Expected shares are hard-coded constants from the bead's targets and the fit above, never
 * computed from the seed's weights. The family shares and the shades each roll on their own seeded
 * stream; every shade tolerance is at most 0.15 points, and the last tests prove each one is
 * smaller than the shift a 0.05 change in that shade's own weight would cause (so a wrong weight
 * cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Belgian Riding Pony.txt');
const rolls = 1000000;
const tolerance = 0.15;
// Small families: a 0.05 weight change moves their shades only a little, so their tolerance is
// smaller than the 0.15 default (the last tests prove each is below that shift).
const palominoTolerance = 0.06;
const buckskinTolerance = 0.08;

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
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Fitted family shares of the whole breed (see the header); the bead's targets are in brackets.
const grayTarget = 14.29; // 14 / 0.98
const bayFit = 38.78; // 38 / 0.98
const sealBrownFit = 4.13;
const bayKeptFit = 34.64;
const chestnutFit = 24.6; // 24 / 0.98 = 24.49
const blackFit = 16.38; // 16 / 0.98 = 16.33
const smokyBlackFit = 1.41;
const plainBlackFit = 14.97;
const buckskinFit = 3.65; // 3 / 0.98 = 3.06
const sealBuckskinFit = 0.39;
const buckskinKeptFit = 3.26;
const palominoFit = 2.31; // 3 / 0.98 = 3.06

// Each shade check: the names counted, the percent of the whole breed (bead shade share scaled to
// the fitted family), the family and shadeBias key whose weight sets it, and the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 16.98, family: 'Bay', key: 'standard', familyPercent: bayKeptFit },
  { names: ['Golden Bay'], percent: 3.12, family: 'Bay', key: 'light', familyPercent: bayKeptFit },
  { names: ['Blood Bay'], percent: 4.16, family: 'Bay', key: 'blood', familyPercent: bayKeptFit },
  { names: ['Copper Bay'], percent: 3.12, family: 'Bay', key: 'copper', familyPercent: bayKeptFit },
  { names: ['Mahogany Bay'], percent: 5.54, family: 'Bay', key: 'dark', familyPercent: bayKeptFit },
  { names: ['Honey Bay'], percent: 1.73, family: 'Bay', key: 'honey', familyPercent: bayKeptFit },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: sealBrownFit / 7,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealBrownFit,
  })),
  { names: ['Nonfading Black'], percent: 11.52, family: 'Black', key: 'standard', familyPercent: plainBlackFit },
  { names: ['Fading Black'], percent: 3.44, family: 'Black', key: 'faded', familyPercent: plainBlackFit },
  { names: ['Standard Chestnut'], percent: 7.13, family: 'Chestnut', key: 'standard', familyPercent: chestnutFit },
  { names: ['Red Chestnut'], percent: 7.87, family: 'Chestnut', key: 'medium', familyPercent: chestnutFit },
  { names: ['Light Chestnut'], percent: 2.71, family: 'Chestnut', key: 'light', familyPercent: chestnutFit },
  { names: ['Golden Chestnut'], percent: 1.72, family: 'Chestnut', key: 'golden', familyPercent: chestnutFit },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 5.17,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFit,
  },
  { names: ['Classic Buckskin'], percent: 1.47, family: 'Buckskin', key: 'standard', familyPercent: buckskinKeptFit },
  { names: ['Golden Buckskin'], percent: 0.91, family: 'Buckskin', key: 'golden', familyPercent: buckskinKeptFit },
  { names: ['Buttermilk Buckskin'], percent: 0.55, family: 'Buckskin', key: 'cream', familyPercent: buckskinKeptFit },
  { names: ['Copper Buckskin'], percent: 0.33, family: 'Buckskin', key: 'copper', familyPercent: buckskinKeptFit },
  { names: ['Classic Palomino'], percent: 0.81, family: 'Palomino', key: 'standard', familyPercent: palominoFit },
  { names: ['Golden Palomino'], percent: 0.58, family: 'Palomino', key: 'golden', familyPercent: palominoFit },
  { names: ['Light Palomino'], percent: 0.35, family: 'Palomino', key: 'light', familyPercent: palominoFit },
  { names: ['Dark Palomino'], percent: 0.28, family: 'Palomino', key: 'dark', familyPercent: palominoFit },
  { names: ['Chocolate Palomino'], percent: 0.19, family: 'Palomino', key: 'chocolate', familyPercent: palominoFit },
  { names: ['Isabella Palomino'], percent: 0.12, family: 'Palomino', key: 'isabella', familyPercent: palominoFit },
];

const allowedFor = family => ({ Palomino: palominoTolerance, Buckskin: buckskinTolerance })[family] ?? tolerance;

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

describe('Belgian Riding Pony coat colors (Equoria-vxs6e)', () => {
  let profile;
  let families; // seeded stream for the family shares
  let shades; // its own seeded stream for the shade shares

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Belgian Riding Pony.txt'));
    families = tally(profile, 20261214);
    shades = tally(profile, 20261215);
  }, 300000);

  const share = (stream, names) => names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (stream, names, percent, allowed = tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < allowed]).toEqual([names, true]);

  it('rolls gray at the target 14.29 of the whole breed (14 spread over the 2 percent Unknown)', () => {
    expect(Math.abs((families.grays / rolls) * 100 - grayTarget)).toBeLessThan(tolerance);
  });

  it('rolls bay (seal brown inside it) at 38.78 and black at 16.38, with Smoky Black 1.41 inside it', () => {
    near(families, [...bayNames, ...sealBrownNames], bayFit);
    near(families, sealBrownNames, sealBrownFit);
    near(families, blackNames, blackFit);
    near(families, plainBlackNames, plainBlackFit);
    near(families, ['Smoky Black'], smokyBlackFit);
  });

  it('rolls chestnut 24.6, palomino 2.31 (bead 3.06) and buckskin 3.65 with Seal Buckskin 0.39 (bead 3.06)', () => {
    near(families, chestnutNames, chestnutFit);
    near(families, palominoNames, palominoFit);
    near(families, [...buckskinNames, 'Seal Buckskin'], buckskinFit);
    near(families, ['Seal Buckskin'], sealBuckskinFit);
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

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(families.counts.has('Wild Bay')).toBe(false);
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the plain black shades 11.52 : 3.44 (0.77 : 0.23 of the plain black the cream leaves)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(shades, names, percent);
    }
  });

  it('rolls each chestnut shade at its share of the fitted chestnut (Dark and Liver together 5.17)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(shades, names, percent);
    }
  });

  it('rolls each buckskin shade at the bead share of the fitted buckskin (Seal Buckskin counted apart)', () => {
    for (const { names, percent, family } of shadeChecks.filter(check => check.family === 'Buckskin')) {
      near(shades, names, percent, allowedFor(family));
    }
  });

  it('rolls each palomino shade at the bead share of the fitted palomino', () => {
    for (const { names, percent, family } of shadeChecks.filter(check => check.family === 'Palomino')) {
      near(shades, names, percent, allowedFor(family));
    }
  });

  it('rolls only the named coats, never dun, white, roan, pinto or cremello, and no genotype outside the list', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
    for (const stream of [families, shades]) {
      expect([...stream.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...stream.unexpected]).toEqual([]);
      expect(stream.offList).toBe(0);
    }
  });

  it('keeps every shade tolerance at 0.15 or less', () => {
    expect(tolerance).toBeLessThanOrEqual(0.15);
    for (const { family } of shadeChecks) {
      expect(allowedFor(family)).toBeLessThanOrEqual(0.15);
    }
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
      expect([names, allowedFor(family) < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: gray, cream and the base loci only', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Palomino',
      'Seal Brown',
    ]);
    expect(profile.disallowedCombinations).toEqual({});
  });
});
