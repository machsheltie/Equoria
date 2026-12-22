/**
 * Haguard horse coat colors (Equoria-lv37e). The bead's targets (game estimates for an extinct,
 * reconstructed population: the sources describe generally dark coats with an occasional gray and
 * give no counts; never shown to players), as shares of the whole generated breed, in exclusive
 * categories that sum to 100:
 *   Bay 65%    Standard 31.85, Golden 5.85, Blood 7.8, Copper 5.85, Mahogany 10.4, Honey 3.25, Wild 0
 *   Black 24%  Nonfading 18.48, Fading 5.52
 *   Gray 11%   every gray coat (age progressions are the engine's own)
 * Gray hides the base coat, so the seed file solves gray first (G/g 0.11) and then the base mix over
 * the other 89 (a/a 24 / 89, E/E only so no chestnut). There is no cream, dun, roan or pinto allele,
 * so no leak coat exists and no cost is documented. Wild Bay has no shade weight (no sourced low
 * black-point evidence). Breeding keeps any non-lethal genotype whose alleles both belong to the
 * breed, so two grays can still foal G/G; the starting list is what is tested here.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Haguard horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.57% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8943;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Haguard horse coat colors (Equoria-lv37e)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  let gray = 0;
  const flags = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Haguard horse.txt'));
    const rng = seededRng(20261211);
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
        'isRoan',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        gray++;
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 11, bay 65 and black 24 of all horses', () => {
    // the sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck
    expect(Math.abs((gray / rolls) * 100 - 11)).toBeLessThan(0.3);
    nearTarget([...bayNames, ...sealBrownNames], 65, 0.4);
    nearTarget(sealBrownNames, 65 * (1 - bayKept), 0.4);
    nearTarget(blackNames, 24, 0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 31.85 * bayKept * plainBayKept, 0.4);
    nearTarget(['Golden Bay'], 5.85 * bayKept * plainBayKept, 0.25);
    nearTarget(['Blood Bay'], 7.8 * bayKept * plainBayKept, 0.25);
    nearTarget(['Copper Bay'], 5.85 * bayKept * plainBayKept, 0.25);
    nearTarget(['Mahogany Bay'], 10.4 * bayKept * plainBayKept, 0.3);
    nearTarget(['Honey Bay'], 3.25 * bayKept * plainBayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each black shade at its share of the whole breed', () => {
    nearTarget(['Nonfading Black'], 18.48, 0.35);
    nearTarget(['Fading Black'], 5.52, 0.25);
  });

  it('rolls only bay and black coats besides gray: no chestnut, cream, dun, roan, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
    expect(profile.ratingProfiles.gaits.gaiting.mean).toBe(83);
  });
});
