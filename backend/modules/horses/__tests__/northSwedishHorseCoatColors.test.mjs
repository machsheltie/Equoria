/**
 * North Swedish Horse coat colors (Equoria-hxur5, corrected by Equoria-eku31 with Q-DESK-681 A). Targets are game
 * estimates (never shown to players).
 *
 * Old contract (Equoria-hxur5): no Grey (G_Gray g/g 1). The bead's targets, as shares of the whole generated breed in
 * exclusive categories that sum to 100 (they are the Equoria-hxur5 targets, kept as the constants below):
 *   Bay 43%        Standard 21.07, Golden 3.87, Blood 5.16, Copper 3.87, Mahogany 6.88, Honey 2.15, Wild 0
 *   Black 31%      Nonfading 23.87, Fading 7.13
 *   Chestnut 19%   Standard 5.51, Red 6.08, Light 2.09, Golden 1.33, Dark 2.85 + Liver 1.14
 *   Dun 4%         every dun coat together, on any base
 *   Buckskin 2%    Classic 0.9, Golden 0.56, Buttermilk 0.34, Copper 0.2
 *   Palomino 1%    Classic .35, Golden .25, Light .15, Dark .12, Chocolate .08, Isabella .05
 * Old shares of the whole breed by script (dun 0.04, e/e 0.2083, a/a 0.4079, n/Cr 0.0454): Bay 42.959, Chestnut 19.089,
 * Black 29.594, Smoky Black 1.407, Palomino 0.908, Buckskin 2.043, Dun 4, Grey 0.
 *
 * New contract (Equoria-eku31): progressive Grey G/g 0.005, g/g 0.995 (about 1 founder in 200, Q-DESK-681 A). Evidence is
 * purebred: the breed's own approved breeding programme (Foreningen Nordsvenska Hasten 2019, standard and 3.30) allows
 * bleaching grey that traces to the Norwegian "blue colour" line inside the registered breed; NordGen lists grey. No rate is
 * published. Every other weight, shade table and marking is unchanged, so each old share is multiplied by 0.995:
 * Bay 42.74363, Chestnut 18.9935, Black 29.44626, Smoky Black 1.40044, Palomino 0.90332, Buckskin 2.03285, Dun 3.98,
 * Grey 0.5 (sum 100). Grey is named by the engine from the genotype hash (Dapple, Steel, Rose, White, Fleabitten, Light Dapple
 * Grey), so the seed has no Grey shade table. Roan is not added (the Norwegian "blue" name is not Blue Roan).
 *
 * Owner ruling 2026-12-11 (Q-DESK-672): 20% of the A copies are At, so seal brown (At/At, At/a) is 8.8 percent of the
 * non-black, non-chestnut horses and counts inside Bay (inside Buckskin as Seal Buckskin, inside Dun as Seal Dun or
 * Seal Brown Dunskin). Cream on the seal brown base is Seal Buckskin, dun is Seal Dun, both is Seal Brown Dunskin.
 *
 * KNOWN COST (owner question Q-DESK-711): cream rolls independently of the base colour, so palomino 1 beside buckskin 2
 * cannot both hold; the fit is palomino 0.908 and buckskin 2.043 before Grey. Grey takes 0.5 point from the other
 * families (documented cost of the rare-colour default, Q-DESK-681 A).
 *
 * Every expected value below is a hard-coded constant, never read from the seed under test. Each check's tolerance is
 * 4.2 sampling standard deviations of its own share, capped at 0.15 points for a shade and 0.3 for a family, so halving or
 * doubling any weight fails. Streams (every stream has its own seed; none was chosen after a run):
 *   family stream (1M founders), seed 20261222701: family, Grey, Dun and every dun coat; Bay, Chestnut, Black shades.
 *   seal stream (900k, forced seal brown base), seed 20261222702: the six Seal Brown shades and each seal modifier.
 *   palomino stream (400k, forced e/e, n/Cr, no dun), seed 20261222703; buckskin stream (400k, forced E-positive,
 *   non-black, n/Cr, no dun), seed 20261222704: their shades within the family.
 *
 * MEASURED coverage table (measured by scratch script from the real engine; percent of the whole breed; the sd multiple is
 * tolerance / sampling sd; worst deviation is the largest |measured - expected| over five other seeds, with its size in sd):
 *   family (shadeBias entry)  |  founder share %  |  stream (rolls)  |  tolerance range (points)  |  sd multiple  |  worst deviation, five other seeds (points, in sd)
 *   Bay (shadeBias Bay), 6 shades                                  42.7436                  family stream 1.0M     0.0573-0.1365  4.2   0.0516 (2.9 sd)
 *   Chestnut (Chestnut), 5 shades                                  18.9935                  family stream 1.0M     0.0467-0.0854  4.2   0.0293 (2.1 sd)
 *   Black (Black), 2 shades                                        29.4463                  family stream 1.0M     0.0959-0.0959  4.2   0.0586 (2.6 sd)
 *   Palomino (Palomino), 6 shades                                  0.9033                   forced palomino 400k   0.0013-0.0029  4.2   0.0016 (2.6 sd)
 *   Buckskin (Buckskin), 4 shades + Seal Buckskin                  2.0329                   forced buckskin 400k   0.0038-0.0066  4.2   0.0024 (2.6 sd)
 *   Seal Brown (Seal Brown), 7 shades                              4.1041 (all seal base)   forced seal 900k       0.0061-0.0061  4.2   0.0039 (2.7 sd)
 *   Seal modifiers Seal Buckskin, Seal Dun, Seal Brown Dunskin     0.179 / 0.157 / 0.0075   forced seal 900k       0.0008-0.0037  4.2   0.0015 (1.7 sd)
 *   Seal Brown inside Bay (8.8% of Bay)                            3.7611                   family stream 1.0M     0.0779-0.0779  4.2   0.0309 (1.7 sd)
 *   Dun coats: Bay Dun, Red Dun, Grulla (shadeBias, one shade each) 1.6243 / 0.7914 / 1.2269 family stream 1.0M     0.0372-0.0531  4.2   0.0233 (2.1 sd)
 *   Dun coats: Dunalino, Dunskin, Smoky Grulla, Seal Dun           0.0376 / 0.0773 / 0.0584 / 0.1567 family stream 1.0M     0.0081-0.0166  4.2   0.0054 (1.9 sd)
 *   Grey (new, G/g 0.005)                                          0.5000                   family stream 1.0M     0.0296-0.0296  4.2   0.0084 (1.2 sd)
 *   Family shares: Bay, Chestnut, Black, Smoky Black, Palomino, Buckskin, Dun as above                 family stream 1.0M     0.0397-0.2078  4.2   0.0972 (2.2 sd)
 * Other seeds (family, seal, palomino, buckskin, grey streams) were N*1000+1..5 for N = 11, 22, 33, 44, 55; the committed seeds
 * were run too (worst single check on any of the six seeds: 0.68 of its tolerance, 2.9 sd of the allowed 4.2).
 * Name lists were checked exhaustively: 47 names across every allowed genotype (six Grey names, the dun coats, seal brown
 * and its modifiers). On the old seed (no Grey) the Grey checks fail: no founder is ever Grey.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.3; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1308; it authorizes changing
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'North Swedish Horse.txt');

const seeds = {
  family: 20261222701,
  seal: 20261222702,
  palomino: 20261222703,
  buckskin: 20261222704,
  grey: 20261222705,
};
const familyRolls = 1000000;
const sealRolls = 1000000;
const palominoRolls = 400000;
const buckskinRolls = 400000;
const greyNameRolls = 4000;
const enumerationRolls = 400;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;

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
// Seal brown modifiers and the dun coats of every base (Dunalino is cream dun on chestnut, Dunskin on bay, Smoky Grulla on black).
const sealModifierNames = ['Seal Buckskin', 'Seal Dun', 'Seal Brown Dunskin', 'Seal Perlino'];
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const dunNames = [
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Dunalino',
  'Dunskin',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
  // Two Creams.
  'Cremello Dun',
  'Perlino Dun',
  'Smoky Cream Dun',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Every name any founder of this breed can be given on any seed (checked exhaustively over every allowed genotype).
const everyName = [
  ...bayNames,
  ...sealBrownNames,
  ...chestnutNames,
  ...blackNames,
  ...palominoNames,
  ...buckskinNames,
  'Smoky Black',
  'Seal Buckskin',
  'Wild Buckskin',
  ...twoCreamNames,
  ...dunNames,
  ...greyNames,
].sort();

// Seal brown (At/At 0.0166 and At/a 0.0355) is 0.0521 / 0.5921 of the non-black, non-chestnut horses.
const sealShare = 0.0521 / 0.5921;
const bayKept = 1 - sealShare;

// Percent of the whole breed per family (old share x 0.995, see the header); Bay and Buckskin include seal brown.
const fitPercent = {
  Bay: 42.74363,
  Chestnut: 18.9935,
  Black: 29.44626,
  SmokyBlack: 1.36959,
  Palomino: 0.88342,
  Buckskin: 1.98807,
  // Two Creams, neither dun nor Grey: 0.1 x 0.96 x 0.995.
  TwoCreams: 0.09552,
};
const dunPercent = 3.98;
const greyPercent = 0.5;
// Seal brown base (E-positive, At/At or At/a, no Grey), every modifier together, percent of the whole breed.
const sealFamilyPercent = 4.104133;
// The share of the group that keeps the named (non-seal) shades.
const keptOfGroup = { Bay: bayKept, Chestnut: 1, Black: 1, Palomino: 1, Buckskin: bayKept };

// Expected percent of the whole breed of each dun coat (3.98 split by the base, cream and seal rules).
const dunExpected = {
  'Bay Dun': 1.62427,
  'Red Dun': 0.7914,
  Grulla: 1.22693,
  Dunalino: 0.03681,
  Dunskin: 0.07555,
  'Smoky Grulla': 0.05706,
  'Seal Dun': 0.15671,
};
// Inside the forced seal brown population: no cream or dun 0.916416, one cream 0.0444 x 0.96, dun
// 0.038184, both 0.0444 x 0.04, two creams 0.001, dun or not.
const sealExpectedShare = {
  plain: 0.916416 / 6,
  'Seal Buckskin': 0.042624,
  'Seal Dun': 0.038184,
  'Seal Brown Dunskin': 0.001776,
  'Seal Perlino': 0.001,
};

// Hard-coded targets from bead Equoria-hxur5 (named shade targets are percentages of all generated horses).
const beadShade = {
  'Standard Bay': 20.911,
  'Golden Bay': 3.8408,
  'Blood Bay': 5.1211,
  'Copper Bay': 3.8408,
  'Mahogany Bay': 6.8281,
  'Honey Bay': 2.1338,
  'Standard Chestnut': 5.51,
  'Red Chestnut': 6.08,
  'Light Chestnut': 2.09,
  'Golden Chestnut': 1.33,
  'Dark Chestnut': 1.995,
  'Liver Chestnut': 1.995,
  'Nonfading Black': 23.87,
  'Fading Black': 7.13,
  'Classic Palomino': 0.35,
  'Golden Palomino': 0.25,
  'Light Palomino': 0.15,
  'Dark Palomino': 0.12,
  'Chocolate Palomino': 0.08,
  'Isabella Palomino': 0.05,
  'Classic Buckskin': 0.9,
  'Golden Buckskin': 0.56,
  'Buttermilk Buckskin': 0.34,
  'Copper Buckskin': 0.2,
};
const beadFamilyTotal = { Bay: 43, Chestnut: 19, Black: 31, Palomino: 1, Buckskin: 2 };
// Share of the family's horses that carry these names: the bead's split of the family, kept by the seal brown split.
const withinFamily = (names, family) =>
  (names.reduce((sum, name) => sum + beadShade[name], 0) / beadFamilyTotal[family]) * keptOfGroup[family];

// Each shade check: the names counted, the family, the shadeBias key whose weight sets it, and the stream.
// Palomino and Buckskin are under 5 percent of the breed, so they are checked on forced-loci streams of their own.
const shadeChecks = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard' },
  { names: ['Golden Bay'], family: 'Bay', key: 'light' },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood' },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper' },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark' },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey' },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard' },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium' },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light' },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden' },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark' },
  { names: ['Nonfading Black'], family: 'Black', key: 'standard' },
  { names: ['Fading Black'], family: 'Black', key: 'faded' },
  { names: ['Classic Palomino'], family: 'Palomino', key: 'standard' },
  { names: ['Golden Palomino'], family: 'Palomino', key: 'golden' },
  { names: ['Light Palomino'], family: 'Palomino', key: 'light' },
  { names: ['Dark Palomino'], family: 'Palomino', key: 'dark' },
  { names: ['Chocolate Palomino'], family: 'Palomino', key: 'chocolate' },
  { names: ['Isabella Palomino'], family: 'Palomino', key: 'isabella' },
  { names: ['Classic Buckskin'], family: 'Buckskin', key: 'standard' },
  { names: ['Golden Buckskin'], family: 'Buckskin', key: 'golden' },
  { names: ['Buttermilk Buckskin'], family: 'Buckskin', key: 'cream' },
  { names: ['Copper Buckskin'], family: 'Buckskin', key: 'copper' },
];

const isDun = genotype => genotype.D_Dun.includes('D');
const isGreyGenotype = genotype => genotype.G_Gray.includes('G');
const creamed = genotype => genotype.Cr_Cream !== 'n/n';
const oneCream = genotype => genotype.Cr_Cream === 'n/Cr';
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackAgouti = genotype => genotype.A_Agouti === 'a/a';
const isSealWithTwoCreams = genotype =>
  genotype.Cr_Cream === 'Cr/Cr' && !chestnutBase(genotype) && ['At/At', 'At/a'].includes(genotype.A_Agouti);
// The non-dun, non-Grey horses that make up each family; the dun horses of any base are the dun coats.
const inFamily = {
  Bay: genotype => !chestnutBase(genotype) && !blackAgouti(genotype) && !creamed(genotype),
  Buckskin: genotype => !chestnutBase(genotype) && !blackAgouti(genotype) && oneCream(genotype),
  Chestnut: genotype => chestnutBase(genotype) && !creamed(genotype),
  Palomino: genotype => chestnutBase(genotype) && oneCream(genotype),
  Black: genotype => !chestnutBase(genotype) && blackAgouti(genotype) && !creamed(genotype),
  SmokyBlack: genotype => !chestnutBase(genotype) && blackAgouti(genotype) && oneCream(genotype),
  TwoCreams: genotype => genotype.Cr_Cream === 'Cr/Cr',
};

const forceLoci = (profile, fixed) => {
  const forced = JSON.parse(JSON.stringify(profile));
  for (const [locus, alleles] of Object.entries(fixed)) {
    forced.allowedAlleles[locus] = alleles;
    forced.alleleWeights[locus] = Object.fromEntries(alleles.map(allele => [allele, 1 / alleles.length]));
  }
  return forced;
};

const flagNames = ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasTobiano', 'isRoan'];
const tally = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

/** Rolls every stream with the given seeds and returns the counts the checks read. */
function runStreams(profile, seed) {
  const data = {
    flags: new Set(),
    allNames: new Set(),
    wrongCreamNames: new Set(),
    categoryMismatches: 0,
    families: Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }])),
    dun: new Map(),
    dunHorses: 0,
    greyHorses: 0,
    genotypes: { 'G/g': 0, 'g/g': 0 },
    seal: new Map(),
    palomino: new Map(),
    buckskin: new Map(),
    greyNames: [],
    enumerated: new Set(),
  };
  const note = (phenotype, genotype) => {
    noteWrongCreamName(data.wrongCreamNames, genotype, phenotype.colorName);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        data.flags.add(flag);
      }
    }
    data.allNames.add(phenotype.colorName);
  };

  // Family stream: genotypes from one stream; the horses of each family are named on a stream of their own.
  const familyRng = seededRng(seed.family);
  const dunRng = seededRng(seed.family + 100);
  const greyRng = seededRng(seed.family + 101);
  const familyShadeRng = Object.fromEntries(
    Object.keys(inFamily).map((family, index) => [family, seededRng(seed.family + 10 + index)]),
  );
  for (let i = 0; i < familyRolls; i++) {
    const genotype = generateGenotype(profile, familyRng);
    data.genotypes[genotype.G_Gray] = (data.genotypes[genotype.G_Gray] ?? 0) + 1;
    if (isGreyGenotype(genotype)) {
      data.greyHorses++;
      const phenotype = calculateBreedPhenotype(genotype, profile, greyRng);
      note(phenotype, genotype);
      if (!phenotype.isGrey || !greyNames.includes(phenotype.colorName)) {
        data.categoryMismatches++;
      }
      continue;
    }
    if (isDun(genotype)) {
      data.dunHorses++;
      const phenotype = calculateBreedPhenotype(genotype, profile, dunRng);
      note(phenotype, genotype);
      tally(data.dun, phenotype.colorName);
      // A seal brown horse with two Creams is Seal Perlino, dun or not; no other dun horse may have a name without Dun.
      const isDunName = isSealWithTwoCreams(genotype)
        ? phenotype.colorName === 'Seal Perlino'
        : dunNames.includes(phenotype.colorName);
      if (!isDunName) {
        data.categoryMismatches++;
      }
      continue;
    }
    for (const [family, belongs] of Object.entries(inFamily)) {
      if (belongs(genotype)) {
        const phenotype = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]);
        note(phenotype, genotype);
        data.families[family].horses++;
        tally(data.families[family].counts, phenotype.colorName);
        if (dunNames.includes(phenotype.colorName) || greyNames.includes(phenotype.colorName)) {
          data.categoryMismatches++;
        }
      }
    }
  }

  // Forced seal brown base: E-positive, At/At or At/a, no Grey; cream and dun at the seed's own weights.
  const sealProfile = forceLoci(profile, {
    E_Extension: ['E/e', 'E/E'],
    A_Agouti: ['At/At', 'At/a'],
    G_Gray: ['g/g'],
  });
  const sealRng = seededRng(seed.seal);
  for (let i = 0; i < sealRolls; i++) {
    const genotype = generateGenotype(sealProfile, sealRng);
    const phenotype = calculateBreedPhenotype(genotype, sealProfile, sealRng);
    note(phenotype, genotype);
    tally(data.seal, phenotype.colorName);
  }
  // Forced palomino (e/e, n/Cr, no dun, no Grey).
  const palominoProfile = forceLoci(profile, {
    E_Extension: ['e/e'],
    Cr_Cream: ['n/Cr'],
    D_Dun: ['nd2/nd2'],
    G_Gray: ['g/g'],
  });
  const palominoRng = seededRng(seed.palomino);
  for (let i = 0; i < palominoRolls; i++) {
    const genotype = generateGenotype(palominoProfile, palominoRng);
    const phenotype = calculateBreedPhenotype(genotype, palominoProfile, palominoRng);
    note(phenotype, genotype);
    tally(data.palomino, phenotype.colorName);
  }
  // Forced buckskin (E-positive, not a/a, n/Cr, no dun, no Grey); seal brown stays at its seed weights inside it.
  const buckskinProfile = forceLoci(profile, {
    E_Extension: ['E/e', 'E/E'],
    Cr_Cream: ['n/Cr'],
    D_Dun: ['nd2/nd2'],
    G_Gray: ['g/g'],
  });
  buckskinProfile.allowedAlleles.A_Agouti = ['A/a', 'A/A', 'A/At', 'At/At', 'At/a'];
  // The sampler expects weights that sum to 1, so the seed's five non-black agouti weights are scaled up to 1.
  const nonBlackTotal = buckskinProfile.allowedAlleles.A_Agouti.reduce(
    (sum, pair) => sum + profile.alleleWeights.A_Agouti[pair],
    0,
  );
  buckskinProfile.alleleWeights.A_Agouti = Object.fromEntries(
    buckskinProfile.allowedAlleles.A_Agouti.map(pair => [pair, profile.alleleWeights.A_Agouti[pair] / nonBlackTotal]),
  );
  const buckskinRng = seededRng(seed.buckskin);
  for (let i = 0; i < buckskinRolls; i++) {
    const genotype = generateGenotype(buckskinProfile, buckskinRng);
    const phenotype = calculateBreedPhenotype(genotype, buckskinProfile, buckskinRng);
    note(phenotype, genotype);
    tally(data.buckskin, phenotype.colorName);
  }
  // Every Grey genotype shows a Grey coat on every base (forced Grey, all else at seed weights).
  for (const grey of ['G/g', 'G/G']) {
    const greyProfile = forceLoci(profile, { G_Gray: [grey] });
    const rng = seededRng(seed.grey);
    for (let i = 0; i < greyNameRolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(greyProfile, rng), greyProfile, rng);
      data.greyNames.push([phenotype.colorName, phenotype.isGrey]);
    }
  }
  // Every allowed genotype combination, many shade rolls each: the full list of names any seed can produce.
  const enumRng = seededRng(seed.grey + 1);
  for (const e of profile.allowedAlleles.E_Extension) {
    for (const a of profile.allowedAlleles.A_Agouti) {
      for (const c of profile.allowedAlleles.Cr_Cream) {
        for (const d of profile.allowedAlleles.D_Dun) {
          for (const g of profile.allowedAlleles.G_Gray) {
            const fixed = forceLoci(profile, {
              E_Extension: [e],
              A_Agouti: [a],
              Cr_Cream: [c],
              D_Dun: [d],
              G_Gray: [g],
            });
            for (let i = 0; i < enumerationRolls; i++) {
              const genotype = generateGenotype(fixed, enumRng);
              const { colorName } = calculateBreedPhenotype(genotype, fixed, enumRng);
              noteWrongCreamName(data.wrongCreamNames, genotype, colorName);
              data.enumerated.add(colorName);
            }
          }
        }
      }
    }
  }
  return data;
}

