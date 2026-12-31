/**
 * Quarter Pony coat colors (Equoria-3x5fh). The bead's targets (game estimates: the International
 * Quarter Pony Association accepts stock-type ponies of any colour, so registration scope is not a
 * closed founder gene pool; never shown to players), as shares of the whole generated breed, in
 * nine exclusive categories that sum to 100:
 *   Bay 28%        Standard 13.72, Golden 2.52, Blood 3.36, Copper 2.52, Mahogany 4.48, Honey 1.4, Wild 0
 *   Chestnut 26%   Standard 7.54, Red 8.32, Light 2.86, Golden 1.82, Dark 3.9 + Liver 1.56
 *   Black 10%      Nonfading 7.7, Fading 2.3
 *   Buckskin 10%   Classic 4.5, Golden 2.8, Buttermilk 1.7, Copper 1.0
 *   Palomino 8%    Classic 2.8, Golden 2.0, Light 1.2, Dark 0.96, Chocolate 0.64, Isabella 0.4
 *   Gray 6%        every gray coat that is not pinto
 *   Roan 5%        any roan coat, not pinto or gray
 *   Dun 4%         every dun name (Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla)
 *   Pinto 3%       any tobiano flag, over any other coat
 * The categories are classified in the order pinto, gray, roan, dun, then the plain base coat; the
 * seed file solves its loci in the same order (tobiano 0.03, gray 0.06 / 0.97, roan 0.05 / 0.97 /
 * (1 - gray), dun 0.04 / 0.97 / ((1 - gray)(1 - roan))). Seal brown (Q-DESK-672) is counted inside
 * bay (and Seal Buckskin inside buckskin); bayKept is the share of the bay family that keeps a
 * bay name.
 *
 * KNOWN COST: cream (n/Cr 0.25) is independent of base colour, so palomino : buckskin is fixed near
 * chestnut : bay and one rate serves both (least-squares optimum: palomino 8.6 against 8, buckskin 9.3
 * against 10, chestnut 25.8, bay 28.4). Cream also turns black into Smoky Black (about 2.4), counted
 * in the black family here, so plain black is about 7.56 of the family's 10 and its shades are
 * tested as the bead's 0.77 / 0.23 split of that plain black.
 *
 * Tolerances are tight on purpose: the sample is fixed by the seed, so each tolerance is a statement
 * about the fit, and the last tests prove every shade tolerance is smaller than the shift a 0.05
 * change in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded
 * RNG streams (genotypes and phenotype rolls each have their own), so every run checks the same
 * reproducible sample.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Quarter Pony.txt');
const rolls = 100000;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];

// Owner ruling 2026-12-11 (Q-DESK-672, Equoria-2raf5): every bay breed carries seal brown. 20% of
// the breed's A copies became At, so 10.08% of the bay family now rolls as seal brown (the brown
// end of the bay range) and the bay coats keep the rest (bayKept).
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayKept = 0.8992;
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

// Documented fit of each family's share of the whole breed (bay and buckskin without seal brown).
const fit = {
  bayPlain: 28.4 * bayKept,
  chestnut: 25.8,
  blackPlain: 7.56,
  palomino: 7.98,
  buckskinPlain: 7.85,
};

// Hard-coded targets from bead Equoria-3x5fh ("Equoria profile targets": named shade targets are percentages
// of all generated horses). Family totals are the bead coat odds (Bay 28, Chestnut 26, Black 10, Buckskin 10, Palomino 8).
// Expected shares are built from these numbers, never read from the shadeBias table under test, so a
// wrong weight copied into the seed and migration fails here.
const beadShade = {
  'Standard Bay': 13.6131,
  'Golden Bay': 2.5004,
  'Blood Bay': 3.3338,
  'Copper Bay': 2.5004,
  'Mahogany Bay': 4.4451,
  'Honey Bay': 1.3891,
  'Standard Chestnut': 7.54,
  'Red Chestnut': 8.32,
  'Light Chestnut': 2.86,
  'Golden Chestnut': 1.82,
  'Dark Chestnut': 2.73,
  'Liver Chestnut': 2.73,
  'Nonfading Black': 7.7,
  'Fading Black': 2.3,
  'Classic Buckskin': 4.5,
  'Golden Buckskin': 2.8,
  'Buttermilk Buckskin': 1.7,
  'Copper Buckskin': 1,
  'Classic Palomino': 2.8,
  'Golden Palomino': 2,
  'Light Palomino': 1.2,
  'Dark Palomino': 0.96,
  'Chocolate Palomino': 0.64,
  'Isabella Palomino': 0.4,
};
const beadFamilyTotal = { Bay: 28, Chestnut: 26, Black: 10, Buckskin: 10, Palomino: 8 };
const beadShare = (names, family) => names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family];

// Each shade check: the names counted, the weight's family and key, the family's fitted share of the
// whole breed, and the tolerance. The shade's predicted percent is its weight / family total x family.
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', share: fit.bayPlain, tolerance: 0.3 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', share: fit.bayPlain, tolerance: 0.25 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', share: fit.bayPlain, tolerance: 0.25 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', share: fit.bayPlain, tolerance: 0.25 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', share: fit.bayPlain, tolerance: 0.3 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', share: fit.bayPlain, tolerance: 0.2 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', share: fit.chestnut, tolerance: 0.3 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', share: fit.chestnut, tolerance: 0.3 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', share: fit.chestnut, tolerance: 0.25 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', share: fit.chestnut, tolerance: 0.25 },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    family: 'Chestnut',
    key: 'dark',
    share: fit.chestnut,
    tolerance: 0.3,
  },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard', share: fit.blackPlain, tolerance: 0.07 },
  { names: ['Fading Black'], family: 'Black', key: 'faded', share: fit.blackPlain, tolerance: 0.15 },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard', share: fit.palomino, tolerance: 0.15 },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden', share: fit.palomino, tolerance: 0.15 },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light', share: fit.palomino, tolerance: 0.15 },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark', share: fit.palomino, tolerance: 0.15 },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate', share: fit.palomino, tolerance: 0.15 },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella', share: fit.palomino, tolerance: 0.15 },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard', share: fit.buckskinPlain, tolerance: 0.2 },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden', share: fit.buckskinPlain, tolerance: 0.2 },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream', share: fit.buckskinPlain, tolerance: 0.2 },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper', share: fit.buckskinPlain, tolerance: 0.2 },
];

const predicted = ({ names, family, share }) => beadShare(names, family) * share;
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

describe('Quarter Pony coat colors (Equoria-3x5fh)', () => {
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive overlay categories
  const flagCounts = { tobiano: 0, other: 0 };
  const unexpected = new Set();
  let offList = 0;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Quarter Pony.txt'));
    // Genotypes and phenotype shade rolls draw from separate seeded streams, so a change in how many
    // draws a coat's shade roll takes cannot reshuffle the genotype sample.
    const rng = seededRng(20261214);
    const shadeRng = seededRng(20261215);
    const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = namedBreedPhenotype(genotype, profile, shadeRng);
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
      } else {
        bump(counts, name);
      }
    }
  });

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const nearTarget = (names, target, tolerance) =>
    expect([names, Math.abs(share(names) * 100 - target) < tolerance]).toEqual([names, true]);

  it('rolls every overlay category near its bead target (pinto 3, gray 6, roan 5, dun 4)', () => {
    expect(Math.abs(category('pinto') - 3)).toBeLessThan(0.15);
    expect(Math.abs(category('gray') - 6)).toBeLessThan(0.2);
    expect(Math.abs(category('roan') - 5)).toBeLessThan(0.15);
    expect(Math.abs(category('dun') - 4)).toBeLessThan(0.15);
  });

  it('builds pinto from tobiano only, 3 of all horses, with no frame overo, sabino or splash', () => {
    expect(Math.abs((flagCounts.tobiano / rolls) * 100 - 3)).toBeLessThan(0.15);
    expect(flagCounts.other).toBe(0);
  });

  it('rolls bay, chestnut, black (with Smoky Black), palomino and buckskin at the documented fit', () => {
    nearTarget([...bayNames, ...sealBrownNames], 28.4, 0.2);
    nearTarget(sealBrownNames, 28.4 * (1 - bayKept), 0.2);
    nearTarget(chestnutNames, 25.8, 0.2);
    nearTarget([...blackNames, 'Smoky Black'], 9.82, 0.2);
    nearTarget(palominoNames, 7.98, 0.2);
    nearTarget([...buckskinNames, 'Seal Buckskin'], 8.73, 0.2);
    nearTarget(['Seal Buckskin'], 8.73 * (1 - bayKept), 0.15);
    nearTarget(['Smoky Black'], 2.32, 0.2);
  });

  it('keeps each family within the documented cream cost of the bead target', () => {
    nearTarget([...bayNames, ...sealBrownNames], 28, 0.6);
    nearTarget(chestnutNames, 26, 0.6);
    nearTarget(palominoNames, 8, 0.8);
    // bays with Cream, one copy or two: 9.4 (buckskin alone is 8.73, held in the test above)
    nearTarget([...buckskinNames, 'Seal Buckskin', 'Perlino', 'Seal Perlino', 'Wild Perlino'], 10, 0.8);
  });

  it('rolls every bay, chestnut, black, palomino and buckskin shade at its weight of the family fit', () => {
    for (const check of shadeChecks) {
      nearTarget(check.names, predicted(check), check.tolerance);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('carries the bead shade weights: each target / family total', () => {
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(profile.shadeBias.Palomino).toEqual({
      standard: 0.35,
      golden: 0.25,
      light: 0.15,
      dark: 0.12,
      chocolate: 0.08,
      isabella: 0.05,
    });
    expect(profile.shadeBias.Buckskin).toEqual({ standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 });
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const check of shadeChecks) {
      const weights = profile.shadeBias[check.family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[check.key] / total) * check.share;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[check.key] + delta);
        const changedTotal = total - weights[check.key] + changed;
        return Math.abs((changed / changedTotal) * check.share - base);
      });
      expect([check.names, check.tolerance < Math.min(...shifts)]).toEqual([check.names, true]);
    }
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
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.75, 'n/Cr': 0.2321, 'Cr/Cr': 0.0179 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // seal brown horses with Dun keep the name Seal Perlino, so they are in it; the other duns are not
    nearTarget(twoCreamNames, 1.471, 0.16);
  });
});
