/**
 * New Forest pony coat colors (Equoria-1oclg). The bead's targets (game estimates: the studbook
 * standard allows every colour but piebald, skewbald, spotted and blue-eyed cream, and Pony
 * Magazine names bay, chestnut and gray as usual; bay/brown bias is illustrative, never shown to
 * players), as shares of the whole generated breed, in exclusive categories that sum to 100:
 *   Bay 47%        Standard 23.03, Golden 4.23, Blood 5.64, Copper 4.23, Mahogany 7.52, Honey 2.35, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Gray 16%       every gray coat (age progressions are the engine's own)
 *   Black 7%       Nonfading 5.39, Fading 1.61
 *   Roan 4%
 *   Buckskin 2%    Classic 0.9, Golden 0.56, Buttermilk 0.34, Copper 0.2
 * The categories are classified in the order gray, roan, then the plain base coat; the seed file
 * solves its loci in the same order (gray G/g + G/G 0.16, roan Rn/rn 4 / 84 of the rest, then the
 * base mix over the other 80). A roan horse can carry cream, which keeps it in the roan category.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): every bay breed carries seal brown. 20% of the
 * breed's A copies became At, so 9.48% of the bay share now rolls as seal brown (the brown end of
 * the bay range) and the bay coats keep the rest (bayKept). Bay shares below count seal brown
 * inside bay, as the owner's ruling does.
 *
 * KNOWN COST: cream (n/Cr 0.034) is independent of base colour, so palomino : buckskin is fixed
 * near chestnut : bay. The bead names buckskin 2 and no palomino; E, A and n/Cr are the
 * least-squares fit of bay, chestnut, black and buckskin with a light penalty on palomino, so
 * buckskin lands near 1.65 instead of 2 and bay near 46.8 instead of 47, at the price of about
 * 0.85 palomino the bead does not list. Cream also turns black into Smoky
 * Black (about 0.27), counted in the black family, so the Nonfading shade matches (5.39) and the
 * Fading shade lands near 1.33 against 1.61. Dark and Liver Chestnut share one shade weight and split it evenly,
 * so the two are tested together. Wild Bay has no shade weight.
 *
 * Every shade tolerance is smaller than the shift a 0.05 change of that shade's own weight would
 * cause, so a wrong weight cannot hide inside the tolerance (checked in the shade test below).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG of its own, so every run checks the same reproducible sample.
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
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1311; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'New Forest pony.txt');
// Equoria-j6cg4: 700000 rolls, not 100000, so that every tolerance below is at least 4 sampling deviations wide.
const rolls = 700000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// (At/At 0.0231 + At/a 0.06) / (1 - a/a 0.1235): the share of the bay coats that are seal brown
const bayKept = 1 - (0.0231 + 0.06) / (1 - 0.1235);
// cream (n/Cr 0.033, Cr/Cr 0.001) turns 3.4% of every base into buckskin, palomino or Smoky Black; with the base
// mix that leaves the bay family at about 46.8 of the bead's 47
const bayFit = 46.8 / 47;
// Equoria-j6cg4: Wild Bay takes the A+ weights (0.0037 + 0.0024) out of the pairs that show bay.
const notWild = 1 - (0.0037 + 0.0024) / (0.3689 + 0.24 + 0.1845);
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

describe('New Forest pony coat colors (Equoria-1oclg)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // gray and roan
  const flags = new Set();
  const wrongCreamNames = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'New Forest pony.txt'));
    const rng = seededRng(20261214);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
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
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      const name = phenotype.colorName;
      noteWrongCreamName(wrongCreamNames, genotype, name);
      if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
      } else {
        bump(counts, name);
      }
    }
  }, 300000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) - target) < tolerance]).toEqual([names, true]);

  it('rolls gray 16 and roan 4 of all horses', () => {
    // the sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck
    expect(Math.abs(category('gray') - 16)).toBeLessThan(0.2);
    expect(Math.abs(category('roan') - 4)).toBeLessThan(0.1);
  });

  it('rolls bay (seal brown inside it), chestnut and black (with Smoky Black) within the cream cost of the targets', () => {
    nearTarget([...bayNames, ...sealBrownNames], 47, 0.5);
    nearTarget(sealBrownNames, 47 * bayFit * (1 - bayKept), 0.3);
    nearTarget(chestnutNames, 24, 0.5);
    nearTarget([...blackNames, 'Smoky Black'], 7, 0.3);
  });

  it('rolls buckskin and palomino at the documented cream cost', () => {
    // From the genes: 80 percent plain x 0.033 one Cream x the base color; chestnut 0.3085, black 0.6915 x 0.1235.
    nearTarget([...buckskinNames, 'Seal Buckskin'], 2, 0.5);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 1.6, 0.15);
    nearTarget(['Seal Buckskin'], 1.6 * (1 - bayKept), 0.1);
    // the bead lists no palomino; cream lands on chestnut, so about 0.8144 appears
    nearTarget(palominoNames, 0.8144, 0.15);
    nearTarget(['Smoky Black'], 0.2255, 0.1);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    nearTarget(['Standard Bay'], 23.03 * bayKept * bayFit * notWild, 0.3);
    nearTarget(['Golden Bay'], 4.23 * bayKept * bayFit * notWild, 0.15);
    nearTarget(['Blood Bay'], 5.64 * bayKept * bayFit * notWild, 0.15);
    nearTarget(['Copper Bay'], 4.23 * bayKept * bayFit * notWild, 0.15);
    nearTarget(['Mahogany Bay'], 7.52 * bayKept * bayFit * notWild, 0.2);
    nearTarget(['Honey Bay'], 2.35 * bayKept * bayFit * notWild, 0.1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls each buckskin shade near 1.6 over the family weights', () => {
    const plain = 1.6 * bayKept;
    nearTarget(['Classic Buckskin'], plain * 0.45, 0.04);
    nearTarget(['Golden Buckskin'], plain * 0.28, 0.04);
    nearTarget(['Buttermilk Buckskin'], plain * 0.17, 0.04);
    nearTarget(['Copper Buckskin'], plain * 0.1, 0.04);
  });

  it('rolls each chestnut shade near its share of the whole breed (Dark and Liver together 5.04)', () => {
    nearTarget(['Standard Chestnut'], 6.96, 0.2);
    nearTarget(['Red Chestnut'], 7.68, 0.2);
    nearTarget(['Light Chestnut'], 2.64, 0.15);
    nearTarget(['Golden Chestnut'], 1.68, 0.1);
    nearTarget(['Dark Chestnut', 'Liver Chestnut'], 5.04, 0.2);
  });

  it('rolls each palomino shade at the Connemara weights over the 0.8144 family', () => {
    nearTarget(['Classic Palomino'], 0.8144 * 0.35, 0.035);
    nearTarget(['Golden Palomino'], 0.8144 * 0.25, 0.035);
    nearTarget(['Light Palomino'], 0.8144 * 0.15, 0.035);
    nearTarget(['Dark Palomino'], 0.8144 * 0.12, 0.035);
    nearTarget(['Chocolate Palomino'], 0.8144 * 0.08, 0.035);
    nearTarget(['Isabella Palomino'], 0.8144 * 0.05, 0.035);
  });

  it('rolls the black shades: Nonfading matches the bead, Fading takes the Smoky Black cost', () => {
    nearTarget(['Nonfading Black'], 5.39, 0.25);
    nearTarget(['Fading Black'], 1.35, 0.15);
    expect(share(['Fading Black'])).toBeLessThan(1.61);
  });

  it('keeps every shade tolerance below the shift a 0.05 weight change would cause', () => {
    // family percent x 0.05: the smallest shift of any one shade's own weight (0.05) in that family
    const shift = names => share(names) * 0.05;
    expect(0.25).toBeLessThan(shift([...blackNames]) * 1); // black: about 0.33
    expect(0.04).toBeLessThan(shift(buckskinNames));
    // 0.04 before two Creams took a part of the palominos; the six checks above are tighter by as much.
    expect(0.035).toBeLessThan(shift(palominoNames));
    expect(0.1).toBeLessThan(shift(bayNames));
    expect(0.2).toBeLessThan(shift(chestnutNames));
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Perlino',
      'Perlino Roan',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Perlino',
    ]);
  });

  it('rolls only the named plain coats, never white, brindle, pinto or leopard, and no genotype outside the starting list', () => {
    const known = new Set([
      'Wild Buckskin',
      // Two Creams: too rare to ask the stream for each name, so they may appear.
      'Cremello',
      'Perlino',
      'Seal Perlino',
      'Smoky Cream',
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
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps the seed file honest: no dun, no lethal listed, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
