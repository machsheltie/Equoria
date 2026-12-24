/**
 * Galloway pony coat colors (Equoria-e1wr4). The bead's targets (an Equoria reconstruction of an
 * extinct population; game estimates, never shown to players): Bay 90, Unknown 10, with the bay
 * shades Standard 44.1, Golden 8.1, Blood 10.8, Copper 8.1, Mahogany 14.4, Honey 4.5, Wild 0.
 *
 * The unknown 10 follows the Q-DESK-660 default A (pending the owner's answer): Bay 50 / Chestnut 25 /
 * Black 15 / Gray 10 of the unknown share, no patterns. These shares of the whole breed are pinned as
 * hard-coded documented constants:
 *   Bay family 95% (bay coats and seal brown together; the bead's bay shades scaled by 95 / 90)
 *   Chestnut 2.5%  Standard 0.725, Red 0.8, Light 0.275, Golden 0.175, Dark 0.525 (Dark + Liver together)
 *   Black 1.5%     Nonfading 1.155, Fading 0.345
 *   Gray 1%        every gray coat together
 * Gray (G/g 0.01) is the only overlay: it hides everything under it and is counted apart. The other
 * 99% is the base mix (e/e = 2.5 / 99 chestnut; of the rest a/a = 1.5 / 96.5 black).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At with the original A/a
 * share set at 0.4, so 10.5% of the bay-expressing horses roll as a seal brown coat (9.98% of the
 * breed) and the bay coats keep the rest (bayKept 0.895): Standard Bay 46.55 x 0.895 and so on.
 * No roan, dun, cream, silver or pinto are allowed, so no modifier on the seal brown base rolls;
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 * Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested
 * together. Wild Bay has no shade weight.
 *
 * The fit reaches every target (the only gap is 4-decimal weight rounding, under 0.01 points), so
 * there is no documented-cost check. Four independent seeded streams: the families, the bay shades,
 * the chestnut shades and the black shades each get their own sample. The chestnut and black families
 * are only 2.5% and 1.5% of the breed, so rolling the whole breed to pin their shades took millions of
 * rolls. Their shade streams instead force the base loci through the real generator and namer (chestnut:
 * E e/e, no gray; black: E_ , a/a, no gray) so every horse is in the family, and each shade is checked
 * as a share WITHIN its family, against the seed's shade weights (chestnut 29 / 32 / 11 / 7 / 21, black
 * 77 / 23 percent) at 0.15 points. That is stricter than the old 0.05 whole-breed points on a 2.5%
 * family (2 within-family points), and 0.015 whole-breed points on the 1.5% black family (1 point). The
 * last test proves every shade tolerance is smaller than the shift a 0.05 change in its own weight
 * causes.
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
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Galloway pony.txt');
// Four independent seeded streams. A 95% share has a standard error of about 0.07 points at
// 100,000 rolls (family cap 0.3); the largest bay shade (41.7%) about 0.05 points at 1,000,000 rolls
// (shade cap 0.15); the largest chestnut shade (32% of its family) about 0.07 points at 500,000
// forced chestnut rolls, and the largest black shade (77% of its family) about 0.07 points at
// 400,000 forced black rolls.
const familySeed = 20261216;
const familyRolls = 100000;
const bayShadeSeed = 20261217;
const bayShadeRolls = 1000000;
const chestnutShadeSeed = 20261218;
const chestnutShadeRolls = 500000;
const blackShadeSeed = 20261219;
const blackShadeRolls = 400000;
// Measured under Jest on the dev laptop: the file takes about 129 s (about 7 s, 68 s, 31 s and 22 s for
// the four hooks; was 360 s). Each hook gets about twice
// its measured share.
const familyTimeoutMs = 14000;
const bayShadeTimeoutMs = 135000;
const chestnutShadeTimeoutMs = 63000;
const blackShadeTimeoutMs = 45000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// Modifiers on the seal brown base: none can roll for this breed (no roan, dun or cream allowed).
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Hard-coded targets (percent of the whole breed): the bead's bay shares scaled by 95 / 90 for the
// Q-DESK-660 default A unknown bay, times bayKept 0.895 (Q-DESK-672 At split).
const bayFamilyTarget = 95;
const sealBrownTarget = 9.98;
const chestnutTarget = 2.5;
const blackTarget = 1.5;
const grayTarget = 1;
const bayShadeTargets = {
  'Standard Bay': 41.3268,
  'Golden Bay': 7.5906,
  'Blood Bay': 10.1208,
  'Copper Bay': 7.5906,
  'Mahogany Bay': 13.4945,
  'Honey Bay': 4.217,
};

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

// The profile with some loci narrowed to the pairs that keep every horse in one coat family. The
// real generator still draws each remaining pair by the seed's own weights (renormalised), and the
// real namer still names the coat, so only the family is forced, never the shade.
function forceLoci(profile, narrowed) {
  return { ...profile, allowedAlleles: { ...profile.allowedAlleles, ...narrowed } };
}

// The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
const shareOf = (counts, rolls) => names =>
  (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
const within = (names, actual, target, tolerance) =>
  expect([names, Math.abs(actual - target) < tolerance]).toEqual([names, true]);

// Every shade check: the coat names counted, the hard-coded target, the tolerance and the shade
// map entry it tests (used by the tolerance-sensitivity test).
const bayShadeChecks = [
  ['Standard Bay', 'standard'],
  ['Golden Bay', 'light'],
  ['Blood Bay', 'blood'],
  ['Copper Bay', 'copper'],
  ['Mahogany Bay', 'dark'],
  ['Honey Bay', 'honey'],
].map(([name, key]) => ({
  names: [name],
  percent: bayShadeTargets[name],
  tolerance: 0.15,
  family: 'Bay',
  key,
  familyPercent: bayFamilyTarget - sealBrownTarget,
}));
// Chestnut and black shades are shares WITHIN their family (percent of the forced family stream),
// hard-coded from the seed's shade weights.
const chestnutShadeChecks = [
  { names: ['Standard Chestnut'], percent: 29, key: 'standard' },
  { names: ['Red Chestnut'], percent: 32, key: 'medium' },
  { names: ['Light Chestnut'], percent: 11, key: 'light' },
  { names: ['Golden Chestnut'], percent: 7, key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 21, key: 'dark' },
].map(check => ({ ...check, tolerance: 0.15, family: 'Chestnut', familyPercent: 100 }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], percent: 77, key: 'standard' },
  { names: ['Fading Black'], percent: 23, key: 'faded' },
].map(check => ({ ...check, tolerance: 0.15, family: 'Black', familyPercent: 100 }));
const shadeChecks = [...bayShadeChecks, ...chestnutShadeChecks, ...blackShadeChecks];

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Galloway pony coat colors (Equoria-e1wr4)', () => {
  let profile;
  let breedName;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Galloway pony.txt'));
  });

  it('reads its own seed file: the parsed breed name is exactly Galloway pony', () => {
    expect(breedName).toBe('Galloway pony');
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

    it('rolls no modifier on the seal brown base (Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin)', () => {
      for (const name of sealModifierNames) {
        expect([name, sample.counts.has(name)]).toEqual([name, false]);
      }
    });

    it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
      expect([name, sample.counts.has(name)]).toEqual([name, false]);
    });

    it('rolls the families at the Q-DESK-660 default targets: bay 95, chestnut 2.5, black 1.5, gray 1', () => {
      within(['gray'], (sample.grayCount / familyRolls) * 100, grayTarget, 0.3);
      within([...bayNames, ...sealBrownNames], share([...bayNames, ...sealBrownNames]), bayFamilyTarget, 0.3);
      within(sealBrownNames, share(sealBrownNames), sealBrownTarget, 0.3);
      within(chestnutNames, share(chestnutNames), chestnutTarget, 0.3);
      within(blackNames, share(blackNames), blackTarget, 0.3);
    });

    it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
      expect(sample.counts.has('Wild Bay')).toBe(true);
      expect(profile.shadeBias.Bay.wild).toBeUndefined();
    });
  });

  describe('bay shades (their own seeded stream, tolerance 0.15 points)', () => {
    let share;
    beforeAll(() => {
      share = shareOf(rollBreed(profile, bayShadeSeed, bayShadeRolls).counts, bayShadeRolls);
    }, bayShadeTimeoutMs);

    it('rolls each bay shade at the bead share (scaled by 95 / 90) times bayKept 0.895', () => {
      for (const { names, percent, tolerance } of bayShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });
  });

  describe('chestnut shades within the family (forced chestnut loci, their own seeded stream, tolerance 0.15 points)', () => {
    let sample;
    let share;
    beforeAll(() => {
      const chestnutProfile = forceLoci(profile, { E_Extension: ['e/e'], G_Gray: ['g/g'] });
      sample = rollBreed(chestnutProfile, chestnutShadeSeed, chestnutShadeRolls);
      share = shareOf(sample.counts, chestnutShadeRolls);
    }, chestnutShadeTimeoutMs);

    it('rolls only chestnut coats in the forced stream', () => {
      expect([...sample.counts.keys()].filter(name => !chestnutNames.includes(name))).toEqual([]);
      expect(sample.grayCount).toBe(0);
    });

    it('rolls each chestnut shade at its share of the chestnut family (Dark and Liver together 21)', () => {
      for (const { names, percent, tolerance } of chestnutShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });
  });

  describe('black shades within the family (forced black loci, their own seeded stream, tolerance 0.15 points)', () => {
    let sample;
    let share;
    beforeAll(() => {
      const blackProfile = forceLoci(profile, {
        E_Extension: ['E/E', 'E/e'],
        A_Agouti: ['a/a'],
        G_Gray: ['g/g'],
      });
      sample = rollBreed(blackProfile, blackShadeSeed, blackShadeRolls);
      share = shareOf(sample.counts, blackShadeRolls);
    }, blackShadeTimeoutMs);

    it('rolls only black coats in the forced stream', () => {
      expect([...sample.counts.keys()].filter(name => !blackNames.includes(name))).toEqual([]);
      expect(sample.grayCount).toBe(0);
    });

    it('rolls nonfading black 77 and fading black 23 of the black family', () => {
      for (const { names, percent, tolerance } of blackShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, family, key, familyPercent } of shadeChecks) {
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

  it('keeps the seed file to supported genes: chestnut, black, seal brown and gray beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
  });
});
