/**
 * Cuban Paso coat colors (Equoria-ag5lr). The bead's targets (game estimates: the research says only
 * that bay or brown is common with broader occurrence, never counts, and they are never shown to
 * players), as shares of the whole generated breed:
 *   Bay 64%        Standard 31.36, Golden 5.76, Blood 7.68, Copper 5.76, Mahogany 10.24, Honey 3.2, Wild 0
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Chestnut 12%   Standard 3.48, Red 3.84, Light 1.32, Golden 0.84, Dark 1.8, Liver 0.72
 *   Gray 7%        every gray coat together
 *   Palomino 4%    Classic 1.4, Golden 1, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 * Gray (G/g 0.07, no G/G in the starting list) is the only overlay, hides everything under it and is
 * counted apart. The six targets sum to 100 (no unknown share).
 *
 * KNOWN COST: the loci roll independently, so cream (n/Cr) lands on every base colour with the same
 * frequency. Palomino : buckskin is therefore fixed near chestnut : bay (about 1 : 5), and the bead's
 * palomino 4 / buckskin 3 cannot both be hit; disallowedCombinations works per locus, so it cannot tie
 * cream to base colour. Cream also turns black into Smoky Black (counted in the black family here).
 * The seed file fits base mix and cream (n/Cr 0.062) by least squares: the shipped breed gives bay
 * about 64.5, chestnut 12.7, black 10.6 (of which Smoky Black 0.66), gray 7, palomino 0.9 (target 4)
 * and buckskin 4.2 (target 3). This test pins that fit, and states the two deviations explicitly.
 * Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together (2.52). Wild
 * Bay has no shade weight. No dun, roan or pinto in the starting list:
 * those loci hold one allele pair (breeding keeps any non-lethal genotype whose alleles both belong
 * to the breed, but none appears in a starting horse).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Cuban Paso.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 12.31% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8769;
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Cuban Paso coat colors (Equoria-ag5lr)', () => {
  let profile;
  const counts = new Map();
  const flags = new Set();
  let grayCount = 0; // gray horses, counted apart from their base coat

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Cuban Paso.txt'));
    const rng = seededRng(20261211);
    for (let i = 0; i < rolls; i++) {
      const phenotype = namedBreedPhenotype(generateGenotype(profile, rng), profile, rng);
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
  // 100,000 seeded rolls: one standard deviation of a 64% share is about 0.15 points. The
  // sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls only the named coats, Smoky Black and gray: no dun, roan or pattern flag', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      'Seal Buckskin',
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Smoky Black',
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls bay 64, chestnut 12, black 10 (with Smoky Black) and gray 7 near the targets', () => {
    expect(Math.abs((grayCount / rolls) * 100 - 7)).toBeLessThan(0.3);
    near([...bayNames, ...sealBrownNames], 64, 1);
    near(sealBrownNames, 64 * (1 - bayKept), 1);
    near(chestnutNames, 12, 1);
    near([...blackNames, 'Smoky Black'], 10, 1);
  });

  it('shows the documented cream cost: palomino about 0.9 (target 4), buckskin about 4.2 (target 3)', () => {
    near(palominoNames, 0.83, 0.2);
    near([...buckskinNames, 'Seal Buckskin'], 4.17, 0.4);
    near(['Seal Buckskin'], 4.17 * (1 - bayKept), 0.4);
    near(['Smoky Black'], 0.65, 0.15);
    // the cost is real: palomino stays well under the bead's 4, buckskin over its 3
    expect(share(palominoNames) * 100).toBeLessThan(2);
    expect(share(buckskinNames) * 100).toBeGreaterThan(3);
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 2.52)', () => {
    near(['Standard Chestnut'], 3.48, 0.35);
    near(['Red Chestnut'], 3.84, 0.35);
    near(['Light Chestnut'], 1.32, 0.2);
    near(['Golden Chestnut'], 0.84, 0.15);
    near(['Dark Chestnut', 'Liver Chestnut'], 2.52, 0.3);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    near(['Standard Bay'], 31.36 * bayKept, 0.7);
    near(['Golden Bay'], 5.76 * bayKept, 0.35);
    near(['Blood Bay'], 7.68 * bayKept, 0.35);
    near(['Copper Bay'], 5.76 * bayKept, 0.35);
    near(['Mahogany Bay'], 10.24 * bayKept, 0.4);
    near(['Honey Bay'], 3.2 * bayKept, 0.3);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades at their share of the whole breed: nonfading 7.7, fading 2.3', () => {
    near(['Nonfading Black'], 7.7, 0.25);
    near(['Fading Black'], 2.3, 0.2);
  });

  it('splits palomino and buckskin into their shades by the bead shares within each family', () => {
    const palomino = share(palominoNames);
    const buckskin = share(buckskinNames);
    const within = (names, family, target) =>
      expect([names, Math.abs(share(names) / family - target) < 0.06]).toEqual([names, true]);
    within(['Classic Palomino'], palomino, 0.35);
    within(['Golden Palomino'], palomino, 0.25);
    within(['Light Palomino'], palomino, 0.15);
    within(['Dark Palomino'], palomino, 0.12);
    within(['Chocolate Palomino'], palomino, 0.08);
    within(['Isabella Palomino'], palomino, 0.05);
    within(['Classic Buckskin'], buckskin, 0.45);
    within(['Golden Buckskin'], buckskin, 0.28);
    within(['Buttermilk Buckskin'], buckskin, 0.17);
    within(['Copper Buckskin'], buckskin, 0.1);
  });

  it('keeps the seed file to supported genes: base color, cream and gray beyond one pair', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['A_Agouti', 'E_Extension', 'G_Gray', 'Cr_Cream'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.938, 'n/Cr': 0.061, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    expect(counts.has('Standard Seal Brown')).toBe(true);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    near(twoCreamNames, 0.093, 0.04);
  });
});
