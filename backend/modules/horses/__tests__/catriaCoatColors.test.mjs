/**
 * Catria coat colors (Equoria-4dpfe, Dot's color audit 2026-12-11, checked against the cited evidence).
 * Old contract: no true Dun at all. New contract: one change. The published Equinbio field table lists 1 Grulla
 * among 62 inspected Catria, so a dun-colored Catria exists and is admitted as D/nd1 at the rare default of
 * 1 in 100 founders (rare default per Q-DESK-752; no breed-wide frequency is known). Bay/Chestnut/Black weights and
 * leg white are unchanged: a 62-horse sample and a stallion-only registry rule give no breed-wide rate.
 *
 * Hard-coded targets, as shares of all generated horses (Seal Brown counts apart from Bay, Q-DESK-672):
 *   Dun 1.0 (Bay Dun 0.45, Grulla 0.225, Red Dun 0.25, Seal Dun 0.075)
 *   Bay 44.55   Seal Brown 7.425   Chestnut 24.75   Black 22.275
 * No Grey, Roan, Cream, Silver, Pinto or other major white.
 * A forced-locus stream (every horse D/nd1) checks the split inside the Dun family.
 * Tolerances: families <= 0.3 points, shades <= 0.15 points; a 0.05 shift of the D/nd1 weight moves Dun by 5 points.
 * Every roll uses the real generator and color engine with the real seed profile and its own seeded RNGs.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Catria.txt');
const rolls = 100000;
const flagNames = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

const roll = (profile, genotypeSeed, shadeSeed) => {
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
  return { counts, flags };
};

const isGrey = n => n.endsWith('Grey');
const isRoan = n => !isGrey(n) && n.includes('Roan');
const isDun = n => !isGrey(n) && !isRoan(n) && /Dun|Grulla/.test(n);
const isSeal = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Seal');
const isBay = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Bay');
const isChestnut = n => !isGrey(n) && !isRoan(n) && !isDun(n) && n.includes('Chestnut');
const isBlack = n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && n.includes('Black');
const only = list => n => list.includes(n);

const reader = counts => {
  const names = test => [...counts.keys()].filter(test);
  const percent = list => (list.reduce((sum, name) => sum + counts.get(name), 0) / rolls) * 100;
  const near = (test, target, tolerance) =>
    expect([target, Math.abs(percent(names(test)) - target) < tolerance]).toEqual([target, true]);
  return { names, near };
};

describe('Catria coat colors (Equoria-4dpfe)', () => {
  let profile;
  let main;
  let forced;

  beforeAll(() => {
    const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Catria.txt');
    profile = parsed.profile;
    expect(parsed.name).toBe('Catria');
    main = { ...roll(profile, 20261214, 20261215) };
    const forcedProfile = JSON.parse(JSON.stringify(profile));
    forcedProfile.allowedAlleles.D_Dun = ['D/nd1'];
    forcedProfile.alleleWeights.D_Dun = { 'D/nd1': 1 };
    forced = roll(forcedProfile, 20261216, 20261217);
  }, 60000);

  it('rolls true Dun in about 1 of 100 horses (rare default per Q-DESK-752)', () => {
    const { near } = reader(main.counts);
    near(isDun, 1.0, 0.15);
    near(only(['Bay Dun']), 0.45, 0.12);
    near(only(['Grulla']), 0.225, 0.1);
    near(only(['Red Dun']), 0.25, 0.1);
    near(only(['Seal Dun']), 0.075, 0.06);
  });

  it('splits the Dun family by base color when every horse carries true Dun', () => {
    const { near } = reader(forced.counts);
    near(only(['Bay Dun']), 45.0, 0.3);
    near(only(['Grulla']), 22.5, 0.3);
    near(only(['Red Dun']), 25.0, 0.3);
    near(only(['Seal Dun']), 7.5, 0.15);
  });

  it('rolls the base families at their shares (bay 44.55, seal brown 7.425, chestnut 24.75, black 22.275)', () => {
    const { near } = reader(main.counts);
    near(isBay, 44.55, 0.3);
    near(isSeal, 7.425, 0.3);
    near(isChestnut, 24.75, 0.3);
    near(isBlack, 22.275, 0.3);
  });

  it('rolls every coat as one of the named families, no Grey or Roan and no pattern flags', () => {
    const { names } = reader(main.counts);
    const other = names(
      n => !isGrey(n) && !isRoan(n) && !isDun(n) && !isSeal(n) && !isBay(n) && !isChestnut(n) && !isBlack(n),
    );
    expect(other).toEqual([]);
    expect(names(isGrey)).toEqual([]);
    expect(names(isRoan)).toEqual([]);
    expect([...main.flags]).toEqual([]);
  });

  it('seeds true Dun as D/nd1 0.01 with the non-dun pairs sharing 0.99, and nothing else admitted', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    const weights = profile.alleleWeights.D_Dun;
    expect(weights['D/nd1']).toBeCloseTo(0.01, 4);
    expect(weights['nd1/nd1'] + weights['nd1/nd2'] + weights['nd2/nd2']).toBeCloseTo(0.99, 4);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
  });
});
