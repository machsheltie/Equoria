/**
 * American Shetland Pony coat colors (Equoria-fpsmw). The bead's targets (game estimates: the US
 * registry accepts every colour and pattern except Appaloosa and gives no counts; never shown to
 * players), as shares of the whole generated breed, in ten exclusive categories that sum to 100:
 *   Bay 24%        Standard 11.76, Golden 2.16, Blood 2.88, Copper 2.16, Mahogany 3.84, Honey 1.2, Wild 0
 *   Chestnut 22%   Standard 6.38, Red 7.04, Light 2.42, Golden 1.54, Dark 3.3, Liver 1.32
 *   Black 17%      Nonfading 13.09, Fading 3.91
 *   Gray 6%        every gray coat that is not pinto
 *   Pinto 18%      any tobiano flag, over any other coat
 *   Palomino 4%    Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 4%    Classic 1.8, Golden 1.12, Buttermilk 0.68, Copper 0.4
 *   Roan 2%, Dun 2%, Silver 1%
 * The categories are classified in the order pinto, gray, roan, dun, silver, then the plain base
 * coat; the seed file solves its loci in the same order. Dun counts every dun name (Bay Dun, Red Dun,
 * Grulla, Dunskin, Dunalino, Smoky Grulla) and silver every silver name; a roan, dun or silver horse
 * can carry cream, which keeps it in its own category.
 *
 * KNOWN COST: cream (n/Cr 0.148) is independent of base colour, so palomino : buckskin is fixed near
 * chestnut : bay and one rate serves both (least-squares optimum: palomino about 3.9, buckskin about
 * 4.1, chestnut about 22.1, bay about 23.9). Cream also turns black into Smoky Black (about 2.5),
 * counted in the black family here, so plain black is about 14.5 of the family's 17 and the bead's
 * Nonfading 13.09 / Fading 3.91 split cannot both be met: the shade weights 0.82 / 0.18 minimise the
 * squared error and give Nonfading about 11.8 and Fading about 2.6. Dark and Liver Chestnut share one shade weight
 * and split it evenly, so the two are tested together. Wild Bay has no
 * shade weight (no sourced low black-point evidence).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'American Shetland Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 11.72% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8828;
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
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Silver Perlino',
  'Silver Smoky Cream',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('American Shetland Pony coat colors (Equoria-fpsmw)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive categories
  const flagCounts = { tobiano: 0, other: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'American Shetland Pony.txt'));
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

  it('rolls every overlay category near its bead target (pinto, gray, roan, dun, silver)', () => {
    // 100,000 seeded rolls: one standard deviation of an 18% share is about 0.12 points; the sample is
    // fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs(category('pinto') - 18)).toBeLessThan(0.3);
    expect(Math.abs(category('gray') - 6)).toBeLessThan(0.25);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(0.15);
    expect(Math.abs(category('dun') - 2)).toBeLessThan(0.15);
    expect(Math.abs(category('silver') - 1)).toBeLessThan(0.12);
  });

  it('builds pinto from tobiano only, 18 of all horses, with no frame overo, sabino or splash', () => {
    expect(Math.abs((flagCounts.tobiano / rolls) * 100 - 18)).toBeLessThan(0.3);
    expect(flagCounts.other).toBe(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    nearTarget([...bayNames, ...sealBrownNames], 23.86, 0.3);
    nearTarget(sealBrownNames, 23.86 * (1 - bayKept), 0.3);
    nearTarget(chestnutNames, 22.15, 0.3);
    nearTarget([...blackNames, 'Smoky Black'], 16.9, 0.3);
    nearTarget(palominoNames, 3.69, 0.2);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 3.96, 0.2);
    nearTarget(['Seal Buckskin'], 3.96 * (1 - bayKept), 0.2);
    nearTarget(['Smoky Black'], 2.42, 0.2);
    // the documented cream cost keeps each family within 0.4 points of the bead target
    nearTarget([...bayNames, ...sealBrownNames], 24, 0.4);
    nearTarget(sealBrownNames, 24 * (1 - bayKept), 0.4);
    nearTarget(chestnutNames, 22, 0.4);
    nearTarget(palominoNames, 4, 0.4);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 4, 0.4);
    nearTarget(['Seal Buckskin'], 4 * (1 - bayKept), 0.4);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 11.76 * bayKept, 0.4);
    nearTarget(['Golden Bay'], 2.16 * bayKept, 0.25);
    nearTarget(['Blood Bay'], 2.88 * bayKept, 0.25);
    nearTarget(['Copper Bay'], 2.16 * bayKept, 0.25);
    nearTarget(['Mahogany Bay'], 3.84 * bayKept, 0.3);
    nearTarget(['Honey Bay'], 1.2 * bayKept, 0.2);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 4.62)', () => {
    nearTarget(['Standard Chestnut'], 6.38, 0.3);
    nearTarget(['Red Chestnut'], 7.04, 0.3);
    nearTarget(['Light Chestnut'], 2.42, 0.25);
    nearTarget(['Golden Chestnut'], 1.54, 0.2);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 4.62, 0.4);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 11.8, fading about 2.6', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 11.77)).toBeLessThan(0.3);
    expect(Math.abs(share(['Fading Black']) * 100 - 2.65)).toBeLessThan(0.25);
    // the bead's Nonfading 13.09 / Fading 3.91 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(13.09);
    expect(share(['Fading Black']) * 100).toBeLessThan(3.91);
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

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Z_Silver.sort()).toEqual(['Z/n', 'n/n']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.852, 'n/Cr': 0.1421, 'Cr/Cr': 0.0059 });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // 0.5211 percent without gray, roan, dun and silver, of the 0.82 that show no tobiano
    nearTarget(twoCreamNames, 0.427, 0.07);
  });
});
