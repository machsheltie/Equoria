/**
 * Fell pony coat colors (Equoria-ytucy). The bead's targets (game estimates, never shown to
 * players), as shares of the whole generated breed, in three exclusive categories that sum to 100:
 *   Gray 4%     every horse that carries the gray allele G (any base coat; gray hides it)
 *   Bay 18%     Standard 8.82, Golden 1.62, Blood 2.16, Copper 1.62, Mahogany 2.88, Honey 0.9, Wild 0
 *   Black 78%   Nonfading 60.06, Fading 17.94
 * Loci are solved in order: gray G/g 0.04, then the base mix over the other 96 (a/a 0.8125 = 78 / 96,
 * the rest bay). The starting list has E/E only (no chestnut), no cream, dun, silver, champagne, roan,
 * pinto or white genes, so no unknown share is spread and there are no leak coats and no Seal Dun or
 * Seal Brown Roan. Breeding keeps any non-lethal genotype whose alleles both belong to the breed, so
 * two grays can foal a G/G gray; the starting list simply never rolls one. Wild Bay has no shade weight.
 * Not gaited: the research names no extra gait.
 *
 * Seal brown (owner ruling Q-DESK-672): 20% of the A copies became At (At/At 0.0035, A/At 0.028,
 * At/a 0.02 of the 96 non-gray). A is dominant over At, so only At/At and At/a show as Seal Brown:
 * 2.256 of every 100 horses, taken from inside the bay target. The bay family (Bay plus Seal Brown) is
 * 18; plain Bay keeps 15.744 (kept share 0.87467) and each of the seven seal shades gets 2.256 / 7.
 *
 * Two seeded streams: the family shares come from a 100,000-roll stream; the shade shares (tolerance
 * at most 0.15 points) come from their own, larger stream. The expected shade shares below are fixed
 * constants from the bead, never computed from the seed file.
 *
 * Drives the real generator and color engine with the breed's real seed file profile, so every run
 * checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Fell pony.txt');
const familyRolls = 100000;
const shadeRolls = 300000;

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
// Share of the bay target that stays plain Bay after 20% of the A copies became At (hard-coded).
const bayKept = 0.87467;
const sealTarget = 2.256;

const rollBreed = (profile, seed, rolls) => {
  const rng = seededRng(seed);
  const counts = new Map();
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;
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
  return { counts, unexpected, offList, grays, rolls };
};

describe('Fell pony coat colors (Equoria-ytucy)', () => {
  let profile;
  let family;
  let shade;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Fell pony.txt'));
    family = rollBreed(profile, 20261215, familyRolls);
    shade = rollBreed(profile, 20261216, shadeRolls);
  }, 60000);

  const share = (sample, names) =>
    (names.reduce((sum, name) => sum + (sample.counts.get(name) ?? 0), 0) / sample.rolls) * 100;
  const near = (sample, names, target, tolerance) =>
    expect([names, Math.abs(share(sample, names) - target) < tolerance]).toEqual([names, true]);

  it('rolls the coat families near the bead targets: black 78, bay 18 (with seal brown), gray 4', () => {
    expect(Math.abs((family.grays / familyRolls) * 100 - 4)).toBeLessThan(0.3);
    near(family, [...bayNames, ...sealBrownNames], 18, 0.3);
    near(family, sealBrownNames, sealTarget, 0.3);
    near(family, blackNames, 78, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(shade, ['Standard Bay'], 8.82 * bayKept, 0.15);
    near(shade, ['Golden Bay'], 1.62 * bayKept, 0.15);
    near(shade, ['Blood Bay'], 2.16 * bayKept, 0.15);
    near(shade, ['Copper Bay'], 1.62 * bayKept, 0.15);
    near(shade, ['Mahogany Bay'], 2.88 * bayKept, 0.15);
    near(shade, ['Honey Bay'], 0.9 * bayKept, 0.15);
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown share', () => {
    for (const name of sealBrownNames) {
      // A 0.05 change of one seal shade weight moves its share by 0.05 * 2.256 = 0.113 points, so 0.1 is tight.
      near(shade, [name], sealTarget / 6, 0.1);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shade.counts.has('Wild Bay')).toBe(true);
    expect(family.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades: nonfading 60.06, fading 17.94', () => {
    near(shade, ['Nonfading Black'], 60.06, 0.15);
    near(shade, ['Fading Black'], 17.94, 0.15);
  });

  it('rolls only the named coats, never chestnut, dun, white, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames]);
    for (const sample of [family, shade]) {
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.unexpected]).toEqual([]);
      expect(sample.offList).toBe(0);
    }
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
