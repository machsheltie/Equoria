/**
 * Argentine Polo Pony coat colors (Equoria-aylkq). The bead's targets (game estimates; the research
 * gives no frequency survey and they are never shown to players): Bay 52, Chestnut 27, Black 9,
 * Gray 8, Unknown 4. Unknown has no coat to roll, so its 4 points are spread over the four named
 * families in proportion (a documented game default and a game estimate for this breed alone; Q-DESK-663 governs Anglo-Norman only and is not a ruling for this breed), giving these shares of the whole
 * generated breed (each bead share / 0.96):
 *   Bay 54.17%       Standard 26.54, Golden 4.88, Blood 6.5, Copper 4.88, Mahogany 8.67, Honey 2.71, Wild 0
 *   Chestnut 28.13%  Standard 8.16, Red 9, Light 3.09, Golden 1.97, Dark 4.22 + Liver 1.69 (5.91 together)
 *   Black 9.38%      Nonfading 7.22, Fading 2.16
 *   Gray 8.33%       every gray coat together
 * Gray (G/g 0.0733 + G/G 0.01 = 8.33% of all horses) is the only overlay, hides everything under it
 * and is counted apart. The other 91.67% is the base mix: e/e = 28.125 / 91.667 chestnut; of the rest
 * a/a = 9.375 / 63.542 black, so every named family and shade is expected at its spread target. Dark
 * Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark and Liver are tested
 * together. Wild Bay has no shade weight. No dun, cream, silver, roan or pinto in the starting list:
 * those loci hold one allele pair (breeding keeps any non-lethal genotype whose alleles both belong
 * to the breed, so a foal may carry one beyond the starting list; base colour and gray are the only
 * loci with more than one pair here).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Argentine Polo Pony.txt');
// Two independent seeded streams: the families check and the shades check never share a sample.
// A 54% share has a standard error of about 0.09 points at 300,000 rolls (family cap 0.3); the
// largest shade (23.5%) about 0.04 points at 1,000,000 rolls (shade cap 0.15).
const familySeed = 20261212;
const familyRolls = 300000;
const shadeSeed = 20261213;
const shadeRolls = 1000000;
// Measured under Jest on the dev laptop: the file takes 85 s, about 20 s for the families hook and 65 s
// for the shades hook; each hook gets about twice its share.
const familyTimeoutMs = 40000;
const shadeTimeoutMs = 130000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.51% of the researched bay share now rolls as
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
const bayKept = 0.8849;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'isRoan',
];

// Rolls the breed's real profile with its own seeded stream; gray horses are counted apart from
// their base coat.
function rollBreed(profile, seed, count) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0;
  for (let i = 0; i < count; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.isGrey) {
      grayCount++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, grayCount };
}

// The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
const shareOf = (counts, rolls) => names =>
  (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
const within = (names, actual, target, tolerance) =>
  expect([names, Math.abs(actual - target) < tolerance]).toEqual([names, true]);

describe('Argentine Polo Pony coat colors (Equoria-aylkq)', () => {
  let profile;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Argentine Polo Pony.txt'));
  });

  describe('families (their own seeded stream, tolerance 0.3 points)', () => {
    let sample;
    let share;
    beforeAll(() => {
      sample = rollBreed(profile, familySeed, familyRolls);
      share = shareOf(sample.counts, familyRolls);
    }, familyTimeoutMs);

    it('rolls only the named coats and gray: no dun, cream, roan or pattern flag', () => {
      const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.counts.has('Standard Seal Brown')).toBe(true);
    });

    it('rolls the families at the targets: bay 54.17, chestnut 28.13, black 9.38, gray 8.33 (spread of 4% unknown)', () => {
      within(['gray'], (sample.grayCount / familyRolls) * 100, 8.33, 0.3);
      within([...bayNames, ...sealBrownNames], share([...bayNames, ...sealBrownNames]), 54.17, 0.3);
      within(sealBrownNames, share(sealBrownNames), 54.17 * (1 - bayKept), 0.3);
      within(chestnutNames, share(chestnutNames), 28.13, 0.3);
      within(blackNames, share(blackNames), 9.38, 0.3);
    });

    it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
      expect(sample.counts.has('Wild Bay')).toBe(false);
      expect(profile.shadeBias.Bay.wild).toBeUndefined();
    });
  });

  describe('shades (their own seeded stream, tolerance 0.15 points)', () => {
    let share;
    beforeAll(() => {
      share = shareOf(rollBreed(profile, shadeSeed, shadeRolls).counts, shadeRolls);
    }, shadeTimeoutMs);

    it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.91)', () => {
      within(['Standard Chestnut'], share(['Standard Chestnut']), 8.16, 0.15);
      within(['Red Chestnut'], share(['Red Chestnut']), 9, 0.15);
      within(['Light Chestnut'], share(['Light Chestnut']), 3.09, 0.15);
      within(['Golden Chestnut'], share(['Golden Chestnut']), 1.97, 0.15);
      within(['Dark Chestnut', 'Liver Chestnut'], share(['Dark Chestnut', 'Liver Chestnut']), 5.91, 0.15);
    });

    it('rolls each bay shade at its share of the whole breed', () => {
      within(['Standard Bay'], share(['Standard Bay']), 26.54 * bayKept, 0.15);
      within(['Golden Bay'], share(['Golden Bay']), 4.88 * bayKept, 0.15);
      within(['Blood Bay'], share(['Blood Bay']), 6.5 * bayKept, 0.15);
      within(['Copper Bay'], share(['Copper Bay']), 4.88 * bayKept, 0.15);
      within(['Mahogany Bay'], share(['Mahogany Bay']), 8.67 * bayKept, 0.15);
      within(['Honey Bay'], share(['Honey Bay']), 2.71 * bayKept, 0.15);
    });

    it('rolls the black shades at their share of the whole breed: nonfading 7.22, fading 2.16', () => {
      within(['Nonfading Black'], share(['Nonfading Black']), 7.22, 0.15);
      within(['Fading Black'], share(['Fading Black']), 2.16, 0.15);
    });
  });

  it('keeps the seed file to supported genes: chestnut and gray beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
