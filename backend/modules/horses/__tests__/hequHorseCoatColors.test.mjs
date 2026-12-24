/**
 * Hequ horse coat colors (Equoria-0bo81). Dot's color audit found true dun (D) documented in a
 * Hequ horse (PMC8796118) while the seed allowed only nd1 and nd2, which are not dun. Owner ruling
 * 2026-12-07 (Equoria-svj33): if a color exists in the breed in real life, it exists in Equoria.
 * No frequency is known, so true dun is admitted at the rare default per Q-DESK-752: about 1 in 100
 * starting horses show dun, carved proportionally from the nd1/nd2 genotypes. The gray and
 * chestnut weights are unchanged (the audit cited no cohort data), so every other share below is
 * the old seed's share scaled by the 0.9861 left after the dun carve.
 *
 * Expected values are hard-coded here, never computed from the seed under test. Targets, as
 * percent of the whole generated breed (gray 28 hides dun, so dun is 0.72 x 0.0139):
 *   Gray 28           Chestnut 21.2998   Bay 25.4457   Seal Brown 4.3735   Black 19.8798
 *   Dun 1.0008        Red Dun 0.3003  Bay Dun 0.3587  Grulla 0.2802  Seal Dun 0.0617
 *   Bay shades        Standard 10.1783, Golden 7.6337, Mahogany 7.6337
 *   Chestnut shades   Red 8.5199, Light 6.3899, Dark + Liver 6.3899
 *   Black shades      Nonfading 9.9399, Fading 9.9399
 *   Seal Brown shades 0.7289 each (six shades, equal)
 * Seal brown is only At/At and At/a (A/At shows bay). The dun share is far too small to read the base split from the main stream, so a stream with
 * D/nd2 forced and gray off checks the dun bases within the family (Red Dun 30, Grulla 28,
 * Bay Dun 35.84, Seal Dun 6.16 percent of dun). No cream or roan locus is open, so Seal Dun is the only seal brown
 * modifier that rolls; every other seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check.
 *
 * Tolerances: family 0.3 points on a 100,000-roll stream, shade 0.15 points on its own 400,000-roll stream. A 0.05 change
 * of any shade weight moves that shade by more than 0.3 points, so these detect it.
 * Drives the real generator and color engine with the breed's real seed file profile.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hequ horse.txt');
const defaultRolls = 100000;
// Raised from 400,000 (Equoria-j6cg4): the Standard Bay check was only 2.8 sampling deviations.
const shadeRolls = 900000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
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
const dunNames = ['Bay Dun', 'Grulla', 'Red Dun', 'Seal Dun'];
// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun'];
const absentSealModifiers = absentSealBrownModifierNames(rollingSealModifierNames);

const rollStream = (profile, seed, mutate, rolls = defaultRolls) => {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  let dunCarriersShown = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    if (mutate) {
      mutate(genotype);
    }
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const flag of ['hasTobiano', 'isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash']) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    if (genotype.D_Dun === 'D/nd2' && !genotype.G_Gray.includes('G')) {
      dunCarriersShown++;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, flags, dunCarriersShown, n: rolls };
};

describe('Hequ horse coat colors (Equoria-0bo81)', () => {
  let profile;
  let breedName;
  let familyStream;
  let shadeStream;
  let dunStream;

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hequ horse.txt'));
    familyStream = rollStream(profile, 20261214);
    shadeStream = rollStream(profile, 20261215, undefined, shadeRolls);
    dunStream = rollStream(profile, 20261216, genotype => {
      genotype.D_Dun = 'D/nd2';
      genotype.G_Gray = 'g/g';
    });
  });

  const shareOf = (stream, names) => names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / stream.n;
  const near = (stream, names, percent, tolerance) =>
    expect([names, Math.abs(shareOf(stream, names) * 100 - percent) < tolerance]).toEqual([names, true]);
  const grayNames = stream => [...stream.counts.keys()].filter(name => name.endsWith('Grey'));

  it('parses the Hequ horse seed and rolls only the named coats', () => {
    expect(breedName).toBe('Hequ horse');
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames, ...dunNames]);
    for (const stream of [familyStream, shadeStream, dunStream]) {
      expect([...stream.counts.keys()].filter(name => !known.has(name) && !name.endsWith('Grey'))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
      for (const name of absentSealModifiers) {
        expect(stream.counts.get(name) ?? 0).toBe(0);
      }
    }
  });

  it('rolls the families: gray 28, chestnut 21.2998, bay 25.4457, seal brown 4.3735, black 19.8798', () => {
    near(familyStream, grayNames(familyStream), 28, 0.3);
    near(familyStream, chestnutNames, 21.2998, 0.3);
    near(familyStream, bayNames, 25.4457, 0.3);
    near(familyStream, sealBrownNames, 4.3735, 0.3);
    near(familyStream, blackNames, 19.8798, 0.3);
  });

  it('shows true dun on about 1 in 100 horses (rare default per Q-DESK-752), only from D carriers gray does not hide', () => {
    near(familyStream, dunNames, 1.0008, 0.3);
    expect(Math.round(shareOf(familyStream, dunNames) * familyStream.n)).toBe(familyStream.dunCarriersShown);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
  });

  it('keeps nd1 and nd2 horses non-dun: every dun coat comes from a D carrier', () => {
    expect(Math.round(shareOf(shadeStream, dunNames) * shadeStream.n)).toBe(shadeStream.dunCarriersShown);
    expect(dunStream.dunCarriersShown).toBe(dunStream.n);
  });

  it('splits the dun coats across the four bases (D/nd2 forced, gray off)', () => {
    near(dunStream, ['Red Dun'], 30, 0.3);
    near(dunStream, ['Grulla'], 28, 0.3);
    near(dunStream, ['Bay Dun'], 35.84, 0.3);
    near(dunStream, ['Seal Dun'], 6.16, 0.3);
    near(dunStream, dunNames, 100, 0.001);
  });

  it('rolls the bay shades at their weights', () => {
    near(shadeStream, ['Standard Bay'], 12.3588, 0.15);
    near(shadeStream, ['Golden Bay'], 2.27, 0.15);
    near(shadeStream, ['Blood Bay'], 3.0266, 0.15);
    near(shadeStream, ['Copper Bay'], 2.27, 0.15);
    near(shadeStream, ['Mahogany Bay'], 4.0355, 0.15);
    near(shadeStream, ['Honey Bay'], 1.2611, 0.15);
    near(shadeStream, ['Wild Bay'], 0.2236, 0.04);
  });

  it('rolls the chestnut shades at their weights', () => {
    near(shadeStream, ['Standard Chestnut'], 6.1769, 0.15);
    near(shadeStream, ['Red Chestnut'], 6.8159, 0.15);
    near(shadeStream, ['Light Chestnut'], 2.343, 0.15);
    near(shadeStream, ['Golden Chestnut'], 1.491, 0.15);
    near(shadeStream, ['Dark Chestnut', 'Liver Chestnut'], 4.473, 0.15);
  });

  it('rolls the black shades at their weights', () => {
    near(shadeStream, ['Nonfading Black'], 9.9399, 0.15);
    near(shadeStream, ['Fading Black'], 9.9399, 0.15);
  });

  it('rolls each of the six seal brown shades at 0.6248', () => {
    for (const name of sealBrownNames) {
      near(shadeStream, [name], 4.3735 / 6, 0.15);
    }
  });

  it('keeps the seed to supported genes: dun and gray beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Chestnut',
      'Grulla',
      'Red Dun',
      'Seal Brown',
      'Seal Dun',
    ]);
  });

  it.each(absentSealModifiers)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, [familyStream, shadeStream, dunStream].some(stream => stream.counts.has(name))]).toEqual([
      name,
      false,
    ]);
  });
});
