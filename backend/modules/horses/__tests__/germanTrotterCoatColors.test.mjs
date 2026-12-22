/**
 * German Trotter coat colors (Equoria-tklgj). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed, in three exclusive
 * categories that sum to 100:
 *   Bay 73%        Standard 35.77, Golden 6.57, Blood 8.76, Copper 6.57, Mahogany 11.68, Honey 3.65, Wild 0
 *   Black 15%      Nonfading 11.55, Fading 3.45
 *   Chestnut 12%   Standard 3.48, Red 3.84, Light 1.32, Golden 0.84, Dark 1.8, Liver 0.72
 * Base colour only: e/e 0.12 is the chestnut share, a/a = 15 / 88 = 0.1705 among E_ horses. Gray,
 * cream, dun, roan, pinto, silver, champagne, white, splash and leopard have one allowed pair each,
 * so there is no unknown share and no leak coat. Dark Chestnut never rolls on its own (the engine
 * names it Liver Chestnut), so Dark and Liver are counted together (2.52). Wild Bay has no shade
 * weight, so it never rolls.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE the Bay 73 (At/a 0.1106 and At/At 0.0110, with E_). The plain bay shades keep bayKept
 * of each bay target: the A-carrying bay genotypes (A/A 0.1770 + A/At 0.0885 + A/a 0.4424) over the
 * non-a/a total 0.8295. No roan, dun, cream or other modifier is allowed on At, so there is no Seal
 * Brown Roan or Seal Dun in this breed.
 *
 * Expected shares are the bead's hard-coded targets (below), never computed from the seed's weights.
 * Every tolerance is at most 0.15 points on the breed's own seeded stream of one million rolls; the
 * last tests prove every shade tolerance is smaller than the shift a 0.05 change in that shade's own
 * weight would cause (so a wrong weight cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'German Trotter.txt');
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
// A-carrying bay genotypes (0.1770 + 0.0885 + 0.4424) over the non-a/a 0.8295 (At/a and At/At are seal).
const bayKept = (0.177 + 0.0885 + 0.4424) / 0.8295;

// Each shade check: the names counted, the target percent of the whole breed, the family and the
// shadeBias key whose weight sets it, and the family's percent (for the weight-shift test).
const bayShare = 73 * bayKept;
const shadeChecks = [
  { names: ['Standard Bay'], percent: 35.457 * bayKept, family: 'Bay', key: 'standard', familyPercent: bayShare },
  { names: ['Golden Bay'], percent: 6.5125 * bayKept, family: 'Bay', key: 'light', familyPercent: bayShare },
  { names: ['Blood Bay'], percent: 8.6834 * bayKept, family: 'Bay', key: 'blood', familyPercent: bayShare },
  { names: ['Copper Bay'], percent: 6.5125 * bayKept, family: 'Bay', key: 'copper', familyPercent: bayShare },
  { names: ['Mahogany Bay'], percent: 11.5778 * bayKept, family: 'Bay', key: 'dark', familyPercent: bayShare },
  { names: ['Honey Bay'], percent: 3.6181 * bayKept, family: 'Bay', key: 'honey', familyPercent: bayShare },
  { names: ['Nonfading Black'], percent: 11.55, family: 'Black', key: 'standard', familyPercent: 15 },
  { names: ['Fading Black'], percent: 3.45, family: 'Black', key: 'faded', familyPercent: 15 },
  { names: ['Standard Chestnut'], percent: 3.48, family: 'Chestnut', key: 'standard', familyPercent: 12 },
  { names: ['Red Chestnut'], percent: 3.84, family: 'Chestnut', key: 'medium', familyPercent: 12 },
  { names: ['Light Chestnut'], percent: 1.32, family: 'Chestnut', key: 'light', familyPercent: 12 },
  { names: ['Golden Chestnut'], percent: 0.84, family: 'Chestnut', key: 'golden', familyPercent: 12 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 2.52, family: 'Chestnut', key: 'dark', familyPercent: 12 },
];

describe('German Trotter coat colors (Equoria-tklgj)', () => {
  let profile;
  const counts = new Map(); // coats by colour name
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'German Trotter.txt'));
    const rng = seededRng(20261214870);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (
        phenotype.isGrey ||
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

  it('rolls the three coat families at the targets: bay 73 (seal brown inside it), black 15, chestnut 12', () => {
    near([...bayNames, ...sealBrownNames], 73);
    near(sealBrownNames, 73 * (1 - bayKept));
    near(blackNames, 15);
    near(chestnutNames, 12);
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

  it('rolls nonfading black 11.55 and fading black 3.45', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent);
    }
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 2.52)', () => {
    for (const { names, percent } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent);
    }
  });

  it('rolls only the named coats, never gray, dun, white, roan, pinto or cream, and no genotype outside the list', () => {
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

  it('keeps the seed file honest: base colour loci only, not gaited', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
