/**
 * Deliboz coat colors (Equoria-rfoye). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed, in three exclusive categories that sum to 100:
 *   Gray 58%    every horse that carries the gray allele G (any base coat; gray hides it)
 *   Bay 26%     Standard 12.74, Golden 2.34, Blood 3.12, Copper 2.34, Mahogany 4.16, Honey 1.3, Wild 0
 *   Black 16%   Nonfading 12.32, Fading 3.68
 * Loci are solved in order: gray G/g 0.58, then the base mix over the other 42 (a/a 0.381 = 16 / 42,
 * the rest bay). The starting list has E/E only (no chestnut), no cream, dun, silver, champagne, roan,
 * pinto or white genes, so no unknown share is spread and there are no leak coats. Breeding keeps any
 * non-lethal genotype whose alleles both belong to the breed, so two grays can foal a G/G gray; the
 * starting list simply never rolls one. Wild Bay has no shade weight.
 * Not gaited: the bead's Pace 78 is optional with no confirmed rate, so there is no gaiting score.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Deliboz.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 13.05% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8695;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Deliboz coat colors (Equoria-rfoye)', () => {
  let profile;
  const counts = new Map(); // non-gray coats by colour name
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Deliboz.txt'));
    const rng = seededRng(20261213);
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls the three coat families near the bead targets: gray 58, bay 26, black 16', () => {
    // 100,000 seeded rolls: one standard deviation of a 58% share is about 0.16 points; the sample
    // is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs((grays / rolls) * 100 - 58)).toBeLessThan(0.4);
    nearTarget([...bayNames, ...sealBrownNames], 26, 0.35);
    nearTarget(sealBrownNames, 26 * (1 - bayKept), 0.35);
    nearTarget(blackNames, 16, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 12.74 * bayKept, 0.3);
    nearTarget(['Golden Bay'], 2.34 * bayKept, 0.15);
    nearTarget(['Blood Bay'], 3.12 * bayKept, 0.15);
    nearTarget(['Copper Bay'], 2.34 * bayKept, 0.15);
    nearTarget(['Mahogany Bay'], 4.16 * bayKept, 0.2);
    nearTarget(['Honey Bay'], 1.3 * bayKept, 0.12);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades: nonfading 12.32, fading 3.68', () => {
    nearTarget(['Nonfading Black'], 12.32, 0.3);
    nearTarget(['Fading Black'], 3.68, 0.2);
  });

  it('rolls only the named coats, never chestnut, dun, white, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