// One check: measured percent of the whole breed against a hard-coded expected percent. q is the expected share of the
// stream's population, n its size and scale the population's percent of the whole breed; the tolerance is
// min(cap, 4.2 sampling sd of the whole-breed percent).
const makeCheck = (label, count, n, q, scale, cap) => {
  const sd = scale * Math.sqrt((q * (1 - q)) / n);
  const tolerance = Math.min(cap, sigmas * sd);
  const expected = q * scale;
  const measured = (count / n) * scale;
  return { label, measured, expected, tolerance, sd, deviation: Math.abs(measured - expected) };
};
const sumOf = (map, names) => names.reduce((sum, name) => sum + (map.get(name) ?? 0), 0);

/** Every rolled-share check, from the counts of runStreams. */
function buildChecks(data) {
  const checks = [];
  // Family and overlay shares of the whole breed (family stream).
  for (const [family, percent] of Object.entries(fitPercent)) {
    checks.push(
      makeCheck(`family ${family}`, data.families[family].horses, familyRolls, percent / 100, 100, familyCap),
    );
  }
  checks.push(makeCheck('family Dun', data.dunHorses, familyRolls, dunPercent / 100, 100, familyCap));
  checks.push(makeCheck('family Grey', data.greyHorses, familyRolls, greyPercent / 100, 100, familyCap));
  for (const [name, percent] of Object.entries(dunExpected)) {
    checks.push(makeCheck(`dun ${name}`, data.dun.get(name) ?? 0, familyRolls, percent / 100, 100, familyCap));
  }
  checks.push(
    makeCheck(
      'Seal Brown inside Bay',
      sumOf(data.families.Bay.counts, sealBrownNames),
      data.families.Bay.horses,
      sealShare,
      fitPercent.Bay,
      shadeCap,
    ),
  );
  // Shades: Bay, Chestnut and Black on the family stream; Palomino and Buckskin on forced streams.
  for (const { names, family } of shadeChecks) {
    const q = withinFamily(names, family);
    let stream = data.families[family].counts;
    let n = data.families[family].horses;
    if (family === 'Palomino') {
      stream = data.palomino;
      n = palominoRolls;
    } else if (family === 'Buckskin') {
      stream = data.buckskin;
      n = buckskinRolls;
    }
    const label = `shade ${names.join(' + ')}`;
    // The family stream's population is its expected size; the forced streams hold only the family.
    const populationSize =
      family === 'Palomino' || family === 'Buckskin' ? n : (fitPercent[family] / 100) * familyRolls;
    const check = makeCheck(label, sumOf(stream, names), n, q, fitPercent[family], shadeCap);
    const sd = fitPercent[family] * Math.sqrt((q * (1 - q)) / populationSize);
    checks.push({ ...check, sd, tolerance: Math.min(shadeCap, sigmas * sd) });
  }
  // Seal Buckskin inside the forced buckskin population (a named seal brown modifier).
  checks.push(
    makeCheck(
      'Seal Buckskin inside Buckskin',
      sumOf(data.buckskin, ['Seal Buckskin']),
      buckskinRolls,
      sealShare,
      fitPercent.Buckskin,
      shadeCap,
    ),
  );
  // Forced seal brown population: each of the six shades and each modifier by name.
  for (const name of sealBrownNames) {
    checks.push(
      makeCheck(
        `seal ${name}`,
        data.seal.get(name) ?? 0,
        sealRolls,
        sealExpectedShare.plain,
        sealFamilyPercent,
        shadeCap,
      ),
    );
  }
  for (const name of sealModifierNames) {
    checks.push(
      makeCheck(
        `seal modifier ${name}`,
        data.seal.get(name) ?? 0,
        sealRolls,
        sealExpectedShare[name],
        sealFamilyPercent,
        shadeCap,
      ),
    );
  }
  return checks;
}

