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
 * together. Wild Bay has no shade weight. No dun, cream, silver or pinto in the starting list:
 * those loci hold one allele pair (breeding keeps any non-lethal genotype whose alleles both belong
 * to the breed, so a foal may carry one beyond the starting list; base colour, gray and roan are the
 * only loci with more than one pair here).
 *
 * Roan (Equoria-p7xtq, Q-DESK-747 and Q-DESK-681 A). Old contract: Rn_Roan locked to rn/rn, so no roan
 * could roll. Evidence: the breed association's catalogue (AACCP, Remate 36, p. 49) names ROOSMO NEVADITA,
 * SBA P 045090, as rosillo; the Universidad Nacional de Rio Cuarto coat guide defines rosillo as roan (the Rn
 * locus, present from birth, unlike progressive gray). New contract: gene known, one registered horse, so
 * one-copy roan is a very rare roll, 1 in 200 founders: Rn/rn 0.005, no double copy. Gray hides roan, so
 * roan shows on 0.4583% of horses (0.005 of the 91.67% non-gray base mix) and every non-gray family keeps
 * 0.995 of its earlier share. Documented cost (Q-DESK-681 A): bay 54.17 -> 53.90, chestnut 28.13 -> 27.99,
 * black 9.38 -> 9.33 (each 0.995 of the spread target), gray unchanged at 8.33; the expected values below
 * are those constants, not read from the seed. Roan coat names are checked on a forced-roan stream.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Argentine Polo Pony.txt');
// Two independent seeded streams: the families check and the shades check never share a sample.
// A 54% share has a standard error of about 0.09 points at 300,000 rolls (family cap 0.3); the
// largest shade (23.5%) about 0.04 points at 1,000,000 rolls (shade cap 0.15).
const familySeed = 20261212;
const familyRolls = 300000;
const shadeSeed = 20261213;
const roanSeed = 20261214;
const shadeRolls = 1000000;
// Measured under Jest on the dev laptop: the file takes 85 s, about 20 s for the families hook and 65 s
// for the shades hook; each hook gets about twice its share.
const familyTimeoutMs = 40000;
const shadeTimeoutMs = 130000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.51% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bay shade targets below are
// the bay shares times 0.8849 times 0.995).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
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
const blackNames = ['Nonfading Black', 'Fading Black'];

