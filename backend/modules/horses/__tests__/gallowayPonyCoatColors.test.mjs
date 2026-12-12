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
 * No roan, dun, cream, silver or pinto are allowed, so no modifier on the seal brown base (Seal Brown
 * Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin) rolls; each of those four names is checked
 * to be absent. Dark Chestnut never rolls on its own (the engine names it Liver Chestnut), so Dark
 * and Liver are tested together. Wild Bay has no shade weight.
 *
 * The fit reaches every target (the only gap is 4-decimal weight rounding, under 0.01 points), so
 * there is no documented-cost check. Three independent seeded streams: the families, the bay shades
 * and the small chestnut/black shades each get their own sample. The chestnut and black families are
 * small, so their shade tolerances must be far below 0.15 (the last test proves every shade tolerance
 * is smaller than the shift a 0.05 change in its own weight causes) and that stream rolls more
 * horses.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Galloway pony.txt');
// Three independent seeded streams. A 95% share has a standard error of about 0.04 points at
// 300,000 rolls (family cap 0.3); the largest bay shade (41.7%) about 0.05 points at 1,000,000 rolls
// (shade cap 0.15); the black shades (1.155%) about 0.005 points at 4,000,000 rolls.
const familySeed = 20261216;
const familyRolls = 300000;
const bayShadeSeed = 20261217;
const bayShadeRolls = 1000000;
const smallShadeSeed = 20261218;
const smallShadeRolls = 4000000;
// Measured under Jest on the dev laptop: the file takes 360 s (about 20 s, 70 s and 270 s for the three hooks). Each hook gets about twice
// its measured share.
const familyTimeoutMs = 40000;
const bayShadeTimeoutMs = 140000;
const smallShadeTimeoutMs = 550000;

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
  'Standard Bay': 41.66,
  'Golden Bay': 7.65,
  'Blood Bay': 10.2,
  'Copper Bay': 7.65,
  'Mahogany Bay': 13.6,
  'Honey Bay': 4.25,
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
const chestnutShadeChecks = [
  { names: ['Standard Chestnut'], percent: 0.725, key: 'standard' },
  { names: ['Red Chestnut'], percent: 0.8, key: 'medium' },
  { names: ['Light Chestnut'], percent: 0.275, key: 'light' },
  { names: ['Golden Chestnut'], percent: 0.175, key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 0.525, key: 'dark' },
].map(check => ({ ...check, tolerance: 0.05, family: 'Chestnut', familyPercent: chestnutTarget }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], percent: 1.155, key: 'standard' },
  { names: ['Fading Black'], percent: 0.345, key: 'faded' },
].map(check => ({ ...check, tolerance: 0.015, family: 'Black', familyPercent: blackTarget }));
const shadeChecks = [...bayShadeChecks, ...chestnutShadeChecks, ...blackShadeChecks];

describe('Galloway pony coat colors (Equoria-e1wr4)', () => {
  let profile;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Galloway pony.txt'));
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

    it('rolls the families at the Q-DESK-660 default targets: bay 95, chestnut 2.5, black 1.5, gray 1', () => {
      within(['gray'], (sample.grayCount / familyRolls) * 100, grayTarget, 0.3);
      within([...bayNames, ...sealBrownNames], share([...bayNames, ...sealBrownNames]), bayFamilyTarget, 0.3);
      within(sealBrownNames, share(sealBrownNames), sealBrownTarget, 0.3);
      within(chestnutNames, share(chestnutNames), chestnutTarget, 0.3);
      within(blackNames, share(blackNames), blackTarget, 0.3);
    });

    it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
      expect(sample.counts.has('Wild Bay')).toBe(false);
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

  describe('chestnut and black shades (their own larger seeded stream)', () => {
    let share;
    beforeAll(() => {
      share = shareOf(rollBreed(profile, smallShadeSeed, smallShadeRolls).counts, smallShadeRolls);
    }, smallShadeTimeoutMs);

    it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 0.525)', () => {
      for (const { names, percent, tolerance } of chestnutShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });

    it('rolls nonfading black 1.155 and fading black 0.345', () => {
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
