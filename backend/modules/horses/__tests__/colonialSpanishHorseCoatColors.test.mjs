/**
 * Colonial Spanish horse coat colors (Equoria-zkg3e). The bead's targets (game estimates: the
 * Livestock Conservancy research names the colours but gives no counts and says the mix varies by
 * strain; never shown to players), as shares of the whole generated breed, in twelve exclusive
 * categories that sum to 100:
 *   Bay 18%        Standard 8.82, Golden 1.62, Blood 2.16, Copper 1.62, Mahogany 2.88, Honey 0.9, Wild 0
 *   Black 11%      Nonfading 8.47, Fading 2.53
 *   Chestnut 12%   Standard 3.48, Red 3.84, Light 1.32, Golden 0.84, Dark 1.8, Liver 0.72
 *   Gray 10%       every gray coat that is not pinto
 *   Roan 10%       every roan coat that is not pinto or gray
 *   Dun 11%        true dun (D/nd2) coats that are not pinto, gray, leopard or roan
 *   Buckskin 5%    Classic 2.25, Golden 1.4, Buttermilk 0.85, Copper 0.5
 *   Palomino 4%    Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Tobiano 7%, Frame Overo 3%, Sabino 5%   pinto, over any other coat
 *   Leopard Complex 4%   leopard complex (LP) coats that are not pinto or gray
 * The categories are classified in the order tobiano, frame overo, sabino, gray, leopard, roan, dun,
 * then the plain base coat; the seed file solves its loci in the same order. Dun counts every dun
 * name (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla); a roan or dun horse can carry
 * cream, which keeps it in its own category.
 *
 * KNOWN COST: cream (carriers 0.228, of them 0.0147 with two copies) is independent of base colour, so palomino : buckskin is fixed near
 * chestnut : bay and one rate serves both; the least-squares fit is bay 17.7 (target 18), buckskin
 * 4.9 (5), chestnut 12.5 (12), palomino 3.4 (4). One Cream also turns black into Smoky Black (about 2.3),
 * counted in the black family here, so plain black is about 8.5 of the family's 11 and the bead's
 * Nonfading 8.47 / Fading 2.53 split cannot both be met: the shade weights 0.8501 / 0.1499 minimise
 * the squared error and give Nonfading about 7.2 and Fading about 1.3. Dark and Liver Chestnut share one shade
 * weight and split it evenly, so the two are tested together. Wild Bay has
 * no shade weight (no sourced low black-point evidence).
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
 * Sample size (Equoria-2shnm): a new leopard horse now takes one roll more, for its pattern (owner ruling Q-DESK-1252),
 * so the seed gives another sample. At 100,000 rolls the 0.25 points allowed for the 17.74% of bays was only 2 sampling
 * deviations; 400,000 rolls make it 4. No target and no tolerance changed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Colonial Spanish horse.txt');
const rolls = 400000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 14.65% of the researched bay share now rolls as
// seal brown (the brown end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8535;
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
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];

describe('Colonial Spanish horse coat colors (Equoria-zkg3e)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive categories
  const flagCounts = { splash: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Colonial Spanish horse.txt'));
    const rng = seededRng(20261214);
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
      if (phenotype.hasSplash) {
        flagCounts.splash++;
      }
      const name = phenotype.colorName;
      if (phenotype.hasTobiano) {
        bump(categories, 'tobiano');
      } else if (phenotype.hasFrameOvero) {
        bump(categories, 'frame');
      } else if (phenotype.hasSabino || phenotype.hasSplash) {
        bump(categories, 'sabino');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isAppaloosa) {
        bump(categories, 'leopard');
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

  it('rolls every overlay category near its bead target (tobiano, frame overo, sabino, gray, leopard, roan, dun)', () => {
    // 400,000 seeded rolls: one standard deviation of an 11% share is about 0.05 points; the sample is
    // fixed by the seed, so a tolerance is a statement about the fit, not about luck.
    expect(Math.abs(category('tobiano') - 7)).toBeLessThan(0.2);
    expect(Math.abs(category('frame') - 3)).toBeLessThan(0.15);
    expect(Math.abs(category('sabino') - 5)).toBeLessThan(0.2);
    expect(Math.abs(category('gray') - 10)).toBeLessThan(0.2);
    expect(Math.abs(category('leopard') - 4)).toBeLessThan(0.15);
    expect(Math.abs(category('roan') - 10)).toBeLessThan(0.2);
    expect(Math.abs(category('dun') - 11)).toBeLessThan(0.2);
    expect(flagCounts.splash).toBe(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    nearTarget([...bayNames, ...sealBrownNames], 17.74, 0.25);
    nearTarget(sealBrownNames, 17.74 * (1 - bayKept), 0.25);
    nearTarget(chestnutNames, 12.45, 0.25);
    nearTarget([...blackNames, 'Smoky Black', 'Smoky Cream'], 10.98, 0.25);
    nearTarget(palominoNames, 3.41, 0.2);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 4.87, 0.2);
    nearTarget(['Seal Buckskin'], 4.87 * (1 - bayKept), 0.2);
    nearTarget(['Smoky Black'], 2.35, 0.2);
    // the documented cream cost keeps each family within 0.6 points of the bead target
    nearTarget([...bayNames, ...sealBrownNames], 18, 0.6);
    nearTarget(sealBrownNames, 18 * (1 - bayKept), 0.6);
    nearTarget(chestnutNames, 12, 0.6);
    nearTarget([...blackNames, 'Smoky Black', 'Smoky Cream'], 11, 0.3);
    nearTarget([...palominoNames, 'Cremello'], 4, 0.6);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 5, 0.6);
    nearTarget(['Seal Buckskin'], 5 * (1 - bayKept), 0.6);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 8.82 * bayKept, 0.3);
    nearTarget(['Golden Bay'], 1.62 * bayKept, 0.15);
    nearTarget(['Blood Bay'], 2.16 * bayKept, 0.2);
    nearTarget(['Copper Bay'], 1.62 * bayKept, 0.15);
    nearTarget(['Mahogany Bay'], 2.88 * bayKept, 0.25);
    nearTarget(['Honey Bay'], 0.9 * bayKept, 0.12);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each chestnut shade at its share of the whole breed (Dark and Liver together 2.52)', () => {
    nearTarget(['Standard Chestnut'], 3.48, 0.3);
    nearTarget(['Red Chestnut'], 3.84, 0.3);
    nearTarget(['Light Chestnut'], 1.32, 0.2);
    nearTarget(['Golden Chestnut'], 0.84, 0.15);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 2.52, 0.25);
  });

  it('rolls the black shades at the least-squares fit: nonfading about 7.2, fading about 1.3', () => {
    expect(Math.abs(share(['Nonfading Black']) * 100 - 7.23)).toBeLessThan(0.25);
    expect(Math.abs(share(['Fading Black']) * 100 - 1.27)).toBeLessThan(0.2);
    // the bead's Nonfading 8.47 / Fading 2.53 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(8.47);
    expect(share(['Fading Black']) * 100).toBeLessThan(2.53);
  });

  it('splits palomino and buckskin into their shades by the bead shares within each family', () => {
    const palomino = share(palominoNames);
    const buckskin = share(buckskinNames);
    const within = (names, family, target) =>
      expect([names, Math.abs(share(names) / family - target) < 0.02]).toEqual([names, true]);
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

  it('keeps the seed file honest: frame overo O/O is the only listed lethal, breeding may still give other pairs', () => {
    expect(profile.disallowedCombinations).toEqual({ O_FrameOvero: ['O/O'] });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero.sort()).toEqual(['O/n', 'n/n']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex.sort()).toEqual(['LP/LP', 'LP/lp', 'lp/lp']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.772, 'n/Cr': 0.2133, 'Cr/Cr': 0.0147 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.9467, 'LP/lp': 0.0523, 'LP/LP': 0.001 });
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // the horses with two Creams that no pattern, gray, roan or dun covers, a group of their own
    nearTarget(twoCreamNames, 0.735, 0.057);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