const patternFlags = ['isAppaloosa', 'isWhite', 'hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];
const roanNames = ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'];

// Rolls the breed's real profile with its own seeded stream; gray horses are counted apart from
// their base coat.
function rollBreed(profile, seed, count) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0;
  let roanCount = 0;
  for (let i = 0; i < count; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (phenotype.isRoan && !phenotype.isGrey) {
      roanCount++;
    }
    if (phenotype.isGrey) {
      grayCount++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, grayCount, roanCount };
}

// The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
const shareOf = (counts, rolls) => names =>
  (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
const within = (names, actual, target, tolerance) =>
  expect([names, Math.abs(actual - target) < tolerance]).toEqual([names, true]);

describe('Argentine Polo Pony coat colors (Equoria-aylkq)', () => {
  let profile;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Argentine Polo Pony.txt');
    expect(parsed.name).toBe('Argentine Polo Pony');
    ({ profile } = parsed);
  });

  describe('families (their own seeded stream, tolerance 0.3 points)', () => {
    let sample;
    let share;
    beforeAll(() => {
      sample = rollBreed(profile, familySeed, familyRolls);
      share = shareOf(sample.counts, familyRolls);
    }, familyTimeoutMs);

    it('rolls only the named coats, roan and gray: no dun, cream or pattern flag', () => {
      const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames, ...roanNames]);
      expect([...sample.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...sample.flags]).toEqual([]);
      expect(sample.counts.has('Standard Seal Brown')).toBe(true);
    });

    it('rolls the families at the targets: bay 53.90, chestnut 27.99, black 9.33, gray 8.33 (spread of 4% unknown, 0.995 kept after roan)', () => {
      within(['gray'], (sample.grayCount / familyRolls) * 100, 8.33, 0.3);
      within([...bayNames, ...sealBrownNames], share([...bayNames, ...sealBrownNames]), 53.899, 0.3);
      within(sealBrownNames, share(sealBrownNames), 6.204, 0.3);
      within(chestnutNames, share(chestnutNames), 27.989, 0.3);
      within(blackNames, share(blackNames), 9.333, 0.3);
    });

    it('rolls roan on 0.4583% of horses, 1 in 200 founders of the 91.67% that are not gray (was none)', () => {
      within(['roan'], (sample.roanCount / familyRolls) * 100, 0.4583, 0.06);
      expect(sample.roanCount).toBeGreaterThan(0);
    });

    it('documents the roan cost against the earlier targets (Q-DESK-681 A, constants only)', () => {
      const earlier = { bay: 54.17, chestnut: 28.13, black: 9.38 };
      const now = { bay: 53.899, chestnut: 27.989, black: 9.333 };
      for (const family of Object.keys(earlier)) {
        expect([family, Math.abs(earlier[family] - now[family]) < 0.3]).toEqual([family, true]);
        expect([family, earlier[family] > now[family]]).toEqual([family, true]);
      }
    });

    it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
      expect(sample.counts.has('Wild Bay')).toBe(true);
      expect(profile.shadeBias.Bay.wild).toBeUndefined();
    });
  });

  describe('shades (their own seeded stream, tolerance 0.15 points)', () => {
    let share;
    beforeAll(() => {
      share = shareOf(rollBreed(profile, shadeSeed, shadeRolls).counts, shadeRolls);
    }, shadeTimeoutMs);

    it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.88)', () => {
      within(['Standard Chestnut'], share(['Standard Chestnut']), 8.119, 0.15);
      within(['Red Chestnut'], share(['Red Chestnut']), 8.955, 0.15);
      within(['Light Chestnut'], share(['Light Chestnut']), 3.075, 0.15);
      within(['Golden Chestnut'], share(['Golden Chestnut']), 1.96, 0.15);
      within(['Dark Chestnut', 'Liver Chestnut'], share(['Dark Chestnut', 'Liver Chestnut']), 5.88, 0.15);
    });

    it('rolls each bay shade at its share of the whole breed', () => {
      within(['Standard Bay'], share(['Standard Bay']), 23.182, 0.15);
      within(['Golden Bay'], share(['Golden Bay']), 4.258, 0.15);
      within(['Blood Bay'], share(['Blood Bay']), 5.677, 0.15);
      within(['Copper Bay'], share(['Copper Bay']), 4.258, 0.15);
      within(['Mahogany Bay'], share(['Mahogany Bay']), 7.569, 0.15);
      within(['Honey Bay'], share(['Honey Bay']), 2.365, 0.15);
      within(['Wild Bay'], share(['Wild Bay']), 0.386, 0.03);
    });

    it('rolls the black shades at their share of the whole breed: nonfading 7.18, fading 2.15', () => {
      within(['Nonfading Black'], share(['Nonfading Black']), 7.184, 0.15);
      within(['Fading Black'], share(['Fading Black']), 2.149, 0.15);
    });
  });

  describe('roan names (forced one-copy Rn on non-gray horses, its own seeded stream)', () => {
    const forcedRolls = 40000;
    let forced;
    beforeAll(() => {
      const rng = seededRng(roanSeed);
      forced = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const genotype = { ...generateGenotype(profile, rng), Rn_Roan: 'Rn/rn', G_Gray: 'g/g' };
        const phenotype = calculateBreedPhenotype(genotype, profile, rng);
        expect(phenotype.isRoan).toBe(true);
        forced.set(phenotype.colorName, (forced.get(phenotype.colorName) ?? 0) + 1);
      }
    }, 30000);

    it('rolls roan only as Bay, Red, Blue and Seal Brown Roan, each by its own name', () => {
      expect([...forced.keys()].sort()).toEqual([...roanNames].sort());
    });

    it('splits roan like the non-gray base mix: bay 52.3, chestnut 30.7, black 10.2, seal brown 6.8', () => {
      const pct = name => ((forced.get(name) ?? 0) / forcedRolls) * 100;
      within(['Bay Roan'], pct('Bay Roan'), 52.3, 1.2);
      within(['Red Roan'], pct('Red Roan'), 30.7, 1.1);
      within(['Blue Roan'], pct('Blue Roan'), 10.2, 0.7);
      within(['Seal Brown Roan'], pct('Seal Brown Roan'), 6.8, 0.6);
    });
  });

  it('keeps the seed file to supported genes: chestnut, gray and one-copy roan beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray', 'Rn_Roan'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.995, 'Rn/rn': 0.005 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
    ]);
  });
});
