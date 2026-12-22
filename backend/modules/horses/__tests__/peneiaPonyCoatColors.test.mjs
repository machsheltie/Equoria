/**
 * Peneia Pony coat colors (Equoria-qrz5x). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed, in four exclusive
 * categories that sum to 100:
 *   Gray 20%       every horse that carries the gray allele G (any base coat; gray hides it)
 *   Bay 40%        Standard 19.6, Golden 3.6, Blood 4.8, Copper 3.6, Mahogany 6.4, Honey 2, Wild 0
 *   Black 25%      Nonfading 19.25, Fading 5.75
 *   Chestnut 15%   Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.25, Liver 0.9
 * Loci are solved in order: gray G/g 0.20, then the base mix over the other 80 (e/e 15 / 80 =
 * 0.1875; a/a = 25 / 65 = 0.3846 among E_ horses). Cream, dun, roan, pinto, silver, champagne, white,
 * splash and leopard have one allowed pair each, so there is no unknown share and no leak coat.
 * Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together (3.15). Wild
 * Bay has no shade weight: it comes from the A+ pairs, rarely.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE the Bay 40 (At/a 0.08 and At/At 0.0086, with E_). The plain bay shades keep bayKept
 * of each bay target: the A-carrying bay genotypes (A/A 0.1379 + A/At 0.0689 + A/a 0.32) over the
 * non-a/a total 0.6154. No roan, dun, cream or other modifier is allowed on At, so there is no Seal
 * Brown Roan or Seal Dun in this breed.
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's weights.
 * Every tolerance is at most 0.15 points, so the sample is its own seeded stream of one million
 * rolls; the last tests prove every shade tolerance is smaller than the shift a 0.05 change in that
 * shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Peneia Pony.txt');
const rolls = 1000000;
const tolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
// A-carrying bay genotypes (0.1379 + 0.0689 + 0.32) over the non-a/a 0.6154 (At/a and At/At are seal).
const bayKept = (0.1379 + 0.0689 + 0.32) / 0.6154;

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 40 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 19.4296 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 3.5687 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 4.7583 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 3.5687 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 6.3444 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 1.9826 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Nonfading Black'], percent: 19.25, family: 'Black', key: 'standard', familyPercent: 25 },
  { names: ['Fading Black'], percent: 5.75, family: 'Black', key: 'faded', familyPercent: 25 },
  { names: ['Standard Chestnut'], percent: 4.35, family: 'Chestnut', key: 'standard', familyPercent: 15 },
  { names: ['Red Chestnut'], percent: 4.8, family: 'Chestnut', key: 'medium', familyPercent: 15 },
  { names: ['Light Chestnut'], percent: 1.65, family: 'Chestnut', key: 'light', familyPercent: 15 },
  { names: ['Golden Chestnut'], percent: 1.05, family: 'Chestnut', key: 'golden', familyPercent: 15 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.15, family: 'Chestnut', key: 'dark', familyPercent: 15 },
];

describe('Peneia Pony coat colors (Equoria-qrz5x)', () => {
  let profile;
  const counts = new Map(); // non-gray coats by colour name
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peneia Pony.txt'));
    const rng = seededRng(20261214);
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
  }, 120000);

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls the four coat families at the targets: gray 20, bay 40 (seal brown inside it), black 25, chestnut 15', () => {
    expect(Math.abs((grays / rolls) * 100 - 20)).toBeLessThan(tolerance);
    near([...bayNames, ...sealBrownNames], 40);
    near(sealBrownNames, 40 * (1 - bayKept));
    near(blackNames, 25);
    near(chestnutNames, 15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls nonfading black 19.25 and fading black 5.75', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent);
    }
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 3.15)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('rolls only the named coats, never dun, white, roan, pinto or cream, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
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

  it('keeps the seed file honest: gray and the base loci only, gaited with Pace', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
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
