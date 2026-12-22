/**
 * Garrano coat colors (Equoria-9hu3k). The Portuguese mountain pony's official phenotype is
 * "castanho", the ordinary brown/bay with black points, varying to dark with a dark mane. The
 * bead's target is a game estimate, never an observation and never shown to players, as a share of
 * the whole generated breed:
 *   Bay 100%   Standard 49, Golden 9, Blood 12, Copper 9, Mahogany 16, Honey 5, Wild 0
 * "Bay" here includes seal brown (owner ruling 2026-12-11, Q-DESK-672): the At/At horse, 0.04 of
 * the horses, is the dark bay subgroup beside Mahogany Bay and is counted inside the bay family;
 * the six bay shades therefore total 0.96 of the breed and the seven seal brown shades 0.04.
 *
 * There is no overlay, no black (no a allele) and no chestnut (E/E only), so no coat outside the
 * bay family can roll even by breeding. Wild Bay has no shade weight (no sourced low black-point
 * evidence).
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a
 * statement about the fit, and the last test proves every bay shade tolerance is smaller than the
 * shift a 0.05 change in that shade's own weight would cause (so a wrong weight cannot pass).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Garrano.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];

// At/At (seal brown) is 0.04 of the A pool; the six bay shades share the other 0.96.
const bayKept = 0.96;
const sealShare = 4;

// Each bay shade: the colour name, its percent of the whole breed (bead share x bayKept), the
// tolerance in points and the shadeBias key whose weight sets it.
const bayShade = (name, bead, key, tolerance) => ({ name, percent: bead * bayKept, tolerance, key });
const shadeChecks = [
  bayShade('Standard Bay', 49, 'standard', 0.45),
  bayShade('Golden Bay', 9, 'light', 0.3),
  bayShade('Blood Bay', 12, 'blood', 0.3),
  bayShade('Copper Bay', 9, 'copper', 0.3),
  bayShade('Mahogany Bay', 16, 'dark', 0.35),
  bayShade('Honey Bay', 5, 'honey', 0.2),
];

describe('Garrano coat colors (Equoria-9hu3k)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Garrano.txt'));
    const rng = seededRng(20261216);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isGrey',
        'isRoan',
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
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) - target) < tolerance]).toEqual([names, true]);

  it('rolls every horse as a bay (seal brown counted inside bay): Bay 100', () => {
    nearTarget([...bayNames, ...sealBrownNames], 100, 0.001);
  });

  it('rolls the dark bay subgroup: seal brown at 4 of all horses, the At/At share', () => {
    nearTarget(sealBrownNames, sealShare, 0.15);
    for (const name of sealBrownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { name, percent, tolerance } of shadeChecks) {
      nearTarget([name], percent, tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('keeps every bay shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    const weights = profile.shadeBias.Bay;
    const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
    const familyPercent = 100 * bayKept;
    for (const { name, tolerance, key } of shadeChecks) {
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([name, tolerance < Math.min(...shifts)]).toEqual([name, true]);
    }
  });

  it('rolls only bay and seal brown, never black, chestnut, gray, roan, dun, cream, white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([...bayNames, ...sealBrownNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no a allele, no e allele, no overlay, a gene-complete bay-only list', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual(['A+/A', 'A+/A+', 'A+/At', 'A/A', 'A/At', 'At/At']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.6336, 'A/At': 0.32, 'At/At': 0.04, 'A+/A': 0.0064 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
