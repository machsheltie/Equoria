/**
 * Mangalarga Marchador classic Roan (Rosilha), one copy, about 1 in 200 founders (Equoria-9mc2v, Q-DESK-681 A). Targets are game
 * estimates, never observations, never shown to players. This is the Marchador (the seed file Mangalarga Marchador.txt), not the
 * Paulista Mangalarga, which has its own seed and test.
 *
 * Evidence: three Mangalarga Marchador roan horses were typed RN1 (MDPI Animals 15(12):1705, 2025, Tables 2-3), so the gene is known from
 * a few registered horses and no census; Q-DESK-681 A gives that a very rare roll of about 1 in 200 founders. The 2006 ABCCMM count
 * (n = 327,694, rosilha 1.60 percent, sbmaonline eq002.pdf p3) is too old and uncertain to set a rate, so the seed does not move toward it.
 * Old contract (seed before this bead): Rn_Roan allowed rn/rn only, weight 1.0, so no founder was roan. New contract: allowed
 * rn/rn and Rn/rn; weights rn/rn 0.995, Rn/rn 0.005 (0.5 percent carriers). No two-copy Rn/Rn founder, no lethal genetics. Grey
 * (g/g 0.55, G/g 0.35, G/G 0.10, 45 percent grey) and Tobiano (5 percent) are unchanged and coexist (independent loci), and Grey hides
 * roan, so the visible Roan family is 0.275 percent of founders (0.5 percent x the 55 percent that are not grey). Nothing else
 * moves: every other weight, the shade tables, white markings, modifiers, gait data, ratings and temperaments keep their values.
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed; this test covers starting horses only.
 *
 * Statistics: four seeded streams through the real generator and namer, each on its own seed pair (genotype, shade), plus one
 * selectShade stream per shadeBias family (seed 20262409, one shared generator):
 *   whole           1,000,000 rolls, the seed as it is;
 *   rare              800,000 rolls, Grey off and Roan, Cream and Pearl each forced to "absent or one copy" at one half;
 *   seal              900,000 rolls, forced Seal Brown loci (Grey off, E/e or E/E, At/a or At/At, nothing else): each shade at 1/6;
 *   sealModifiers     900,000 rolls, forced Seal Brown loci with Roan 14, Cream 15 and Pearl 15 percent, so every Seal Brown
 *                     modifier (Seal Brown Roan, Seal Brown Pearl Cream, Seal Buckskin) rolls in its own named check.
 * Every expected share is hard-coded in percent of its stream, measured by exact enumeration of the genotype weights (including the
 * Tobiano and Sabino loci, which move the genotype hash that splits Dark and Liver Chestnut) through the real generator, namer and shade
 * slots; never read from the seed under test. A tolerance is the smaller of its cap (0.15 points for a coat or shade, 0.3 for a
 * family, grey share or genotype, 0.05 for the 0.5 percent carrier and the visible Roan family) and 4.2 sampling deviations of its
 * own share; the last test fails when any check is under 4 sampling deviations. Seeds are arbitrary and fixed before any run.
 *
 * MEASURED coverage table (every family with a shadeBias entry in the seed, founder share by exact enumeration; tolerance 0.15 points
 * and sd multiple 4.0 or more for every row; "worst, five other seeds" is the largest |measured - expected| over the seed bases
 * 7101, 8201, 9301, 11401 and 12501, each a full set of the streams above, in points and in sampling deviations; "own seeds" is
 * the same for this file's seeds):
 *   family (shades)            founder share  stream                        rolls       own seeds             worst, five other seeds
 *   Chestnut (3)               15.268%         selectShade family            1,800,000   0.0379 (1.04 sd)      0.0472 (1.38 sd)
 *   Bay (3)                    20.863%         selectShade family            1,800,000   0.0118 (0.34 sd)      0.0576 (1.58 sd)
 *   Seal Brown (7)              3.363%         selectShade family + seal       900,000   0.0438 (1.19 sd)      0.0988 (2.68 sd)
 *   Black (2)                  11.400%         selectShade family            1,800,000   0.0009 (0.02 sd)      0.0562 (1.51 sd)
 *   Palomino (3)                1.138%         selectShade family            1,800,000   0.0494 (1.45 sd)      0.0969 (2.84 sd)
 *   Buckskin (3)                1.555%         selectShade family            1,800,000   0.0597 (1.63 sd)      0.0371 (1.09 sd)
 *   Smoky Black (1)             0.850%         selectShade family            1,800,000   exact (all one shade) exact
 *   Bay Pearl (3)               0.021%         selectShade family            1,800,000   0.0470 (1.38 sd)      0.0536 (1.47 sd)
 *   Chestnut Pearl (3)          0.015%         selectShade family            1,800,000   0.0468 (1.37 sd)      0.0879 (2.57 sd)
 *   Black Pearl (3)             0.011%         selectShade family            1,800,000   0.0612 (1.79 sd)      0.0436 (1.28 sd)
 *   Palomino Pearl (3)          0.012%         selectShade family            1,800,000   0.0923 (2.70 sd)      0.0738 (2.02 sd)
 *   Buckskin Pearl (3)          0.016%         selectShade family            1,800,000   0.0446 (1.31 sd)      0.0861 (2.52 sd)
 *   Smoky Black Pearl (3)       0.009%         selectShade family            1,800,000   0.0372 (1.02 sd)      0.0433 (1.19 sd)
 *   Roan family, new (6 names)  0.275%          whole (cap 0.05)              1,000,000   0.0041 (0.78 sd)      0.0063 (1.20 sd)
 *   Roan family inside forced   37.5%           rare                            800,000   0.0254 (0.47 sd)      0.0498 (0.92 sd)
 *   Seal Brown modifiers       Roan 13.685%     sealModifiers                   900,000   0.0764 (2.37 sd)      0.0753 (2.33 sd)
 *   every coat, whole breed    35 coats         whole                         1,000,000   0.0610 (2.55 sd)      0.0854 (3.53 sd)
 *   every coat, rare stream    34 coats         rare                            800,000   0.0383 (2.07 sd)      0.0169 (3.11 sd)
 *   Seal Brown, each of 6      16.6667% each    seal                            900,000   0.0466 (1.26 sd)      0.0822 (2.23 sd)
 *   genotypes (25 pairs)       as seeded        whole                         1,000,000   0.1106 (2.41 sd)      0.0648 (2.34 sd)
 * Palomino, Buckskin and Smoky Black Pearl roll on a founder only through Cream plus Pearl; Bay, Chestnut and Black Pearl need two
 * Pearl copies, which are rare, so their tables are checked by selectShade. Seal Buckskin has no shadeBias entry
 * (0.2506 percent of founders), so it is a named check in the whole stream and in sealModifiers. Every seal brown modifier the namer
 * can produce here has its own named check (Seal Brown Roan, Seal Brown Pearl Cream, Seal Buckskin); Seal Dun and Seal Brown
 * Dunskin cannot roll because D_Dun allows no true dun pair (nd1/nd2 is not dun); Seal Perlino, Seal Perlino Pearl and Seal Pearl need two
 * copies and are in the two groups below. Name lists include every name the profile rolls on any seed (the stream also fails on
 * an unlisted name). Doubling or halving the 0.005 weight moves the Rn/rn share by 0.25 to 0.5 points, five to ten times its
 * tolerance, so it fails (tested below); on the old seed the Roan genotype, allowed-pair, family and name checks all fail.
 *
 * Documented cost (Q-DESK-681 A): visible Roan stays at 0.275 percent of founders, far under the 2006 registry figure of 1.60 percent,
 * because a rate from one old count is not set here; Rosilha is present, rare, and typed by gene.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams and two Pearls are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it
 * authorizes changing this test). Old contract: a new horse has at most one Cream and one Pearl, two are for foals. New
 * contract: a new horse can have two Creams (0.13 percent) or two Pearls (0.1 percent), taken from the share of one copy
 * (6.87 and 0.9 percent), so the totals of 7 percent Cream and 1 percent Pearl carriers stay.
 * In the whole stream a color with one Cream is 98.14 percent of what it was and a color without Cream 99.9 percent, so
 * the visible Roan family is 0.2742 percent of founders. Fourteen names of two Creams or two Pearls are new in wholeNames, each
 * expected at least once, and the two groups have a share of their own; the rarer names are in the group and proven from the
 * genes. Bay (0.021), Chestnut (0.015) and Black Pearl (0.011 percent) do roll on a founder, and so do Seal Perlino and Seal
 * Pearl. The forced streams fix Cream and Pearl at no or one copy, as before, so their shares do not change.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesWithPearls } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mangalarga Marchador.txt');
const sigmas = 4.2;
const rareCap = 0.05;
const shadeCap = 0.15;
const familyCap = 0.3;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, shade) and the loci it forces (weights normalised by the generator).
const streams = {
  whole: { rolls: 1000000, seeds: [20262401, 20262402], forced: {} },
  rare: {
    rolls: 800000,
    seeds: [20262403, 20262404],
    forced: {
      G_Gray: { 'g/g': 1 },
      Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.5 },
    },
  },
  seal: {
    // Equoria-j6cg4: 1013000 rolls, not 900000: at one sixth each the old size gave 3.8 sampling deviations.
    rolls: 1013000,
    seeds: [20262405, 20262406],
    forced: {
      G_Gray: { 'g/g': 1 },
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Prl_Pearl: { 'n/n': 1 },
    },
  },
  sealModifiers: {
    rolls: 900000,
    seeds: [20262407, 20262408],
    forced: {
      G_Gray: { 'g/g': 1 },
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 0.85, 'n/Cr': 0.15 },
      Rn_Roan: { 'rn/rn': 0.86, 'Rn/rn': 0.14 },
      Prl_Pearl: { 'n/n': 0.85, 'n/prl': 0.15 },
    },
  },
};

// Hard-coded expectations, percent of the stream (measured by exact enumeration of the genotype weights through the real
// generator, namer and shade slots; never read from the seed under test).
const grayShare = 45;
const wholeNames = [
  ['Standard Bay', 10.1235],
  ['Fading Black', 5.69446],
  ['Nonfading Black', 5.69446],
  ['Red Chestnut', 4.88096],
  ['Standard Chestnut', 4.42337],
  ['Mahogany Bay', 3.30563],
  ['Blood Bay', 2.47922],
  ['Copper Bay', 1.85942],
  ['Golden Bay', 1.85942],
  ['Light Chestnut', 1.67783],
  ['Dark Chestnut', 1.60157],
  ['Liver Chestnut', 1.60157],
  ['Golden Chestnut', 1.06771],
  ['Honey Bay', 1.03301],
  ['Smoky Black', 0.83373],
  ['Classic Buckskin', 0.6806],
  ['Black Seal Brown', 0.55995],
  ['Chocolate Seal Brown', 0.55995],
  ['Dark Seal Brown', 0.55995],
  ['Light Seal Brown', 0.55995],
  ['Mahogany Seal Brown', 0.55995],
  ['Standard Seal Brown', 0.55995],
  ['Golden Buckskin', 0.42348],
  ['Classic Palomino', 0.39081],
  ['Golden Palomino', 0.27915],
  ['Buttermilk Buckskin', 0.25711],
  ['Seal Buckskin', 0.24595],
  ['Wild Bay', 0.18151],
  ['Light Palomino', 0.16749],
  ['Copper Buckskin', 0.15124],
  ['Dark Palomino', 0.13399],
  ['Bay Roan', 0.10473],
  ['Chocolate Palomino', 0.08933],
  ['Red Roan', 0.07665],
  ['Blue Roan', 0.06142],
  ['Isabella Palomino', 0.05583],
  ['Perlino', 0.02862],
  ['Cremello', 0.02124],
  ['Bay Pearl', 0.02079],
  ['Seal Brown Roan', 0.01812],
  ['Smoky Cream', 0.01586],
  ['Buckskin Pearl', 0.01535],
  ['Chestnut Pearl', 0.01527],
  ['Wild Buckskin', 0.01329],
  ['Black Pearl', 0.0114],
  ['Palomino Pearl', 0.01134],
  ['Smoky Black Pearl', 0.00846],
  ['Buckskin Roan', 0.00767],
  ['Palomino Roan', 0.00561],
  ['Seal Perlino', 0.00468],
  ['Seal Pearl', 0.00338],
  ['Seal Brown Pearl Cream', 0.0025],
  ['Perlino Pearl', 0.00029],
  ['Wild Perlino', 0.00025],
  ['Cremello Pearl', 0.00021],
  ['Wild Bay Pearl', 0.00018],
  ['Smoky Cream Pearl', 0.00016],
  ['Perlino Roan', 0.00015],
  ['Wild Buckskin Pearl', 0.00013],
];
const rareNames = [
  ['Bay Roan', 10.248],
  ['Buckskin Pearl', 10.20338],
  ['Blue Roan', 8.4],
  ['Red Roan', 7.5],
  ['Palomino Pearl', 7.5],
  ['Smoky Black Pearl', 5.6],
  ['Buckskin Roan', 5.124],
  ['Standard Bay', 4.97779],
  ['Palomino Roan', 3.75],
  ['Fading Black', 2.8],
  ['Nonfading Black', 2.8],
  ['Smoky Black', 2.8],
  ['Seal Brown Roan', 2.478],
  ['Red Chestnut', 2.4],
  ['Classic Buckskin', 2.28572],
  ['Standard Chestnut', 2.175],
  ['Seal Brown Pearl Cream', 1.652],
  ['Mahogany Bay', 1.6254],
  ['Golden Buckskin', 1.42223],
  ['Classic Palomino', 1.3125],
  ['Blood Bay', 1.21905],
  ['Golden Palomino', 0.9375],
  ['Copper Bay', 0.91429],
  ['Golden Bay', 0.91429],
  ['Buttermilk Buckskin', 0.86349],
  ['Light Chestnut', 0.825],
  ['Dark Chestnut', 0.7875],
  ['Liver Chestnut', 0.7875],
  ['Seal Buckskin', 0.826],
  ['Light Palomino', 0.5625],
  ['Golden Chestnut', 0.525],
  ['Copper Buckskin', 0.50794],
  ['Honey Bay', 0.50794],
  ['Dark Palomino', 0.45],
  ['Chocolate Palomino', 0.3],
  ['Black Seal Brown', 0.27533],
  ['Chocolate Seal Brown', 0.27533],
  ['Dark Seal Brown', 0.27533],
  ['Light Seal Brown', 0.27533],
  ['Mahogany Seal Brown', 0.27533],
  ['Standard Seal Brown', 0.27533],
  ['Isabella Palomino', 0.1875],
  ['Wild Bay', 0.08925],
  ['Wild Buckskin', 0.04462],
  ['Wild Buckskin Pearl', 0.04462],
];
const sealModifierNames = [
  ['Seal Brown Roan', 13.685],
  ['Black Seal Brown', 12.1833],
  ['Chocolate Seal Brown', 12.1833],
  ['Dark Seal Brown', 12.1833],
  ['Light Seal Brown', 12.1833],
  ['Mahogany Seal Brown', 12.1833],
  ['Standard Seal Brown', 12.1833],
  ['Seal Buckskin', 10.965],
  ['Seal Brown Pearl Cream', 2.25],
];
const roanNames = ['Bay Roan', 'Blue Roan', 'Buckskin Roan', 'Palomino Roan', 'Red Roan', 'Seal Brown Roan'];
const sealShades = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const roanFamilyShares = { whole: 0.2742, rare: 37.5, sealModifiers: 13.685 };
const sealNames = ['Seal Brown Roan', 'Seal Brown Pearl Cream', 'Seal Buckskin', ...sealShades];
// Every name of a new horse with two Creams, and of one with two Pearls and no Cream, that is not gray. wholeNames asks for
// each one expected at least once in the whole stream; the others are in the shares of the two groups.
const twoCreamNames = [
  'Cremello',
  'Cremello Pearl',
  'Perlino',
  'Perlino Pearl',
  'Perlino Roan',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Smoky Cream',
  'Smoky Cream Pearl',
  'Wild Perlino',
  'Wild Perlino Pearl',
];
const twoPearlNames = [
  'Bay Pearl',
  'Black Pearl',
  'Black Pearl Roan',
  'Chestnut Pearl',
  'Chestnut Pearl Roan',
  'Seal Pearl',
  'Wild Bay Pearl',
];
const twoCopyFamilies = [
  { label: 'two Creams', names: twoCreamNames, percent: 0.0715 },
  { label: 'two Pearls', names: twoPearlNames, percent: 0.05115 },
];
const genotypeShares = [
  ['E_Extension', 'e/e', 30],
  ['E_Extension', 'E/e', 42],
  ['E_Extension', 'E/E', 28],
  ['A_Agouti', 'a/a', 32],
  ['A_Agouti', 'A/a', 33.26],
  ['A_Agouti', 'A/A', 16.47],
  ['A_Agouti', 'A+/A', 0.17],
  ['A_Agouti', 'A+/a', 0.34],
  ['A_Agouti', 'A/At', 8.32],
  ['A_Agouti', 'At/At', 1.04],
  ['A_Agouti', 'At/a', 8.4],
  ['Cr_Cream', 'n/n', 93],
  ['Cr_Cream', 'n/Cr', 6.87],
  ['Cr_Cream', 'Cr/Cr', 0.13],
  ['D_Dun', 'nd1/nd1', 10],
  ['D_Dun', 'nd1/nd2', 15],
  ['D_Dun', 'nd2/nd2', 75],
  ['G_Gray', 'g/g', 55],
  ['G_Gray', 'G/g', 35],
  ['G_Gray', 'G/G', 10],
  ['TO_Tobiano', 'to/to', 95],
  ['TO_Tobiano', 'TO/to', 5],
  ['SB1_Sabino1', 'n/n', 95],
  ['SB1_Sabino1', 'SB1/n', 5],
  ['Prl_Pearl', 'n/n', 99],
  ['Prl_Pearl', 'n/prl', 0.9],
  ['Prl_Pearl', 'prl/prl', 0.1],
];
const flagShares = [
  ['hasTobiano', 5],
  ['hasSabino', 5],
];
const neverFlags = ['hasFrameOvero', 'hasSplash', 'isAppaloosa', 'isBrindle', 'isWhite'];

// Every family that had a shadeBias entry before Equoria-j6cg4 and its hard-coded shade shares (percent of the family). The engine scales a
// weight map of multiples of 0.05 to ten slots, so 0.3 / 0.4 / 0.3 are 3, 4, 3 slots; Seal Brown is six equal slots.
const thirds = [
  ['light', 30],
  ['standard', 40],
  ['dark', 30],
];
const families = {
  // Equoria-j6cg4: every shade of each color; Dark and Liver Chestnut share the one dark shade.
  Chestnut: [
    ['standard', 29],
    ['medium', 32],
    ['light', 11],
    ['golden', 7],
    ['dark', 21],
  ],
  Bay: [
    ['standard', 49],
    ['light', 9],
    ['blood', 12],
    ['copper', 9],
    ['dark', 16],
    ['honey', 5],
  ],
  'Seal Brown': ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'].map(s => [s, 100 / 6]),
  Black: [
    ['standard', 50],
    ['faded', 50],
  ],
  Palomino: [
    ['standard', 35],
    ['golden', 25],
    ['light', 15],
    ['dark', 12],
    ['chocolate', 8],
    ['isabella', 5],
  ],
  Buckskin: [
    ['standard', 45],
    ['golden', 28],
    ['cream', 17],
    ['copper', 10],
  ],
  'Smoky Black': [['standard', 100]],
  'Bay Pearl': thirds,
  'Chestnut Pearl': thirds,
  'Black Pearl': thirds,
  'Palomino Pearl': thirds,
  'Buckskin Pearl': thirds,
  'Smoky Black Pearl': thirds,
};
const familyRolls = 1800000;
const sealFamilyRolls = 1013000;
const familyStreamSeed = 20262409;

// Forced-loci founders: every roan coat the profile can produce, named by its own check.
const forcedBase = {
  E_Extension: 'E/e',
  A_Agouti: 'a/a',
  G_Gray: 'g/g',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  Rn_Roan: 'rn/rn',
  Prl_Pearl: 'n/n',
};
const forcedRoanNames = [
  ['Blue Roan', { Rn_Roan: 'Rn/rn' }],
  ['Bay Roan', { A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' }],
  ['Red Roan', { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' }],
  ['Seal Brown Roan', { A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' }],
  ['Buckskin Roan', { A_Agouti: 'A/a', Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' }],
  ['Palomino Roan', { E_Extension: 'e/e', Cr_Cream: 'n/Cr', Rn_Roan: 'Rn/rn' }],
];
const forcedRolls = 300;

const forcedProfile = (profile, forced) => {
  const copy = JSON.parse(JSON.stringify(profile));
  for (const [locus, weights] of Object.entries(forced)) {
    copy.alleleWeights[locus] = weights;
  }
  return copy;
};
const flagNames = ['hasFrameOvero', 'hasSabino', 'hasSplash', 'hasTobiano', 'isAppaloosa', 'isBrindle', 'isWhite'];
const runStream = (profile, { rolls, seeds, forced }) => {
  const use = forcedProfile(profile, forced);
  const rng = seededRng(seeds[0]);
  const shadeRng = seededRng(seeds[1]);
  const names = new Map();
  const genotypes = new Map();
  const flags = new Map();
  let offList = 0;
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(use, rng);
    const phenotype = namedBreedPhenotype(genotype, use, shadeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
      const key = `${locus} ${pair}`;
      genotypes.set(key, (genotypes.get(key) ?? 0) + 1);
    }
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
    }
    const name = phenotype.isGrey ? 'GREY' : phenotype.colorName;
    names.set(name, (names.get(name) ?? 0) + 1);
  }
  return { rolls, names, genotypes, flags, offList };
};
const shareOf = (stream, names) => (names.reduce((sum, n) => sum + (stream.names.get(n) ?? 0), 0) / stream.rolls) * 100;
const near = (label, share, percent, rolls, cap) =>
  expect([label, Math.abs(share - percent) < shareTolerance(percent, rolls, cap)]).toEqual([label, true]);

describe('Mangalarga Marchador classic Roan (Equoria-9mc2v)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let seal;
  let sealModifiers;
  const familyCounts = {};

  beforeAll(() => {
    ({
      name: breedName,
      profile,
      defaultTrait,
    } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mangalarga Marchador.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    seal = runStream(profile, streams.seal);
    sealModifiers = runStream(profile, streams.sealModifiers);
    const familyRng = seededRng(familyStreamSeed);
    for (const [family, shades] of Object.entries(families)) {
      const rolls = family === 'Seal Brown' ? sealFamilyRolls : familyRolls;
      const counts = new Map();
      for (let i = 0; i < rolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        counts.set(shade, (counts.get(shade) ?? 0) + 1);
      }
      familyCounts[family] = { counts, rolls, expected: shades };
    }
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Mangalarga Marchador, and only listed genotypes roll', () => {
    expect(breedName).toBe('Mangalarga Marchador');
    expect(defaultTrait).toBe('Gaited');
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
    expect(whole.offList + rare.offList + seal.offList + sealModifiers.offList).toBe(0);
  });

  it('allows classic Roan as one copy only, two Creams and two Pearls, and no lethal founder genetics', () => {
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n', 'n/prl', 'prl/prl']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
      }
    }
    for (const stream of [whole, rare, seal, sealModifiers]) {
      expect(stream.genotypes.get('Rn_Roan Rn/Rn') ?? 0).toBe(0);
    }
  });

  it('moves only the Roan weights (rn/rn 1 -> 0.995, Rn/rn 0.005) and leaves every other weight, the totals of Cream and Pearl and every marking alone', () => {
    const w = profile.alleleWeights;
    expect(w.Rn_Roan).toEqual({ 'rn/rn': 0.995, 'Rn/rn': 0.005 });
    expect(w.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(w.A_Agouti).toEqual({
      'a/a': 0.32,
      'A/a': 0.3326,
      'A/A': 0.1647,
      'A/At': 0.0832,
      'At/At': 0.0104,
      'At/a': 0.084,
      'A+/A': 0.0017,
      'A+/a': 0.0034,
    });
    expect(w.Cr_Cream).toEqual({ 'n/n': 0.93, 'n/Cr': 0.0687, 'Cr/Cr': 0.0013 });
    expect(w.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(w.G_Gray).toEqual({ 'g/g': 0.55, 'G/g': 0.35, 'G/G': 0.1 });
    expect(w.TO_Tobiano).toEqual({ 'to/to': 0.95, 'TO/to': 0.05 });
    expect(w.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
    expect(w.Prl_Pearl).toEqual({ 'n/n': 0.99, 'n/prl': 0.009, 'prl/prl': 0.001 });
    expect(w.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.markingBias.face).toEqual({ none: 0.32, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.28,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.2,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.1, pangare: 0.08, rabicano: 0.05 });
    expect(profile.ratingProfiles.gaitedGaitRegistry).toEqual(['Marcha Batida', 'Marcha Picada']);
    expect(profile.ratingProfiles.gaits.gaiting).toEqual({ mean: 84, stdDev: 8 });
  });

  it('rolls every genotype, Roan included, at its seed weight on the whole breed', () => {
    const rolled = [...genotypeShares, ['Rn_Roan', 'rn/rn', 99.5], ['Rn_Roan', 'Rn/rn', 0.5]];
    for (const [locus, pair, percent] of rolled) {
      const share = ((whole.genotypes.get(`${locus} ${pair}`) ?? 0) / whole.rolls) * 100;
      near(`${locus} ${pair}`, share, percent, whole.rolls, percent < 1 ? rareCap : familyCap);
    }
  });

  it('rolls Tobiano and Sabino at 5 percent each, and never Frame, Splash, Appaloosa, Brindle or White', () => {
    for (const [flag, percent] of flagShares) {
      near(flag, ((whole.flags.get(flag) ?? 0) / whole.rolls) * 100, percent, whole.rolls, familyCap);
    }
    for (const flag of neverFlags) {
      expect([flag, whole.flags.get(flag) ?? 0, rare.flags.get(flag) ?? 0, seal.flags.get(flag) ?? 0]).toEqual([
        flag,
        0,
        0,
        0,
      ]);
    }
  });

  it('rolls gray at 45 percent and the visible Roan family at 0.2742 percent of founders (0.5 percent carriers, grey hides roan)', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    near('roan family', shareOf(whole, roanNames), roanFamilyShares.whole, whole.rolls, rareCap);
  });

  it('rolls every coat of the whole breed within its tolerance (0.15 points at most)', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
    const known = new Set([...wholeNames.map(([name]) => name), ...twoCreamNames, ...twoPearlNames]);
    expect([...whole.names.keys()].filter(name => name !== 'GREY' && !known.has(name))).toEqual([]);
  });

  it('sells exactly these colors with two Creams or with two Pearls, each group at its share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    expect(namesWithPearls(profile, 'prl/prl')).toEqual(twoPearlNames);
    expect(namesWithPearls(profile, 'n/prl').filter(name => name.includes('Pearl'))).toEqual([]);
    for (const { label, names, percent } of twoCopyFamilies) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat the rare-gene stream (Roan, Cream and Pearl each half) can name, and its Roan family', () => {
    for (const [name, percent] of rareNames) {
      near(`rare ${name}`, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    near('rare roan family', shareOf(rare, roanNames), roanFamilyShares.rare, rare.rolls, familyCap);
    expect([...rare.names.keys()].filter(name => !rareNames.some(([n]) => n === name))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    for (const name of sealShades) {
      near(name, shareOf(seal, [name]), 100 / 6, seal.rolls, shadeCap);
    }
    expect([...seal.names.keys()].filter(name => !sealShades.includes(name))).toEqual([]);
  });

  it('rolls every Seal Brown modifier by its own name (Seal Brown Roan, Seal Brown Pearl Cream, Seal Buckskin) and every shade', () => {
    for (const [name, percent] of sealModifierNames) {
      near(`seal modifiers ${name}`, shareOf(sealModifiers, [name]), percent, sealModifiers.rolls, shadeCap);
    }
    near(
      'seal roan family',
      shareOf(sealModifiers, roanNames),
      roanFamilyShares.sealModifiers,
      sealModifiers.rolls,
      familyCap,
    );
    expect([...sealModifiers.names.keys()].filter(name => !sealNames.includes(name))).toEqual([]);
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of profile.allowedAlleles.Cr_Cream) {
        for (const Prl_Pearl of profile.allowedAlleles.Prl_Pearl) {
          for (const D_Dun of profile.allowedAlleles.D_Dun) {
            for (const roanShows of [false, true]) {
              const genotype = {
                E_Extension: 'E/e',
                A_Agouti,
                Cr_Cream,
                Prl_Pearl,
                Sdp_Snowdrop: 'n/n',
                Sun_Sunshine: 'n/n',
                D_Dun,
                Z_Silver: 'n/n',
                Ch_Champagne: 'n/n',
                MFSD12_Mushroom: 'N/N',
              };
              expect(getBaseColor(genotype)).toBe('sealBrown');
              named.add(dilutedColorName(genotype, roanShows));
            }
          }
        }
      }
    }
    const checked = new Set([
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Brown Pearl Cream',
      'Seal Buckskin',
      'Seal Pearl',
      'Seal Perlino',
      'Seal Perlino Pearl',
    ]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it.each(forcedRoanNames)('names a one-copy Roan founder %s from forced loci, on every roll', (name, loci) => {
    const rng = seededRng(20262410);
    const seen = new Set();
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, ...loci };
      seen.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
    }
    expect([name, [...seen]]).toEqual([name, [name]]);
  });

  it('hides Roan under Grey: a Grey Roan carrier is named by its Grey coat', () => {
    const rng = seededRng(20262411);
    for (let i = 0; i < forcedRolls; i++) {
      const genotype = { ...generateGenotype(profile, rng), ...forcedBase, G_Gray: 'G/g', Rn_Roan: 'Rn/rn' };
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      expect(phenotype.isGrey).toBe(true);
      expect(phenotype.colorName).toMatch(/Grey$/);
    }
  });

  it.each(Object.keys(families))('keeps every %s shade within 0.15 points of its seed share', family => {
    const { counts, rolls, expected } = familyCounts[family];
    expect([...counts.keys()].sort()).toEqual(expected.map(([shade]) => shade).sort());
    for (const [shade, percent] of expected) {
      if (percent === 100) {
        expect([`${family} ${shade}`, counts.get(shade)]).toEqual([`${family} ${shade}`, rolls]);
      } else {
        near(`${family} ${shade}`, ((counts.get(shade) ?? 0) / rolls) * 100, percent, rolls, shadeCap);
      }
    }
  });

  it('would fail on a 0.05 weight shift: halving or doubling Rn/rn, or moving the weight 0.05, is far outside tolerance', () => {
    const tolerance = shareTolerance(0.5, whole.rolls, rareCap);
    for (const wrong of [0.25, 1, 0.55, 0]) {
      expect([wrong, Math.abs(wrong - 0.5) > tolerance]).toEqual([wrong, true]);
    }
    const roanTolerance = shareTolerance(roanFamilyShares.whole, whole.rolls, rareCap);
    for (const wrong of [0, 0.1375, 0.55]) {
      expect([wrong, Math.abs(wrong - roanFamilyShares.whole) > roanTolerance]).toEqual([wrong, true]);
    }
  });

  it('documents the cost (constants only, Q-DESK-681 A): visible Roan stays far under the 2006 registry figure, which is too old to set a rate', () => {
    const registry2006RosilhaPercent = 1.6;
    const visibleRoan = shareOf(whole, roanNames);
    expect(visibleRoan).toBeLessThan(registry2006RosilhaPercent);
    // one rare step only (1 in 200 founders, Q-DESK-681 A): the seed never moved toward the quoted 1.60 percent
    expect(profile.alleleWeights.Rn_Roan['Rn/rn'] * 100).toBeCloseTo(0.5, 10);
  });

  it('sizes every statistical assertion at four sampling deviations or more', () => {
    const rolled = [...genotypeShares, ['Rn_Roan', 'rn/rn', 99.5], ['Rn_Roan', 'Rn/rn', 0.5]];
    const checks = [
      ...rolled.map(([l, p, percent]) => [l + p, percent, whole.rolls, percent < 1 ? rareCap : familyCap]),
      ...flagShares.map(([flag, percent]) => [flag, percent, whole.rolls, familyCap]),
      ...twoCopyFamilies.map(({ label, percent }) => [label, percent, whole.rolls, familyCap]),
      ['gray', grayShare, whole.rolls, familyCap],
      ['roan family', roanFamilyShares.whole, whole.rolls, rareCap],
      ['rare roan family', roanFamilyShares.rare, rare.rolls, familyCap],
      ['seal roan family', roanFamilyShares.sealModifiers, sealModifiers.rolls, familyCap],
      ...wholeNames.map(([name, percent]) => [name, percent, whole.rolls, shadeCap]),
      ...rareNames.map(([name, percent]) => [`rare ${name}`, percent, rare.rolls, shadeCap]),
      ...sealModifierNames.map(([name, percent]) => [`seal modifiers ${name}`, percent, sealModifiers.rolls, shadeCap]),
      ...sealShades.map(name => [`seal ${name}`, 100 / 6, seal.rolls, shadeCap]),
      ...Object.entries(families).flatMap(([family, shades]) =>
        shades
          .filter(([, percent]) => percent < 100)
          .map(([shade, percent]) => [
            `${family} ${shade}`,
            percent,
            family === 'Seal Brown' ? sealFamilyRolls : familyRolls,
            shadeCap,
          ]),
      ),
    ];
    const multiples = checks.map(([label, percent, rolls, cap]) => [
      label,
      deviationsInTolerance(percent, rolls, cap),
      cap,
    ]);
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    for (const [label, percent, rolls, cap] of checks) {
      expect([label, shareTolerance(percent, rolls, cap) <= cap]).toEqual([label, true]);
    }
  });
});