describe('North Swedish Horse coat colors (Equoria-hxur5, Equoria-eku31)', () => {
  let profile;
  let breedName;
  let data;
  let checks;

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'North Swedish Horse.txt'));
    data = runStreams(profile, seeds);
    checks = buildChecks(data);
  }, 280000);

  const expectWithin = predicate => {
    const failed = checks.filter(check => predicate(check) && check.deviation >= check.tolerance);
    expect(failed.map(check => [check.label, check.measured, check.expected, check.tolerance])).toEqual([]);
  };

  it('reads its own seed file: the parsed breed name is exactly North Swedish Horse', () => {
    expect(breedName).toBe('North Swedish Horse');
  });

  it('stores the unchanged weights exactly and the new Grey weights', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.995, 'G/g': 0.005 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2083, 'E/e': 0.45, 'E/E': 0.3417 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.4079,
      'A/a': 0.1407,
      'A/A': 0.2626,
      'A/At': 0.1326,
      'At/At': 0.0166,
      'At/a': 0.0355,
      'A+/A': 0.0027,
      'A+/a': 0.0014,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.9546, 'n/Cr': 0.0444, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd2/nd2': 0.96, 'D/nd2': 0.04 });
  });

  it('keeps the seed to base color, cream, dun and rare Grey, with no roan, silver, champagne or pinto', () => {
    const open = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2', 'D/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Cremello Dun',
      'Dunalino',
      'Dunskin',
      'Grulla',
      'Palomino',
      'Perlino',
      'Perlino Dun',
      'Red Dun',
      'Seal Brown',
      'Seal Brown Dunskin',
      'Seal Buckskin',
      'Seal Dun',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Smoky Grulla',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });

  it('names every founder from the listed coats only, with no other pattern, on any seed', () => {
    expect([...data.enumerated].sort()).toEqual(everyName);
    const known = new Set(everyName);
    expect([...data.allNames].filter(name => !known.has(name))).toEqual([]);
    expect([...data.flags]).toEqual([]);
    expect(data.categoryMismatches).toBe(0);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect(data.allNames.has('Wild Bay')).toBe(true);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...data.wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('names a horse with two Creams by a name of two Creams, and no other', () => {
    expect(data.families.TwoCreams.horses).toBeGreaterThan(0);
    expect([...data.families.TwoCreams.counts.keys()].filter(name => !twoCreamNames.includes(name))).toEqual([]);
  });

  it('rolls Grey on 0.5 percent of founders (halving or doubling the weight fails) and every Grey genotype shows a Grey coat', () => {
    expectWithin(check => check.label === 'family Grey');
    const grey = checks.find(check => check.label === 'family Grey');
    expect(grey.tolerance).toBeLessThan(0.04);
    expect(data.greyHorses).toBeGreaterThan(0);
    expect(data.genotypes['G/g']).toBe(data.greyHorses);
    expect(data.greyNames.length).toBe(2 * greyNameRolls);
    expect(data.greyNames.every(([name, isGrey]) => isGrey && greyNames.includes(name))).toBe(true);
    expect(new Set(data.greyNames.map(([name]) => name)).size).toBe(greyNames.length);
  });

  it('rolls bay, chestnut, black, smoky black, palomino, buckskin and dun at the fitted shares of the whole breed', () => {
    expectWithin(check => check.label.startsWith('family '));
    // the documented cream cost keeps palomino and buckskin within a quarter point of the bead; Grey costs 0.5 point
    expect(Math.abs(fitPercent.Bay - 43)).toBeLessThan(0.4);
    expect(Math.abs(fitPercent.Chestnut - 19)).toBeLessThan(0.3);
    expect(Math.abs(fitPercent.Black + fitPercent.SmokyBlack - 31)).toBeLessThan(0.3);
    expect(Math.abs(fitPercent.Palomino - 1)).toBeLessThan(0.25);
    expect(Math.abs(fitPercent.Buckskin - 2)).toBeLessThan(0.25);
    expect(Math.abs(dunPercent - 4)).toBeLessThan(0.1);
  });

  it('rolls every dun coat of every base at its share (dun 3.98), with the three base duns and the cream duns', () => {
    expectWithin(check => check.label.startsWith('dun '));
    for (const name of ['Bay Dun', 'Red Dun', 'Grulla', 'Dunalino', 'Dunskin', 'Smoky Grulla', 'Seal Dun']) {
      expect([name, data.dun.has(name)]).toEqual([name, true]);
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(data.families.Bay.horses).toBeGreaterThan(300000);
    expectWithin(check => check.label.startsWith('shade ') && /Bay/.test(check.label));
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together)', () => {
    expect(data.families.Chestnut.horses).toBeGreaterThan(150000);
    expectWithin(check => check.label.startsWith('shade ') && /Chestnut/.test(check.label));
  });

  it('rolls the black shades at 0.77 / 0.23 of the plain black horses (Smoky Black takes the cream share)', () => {
    expect(data.families.Black.horses).toBeGreaterThan(250000);
    expectWithin(check => check.label.startsWith('shade ') && /Black/.test(check.label));
    expect([...data.families.SmokyBlack.counts.keys()]).toEqual(['Smoky Black']);
    // no black coat is a seal brown: At/a is seal brown, only a/a is black
    expect([...data.families.Black.counts.keys()].every(name => blackNames.includes(name))).toBe(true);
  });

  it("rolls the palomino shades at the bead's split on the forced palomino stream", () => {
    expect([...data.palomino.keys()].every(name => palominoNames.includes(name))).toBe(true);
    expectWithin(check => check.label.startsWith('shade ') && /Palomino/.test(check.label));
  });

  it("rolls the buckskin shades at the bead's split, and Seal Buckskin inside it, on the forced buckskin stream", () => {
    expect(
      [...data.buckskin.keys()].every(name => [...buckskinNames, 'Seal Buckskin', 'Wild Buckskin'].includes(name)),
    ).toBe(true);
    expectWithin(check => check.label.startsWith('shade ') && /Buckskin/.test(check.label));
    expectWithin(check => check.label === 'Seal Buckskin inside Buckskin');
  });

  it('rolls seal brown inside bay (8.8 percent of it) and never as a black coat', () => {
    expectWithin(check => check.label === 'Seal Brown inside Bay');
  });

  it('rolls the six seal brown shades evenly and every seal brown modifier by its own name', () => {
    expect([...data.seal.keys()].sort()).toEqual([...sealBrownNames, ...sealModifierNames].sort());
    expectWithin(check => check.label.startsWith('seal '));
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key } of shadeChecks) {
      const { tolerance } = checks.find(check => check.label === `shade ${names.join(' + ')}`);
      expect(tolerance).toBeLessThanOrEqual(shadeCap);
      const weights = profile.shadeBias[family];
      const scale = fitPercent[family] * keptOfGroup[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });
});
