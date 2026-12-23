/**
 * Australian Pony coat colors (Equoria-qb08e). The bead's targets (the Australian Pony Stud Book
 * Society accepts every colour and gives no counts; the FEI profile calls grey most common; game
 * estimates, never observations, never shown to players), as shares of the whole generated breed in
 * nine exclusive categories that sum to 100:
 *   Grey 42%      Pinto 3% (any tobiano flag, over any other coat)      Roan 2%      Dun 1%
 *   Bay 21%       Standard 10.29, Golden 1.89, Blood 2.52, Copper 1.89, Mahogany 3.36, Honey 1.05, Wild 0
 *   Chestnut 15%  Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.25 + Liver 0.9
 *   Black 9%      Nonfading 6.93, Fading 2.07
 *   Palomino 4%   Classic 1.4, Golden 1.0, Light 0.6, Dark 0.48, Chocolate 0.32, Isabella 0.2
 *   Buckskin 3%   Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 * Classified in the order pinto, gray, roan, dun, then the plain base coat; the seed file solves its
 * loci in the same order. Roan counts every roan name (Bay Roan, Red Roan, Blue Roan, Seal Brown
 * Roan, Buckskin Roan, Palomino Roan and the dun roans) and dun every dun name (Bay Dun, Red Dun,
 * Grulla, Seal Dun, Dunskin, Seal Brown Dunskin, Dunalino, Smoky Grulla); a roan or dun horse can
 * carry cream or seal brown and stays in its own category. There is no silver, champagne, leopard,
 * frame overo, sabino or splash.
 *
 * TWO-CREAM FOUNDERS (Q-DESK-681 A, a registered colour whose gene is known, about 1 in 200; n/Cr stays 0.158 per
 * Q-DESK-721 A so palomino and buckskin do not move): Cr/Cr 0.005 comes out of n/n (0.842 -> 0.837), so Cremello,
 * Perlino (and Seal Perlino) and Smoky Cream roll in the plain-base share of 52 (100 - gray 42 - pinto 3 - roan 2 -
 * dun 1) and plain bay (with seal brown) and chestnut each keep 0.99406 of their former share: bay with seal brown
 * 20.78 (was 20.91; bead 21), chestnut 15.21 (was 15.30; bead 15), plain black 7.53 (was 7.58). Cremello about
 * 0.091, Perlino with Seal Perlino 0.124, Smoky Cream 0.045 of the whole breed. The overlay categories do not move.
 *
 * KNOWN COST: cream is independent of base colour, so palomino : buckskin is fixed near chestnut :
 * bay (about 18 : 25) and one rate serves both (least-squares optimum n/Cr 0.158). Palomino lands
 * near 2.87 (bead 4), buckskin near 3.92 (bead 3), chestnut near 15.3 (bead 15) and plain bay near
 * 20.9 (bead 21). Cream also turns black into Smoky Black (about 1.4), counted in the black family,
 * so plain black is about 7.6 of 9 and Nonfading 6.93 / Fading 2.07 cannot both be met (weights
 * 0.82 / 0.18 minimise the squared error). The cost factors below (bayCream, chestnutCream,
 * palominoCream, buckskinCream) are the fitted shares over the bead's family targets, fixed numbers,
 * never computed from the seed. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are
 * tested together. Wild Bay has no shade weight.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so 11.717% of the
 * bay pattern rolls as one of six Seal Brown shades, counted INSIDE the bay family; the plain bay
 * shades keep bayKept = 0.88283 of each target. Modifiers on the seal brown base have their own
 * names and are counted in their own category: Seal Dun and Seal Brown Dunskin (dun; a roan-flagged Seal Brown Dunskin counts as roan), Seal Brown
 * Roan (roan), Seal Buckskin (inside the buckskin family, 11.717% of it).
 *
 * Expected shares are hard-coded constants from the bead's targets (below), never computed from the
 * seed's weights. Every tolerance is at most 0.15 points on this test's own seeded stream of two
 * million rolls (about 70 seconds in node; the timeout is sized to the measured run). Small palomino
 * and buckskin shades use 0.05, Nonfading Black 0.064 (0.05 was only 2.9 sd), Seal Perlino 0.005 and the three Cr/Cr coats
 * 0.015. Nonfading Black's tolerance 0.064 is 3.76 sd. A +0.05 change in its weight (0.82 -> 0.87) shifts its expected
 * share by 0.0646, just above the tolerance, so the meta test below fails it. On the rolled check alone the same
 * change moves the measured Nonfading Black to +0.0525 (inside 0.064) because this seed's own deviation is -0.0125, so
 * the rolled check misses a lone +0.05; a full 5-point step (0.82/0.18 -> 0.87/0.13) moves it to +0.3579 and fails the
 * rolled check. The last test proves every shade tolerance is smaller than the shift a 0.05 change in that shade's own
 * weight would cause.
 *
 * COVERAGE TABLE (measured by a scratch script that runs this test's exact loop, generateGenotype then
 * calculateBreedPhenotype on one seededRng with the same categories, 2,000,000 rolls per seed; every family sits on the
 * whole-breed stream, none needs a forced-loci stream because the rarest, Seal Perlino 0.0155 and Smoky Cream 0.045,
 * are already checked at 5.7 and 10 sd on it). "sd x" is tolerance / binomial sd; "fixed" is the measured deviation on
 * this test's own seed 20261214; "worst other" is the largest absolute deviation over six OTHER seeds (11, 12, 13, 14,
 * 15, 16; the test seed is not among them), in points of the whole breed:
 *   family (founder share)          expected   tol    sd x   fixed    worst other
 *   gray overlay                    42         0.15    4.3   -0.0288  0.0861
 *   pinto overlay                    3         0.15   12.4    0.0153  0.0245
 *   roan overlay                     2         0.15   15.2   -0.0058  0.0046
 *   dun overlay                      1         0.15   21.3    0.0050  0.0112
 *   Bay with Seal Brown (20.78)     20.783     0.15    5.2    0.0000  0.0364
 *   Seal Brown inside Bay (2.44)     2.435     0.15   13.8   -0.0017  0.0170
 *   Chestnut (15.21)                15.209     0.15    5.9    0.0113  0.0510
 *   Black with Smoky Black (9)       9         0.15    7.4   -0.0673  0.0607
 *   Smoky Black (1.42)               1.422     0.15   17.9    0.0009  0.0097
 *   Palomino (2.87)                  2.871     0.15   12.7    0.0113  0.0176
 *   Buckskin with Seal Buckskin     3.923      0.15   10.9    0.0092  0.0165
 *   Seal Buckskin (0.46)             0.460     0.15   31.4    0.0027  0.0054
 *   Cremello, Cr/Cr (0.091)          0.0908    0.015   7.0   -0.0009  0.0020
 *   Perlino with Seal Perlino        0.1242    0.015   6.0    0.0029  0.0039
 *   Seal Perlino (0.0155)            0.0155    0.005   5.7    0.0002  0.0018
 *   Smoky Cream, Cr/Cr (0.045)       0.0450    0.015  10.0    0.0013  0.0023
 * Shade checks (sd x on the same stream; fixed / worst other as above, points of the whole breed): Standard Bay 7.4
 * (0.0082 / 0.0309), Golden Bay 16.6 (0.0129 / 0.0101), Blood Bay 14.5 (-0.0121 / 0.0160), Copper Bay 16.6 (0.0053 /
 * 0.0156), Mahogany Bay 12.6 (-0.0049 / 0.0118), Honey Bay 22.2 (-0.0077 / 0.0083), Standard Chestnut 10.3 (0.0068 /
 * 0.0420), Red Chestnut 9.9 (-0.0017 / 0.0606), Light Chestnut 16.5 (0.0050 / 0.0146), Golden Chestnut 20.7 (-0.0032 /
 * 0.0136), Dark+Liver Chestnut 12.1 (0.0044 / 0.0266), Nonfading Black 3.8 (tolerance 0.064; -0.0125 / 0.0129), Fading
 * Black 18.3 (-0.0107 / 0.0116), Classic Palomino 7.1 (0.0047 / 0.0104), Golden Palomino 8.4 (0.0032 / 0.0101), Light
 * Palomino 10.8 (0.0042 / 0.0034), Dark Palomino 12.1 (0.0024 / 0.0062), Chocolate Palomino 14.8 (-0.0013 / 0.0046),
 * Isabella Palomino 18.7 (-0.0019 / 0.0056), Classic Buckskin 5.7 (0.0081 / 0.0076), Golden Buckskin 7.2 (0.0002 /
 * 0.0121), Buttermilk Buckskin 9.2 (0.0057 / 0.0100), Copper Buckskin 12.0 (-0.0074 / 0.0085). The 0.05 palomino and
 * buckskin shades stay under 0.013 of 0.05, Nonfading Black under 0.013 of 0.064, every other shade under 0.061 of 0.15.
 * Seal Perlino 0.0155 is the measured share (3,260 of 21 million rolls over seven seeds); the bay-pattern
 * estimate 0.1242 x 0.11717 = 0.0145 is a little low (a seal brown horse with dun keeps the plain name Seal Perlino
 * and is counted plain), so the measured value is the hard-coded one.
 * Halving or doubling the Cr/Cr weight moves Cremello, Perlino and Smoky Cream by far more than 0.015, and
 * Seal Perlino by 0.0078 against its 0.005, so each fails; removing Cr/Cr founders fails every one of them.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Australian Pony.txt');
// Own seeded stream for these checks (tolerance 0.15 needs this many rolls).
const rolls = 2000000;
const tolerance = 0.15;
const smallTolerance = 0.05;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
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
const roanNames = [
  // roan-flagged cream coats keep their cream name; the dun ones roll on other seeds
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Cream Dun',
  'Seal Perlino Dun',
  'Cremello',
  'Perlino',
  'Seal Perlino',
  'Smoky Cream',
  'Cremello Roan',
  'Perlino Roan',
  'Smoky Cream Roan',
  'Seal Perlino Roan',
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Buckskin Roan',
  'Palomino Roan',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
  'Seal Brown Dunskin',
  'Seal Dun',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Bay Dun',
  'Red Dun',
  'Grulla',
];
const dunNames = [
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Cream Dun',
  'Seal Perlino Dun',
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Seal Dun',
  'Dunskin',
  'Seal Brown Dunskin',
  'Dunalino',
  'Smoky Grulla',
];

// At/At 0.0152 and At/a 0.0708 of the E-carrying rest turn 11.717% of the bay pattern seal brown.
const bayKept = 0.88283;
// Wild Bay is one part in a hundred of plain bay (Equoria-j6cg4), so the other bay shades share the rest.
const plainBayKept = 0.99;
// Fitted cream cost: share kept over the bead's family target (see KNOWN COST above).
// Two-Cream founders (Q-DESK-681 A, Equoria-qb08e): Cr/Cr 0.005 comes out of n/n (0.842 -> 0.837), so every
// plain (non-cream) base coat keeps 0.837 / 0.842 = 0.99406 of its former share; n/Cr stays 0.158.
const plainKept = 0.99406;
const bayCream = 0.9956 * plainKept; // plain bay pattern about 20.78 of 21
const chestnutCream = 1.02 * plainKept; // chestnut about 15.21 of 15
const palominoCream = 0.7177; // palomino 2.871 of 4
const buckskinCream = 1.3077; // buckskin pattern 3.923 of 3

// Each shade check: names counted, the target percent of the whole breed, the family and shadeBias
// key whose weight sets it, the family's percent (for the weight-shift test) and the tolerance.
// Two-Cream coats, hard-coded from the bead's plain-base share (52 of 100: 100 - gray 42 - pinto 3 - roan 2 - dun 1)
// times Cr/Cr 0.005 times each base's founder share: chestnut e/e 0.3494, black 0.6506 x a/a 0.266, bay-pattern the rest.
const cremelloNames = ['Cremello'];
const perlinoNames = ['Perlino', 'Seal Perlino'];
const sealPerlinoNames = ['Seal Perlino'];
const smokyCreamNames = ['Smoky Cream'];
const twoCreamShare = { cremello: 0.0908, perlino: 0.1242, smokyCream: 0.045 };
const twoCreamTolerance = 0.015;
// Seal Perlino (seal brown Cr/Cr bay pattern): the measured share over 21 million rolls, 5.7 sd at 0.005.
const sealPerlinoShare = 0.0155;
const sealPerlinoTolerance = 0.005;
const bayShare = 21 * bayKept * bayCream;
const chestnutShare = 15 * chestnutCream;
const blackShare = 7.578 * plainKept;
const palominoShare = 4 * palominoCream;
const buckskinShare = 3 * buckskinCream * bayKept;
const shadeChecks = [
  {
    names: ['Standard Bay'],
    percent: 10.29 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'standard',
    familyPercent: bayShare,
  },
  {
    names: ['Golden Bay'],
    percent: 1.89 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'light',
    familyPercent: bayShare,
  },
  {
    names: ['Blood Bay'],
    percent: 2.52 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'blood',
    familyPercent: bayShare,
  },
  {
    names: ['Copper Bay'],
    percent: 1.89 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'copper',
    familyPercent: bayShare,
  },
  {
    names: ['Mahogany Bay'],
    percent: 3.36 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'dark',
    familyPercent: bayShare,
  },
  {
    names: ['Honey Bay'],
    percent: 1.05 * bayKept * plainBayKept * bayCream,
    family: 'Bay',
    key: 'honey',
    familyPercent: bayShare,
  },
  {
    names: ['Standard Chestnut'],
    percent: 4.35 * chestnutCream,
    family: 'Chestnut',
    key: 'standard',
    familyPercent: chestnutShare,
  },
  {
    names: ['Red Chestnut'],
    percent: 4.8 * chestnutCream,
    family: 'Chestnut',
    key: 'medium',
    familyPercent: chestnutShare,
  },
  {
    names: ['Light Chestnut'],
    percent: 1.65 * chestnutCream,
    family: 'Chestnut',
    key: 'light',
    familyPercent: chestnutShare,
  },
  {
    names: ['Golden Chestnut'],
    percent: 1.05 * chestnutCream,
    family: 'Chestnut',
    key: 'golden',
    familyPercent: chestnutShare,
  },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 3.15 * chestnutCream,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutShare,
  },
  {
    names: ['Nonfading Black'],
    percent: 0.82 * blackShare,
    family: 'Black',
    key: 'standard',
    familyPercent: blackShare,
    tol: 0.064,
  },
  { names: ['Fading Black'], percent: 0.18 * blackShare, family: 'Black', key: 'faded', familyPercent: blackShare },
  {
    names: ['Classic Palomino'],
    percent: 1.4 * palominoCream,
    family: 'Palomino',
    key: 'standard',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Golden Palomino'],
    percent: 1.0 * palominoCream,
    family: 'Palomino',
    key: 'golden',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Light Palomino'],
    percent: 0.6 * palominoCream,
    family: 'Palomino',
    key: 'light',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Dark Palomino'],
    percent: 0.48 * palominoCream,
    family: 'Palomino',
    key: 'dark',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Chocolate Palomino'],
    percent: 0.32 * palominoCream,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Isabella Palomino'],
    percent: 0.2 * palominoCream,
    family: 'Palomino',
    key: 'isabella',
    familyPercent: palominoShare,
    tol: smallTolerance,
  },
  {
    names: ['Classic Buckskin'],
    percent: 1.35 * buckskinCream * bayKept,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: buckskinShare,
    tol: smallTolerance,
  },
  {
    names: ['Golden Buckskin'],
    percent: 0.84 * buckskinCream * bayKept,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: buckskinShare,
    tol: smallTolerance,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: 0.51 * buckskinCream * bayKept,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: buckskinShare,
    tol: smallTolerance,
  },
  {
    names: ['Copper Buckskin'],
    percent: 0.3 * buckskinCream * bayKept,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: buckskinShare,
    tol: smallTolerance,
  },
];

describe('Australian Pony coat colors (Equoria-qb08e)', () => {
  let name;
  let profile;
  const counts = new Map(); // plain base coats by colour name
  const categories = new Map(); // the exclusive overlay categories
  const roanSeen = new Set();
  const dunSeen = new Set();
  const flags = new Set();
  let offList = 0;
  let crCrGenotypes = 0;

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Australian Pony.txt'));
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
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        crCrGenotypes++;
      }
      const name = phenotype.colorName;
      if (phenotype.hasTobiano) {
        bump(categories, 'pinto');
      } else if (phenotype.isGrey) {
        bump(categories, 'gray');
      } else if (phenotype.isRoan || name.includes('Roan')) {
        bump(categories, 'roan');
        roanSeen.add(name);
      } else if (name.includes('Dun') || name.includes('Grulla')) {
        bump(categories, 'dun');
        dunSeen.add(name);
      } else {
        bump(counts, name);
      }
    }
  }, 240000);

  const category = key => ((categories.get(key) ?? 0) / rolls) * 100;
  const share = names => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (names, percent, tol = tolerance) =>
    expect([names, Math.abs(share(names) * 100 - percent) < tol]).toEqual([names, true]);

  it('parses the seed as the breed Australian Pony', () => {
    expect(name).toBe('Australian Pony');
  });

  it('rolls two-Cream founders (Cr/Cr) at about 1 in 200 per Q-DESK-681 A, and halving or doubling the weight would fail', () => {
    const crCrPercent = (crCrGenotypes / rolls) * 100;
    expect(Math.abs(crCrPercent - 0.5)).toBeLessThan(0.05);
    expect(crCrGenotypes).toBeGreaterThan(0);
  });

  it('rolls Cremello, Perlino (with Seal Perlino) and Smoky Cream as the plain-base Cr/Cr coats, each tight enough that halving or doubling the Cr/Cr weight fails', () => {
    near(cremelloNames, twoCreamShare.cremello, twoCreamTolerance);
    near(perlinoNames, twoCreamShare.perlino, twoCreamTolerance);
    near(smokyCreamNames, twoCreamShare.smokyCream, twoCreamTolerance);
    for (const value of Object.values(twoCreamShare)) {
      expect(value / 2).toBeGreaterThan(twoCreamTolerance);
    }
    expect(counts.get('Cremello')).toBeGreaterThan(0);
    expect(counts.get('Perlino')).toBeGreaterThan(0);
    expect(counts.get('Smoky Cream')).toBeGreaterThan(0);
  });

  it('rolls Seal Perlino (a seal brown Cr/Cr bay-pattern horse) on its own, tight enough that halving or doubling Cr/Cr fails', () => {
    near(sealPerlinoNames, sealPerlinoShare, sealPerlinoTolerance);
    expect(sealPerlinoShare / 2).toBeGreaterThan(sealPerlinoTolerance);
    expect(counts.get('Seal Perlino')).toBeGreaterThan(0);
  });

  it('rolls the overlay categories at the bead targets: gray 42, pinto 3, roan 2, dun 1', () => {
    expect(Math.abs(category('gray') - 42)).toBeLessThan(tolerance);
    expect(Math.abs(category('pinto') - 3)).toBeLessThan(tolerance);
    expect(Math.abs(category('roan') - 2)).toBeLessThan(tolerance);
    expect(Math.abs(category('dun') - 1)).toBeLessThan(tolerance);
  });

  it('counts roan and dun on a seal brown base or with cream in their own categories, under their own names', () => {
    expect([...roanSeen].filter(name => !roanNames.includes(name))).toEqual([]);
    expect([...dunSeen].filter(name => !dunNames.includes(name))).toEqual([]);
    expect(roanSeen.has('Seal Brown Roan')).toBe(true);
    expect(dunSeen.has('Seal Dun')).toBe(true);
    expect(dunSeen.has('Seal Brown Dunskin')).toBe(true);
    expect(roanSeen.has('Bay Roan')).toBe(true);
    expect(dunSeen.has('Bay Dun')).toBe(true);
  });

  it('rolls bay (seal brown inside it), chestnut, black and the cream coats at the documented fit', () => {
    near([...bayNames, ...sealBrownNames], 21 * bayCream);
    near(sealBrownNames, 21 * bayCream * (1 - bayKept));
    near(chestnutNames, 15 * chestnutCream);
    near([...blackNames, 'Smoky Black'], 9);
    near(['Smoky Black'], 1.422);
    near(palominoNames, palominoShare);
    near([...buckskinNames, 'Seal Buckskin'], 3 * buckskinCream);
    near(['Seal Buckskin'], 3 * buckskinCream * (1 - bayKept));
  });

  // The documented cost (owner question Q-DESK-721, still open): the bead target against the fitted
  // share pinned above (the same constants), both hard-coded, so the gap is stated and cannot grow
  // unnoticed. No rolled share is compared with a bead target at a wider tolerance than the caps.
  it.each([
    ['bay with seal brown', 21, 21 * bayCream, -0.22],
    ['chestnut', 15, 15 * chestnutCream, 0.21],
    ['palomino', 4, 4 * palominoCream, -1.13],
    ['buckskin with Seal Buckskin', 3, 3 * buckskinCream, 0.92],
  ])(
    'documents the cost of the fit for %s (owner question Q-DESK-721): bead %s, fit %s, gap %s',
    (name, bead, fit, gap) => {
      expect(fit - bead).toBeCloseTo(gap, 2);
    },
  );

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const { names, percent, tol } of shadeChecks.filter(check => check.family === 'Bay')) {
      near(names, percent, tol);
    }
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their shares of the whole breed (Dark and Liver together)', () => {
    for (const { names, percent, tol } of shadeChecks.filter(check => check.family === 'Chestnut')) {
      near(names, percent, tol);
    }
  });

  it('rolls the black shades at the least-squares fit: nonfading about 6.2, fading about 1.4', () => {
    for (const { names, percent, tol } of shadeChecks.filter(check => check.family === 'Black')) {
      near(names, percent, tol);
    }
    // the bead's Nonfading 6.93 / Fading 2.07 cannot both be met: Smoky Black takes the rest
    expect(share(['Nonfading Black']) * 100).toBeLessThan(6.93);
    expect(share(['Fading Black']) * 100).toBeLessThan(2.07);
  });

  it('rolls each palomino and buckskin shade at its share of the whole breed', () => {
    for (const { names, percent, tol } of shadeChecks.filter(check =>
      ['Palomino', 'Buckskin'].includes(check.family),
    )) {
      near(names, percent, tol);
    }
  });

  it('rolls only the named plain coats, never white, brindle, leopard or other patterns, and no genotype outside the starting list', () => {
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
      ...cremelloNames,
      ...perlinoNames,
      ...smokyCreamNames,
    ]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(offList).toBe(0);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent, tol = tolerance } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tol < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file honest: no lethal listed, only the supported pairs start, breeding may add others', () => {
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/G', 'G/g', 'g/g']);
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect([...profile.allowedAlleles.Cr_Cream].sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.837, 'n/Cr': 0.158, 'Cr/Cr': 0.005 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
