/**
 * Belarusian Harness Horse coat colors (Equoria-m0yjs). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Bay 36%       Standard 17.64, Golden 3.24, Blood 4.32, Copper 3.24, Mahogany 5.76, Honey 1.8, Wild 0
 *   Chestnut 23%  Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45 + Liver 1.38
 *   Black 14%     Nonfading 10.78, Fading 3.22
 *   Dun 21%       every horse that carries the true dun allele D (Bay Dun, Red Dun, Grulla, Seal Dun)
 *   Unknown 6%    historic yellow, an unresolved mechanism: no coat to roll
 * The Unknown share is spread in proportion (documented game default, queued as an owner
 * question), so every target here is divided by 0.94: bay 38.30, chestnut 24.47, black 14.89 and
 * dun 22.34 of every 100 horses. The bead gives no split inside the dun share; it is a documented
 * default too: dun horses roll the same base mix as the rest, so Bay Dun (plus Seal Dun) takes
 * 36/73, Red Dun 23/73 and Grulla 14/73 of the dun share.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 12.89% of the
 * bay family (0.0928 of 0.72 of the horses that are not a/a) rolls as seal brown and the rest keeps
 * the bay coats (bayKept). The one modifier on the seal brown base is dun, named Seal Dun and
 * counted here (12.89% of the bay-based dun horses). There is no seal brown roan, cream or gray
 * because the breed carries no roan, cream or gray allele. Chestnut hides agouti, so Red Dun has no
 * seal form.
 *
 * Expected shares are hard-coded constants from the bead's targets (not computed from the seed).
 * Family and dun totals are asserted on a 100k stream. Shade splits are asserted as a share inside
 * the family (so family sampling noise cancels) on their own 400k stream, with tolerances at most
 * 0.15 points and each below the shift a 0.05 change of that shade's own weight would cause.
 * Wild Bay has no shade weight, so it never rolls. Dark Chestnut never rolls on its own: the
 * engine names it Liver Chestnut by genotype, so the two are tested together.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNGs, so every run checks the same reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Belarusian Harness Horse.txt');
const familyRolls = 100000;
const shadeRolls = 400000;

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
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun'];

// Bead Equoria-m0yjs targets divided by 0.94 (Unknown 6% spread in proportion), percent of breed.
const bayFamily = 36 / 0.94;
const chestnutFamily = 23 / 0.94;
const blackFamily = 14 / 0.94;
const dunFamily = 21 / 0.94;
// Seal brown: At/At 0.0128 + At/a 0.08 of the 0.72 non-a/a horses, so 12.89% of bay-based horses.
const bayKept = 1 - 0.0928 / 0.72;
// Dun rolls on the same base mix: bay-based 36/73, chestnut 23/73, black 14/73.
const bayDun = dunFamily * (36 / 73) * bayKept;
const sealDun = dunFamily * (36 / 73) * (1 - bayKept);
const redDun = dunFamily * (23 / 73);
const grulla = dunFamily * (14 / 73);

// [family key, shade names, expected percent of the whole breed, tolerance, the shadeBias entry]
const shadeTargets = [
  ['bay', ['Standard Bay'], (bayFamily * bayKept * 17.64) / 36, 0.15, ['Bay', 'standard']],
  ['bay', ['Golden Bay'], (bayFamily * bayKept * 3.24) / 36, 0.15, ['Bay', 'light']],
  ['bay', ['Blood Bay'], (bayFamily * bayKept * 4.32) / 36, 0.15, ['Bay', 'blood']],
  ['bay', ['Copper Bay'], (bayFamily * bayKept * 3.24) / 36, 0.15, ['Bay', 'copper']],
  ['bay', ['Mahogany Bay'], (bayFamily * bayKept * 5.76) / 36, 0.15, ['Bay', 'dark']],
  ['bay', ['Honey Bay'], (bayFamily * bayKept * 1.8) / 36, 0.15, ['Bay', 'honey']],
  ['chestnut', ['Standard Chestnut'], (chestnutFamily * 6.67) / 23, 0.15, ['Chestnut', 'standard']],
  ['chestnut', ['Red Chestnut'], (chestnutFamily * 7.36) / 23, 0.15, ['Chestnut', 'medium']],
  ['chestnut', ['Light Chestnut'], (chestnutFamily * 2.53) / 23, 0.15, ['Chestnut', 'light']],
  ['chestnut', ['Golden Chestnut'], (chestnutFamily * 1.61) / 23, 0.15, ['Chestnut', 'golden']],
  ['chestnut', ['Dark Chestnut', 'Liver Chestnut'], (chestnutFamily * 4.83) / 23, 0.15, ['Chestnut', 'dark']],
  ['black', ['Nonfading Black'], (blackFamily * 10.78) / 14, 0.15, ['Black', 'standard']],
  ['black', ['Fading Black'], (blackFamily * 3.22) / 14, 0.15, ['Black', 'faded']],
];
const shadeFamilies = { bay: bayNames, chestnut: chestnutNames, black: blackNames };
const familyPercent = { bay: bayFamily * bayKept, chestnut: chestnutFamily, black: blackFamily };

function roll(profile, seed, rolls) {
  const counts = new Map();
  const flags = new Set();
  let offList = 0;
  let dunCarriers = 0;
  const rng = seededRng(seed);
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (genotype.D_Dun.includes('D')) {
      dunCarriers++;
    }
    for (const flag of [
      'isWhite',
      'isBrindle',
      'isGrey',
      'isRoan',
      'isAppaloosa',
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
  return { counts, flags, offList, dunCarriers, rolls };
}

describe('Belarusian Harness Horse coat colors (Equoria-m0yjs)', () => {
  let profile;
  let family;
  let shades;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Belarusian Harness Horse.txt'));
    family = roll(profile, 20261214, familyRolls);
    shades = roll(profile, 20261215, shadeRolls);
  }, 60000);

  const share = names => names.reduce((sum, name) => sum + (family.counts.get(name) ?? 0), 0) / familyRolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls the four coat families near the bead targets spread over 94: bay 38.30, chestnut 24.47, black 14.89, dun 22.34', () => {
    near([...bayNames, ...sealBrownNames], bayFamily, 0.3);
    near(sealBrownNames, bayFamily * (1 - bayKept), 0.2);
    near(chestnutNames, chestnutFamily, 0.3);
    near(blackNames, blackFamily, 0.25);
    near(dunNames, dunFamily, 0.3);
    expect(Math.abs((family.dunCarriers / familyRolls) * 100 - dunFamily)).toBeLessThan(0.3);
  });

  it('splits the dun share as the base mix does (documented default): Bay Dun, Seal Dun, Red Dun, Grulla', () => {
    near(['Bay Dun'], bayDun, 0.3);
    near(['Seal Dun'], sealDun, 0.2);
    near(['Red Dun'], redDun, 0.3);
    near(['Grulla'], grulla, 0.25);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(shades.counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls every shade at its share of its family (400k rolls, family noise cancelled)', () => {
    const familyCount = names => names.reduce((sum, name) => sum + (shades.counts.get(name) ?? 0), 0);
    for (const [familyKey, names, expected, tolerance] of shadeTargets) {
      const inFamily = familyCount(shadeFamilies[familyKey]);
      const measured = (familyCount(names) / inFamily) * familyPercent[familyKey];
      expect([names, familyKey, Math.abs(measured - expected) < tolerance]).toEqual([names, familyKey, true]);
    }
  });

  it('keeps every shade tolerance at most 0.15 and below the shift a 0.05 change of its own weight causes', () => {
    const byFamily = { Bay: familyPercent.bay, Chestnut: familyPercent.chestnut, Black: familyPercent.black };
    for (const [, names, , tolerance, [familyName, key]] of shadeTargets) {
      const weights = profile.shadeBias[familyName];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const weight = weights[key];
      const base = (byFamily[familyName] * weight) / total;
      const up = Math.abs((byFamily[familyName] * (weight + 0.05)) / (total + 0.05) - base);
      const down = Math.abs((byFamily[familyName] * (weight - 0.05)) / (total - 0.05) - base);
      expect([names, tolerance <= 0.15, tolerance < Math.min(up, down)]).toEqual([names, true, true]);
    }
  });

  it('rolls only the named coats, never gray, roan, cream, white or pinto, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    for (const run of [family, shades]) {
      expect([...run.counts.keys()].filter(name => !known.has(name))).toEqual([]);
      expect([...run.flags]).toEqual([]);
      expect(run.offList).toBe(0);
    }
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
    ]);
  });
});
