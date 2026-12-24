/**
 * Cheval Lorrain coat colors (Equoria-ny7t1). The bead gives no coat distribution
 * (an extinct Lorraine work horse; the lone "gris fer" record supports no locus): its only coat target is Unknown 100%. Following the
 * Q-DESK-660 default A (pending the owner's answer) the whole coat is Bay 50 / Chestnut 25 / Black 15 / Gray 10, no
 * patterns, no dilutions. These shares of the whole breed are pinned as hard-coded documented
 * constants (they are game estimates, never observations):
 *   Bay family 50%  (bay coats and seal brown together; includes the Q-DESK-672 At split)
 *   Chestnut 25%    Standard 7.25, Red 8.0, Light 2.75, Golden 1.75, Dark 5.25 (Dark + Liver together)
 *   Black 15%       Nonfading 11.55, Fading 3.45
 *   Gray 10%        every gray coat together
 * Gray (G/g 0.10) is the only overlay: it hides everything under it and is counted apart. The other
 * 90% is the base mix (e/e = 25 / 90 chestnut; of the rest a/a = 15 / 65 black).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies became At with the original
 * A/a share set at 0.4, so 12.3% of the bay-expressing horses roll as a seal brown coat (6.16% of
 * the breed) and the bay coats keep the rest (43.83%): Standard Bay 43.83 x 0.49 and so on. No
 * roan, dun, cream, silver or pinto are allowed, so no modifier on the seal brown base rolls;
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 * Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together.
 * Wild Bay has no shade weight.
 *
 * The fit reaches every target (the only gap is 4-decimal weight rounding, under 0.01 points), so
 * there is no documented-cost check. Two independent seeded streams: the families (tolerance 0.3
 * points) and the shades (tolerance 0.15 points). Every family here is large, so one shade stream of
 * 700,000 rolls pins every shade (the last test proves every shade tolerance is smaller than the shift
 * a 0.05 change in its own weight causes). The whole file runs in about a minute.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Cheval Lorrain.txt');
// Two independent seeded streams. A 50% share has a standard error of about 0.1 points at 250,000
// rolls (family cap 0.3); the largest shade (21.5%) about 0.05 points at 700,000 rolls (shade cap
// 0.15).
const familySeed = 20261216;
const familyRolls = 250000;
const shadeSeed = 20261217;
const shadeRolls = 700000;
// Measured under Jest on the dev laptop: the file takes about 60 s (about 15 s and 45 s for the two hooks). Each hook gets about twice its measured share.
const familyTimeoutMs = 35000;
const shadeTimeoutMs = 100000;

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

// Hard-coded targets (percent of the whole breed): the Q-DESK-660 default A split of the unknown 100,
// with the bay family's At split (Q-DESK-672) taking 6.16 of the 50 into seal brown.
const bayFamilyTarget = 50;
const sealBrownTarget = 6.16;
const bayCoatTarget = 43.83;
const chestnutTarget = 25;
const blackTarget = 15;
const grayTarget = 10;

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

// Every shade check: the coat names counted, the hard-coded target (percent of the whole breed),
// the tolerance and the shade map entry it tests (used by the tolerance-sensitivity test).
const bayShadeChecks = [
  { names: ['Standard Bay'], percent: 21.302, key: 'standard' },
  { names: ['Golden Bay'], percent: 3.9126, key: 'light' },
  { names: ['Blood Bay'], percent: 5.2168, key: 'blood' },
  { names: ['Copper Bay'], percent: 3.9126, key: 'copper' },
  { names: ['Mahogany Bay'], percent: 6.9557, key: 'dark' },
  { names: ['Honey Bay'], percent: 2.1737, key: 'honey' },
].map(check => ({ ...check, tolerance: 0.15, family: 'Bay', familyPercent: bayCoatTarget }));
const chestnutShadeChecks = [
  { names: ['Standard Chestnut'], percent: 7.25, key: 'standard' },
  { names: ['Red Chestnut'], percent: 8, key: 'medium' },
  { names: ['Light Chestnut'], percent: 2.75, key: 'light' },
  { names: ['Golden Chestnut'], percent: 1.75, key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.25, key: 'dark' },
].map(check => ({ ...check, tolerance: 0.15, family: 'Chestnut', familyPercent: chestnutTarget }));
const blackShadeChecks = [
  { names: ['Nonfading Black'], percent: 11.55, key: 'standard' },
  { names: ['Fading Black'], percent: 3.45, key: 'faded' },
].map(check => ({ ...check, tolerance: 0.15, family: 'Black', familyPercent: blackTarget }));
const shadeChecks = [...bayShadeChecks, ...chestnutShadeChecks, ...blackShadeChecks];

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Cheval Lorrain coat colors (Equoria-ny7t1)', () => {
  let profile;
  let breedName;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Cheval Lorrain.txt'));
  });

  it('reads its own seed file: the parsed breed name is exactly Cheval Lorrain', () => {
    expect(breedName).toBe('Cheval Lorrain');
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

    it('rolls the families at the Q-DESK-660 default A targets: bay 50, chestnut 25, black 15, gray 10', () => {
      within(['gray'], (sample.grayCount / familyRolls) * 100, grayTarget, 0.3);
      within([...bayNames, ...sealBrownNames], share([...bayNames, ...sealBrownNames]), bayFamilyTarget, 0.3);
      within(sealBrownNames, share(sealBrownNames), sealBrownTarget, 0.3);
      within(bayNames, share(bayNames), bayCoatTarget, 0.3);
      within(chestnutNames, share(chestnutNames), chestnutTarget, 0.3);
      within(blackNames, share(blackNames), blackTarget, 0.3);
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

    it('rolls each bay shade at the default bay-coat share (43.83 x the standard bay split)', () => {
      for (const { names, percent, tolerance } of bayShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });

    it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.25)', () => {
      for (const { names, percent, tolerance } of chestnutShadeChecks) {
        within(names, share(names), percent, tolerance);
      }
    });

    it('rolls nonfading black 11.55 and fading black 3.45', () => {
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
