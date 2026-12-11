/**
 * Chincoteague pony coat colors (Equoria-owk1n). The bead's targets (game estimates, never
 * observations, never shown to players), as shares of the whole generated breed:
 *   Tobiano 42%    (a pattern on top of any coat; tobiano horses are counted apart here)
 *   Splash White 7%  NOT carried: splash white waits on Q-DESK-665, so its 7 points are spread over
 *                  the other coats in proportion (a documented game default): each is scaled by 58 / 51
 *   Bay 17%        Standard 8.33, Golden 1.53, Blood 2.04, Copper 1.53, Mahogany 2.72, Honey 0.85, Wild 0
 *   Chestnut 16%   Standard 4.64, Red 5.12, Light 1.76, Golden 1.12, Dark 2.4 + Liver 0.96
 *   Black 8%       Nonfading 6.16, Fading 1.84
 *   Palomino 4%    Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Smoky Black 1% and Double Cream 1% (cremello, perlino, smoky cream)
 * Scaled targets of the whole breed: bay 19.3, chestnut 18.2, black 9.1, palomino 4.6, buckskin 4.6,
 * smoky black 1.1, double cream 1.1. Solved on the non-tobiano pool: tobiano TO/to 0.42, then a
 * least-squares fit of E (e/e 0.395), A (a/a 0.315 of the E/- horses) and the cream locus (n/Cr
 * 0.182, Cr/Cr 0.019). No gray, dun, roan, splash or leopard among starting horses. Breeding keeps
 * any non-lethal genotype whose alleles both belong to the breed, so two tobiano parents can foal a
 * TO/TO tobiano; this test covers starting horses only. Wild Bay has no shade weight, so it never
 * rolls. Dark Chestnut never rolls on its own: the engine names it Liver Chestnut by genotype, so
 * the two are tested together.
 *
 * KNOWN COST: cream rolls independently of base colour (disallowedCombinations works per locus), so
 * it also lands on black: Smoky Black comes to about 2.0 against 1.1 scaled, and plain Nonfading
 * and Fading Black total about 8.9 of the 9.1. Palomino and buckskin come to about 4.1 and 4.3
 * against 4.6. This test pins that fit and the other targets, and states the deviations.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Chincoteague pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.01% of the researched bay share now rolls as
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
const bayKept = 0.8899;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const doubleCreamNames = ['Cremello', 'Perlino', 'Smoky Cream'];

describe('Chincoteague pony coat colors (Equoria-owk1n)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let tobiano = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Chincoteague pony.txt'));
    // Genotypes and phenotype shade rolls draw from separate seeded streams, so a change in how many
    // draws a coat's shade roll takes (seal brown, Equoria-2raf5) cannot reshuffle the genotype sample.
    const rng = seededRng(20261211);
    const shadeRng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, shadeRng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        tobiano++;
        continue;
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  });

  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats and tobiano, with no other pattern or overlay flags', () => {
    const known = new Set([
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      'Seal Perlino',
      ...chestnutNames,
      ...plainBlackNames,
      'Smoky Black',
      ...palominoNames,
      ...buckskinNames,
      ...doubleCreamNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls tobiano at 42 of the whole breed', () => {
    expect(Math.abs((tobiano / rolls) * 100 - 42) < 0.25).toBe(true);
  });

  it('rolls the base families at the scaled targets (bay 19.3, chestnut 18.2, black 9.1)', () => {
    near([...bayNames, ...sealBrownNames], 19.2, 0.3);
    near(sealBrownNames, 19.2 * (1 - bayKept), 0.3);
    near(chestnutNames, 18.1, 0.3);
    near(plainBlackNames, 8.9, 0.3);
  });

  it('rolls the cream coats at the fit: palomino 4.1, buckskin 4.3, double cream 1.1 (scaled 4.6, 4.6, 1.1)', () => {
    near(palominoNames, 4.1, 0.2);
    near([...buckskinNames, 'Seal Buckskin'], 4.3, 0.2);
    near(['Seal Buckskin'], 4.3 * (1 - bayKept), 0.2);
    near(doubleCreamNames, 1.1, 0.12);
  });

  it('rolls Smoky Black from cream on black: about 2.0 of the whole breed (scaled target 1.1)', () => {
    near(['Smoky Black'], 2.0, 0.15);
  });

  it('rolls each bay shade at its scaled share of the whole breed', () => {
    near(['Standard Bay'], 9.5 * bayKept, 0.25);
    near(['Golden Bay'], 1.74 * bayKept, 0.15);
    near(['Blood Bay'], 2.35 * bayKept, 0.15);
    near(['Copper Bay'], 1.72 * bayKept, 0.15);
    near(['Mahogany Bay'], 3.12 * bayKept, 0.2);
    near(['Honey Bay'], 0.96 * bayKept, 0.1);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the plain black shades 7.0 : 2.1 of 9.1, less the Smoky Black cream takes', () => {
    near(['Nonfading Black'], 6.8, 0.2);
    near(['Fading Black'], 2.1, 0.12);
  });

  it('rolls the chestnut shades at the scaled targets (5.28, 5.82, 2.0, 1.27, Dark and Liver 3.82)', () => {
    near(['Standard Chestnut'], 5.3, 0.2);
    near(['Red Chestnut'], 5.7, 0.2);
    near(['Light Chestnut'], 1.95, 0.12);
    near(['Golden Chestnut'], 1.3, 0.1);
    near(['Dark Chestnut', 'Liver Chestnut'], 3.82, 0.15);
  });

  it('rolls the palomino shades at the fit (scaled targets 1.6, 1.14, 0.68, 0.55, 0.36, 0.23)', () => {
    near(['Classic Palomino'], 1.42, 0.12);
    near(['Golden Palomino'], 1.05, 0.1);
    near(['Light Palomino'], 0.6, 0.08);
    near(['Dark Palomino'], 0.49, 0.08);
    near(['Chocolate Palomino'], 0.31, 0.07);
    near(['Isabella Palomino'], 0.23, 0.06);
  });

  it('rolls the buckskin shades at the fit (scaled targets 2.05, 1.27, 0.77, 0.45)', () => {
    near(['Classic Buckskin'], 1.89 * bayKept, 0.15);
    near(['Golden Buckskin'], 1.22 * bayKept, 0.12);
    near(['Buttermilk Buckskin'], 0.72 * bayKept, 0.1);
    near(['Copper Buckskin'], 0.44 * bayKept, 0.08);
  });

  it('keeps the seed file to base color, cream and tobiano: every other locus has one allowed pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'Cr_Cream', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Palomino',
      'Seal Brown',
    ]);
  });
});
