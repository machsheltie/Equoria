/**
 * American Walking Pony coat colors (Equoria-rnx83). The bead's targets (game estimates: the research
 * evidences palomino and gives parent-breed colours with low confidence and no cohort counts; never
 * shown to players), as shares of the whole generated breed, in eleven exclusive categories that sum to
 * 100:
 *   Chestnut 26%   Standard 7.54, Red 8.32, Light 2.86, Golden 1.82, Dark 3.9, Liver 1.56
 *   Bay 22%        Standard 10.78, Golden 1.98, Blood 2.64, Copper 1.98, Mahogany 3.52, Honey 1.1, Wild 0
 *   Black 15%      Nonfading 11.55, Fading 3.45
 *   Palomino 10%   Classic 3.5, Golden 2.5, Light 1.5, Dark 1.2, Chocolate 0.8, Isabella 0.5
 *   Buckskin 6%    Classic 2.7, Golden 1.68, Buttermilk 1.02, Copper 0.6
 *   Gray 8%, Roan 5%, Dun 3%, Pinto 3%, Cremello 1%, Champagne 1%
 * The categories are classified in the order pinto, gray, champagne, cremello, roan, dun, then the
 * plain base coat; the seed file solves its loci in the same order. Pinto is any tobiano flag, over
 * any other coat. Cremello counts every double cream name (Cremello, Perlino, Smoky Cream) and keeps
 * its category over dun and roan; champagne counts every champagne name (with or without cream); dun
 * counts every dun name (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla) and roan every
 * roan name; a roan or dun horse can carry a single cream, which keeps it in its own category.
 *
 * KNOWN COST: the single cream (n/Cr 0.2501) is independent of base colour, so palomino : buckskin is
 * fixed near chestnut : bay and one rate serves both. The grid fit over base mix and cream gives
 * chestnut about 26.4, bay about 21.5, black about 14.9, palomino about 8.9 and buckskin about 7.3
 * against 26 / 22 / 15 / 10 / 6. Cream also turns black into Smoky Black (about 3.8), counted in the
 * black family here, so plain black is about 11.2 of the family's 15 and the bead's Nonfading 11.55 /
 * Fading 3.45 split cannot both be met: the shade weights 0.86 / 0.14 minimise the squared error and
 * give Nonfading about 9.6 and Fading about 1.6. Dark and Liver Chestnut share one shade weight and split it
 * evenly, so the two are tested together. Wild Bay has no shade
 * weight (no sourced low black-point evidence).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Walking Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.94% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8506;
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

describe('American Walking Pony coat colors (Equoria-rnx83)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive categories
  const flagCounts = { tobiano: 0, other: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Walking Pony.txt'));
    const rng = seededRng(20261213);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (phenotype.isWhite || phenotype.isBrindle || phenotype.isAppaloosa) {
        unexpected.add(phenotype.colorName);
      }
      if (phenotype.hasTobiano) {
        flagCounts.tobiano++;
      }
      if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
        flagCounts.other++;
      }
      const name = phenotype.colorName;
      if (phenotype.hasTobiano) {
        bump(categories, 'pinto');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (name.includes('Champagne')) {
        bump(categories, 'champagne');
      } else if (name.includes('Cremello') || name.includes('Perlino') || name.includes('Smoky Cream')) {
        bump(categories, 'cremello');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else if (name.includes('Dun') || name.includes('Grulla')) {
        bump(categories, 'dun');
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (pinto, gray, champagne, cremello, roan, dun)', () => {
    // 100,000 seeded rolls: one standard deviation of an 8% share is about 0.09 points; the sample is
    // fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs(category('pinto') - 3)).toBeLessThan(0.15);
    expect(Math.abs(category('gray') - 8)).toBeLessThan(0.2);
    expect(Math.abs(category('champagne') - 1)).toBeLessThan(0.12);
    expect(Math.abs(category('cremello') - 1)).toBeLessThan(0.12);
    expect(Math.abs(category('roan') - 5)).toBeLessThan(0.2);
    expect(Math.abs(category('dun') - 3)).toBeLessThan(0.15);
  });

  it('builds pinto from tobiano only, 3 of all horses, with no frame overo, sabino or splash', () => {
    expect(Math.abs((flagCounts.tobiano / rolls) * 100 - 3)).toBeLessThan(0.15);
    expect(flagCounts.other).toBe(0);
  });

  it('rolls chestnut, bay, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    nearTarget(chestnutNames, 26.4, 0.35);
    nearTarget([...bayNames, ...sealBrownNames], 21.5, 0.35);
    nearTarget(sealBrownNames, 21.5 * (1 - bayKept), 0.35);
    nearTarget([...blackNames, 'Smoky Black'], 14.9, 0.3);
    nearTarget(palominoNames, 8.9, 0.3);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 7.3, 0.3);
    nearTarget(['Seal Buckskin'], 7.3 * (1 - bayKept), 0.3);
    nearTarget(['Smoky Black'], 3.8, 0.25);
    // the documented cream cost keeps each family within 1.5 points of the bead target
    nearTarget(chestnutNames, 26, 1.5);
    nearTarget([...bayNames, ...sealBrownNames], 22, 1.5);
    nearTarget(sealBrownNames, 22 * (1 - bayKept), 1.5);
    nearTarget([...blackNames, 'Smoky Black'], 15, 1.5);
    nearTarget(palominoNames, 10, 1.5);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 6, 1.5);
    nearTarget(['Seal Buckskin'], 6 * (1 - bayKept), 1.5);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    // bead shares 10.78 / 1.98 / 2.64 / 1.98 / 3.52 / 1.1 of a 22 family, scaled to the 21.5 rolled
    nearTarget(['Standard Bay'], 10.5 * bayKept, 0.4);
    nearTarget(['Golden Bay'], 1.93 * bayKept, 0.25);
    nearTarget(['Blood Bay'], 2.58 * bayKept, 0.25);
    nearTarget(['Copper Bay'], 1.93 * bayKept, 0.25);
    nearTarget(['Mahogany Bay'], 3.44 * bayKept, 0.3);
    nearTarget(['Honey Bay'], 1.08 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together)', () => {
    nearTarget(['Standard Chestnut'], 7.65, 0.35);
    nearTarget(['Red Chestnut'], 8.45, 0.35);
    nearTarget(['Light Chestnut'], 2.9, 0.25);
    nearTarget(['Golden Chestnut'], 1.85, 0.2);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 5.55, 0.4);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 9.6, fading about 1.6', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 9.6)).toBeLessThan(0.3);
    expect(Math.abs(share(['Fading Black']) * 100 - 1.55)).toBeLessThan(0.2);
    // the bead's Nonfading 11.55 / Fading 3.45 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(11.55);
    expect(share(['Fading Black']) * 100).toBeLessThan(3.45);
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

  it('rolls only the named plain coats, never white, brindle or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      'Wild Perlino',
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
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Ch_Champagne.sort()).toEqual(['Ch/n', 'n/n']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
    expect(profile.ratingProfiles.gaitedGaitRegistry).toEqual(['Flat Walk', 'Running Walk']);
  });
});
