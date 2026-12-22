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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Camarillo White Horse.txt');
const phenotypeRolls = 100000;
const baseRolls = 400000;
const tolerance = 0.3;

// Q-DESK-660 default A (Bay 50 / Chestnut 25 / Black 15 / Gray 10) with gray 0 for W4 (bead: no gray within
// W4), renormalised over 90: percentages of all horses. Seal brown is 12 percent of the bay family.
const hiddenBase = { Bay: 50 / 0.9, Chestnut: 25 / 0.9, Black: 15 / 0.9 };
const sealBrownPercent = (50 / 0.9) * 0.12;

const sealBrownGenotypes = ['At/At', 'At/a'];
const baseOf = genotype =>
  genotype.E_Extension === 'e/e' ? 'Chestnut' : genotype.A_Agouti === 'a/a' ? 'Black' : 'Bay';

describe('Camarillo White Horse coat colors (Equoria-chrj3)', () => {
  let profile;
  const names = new Map();
  const flags = new Set();
  let notWhite = 0;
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
      if (!phenotype.isWhite) {
        notWhite++;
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
  }, 120000);

  const percent = count => (count / baseRolls) * 100;

  it('names 100 percent of horses Dominant White, with no other pattern', () => {
    expect([...names.keys()]).toEqual(['Dominant White']);
    expect(names.get('Dominant White')).toBe(phenotypeRolls);
    expect(notWhite).toBe(0);
    expect([...flags]).toEqual([]);
  });

  it('gives every horse exactly one W4 copy and never rolls W4/W4 (likely lethal per UC Davis VGL)', () => {
    expect(whiteGenotypes).toBe(phenotypeRolls);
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

  it('keeps the seed file to one W4 copy and one non-modifying genotype at every other locus', () => {
    const open = ['E_Extension', 'A_Agouti'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['W4/w']);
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
