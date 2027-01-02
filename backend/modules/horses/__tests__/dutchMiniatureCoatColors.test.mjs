/**
 * Dutch Miniature coat colors (Equoria-kbasf). The bead's targets (game estimates: the research
 * gives no counts; never shown to players), as shares of the whole generated breed, in nine
 * exclusive categories that sum to 100:
 *   Black 27%      Nonfading 20.79, Fading 6.21
 *   Bay 24%        Standard 11.76, Golden 2.16, Blood 2.88, Copper 2.16, Mahogany 3.84, Honey 1.2, Wild 0
 *   Chestnut 23%   Standard 6.67, Red 7.36, Light 2.53, Golden 1.61, Dark 3.45, Liver 1.38
 *   Tobiano 10%    any tobiano horse, over any other coat
 *   Gray 5%        every gray coat that is not tobiano
 *   Palomino 4%    Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 *   Roan 2%, Leopard Complex 2%
 * The categories are classified in the order tobiano, gray, leopard, roan, then the plain base coat;
 * the seed file solves its loci in the same order. A roan horse can carry cream, which keeps it in
 * the roan category.
 *
 * KNOWN COST: cream (carriers 0.13, of them 0.0045 with two copies) is independent of base colour, so palomino : buckskin is fixed near
 * chestnut : bay and one rate serves both: the least-squares fit gives bay 23.8 (target 24),
 * chestnut 23.1 (23), palomino 3.3 (4), buckskin 3.4 (3). One Cream also turns black into Smoky Black
 * (about 3.4), counted in the black family here, so plain black is about 23.6 of the family's 27 and
 * the bead's Nonfading 20.79 / Fading 6.21 split cannot both be met: the shade weights 0.81 / 0.19
 * minimise the squared error and give Nonfading about 19.1 and Fading about 4.5. Dark and Liver Chestnut share one
 * shade weight and split it evenly, so the two are tested together.
 * Wild Bay has no shade weight (no sourced low black-point evidence).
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
 * Two Creams and two leopard copies are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-
 * colors; it authorizes changing this test). Old contract: a new horse has at most one Cream, two are for foals. New
 * contract: a new horse can have two, taken from the share of one copy, so the total of Cream carriers stays. Old
 * contract: a new horse has at most one leopard copy, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of leopard horses stays; only two copies make a Snowcap or a Fewspot
 * Leopard. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesByLpCopies } from './leopardSpellings.mjs';
import { namesWithLeopards } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Dutch Miniature.txt');
// Raised from 100,000 (Equoria-j6cg4): the 0.3 family tolerances were only 2.1 sampling deviations.
const rolls = 500000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 18.29% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8171;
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
const twoCreamNames = ['Cremello', 'Perlino', 'Perlino Roan', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Dutch Miniature coat colors (Equoria-kbasf)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive categories
  const flagCounts = { tobiano: 0, frame: 0, sabino: 0, splash: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Dutch Miniature.txt'));
    const rng = seededRng(20261213);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, rng);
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
        bump(categories, 'tobiano');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isAppaloosa) {
        bump(categories, 'leopard');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (tobiano, gray, leopard, roan)', () => {
    // 100,000 seeded rolls: one standard deviation of a 10% share is about 0.09 points; the sample is
    // fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs(category('tobiano') - 10)).toBeLessThan(0.3);
    expect(Math.abs(category('gray') - 5)).toBeLessThan(0.2);
    expect(Math.abs(category('leopard') - 2)).toBeLessThan(0.15);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(0.15);
  });

  it('builds pinto from tobiano alone: 10 of all horses, no frame, sabino or splash', () => {
    expect(Math.abs((flagCounts.tobiano / rolls) * 100 - 10)).toBeLessThan(0.3);
    expect(flagCounts.frame).toBe(0);
    expect(flagCounts.sabino).toBe(0);
    expect(flagCounts.splash).toBe(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    nearTarget([...bayNames, ...sealBrownNames], 23.78, 0.3);
    nearTarget(sealBrownNames, 23.78 * (1 - bayKept), 0.3);
    nearTarget(chestnutNames, 23.06, 0.3);
    nearTarget([...blackNames, 'Smoky Black', 'Smoky Cream'], 27.15, 0.3);
    nearTarget(palominoNames, 3.33, 0.2);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 3.42, 0.2);
    nearTarget(['Seal Buckskin'], 3.42 * (1 - bayKept), 0.2);
    nearTarget(['Smoky Black'], 3.39, 0.2);
    // the documented cream cost keeps each family within 0.7 points of the bead target
    nearTarget([...bayNames, ...sealBrownNames], 24, 0.7);
    nearTarget(sealBrownNames, 24 * (1 - bayKept), 0.7);
    nearTarget(chestnutNames, 23, 0.7);
    nearTarget([...blackNames, 'Smoky Black', 'Smoky Cream'], 27, 0.5);
    nearTarget([...palominoNames, 'Cremello'], 4, 0.7);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 3, 0.7);
    nearTarget(['Seal Buckskin'], 3 * (1 - bayKept), 0.7);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 11.76 * bayKept, 0.5);
    nearTarget(['Golden Bay'], 2.16 * bayKept, 0.25);
    nearTarget(['Blood Bay'], 2.88 * bayKept, 0.3);
    nearTarget(['Copper Bay'], 2.16 * bayKept, 0.25);
    nearTarget(['Mahogany Bay'], 3.84 * bayKept, 0.35);
    nearTarget(['Honey Bay'], 1.2 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 4.83)', () => {
    nearTarget(['Standard Chestnut'], 6.67, 0.35);
    nearTarget(['Red Chestnut'], 7.36, 0.35);
    nearTarget(['Light Chestnut'], 2.53, 0.25);
    nearTarget(['Golden Chestnut'], 1.61, 0.25);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 4.83, 0.4);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 19.1, fading about 4.5', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 19.1)).toBeLessThan(0.4);
    expect(Math.abs(share(['Fading Black']) * 100 - 4.54)).toBeLessThan(0.3);
    // the bead's Nonfading 20.79 / Fading 6.21 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(20.79);
    expect(share(['Fading Black']) * 100).toBeLessThan(6.21);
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
    expect([...unexpected]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: one pattern gene each for tobiano, roan and leopard, no dun, silver or splash', () => {
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/TO', 'TO/to', 'to/to']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.87, 'n/Cr': 0.1255, 'Cr/Cr': 0.0045 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.9765, 'LP/lp': 0.0225, 'LP/LP': 0.001 });
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no pattern, gray or roan covers, a group of their own
    nearTarget(twoCreamNames, 0.364, 0.036);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
