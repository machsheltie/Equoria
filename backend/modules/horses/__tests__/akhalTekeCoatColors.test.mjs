/**
 * Akhal-Teke coat colors (Equoria-e1x06, from the owner-requested breed color audit). The audit
 * found that the Chestnut table never rolled Golden Chestnut, although the breed association notes
 * that its chestnuts lean golden. The Chestnut shade table now rolls light 0.24, golden 0.20,
 * medium (Red) 0.32 and dark 0.24 (Dark and Liver, picked by genotype). Old contract: light 0.3,
 * medium 0.4, dark 0.3, no golden. Nothing else in the profile changed, so the family shares are
 * the breed's existing ones. Measured shares of the whole generated breed (game estimates, never
 * shown to players), in exclusive categories that sum to 100. Bay and Buckskin below are the bay
 * plus seal brown totals; the targets split them by bayKept (owner ruling Q-DESK-672, see below):
 *   Gray 6.05      every gray coat (the engine's own age progressions)
 *   Bay 49.07      Standard 19.66, Golden 14.58, Mahogany 14.83
 *   Black 16.29    Nonfading 6.96, Fading 7.04, Smoky Black 2.29
 *   Chestnut 15.84 Red 5.09, Light 3.82, Golden 3.18, Dark + Liver 3.83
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
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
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
import { evaluateQuantitativeModifiers } from '../services/appearanceBayShadeProfile.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Akhal-Teke.txt');
// Raised from 100,000 (Equoria-j6cg4) for the shades that joined.
const rolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. The
// breed's A_Agouti weights now put 20 per cent of the A copies on At, so the researched bay share
// (and the bay-based Buckskin share) splits into bay coats and seal brown coats. A is dominant over
// At, so only At/At 0.0132 and At/a 0.09 of the 0.78 weight on A roll seal brown; the rest is bayKept.
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 1 - (0.0132 + 0.09) / 0.78;
// Wild Bay (Equoria-j6cg4) takes one in a hundred of the A/A and A/a weight: 0.0057 of the 0.6768 that shows bay.
const plainKept = 1 - 0.0057 / 0.6768;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black', 'Smoky Black'];
const palominoNames = [
  'Light Palomino',
  'Golden Palomino',
  'Dark Palomino',
  'Classic Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const sealBuckskinNames = ['Seal Buckskin'];
const doubleCreamNames = ['Perlino', 'Seal Perlino', 'Cremello', 'Smoky Cream'];

describe('Akhal-Teke coat colors (Equoria-e1x06)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0;
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Akhal-Teke.txt'));
    const rng = seededRng(20261211);
    // Seal brown's extra shade draw would reshuffle one shared stream, so the phenotype rolls use
    // their own seeded stream and the genotype sample stays the one the targets were measured on.
    const shadeRng = seededRng(20261212);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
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
    nearTarget([...bayNames, ...sealBrownNames], 49.07, 0.4);
    nearTarget(sealBrownNames, 49.07 * (1 - bayKept), 0.4);
    nearTarget(blackNames, 16.29, 0.4);
    nearTarget(chestnutNames, 15.84, 0.4);
    nearTarget([...buckskinNames, ...sealBuckskinNames], 8.27, 0.3);
    nearTarget(sealBuckskinNames, 8.27 * (1 - bayKept), 0.3);
    nearTarget(palominoNames, 2.62, 0.2);
    nearTarget(doubleCreamNames, 1.85, 0.2);
    nearTarget(['Smoky Black'], 2.29, 0.2);
  });

  it('rolls Golden Chestnut, the golden-red coat, at its 14.2 in a hundred of the chestnuts', () => {
    expect(counts.has('Golden Chestnut')).toBe(true);
    nearTarget(['Golden Chestnut'], 15.84 * 0.142, 0.15);
  });

  it('rolls every chestnut shade at its share of the whole breed', () => {
    // Standard joins at 29 in a hundred; the researched four keep their proportions in the other 71.
    nearTarget(['Standard Chestnut'], 15.84 * 0.29, 0.2);
    nearTarget(['Red Chestnut'], 15.84 * 0.2272, 0.2);
    nearTarget(['Light Chestnut'], 15.84 * 0.1704, 0.15);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 15.84 * 0.1704, 0.15);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 49.07 * bayKept * plainKept * 0.49, 0.4);
    nearTarget(['Golden Bay'], 49.07 * bayKept * plainKept * 0.09, 0.2);
    nearTarget(['Blood Bay'], 49.07 * bayKept * plainKept * 0.12, 0.2);
    nearTarget(['Copper Bay'], 49.07 * bayKept * plainKept * 0.09, 0.2);
    nearTarget(['Mahogany Bay'], 49.07 * bayKept * plainKept * 0.16, 0.2);
    nearTarget(['Honey Bay'], 49.07 * bayKept * plainKept * 0.05, 0.2);
    nearTarget(['Wild Bay'], 49.07 * bayKept * (1 - plainKept), 0.05);
  });

  it('rolls the black shades and each cream coat at its share', () => {
    nearTarget(['Nonfading Black'], 6.96, 0.25);
    nearTarget(['Fading Black'], 7.04, 0.25);
    // Copper joins the researched buckskins at 10 in a hundred; Classic, Chocolate and Isabella join the researched
    // palominos at 35, 8 and 5. The researched shades keep their proportions in the rest.
    nearTarget(['Classic Buckskin'], 8.27 * bayKept * plainKept * 0.27, 0.15);
    nearTarget(['Golden Buckskin'], 8.27 * bayKept * plainKept * 0.45, 0.2);
    nearTarget(['Buttermilk Buckskin'], 8.27 * bayKept * plainKept * 0.18, 0.12);
    nearTarget(['Copper Buckskin'], 8.27 * bayKept * plainKept * 0.1, 0.12);
    nearTarget(['Classic Palomino'], 2.62 * 0.35, 0.12);
    nearTarget(['Golden Palomino'], 2.62 * 0.26, 0.12);
    nearTarget(['Dark Palomino'], 2.62 * 0.156, 0.1);
    nearTarget(['Light Palomino'], 2.62 * 0.104, 0.1);
    nearTarget(['Chocolate Palomino'], 2.62 * 0.08, 0.08);
    nearTarget(['Isabella Palomino'], 2.62 * 0.05, 0.08);
    nearTarget(['Perlino', 'Seal Perlino'], 1.14, 0.1);
    nearTarget(['Seal Perlino'], 1.14 * (1 - bayKept), 0.1);
    nearTarget(['Cremello'], 0.38, 0.08);
    nearTarget(['Smoky Cream'], 0.33, 0.08);
  });

  it('rolls only the named coats: no true dun, roan, white, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
      ...bayNames,
      ...sealBrownNames,
      ...sealBuckskinNames,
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
    expect(profile.shadeBias.Chestnut).toEqual({
      light: 0.1704,
      golden: 0.142,
      medium: 0.2272,
      dark: 0.1704,
      standard: 0.29,
    });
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
