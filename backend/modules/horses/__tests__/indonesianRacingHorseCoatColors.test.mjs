/**
 * Indonesian Racing Horse coat colors (Equoria-7uwnz). The bead's targets (game estimates from
 * trade-press colour talk, never observations and never shown to players), as shares of the whole
 * generated breed:
 *   Bay 51%       Standard 24.99, Golden 4.59, Blood 6.12, Copper 4.59, Mahogany 8.16, Honey 2.55, Wild 0
 *   Chestnut 27%  Standard 7.83, Red 8.64, Light 2.97, Golden 1.89, Dark 4.05, Liver 1.62
 *   Black 6%      Nonfading 4.62, Fading 1.38
 *   Gray 16%      every gray coat together
 * Gray (G/g 0.14 + G/G 0.02 = 16% of all horses) is the only overlay, hides everything under it and
 * is counted apart. The four targets sum to 100 (no unknown share), so the other 84% is the base mix
 * and every named family and shade is expected at its target exactly: e/e = 27 / 84 chestnut; of
 * the rest a/a = 6 / 57 black. Dark Chestnut never rolls on its own (the engine names it Liver
 * Chestnut), so Dark and Liver are tested together (5.67). Wild Bay has no shade weight. No dun,
 * cream, silver, roan or pinto: those loci hold one allele pair.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Indonesian Racing Horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.05% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8795;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

describe('Indonesian Racing Horse coat colors (Equoria-7uwnz)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Indonesian Racing Horse.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'isRoan',
      ]) {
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
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // 100,000 seeded rolls: one standard deviation of a 56% share is about 0.16 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and gray: no dun, cream, roan or pattern flag', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls the families at the targets: bay 51, chestnut 27, gray 16, black 6', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 16)).toBeLessThan(0.4);
    near([...bayNames, ...sealBrownNames], 51, 0.5);
    near(sealBrownNames, 51 * (1 - bayKept), 0.5);
    near(chestnutNames, 27, 0.5);
    near(blackNames, 6, 0.3);
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 5.67)', () => {
    near(['Standard Chestnut'], 7.83, 0.3);
    near(['Red Chestnut'], 8.64, 0.3);
    near(['Light Chestnut'], 2.97, 0.2);
    near(['Golden Chestnut'], 1.89, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 5.67, 0.25);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 24.99 * bayKept, 0.5);
    near(['Golden Bay'], 4.59 * bayKept, 0.25);
    near(['Blood Bay'], 6.12 * bayKept, 0.25);
    near(['Copper Bay'], 4.59 * bayKept, 0.25);
    near(['Mahogany Bay'], 8.16 * bayKept, 0.3);
    near(['Honey Bay'], 2.55 * bayKept, 0.2);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 4.62, fading 1.38', () => {
    near(['Nonfading Black'], 4.62, 0.25);
    near(['Fading Black'], 1.38, 0.15);
  });

  it('keeps the seed file to supported genes: chestnut and gray beyond base color', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });
});
