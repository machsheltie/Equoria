/**
 * Camarillo White Horse coat colors (Equoria-chrj3). The bead's target (a game estimate, never shown to
 * players): Dominant White W4 100 percent. UC Davis VGL reports the dominant KIT W4 variant with likely
 * homozygous embryonic lethality and no observed homozygotes, so W4/W4 never rolls.
 *
 * What is checked, through the real generator and the real namer with seeded RNGs:
 *   - every rolled horse is W4/w and is named by the engine as 'Dominant White' (100 percent), with no
 *     other pattern flag, and no horse is ever W4/W4;
 *   - the hidden base colour under the white, read from the genotype (never from the displayed name),
 *     follows the Q-DESK-660 default A with gray set to 0 (the bead allows no gray within W4): Bay 50 /
 *     Chestnut 25 / Black 15 renormalised over 90, on a stream of its own. Seal brown (At/At and At/a,
 *     Q-DESK-672) is 12 percent of the bay family and is counted inside bay.
 * The expected hidden-base shares are hard-coded fitted constants naming Q-DESK-660 (pending the owner's
 * answer), never read from the alleleWeights under test. Every tolerance is at most 0.3 points.
 *
 * Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1310 C; Equoria-dklvd.3; they authorize changing this test).
 * Old contract: every new horse was W4/w, so every one was white. New contract: .5 percent are w/w and show the color under the
 * white. Still never W4/W4. A stream of w/w horses counts those colors.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { noteWrongPlainName } from './plainCoatNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Camarillo White Horse.txt');
const phenotypeRolls = 100000;
const baseRolls = 400000;
const coloredRolls = 500000;
const tolerance = 0.3;

// Q-DESK-660 default A (Bay 50 / Chestnut 25 / Black 15 / Gray 10) with gray 0 for W4 (bead: no gray within
// W4), renormalised over 90: percentages of all horses. Seal brown is 12 percent of the bay family.
const hiddenBase = { Bay: 50 / 0.9, Chestnut: 25 / 0.9, Black: 15 / 0.9 };
const sealBrownPercent = (50 / 0.9) * 0.12;

// Percent of the colored horses, with the limit (4.2 sampling deviations at coloredRolls).
const coloredShares = [
  ['Bay', /^(Standard|Golden|Blood|Copper|Mahogany|Honey) Bay$/, 48.481, 0.297],
  ['Chestnut', / Chestnut$/, 27.78, 0.266],
  ['Black', /^(Nonfading|Fading) Black$/, 16.668, 0.222],
  ['Seal Brown', / Seal Brown$/, 6.666, 0.149],
  ['Wild Bay', /^Wild Bay$/, 0.404, 0.038],
];

const sealBrownGenotypes = ['At/At', 'At/a'];
const baseOf = genotype =>
  genotype.E_Extension === 'e/e' ? 'Chestnut' : genotype.A_Agouti === 'a/a' ? 'Black' : 'Bay';

describe('Camarillo White Horse coat colors (Equoria-chrj3)', () => {
  let profile;
  const names = new Map();
  const flags = new Set();
  const coloredNames = new Map();
  const wrongNames = new Set();
  let wrongWhite = 0;
  let whiteGenotypes = 0;
  let w4w4 = 0;
  let offList = 0;
  const base = { Bay: 0, Chestnut: 0, Black: 0 };
  let sealBrown = 0;
  let baseHorses = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Camarillo White Horse.txt'));
    const rng = seededRng(20261216110);
    const shadeRng = seededRng(20261216111);
    for (let i = 0; i < phenotypeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      names.set(phenotype.colorName, (names.get(phenotype.colorName) ?? 0) + 1);
      noteWrongPlainName(wrongNames, genotype, phenotype.colorName);
      if (phenotype.isWhite !== (genotype.W_DominantWhite === 'W4/w')) {
        wrongWhite++;
      }
      if (genotype.W_DominantWhite === 'W4/w') {
        whiteGenotypes++;
      }
      if (genotype.W_DominantWhite === 'W4/W4') {
        w4w4++;
      }
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'hasSplash',
        'isBrindle',
        'hasFrameOvero',
        'hasSabino',
        'hasTobiano',
        'isGrey',
        'isRoan',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
    // Hidden base colour: genotypes from a stream of their own, base read from the genotype.
    const baseRng = seededRng(20261216112);
    for (let i = 0; i < baseRolls; i++) {
      const genotype = generateGenotype(profile, baseRng);
      if (genotype.W_DominantWhite === 'W4/W4') {
        w4w4++;
      }
      const family = baseOf(genotype);
      base[family]++;
      baseHorses++;
      if (family === 'Bay' && sealBrownGenotypes.includes(genotype.A_Agouti)) {
        sealBrown++;
      }
    }
    const coloredRng = seededRng(20261216113);
    for (let i = 0; i < coloredRolls; i++) {
      const genotype = { ...generateGenotype(profile, coloredRng), W_DominantWhite: 'w/w' };
      const { colorName } = calculateBreedPhenotype(genotype, profile, coloredRng);
      noteWrongPlainName(wrongNames, genotype, colorName);
      coloredNames.set(colorName, (coloredNames.get(colorName) ?? 0) + 1);
    }
  }, 180000);

  const percent = count => (count / baseRolls) * 100;

  it('names 99.5 percent of horses Dominant White and the others by their own color, with no other pattern', () => {
    // 0.09 is 4 sampling deviations at this count.
    expect(Math.abs((names.get('Dominant White') / phenotypeRolls) * 100 - 99.5)).toBeLessThan(0.09);
    expect(names.size).toBeGreaterThan(5);
    expect([...wrongNames]).toEqual([]);
    expect(wrongWhite).toBe(0);
    expect([...flags]).toEqual([]);
  });

  it('shows every hidden color on the horses without the white, at the share it has under it', () => {
    const counted = coloredShares.map(([color, isColor, percentOfColored, limit]) => {
      const horses = [...coloredNames].filter(([name]) => isColor.test(name)).reduce((sum, [, n]) => sum + n, 0);
      const share = (horses / coloredRolls) * 100;
      expect([color, share, Math.abs(share - percentOfColored) < limit]).toEqual([color, share, true]);
      return horses;
    });
    // Every horse is in one of the five, and all 21 shades come.
    expect(counted.reduce((sum, horses) => sum + horses, 0)).toBe(coloredRolls);
    expect(coloredNames.size).toBe(21);
  });

  it('gives every horse one W4 copy or none and never rolls W4/W4 (likely lethal per UC Davis VGL)', () => {
    expect(whiteGenotypes).toBe(names.get('Dominant White'));
    expect(w4w4).toBe(0);
    expect(offList).toBe(0);
  });

  it('rolls the hidden base colour at the Q-DESK-660 default A with gray 0: bay 55.56, chestnut 27.78, black 16.67', () => {
    expect(baseHorses).toBe(baseRolls);
    expect(Math.abs(percent(base.Bay) - hiddenBase.Bay)).toBeLessThan(tolerance);
    expect(Math.abs(percent(base.Chestnut) - hiddenBase.Chestnut)).toBeLessThan(tolerance);
    expect(Math.abs(percent(base.Black) - hiddenBase.Black)).toBeLessThan(tolerance);
  });

  it('counts seal brown (At/At and At/a) inside the hidden bay share at 12 percent of bay', () => {
    expect(Math.abs(percent(sealBrown) - sealBrownPercent)).toBeLessThan(tolerance);
  });

  it('keeps the seed file to one W4 copy or none and one non-modifying genotype at every other locus', () => {
    const open = ['E_Extension', 'A_Agouti', 'W_DominantWhite'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['W4/w', 'w/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'W4/w': 0.995, 'w/w': 0.005 });
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
