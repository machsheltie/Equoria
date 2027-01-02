/**
 * Cartujano coat colors (Equoria-8righ, Dot's color audit 2026-12-11, checked against the cited evidence).
 * Old contract: Grey 70% of starting horses (g/g 0.3, G/g 0.5, G/G 0.2). New contract (Q-DESK-682 B: move only in the
 * direction the research shows, in small fixed steps, never to a quoted number): Grey 75%, one 5-point step. The Spanish
 * Ministry's 2022 breed catalog (p. 174 of the PDF, "Estirpe Cartujana") reports tordo 81.56% for Carthusian PRE horses
 * (56.95% in the non-Carthusian comparison); that is direction evidence only and is not the target. The Grey locus keeps its
 * 5 : 2 ratio of one-copy to two-copy Grey (G/g 0.5357, G/G 0.2143, g/g 0.25) and the 5 points came out of the non-Grey
 * families in proportion. The single-stud 93% figure is not used.
 *
 * Documented cost (constants only): Grey stays 6.56 points below the Ministry figure by owner ruling Q-DESK-682 B (a later
 * correction may take another step). The Ministry publishes no figures for the non-Grey colors, so Bay-family, Chestnut and
 * Black keep their seeded relative shares, scaled into the remaining 25%. The atlas "bayo" is a visual description, not a
 * Cream genotype, so Cream stays out; the 2% of Pearl carriers is unchanged (no same-strain panel).
 *
 * Hard-coded targets, as shares of all generated horses (Seal Brown counts apart from Bay, Q-DESK-672):
 *   Grey 75   Bay 10.5834   Seal Brown 1.6659   Chestnut 7.5   Black 5.25
 * No Dun, Roan, Cream, Silver, Pinto or other major white.
 * Streams: 400k main rolls, tolerance 0.3 on families and 0.15 on shades; 300k forced-loci rolls check the six Seal
 * Brown shades inside the Seal Brown family.
 * Every roll uses the real generator and color engine with the real seed profile and its own seeded RNGs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Pearls are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes
 * changing this test). Old contract: a new horse has at most one Pearl, two are for foals. New contract: a new horse
 * can have two, taken from the share of one copy, so the total of Pearl carriers stays. This replaces any line above
 * that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithPearls } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Cartujano.txt');
const mainRolls = 400000;
const forcedRolls = 300000;
// Every name of a new horse with two Pearls that is not Grey: 0.1% of the horses, a quarter of them not Grey.
const pearlNames = ['Bay Pearl', 'Black Pearl', 'Chestnut Pearl', 'Seal Pearl', 'Wild Bay Pearl'];
const flagNames = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

const roll = (profile, genotypeSeed, shadeSeed, rolls) => {
  const counts = new Map();
  const flags = new Set();
  const rng = seededRng(genotypeSeed);
  const shadeRng = seededRng(shadeSeed);
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, rolls };
};

const isGrey = n => n.endsWith('Grey');
const isRoan = n => !isGrey(n) && n.includes('Roan');
const isDun = n => !isGrey(n) && !isRoan(n) && /Dun|Grulla/.test(n);
const isSeal = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Seal');
const isBay = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Bay');
const isChestnut = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Chestnut');
const isBlack = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Black');
const only = list => n => list.includes(n);

const reader = ({ counts, rolls }) => {
  const names = test => [...counts.keys()].filter(test);
  const percent = list => (list.reduce((sum, name) => sum + counts.get(name), 0) / rolls) * 100;
  const near = (test, target, tolerance) =>
    expect([target, Math.abs(percent(names(test)) - target) < tolerance]).toEqual([target, true]);
  return { names, near };
};

describe('Cartujano coat colors (Equoria-8righ)', () => {
  let profile;
  let main;
  let forcedSeal;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Cartujano.txt');
    profile = parsed.profile;
    expect(parsed.name).toBe('Cartujano');
    main = roll(profile, 20261301, 20261302, mainRolls);
    const forcedProfile = JSON.parse(JSON.stringify(profile));
    forcedProfile.allowedAlleles.G_Gray = ['g/g'];
    forcedProfile.alleleWeights.G_Gray = { 'g/g': 1 };
    forcedProfile.allowedAlleles.E_Extension = ['E/e', 'E/E'];
    forcedProfile.alleleWeights.E_Extension = { 'E/e': 0.42, 'E/E': 0.28 };
    forcedProfile.allowedAlleles.A_Agouti = ['At/At', 'At/a'];
    forcedProfile.alleleWeights.A_Agouti = { 'At/At': 0.0112, 'At/a': 0.084 };
    forcedSeal = roll(forcedProfile, 20261303, 20261304, forcedRolls);
  }, 70000);

  it('rolls Grey in 75% of horses, one 5-point step toward the Ministry direction (Q-DESK-682 B)', () => {
    reader(main).near(isGrey, 75, 0.3);
  });

  it('rolls the non-Grey base at its scaled shares (bay 10.5834, seal brown 1.6659, chestnut 7.5, black 5.25)', () => {
    const { near } = reader(main);
    near(isBay, 10.5834, 0.3);
    near(isSeal, 1.6659, 0.3);
    near(isChestnut, 7.5, 0.3);
    near(isBlack, 5.25, 0.3);
  });

  it('rolls the Bay, Chestnut and Black shades at their shares', () => {
    const { near } = reader(main);
    // Plain bay keeps its 10.5833 and chestnut its 7.5; every shade of each now rolls (Equoria-j6cg4).
    near(only(['Standard Bay']), 5.1413, 0.15);
    near(only(['Golden Bay']), 0.9443, 0.15);
    near(only(['Blood Bay']), 1.2591, 0.15);
    near(only(['Copper Bay']), 0.9443, 0.15);
    near(only(['Mahogany Bay']), 1.6788, 0.15);
    near(only(['Honey Bay']), 0.5246, 0.15);
    near(only(['Wild Bay']), 0.0909, 0.05);
    near(only(['Standard Chestnut']), 2.175, 0.15);
    near(only(['Red Chestnut']), 2.4, 0.15);
    near(only(['Light Chestnut']), 0.825, 0.15);
    near(only(['Golden Chestnut']), 0.525, 0.15);
    near(only(['Dark Chestnut', 'Liver Chestnut']), 1.575, 0.15);
    near(only(['Nonfading Black']), 2.625, 0.15);
    near(only(['Fading Black']), 2.625, 0.15);
  });

  it('rolls every Seal Brown shade by its own name', () => {
    const { near } = reader(main);
    for (const shade of [
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
    ]) {
      near(only([shade]), 0.238, 0.15);
    }
  });

  it('splits the Seal Brown family evenly across its six shades when every horse is Seal Brown', () => {
    const { names, near } = reader(forcedSeal);
    // One in a thousand of these horses has two Pearls and is a Seal Pearl; the six shades share the rest.
    const shades = names(n => isSeal(n) && n !== 'Seal Pearl');
    expect(shades.length).toBe(6);
    for (const shade of shades) {
      near(only([shade]), 16.65, 0.3);
    }
    near(only(['Seal Pearl']), 0.1, 0.03);
    near(isSeal, 100, 0.01);
  });

  it('rolls every coat as one of the named families, no Dun or Roan and no pattern flags', () => {
    const { names } = reader(main);
    const other = names(n => !isGrey(n) && !isSeal(n) && !isBay(n) && !isChestnut(n) && !isBlack(n));
    expect(other).toEqual([]);
    expect(names(isDun)).toEqual([]);
    expect(names(isRoan)).toEqual([]);
    expect([...main.flags]).toEqual([]);
  });

  it('seeds Grey as g/g 0.25, G/g 0.5357, G/G 0.2143 and leaves Cream, Dun and the total of Pearl carriers as they were', () => {
    const weights = profile.alleleWeights.G_Gray;
    expect(weights['g/g']).toBeCloseTo(0.25, 4);
    expect(weights['G/g']).toBeCloseTo(0.5357, 4);
    expect(weights['G/G']).toBeCloseTo(0.2143, 4);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.98, 'n/prl': 0.019, 'prl/prl': 0.001 });
  });

  it('sells these five colors with two Pearls, together at their share, and none with one', () => {
    expect(namesWithPearls(profile, 'prl/prl')).toEqual(pearlNames);
    expect(namesWithPearls(profile, 'n/prl').filter(name => name.includes('Pearl'))).toEqual([]);
    const { names, near } = reader(main);
    expect(names(n => n.includes('Pearl') && !pearlNames.includes(n))).toEqual([]);
    near(only(pearlNames), 0.025, 0.0105);
  });
});
