/**
 * American Miniature Horse coat colors (Equoria-bgzgl). The bead's targets (game estimates: the
 * research gives no counts and the AMHA accepts every colour and pattern; never shown to players),
 * as shares of the whole generated breed, in twelve exclusive categories that sum to 100:
 *   Bay 18%        Standard 8.82, Golden 1.62, Blood 2.16, Copper 1.62, Mahogany 2.88, Honey 0.9, Wild 0
 *   Chestnut 17%   Standard 4.93, Red 5.44, Light 1.87, Golden 1.19, Dark 2.55, Liver 1.02
 *   Black 12%      Nonfading 9.24, Fading 2.76
 *   Gray 6%        every gray coat that is not pinto
 *   Pinto 22%      any tobiano, frame overo or sabino flag, over any other coat
 *   Leopard 9%     leopard complex (LP) coats that are neither pinto nor gray
 *   Palomino 5%    Classic 1.75, Golden 1.25, Light 0.75, Dark 0.6, Chocolate 0.4, Isabella 0.25
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Roan 2%, Dun 2%, Silver 2%, Champagne 1%
 * The categories are classified in the order pinto, gray, leopard, champagne, roan, dun, silver, then
 * the plain base coat; the seed file solves its loci in the same order. Dun counts every dun name
 * (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla) and silver every silver name; a
 * champagne, roan or dun horse can carry cream, which keeps it in its own category.
 *
 * KNOWN COST: cream (n/Cr 0.2045) is independent of base colour, so palomino : buckskin is fixed
 * near chestnut : bay and one rate serves both: the least-squares optimum is bay 17.4 (target 18),
 * buckskin 4.5 (4), chestnut 17.5 (17), palomino 4.5 (5). Cream also turns black into Smoky Black
 * (about 2.4), counted in the black family here, so plain black is about 9.7 of the family's 12.1 and
 * the bead's Nonfading 9.24 / Fading 2.76 split cannot both be met: the shade weights 0.84 / 0.16
 * minimise the squared error and give Nonfading about 8.2 and Fading about 1.5. Dark Chestnut never
 * rolls on its own (the engine names it Liver Chestnut), so Dark and Liver are tested together.
 * Wild Bay has no shade weight (no sourced low black-point evidence).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Miniature Horse.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 15.13% of the researched bay share now rolls as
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
const bayKept = 0.8487;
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

describe('American Miniature Horse coat colors (Equoria-bgzgl)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive categories
  const flagCounts = { tobiano: 0, frame: 0, sabino: 0, splash: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Miniature Horse.txt'));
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
      if (phenotype.isWhite || phenotype.isBrindle) {
        unexpected.add(phenotype.colorName);
      }
      for (const [key, flag] of [
        ['tobiano', 'hasTobiano'],
        ['frame', 'hasFrameOvero'],
        ['sabino', 'hasSabino'],
        ['splash', 'hasSplash'],
      ]) {
        if (phenotype[flag]) {
          flagCounts[key]++;
        }
      }
      const name = phenotype.colorName;
      if (phenotype.hasTobiano || phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash) {
        bump(categories, 'pinto');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isAppaloosa) {
        bump(categories, 'leopard');
      } else if (name.includes('Champagne')) {
        bump(categories, 'champagne');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else if (name.includes('Dun') || name.includes('Grulla')) {
        bump(categories, 'dun');
      } else if (name.includes('Silver')) {
        bump(categories, 'silver');
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (pinto, gray, leopard, roan, dun, silver, champagne)', () => {
    // 100,000 seeded rolls: one standard deviation of a 22% share is about 0.13 points; the sample is
    // fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs(category('pinto') - 22)).toBeLessThan(0.4);
    expect(Math.abs(category('gray') - 6)).toBeLessThan(0.3);
    expect(Math.abs(category('leopard') - 9)).toBeLessThan(0.3);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(0.2);
    expect(Math.abs(category('dun') - 2)).toBeLessThan(0.2);
    expect(Math.abs(category('silver') - 2)).toBeLessThan(0.2);
    expect(Math.abs(category('champagne') - 1)).toBeLessThan(0.15);
  });

  it('builds pinto from three patterns: tobiano 12, frame overo 5, sabino 6.7 of all horses, no splash', () => {
    const pct = count => (count / rolls) * 100;
    expect(Math.abs(pct(flagCounts.tobiano) - 12)).toBeLessThan(0.4);
    expect(Math.abs(pct(flagCounts.frame) - 5)).toBeLessThan(0.3);
    expect(Math.abs(pct(flagCounts.sabino) - 6.7)).toBeLessThan(0.3);
    expect(flagCounts.splash).toBe(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    const pinned = (names, target, tolerance) =>
      expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);
    pinned([...bayNames, ...sealBrownNames], 17.43, 0.3);
    pinned(sealBrownNames, 17.43 * (1 - bayKept), 0.3);
    pinned(chestnutNames, 17.45, 0.3);
    pinned([...blackNames, 'Smoky Black'], 12.08, 0.3);
    pinned(palominoNames, 4.51, 0.25);
    pinned([...buckskinNames, 'Seal Buckskin'], 4.51, 0.25);
    pinned(['Seal Buckskin'], 4.51 * (1 - bayKept), 0.25);
    pinned(['Smoky Black'], 2.42, 0.2);
    // the documented cream cost keeps each family within 0.7 points of the bead target
    nearTarget([...bayNames, ...sealBrownNames], 18, 0.7);
    nearTarget(sealBrownNames, 18 * (1 - bayKept), 0.7);
    nearTarget(chestnutNames, 17, 0.7);
    nearTarget([...blackNames, 'Smoky Black'], 12, 0.4);
    nearTarget(palominoNames, 5, 0.7);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 4, 0.7);
    nearTarget(['Seal Buckskin'], 4 * (1 - bayKept), 0.7);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 8.82 * bayKept, 0.45);
    nearTarget(['Golden Bay'], 1.62 * bayKept, 0.2);
    nearTarget(['Blood Bay'], 2.16 * bayKept, 0.25);
    nearTarget(['Copper Bay'], 1.62 * bayKept, 0.2);
    nearTarget(['Mahogany Bay'], 2.88 * bayKept, 0.3);
    nearTarget(['Honey Bay'], 0.9 * bayKept, 0.15);
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(counts.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 3.57)', () => {
    nearTarget(['Standard Chestnut'], 4.93, 0.3);
    nearTarget(['Red Chestnut'], 5.44, 0.3);
    nearTarget(['Light Chestnut'], 1.87, 0.25);
    nearTarget(['Golden Chestnut'], 1.19, 0.2);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 3.57, 0.35);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 8.2, fading about 1.5', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 8.18)).toBeLessThan(0.3);
    expect(Math.abs(share(['Fading Black']) * 100 - 1.48)).toBeLessThan(0.25);
    // the bead's Nonfading 9.24 / Fading 2.76 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(9.24);
    expect(share(['Fading Black']) * 100).toBeLessThan(2.76);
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

  it('rolls only the named plain coats, never white or brindle, and no genotype outside the starting list', () => {
    const known = new Set([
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

  it('keeps the seed file honest: frame overo O/O is the only listed lethal, breeding may still give other pairs', () => {
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'] });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero.sort()).toEqual(['O/n', 'n/n']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['n/Cr', 'n/n']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
