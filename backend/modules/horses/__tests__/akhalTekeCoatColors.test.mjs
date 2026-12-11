/**
 * Akhal-Teke coat colors (Equoria-e1x06, from the owner-requested breed color audit). The audit
 * found that the Chestnut table never rolled Golden Chestnut, although the breed association notes
 * that its chestnuts lean golden. The Chestnut shade table now rolls light 0.24, golden 0.20,
 * medium (Red) 0.32 and dark 0.24 (Dark and Liver, picked by genotype). Old contract: light 0.3,
 * medium 0.4, dark 0.3, no golden. Nothing else in the profile changed, so the family shares are
 * the breed's existing ones. Measured shares of the whole generated breed (game estimates, never
 * shown to players), in exclusive categories that sum to 100:
 *   Gray 6.05      every gray coat (the engine's own age progressions)
 *   Bay 49.07      Standard 19.66, Golden 14.58, Mahogany 14.83
 *   Black 16.29    Nonfading 6.96, Fading 7.04, Smoky Black 2.29
 *   Chestnut 15.84 Red 5.09, Light 3.74, Golden 3.18, Dark + Liver 3.83
 *   Buckskin 8.27  Classic 2.55, Golden 4.10, Buttermilk 1.62
 *   Palomino 2.62  Golden 1.29, Dark 0.80, Light 0.53
 *   Double cream 1.85 (Perlino 1.14, Cremello 0.38, Smoky Cream 0.33)
 * Cream rolls on every base colour (about 14 per cent of horses carry one copy), so Smoky Black,
 * Buckskin and Palomino all come from the same rate. Golden Chestnut is the golden-red coat of
 * the audit, a different name and appearance from Cream Palomino.
 *
 * The audit's two other notes change no data. Extensive sabino-like white has no supported route
 * without a new white allele, which the audit says not to add, so it is filed as a separate
 * appearance bead; the profile still allows no body white. Sooty already shows on a single-cream
 * Buckskin (the countershaded coat the association describes), checked below.
 *
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed, so these are the
 * starting rolls only. Drives the real generator and color engine with the breed's real seed file
 * profile and a seeded RNG, so every run checks the same reproducible sample.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { evaluateQuantitativeModifiers } from '../services/appearanceBayShadeProfile.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Akhal-Teke.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black', 'Smoky Black'];
const palominoNames = ['Light Palomino', 'Golden Palomino', 'Dark Palomino'];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin'];
const doubleCreamNames = ['Perlino', 'Cremello', 'Smoky Cream'];

describe('Akhal-Teke coat colors (Equoria-e1x06)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Akhal-Teke.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'isBrindle',
        'isRoan',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        grayCount++;
      } else {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls gray at 6 of all horses', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 6.05)).toBeLessThan(0.2);
  });

  it('rolls each color family at its share of the whole breed', () => {
    nearTarget(bayNames, 49.07, 0.4);
    nearTarget(blackNames, 16.29, 0.4);
    nearTarget(chestnutNames, 15.84, 0.4);
    nearTarget(buckskinNames, 8.27, 0.3);
    nearTarget(palominoNames, 2.62, 0.2);
    nearTarget(doubleCreamNames, 1.85, 0.2);
    nearTarget(['Smoky Black'], 2.29, 0.2);
  });

  it('rolls Golden Chestnut, the golden-red coat, at about 3.2 of all horses', () => {
    expect(counts.has('Golden Chestnut')).toBe(true);
    nearTarget(['Golden Chestnut'], 3.18, 0.15);
  });

  it('rolls every chestnut shade at its share of the whole breed', () => {
    nearTarget(['Red Chestnut'], 5.09, 0.2);
    nearTarget(['Light Chestnut'], 3.74, 0.15);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 3.83, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 19.66, 0.4);
    nearTarget(['Golden Bay'], 14.58, 0.4);
    nearTarget(['Mahogany Bay'], 14.83, 0.4);
  });

  it('rolls the black shades and each cream coat at its share', () => {
    nearTarget(['Nonfading Black'], 6.96, 0.25);
    nearTarget(['Fading Black'], 7.04, 0.25);
    nearTarget(['Classic Buckskin'], 2.55, 0.15);
    nearTarget(['Golden Buckskin'], 4.1, 0.2);
    nearTarget(['Buttermilk Buckskin'], 1.62, 0.12);
    nearTarget(['Golden Palomino'], 1.29, 0.12);
    nearTarget(['Dark Palomino'], 0.8, 0.1);
    nearTarget(['Light Palomino'], 0.53, 0.1);
    nearTarget(['Perlino'], 1.14, 0.1);
    nearTarget(['Cremello'], 0.38, 0.08);
    nearTarget(['Smoky Cream'], 0.33, 0.08);
  });

  it('rolls only the named coats: no true dun, roan, seal brown, white, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      ...bayNames,
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      ...doubleCreamNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed honest: shade table, no true dun, no body white, no splash', () => {
    expect(profile.shadeBias.Chestnut).toEqual({ light: 0.24, golden: 0.2, medium: 0.32, dark: 0.24 });
    expect(Object.values(profile.shadeBias.Chestnut).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('shows sooty on a single-cream Buckskin (the countershaded coat), but not on a double cream', () => {
    const tendencies = { sooty: 1000 };
    expect(evaluateQuantitativeModifiers({ tendencies, creamCopies: 1, baseFamily: 'bay' }).isSooty).toBe(true);
    expect(evaluateQuantitativeModifiers({ tendencies, creamCopies: 2, baseFamily: 'bay' }).isSooty).toBe(false);
    expect(profile.booleanModifiersPrevalence.sooty).toBe(0.15);
  });
});
