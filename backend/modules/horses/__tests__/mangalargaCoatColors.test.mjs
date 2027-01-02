/**
 * Mangalarga coat colors (Equoria-doqnk). Targets are game estimates, never observations, never shown to players.
 *
 * Evidence: Almeida et al., ABCCRM Table 1 (206,428 Mangalarga registered in the Brazilian main studbook, 2010-18 births): visible
 * Chestnut 72.7, Tobiano 12.8, Grey 5.7, Palomino 3.3 and the combined Grulla/Roan bin 0.2 percent. The breed here is the Mangalarga
 * (Paulista), the studbook of that table, not the Mangalarga Marchador. Q-DESK-682 B: move only in the direction the research shows,
 * one 5-point step per family, never to a quoted number; Q-DESK-680 A: the home-country main studbook, purebred only.
 *
 * Old contract (seed before this bead): Chestnut e/e 0.30 (E/e 0.42, E/E 0.28); Gray g/g 0.80, G/g 0.17, G/G 0.03 (20 percent grey);
 * Roan rn/rn 0.93, Rn/rn 0.07; Tobiano to/to 0.95, TO/to 0.05.
 * New contract: Chestnut e/e 0.35 (E/e 0.39, E/E 0.26: the 5 points come from E_ in proportion, so the Agouti split is unchanged);
 * Gray g/g 0.85, G/g 0.13, G/G 0.02 (15 percent grey); Roan rn/rn 0.98, Rn/rn 0.02; Tobiano to/to 0.90, TO/to 0.10 (10 percent
 * tobiano, a typed gene the registry counts as tobiano). Nothing else moves: allowed pairs, True Dun 4 percent, Cream, SB1 6 percent,
 * Pearl 1 percent, markings, modifiers, shades, ratings and temperaments keep their values. Breeding keeps any non-lethal genotype
 * whose alleles belong to the breed; this test covers starting horses only.
 * Founder shares, old -> new (percent, by exact enumeration): grey 20 -> 15; Chestnut family 19.93 -> 26.03; Roan family 5.60 -> 1.70;
 * Dun family 2.97 -> 3.33; Bay 27.23 -> 28.31; Black 14.88 -> 15.47; tobiano 5 -> 10.
 *
 * Documented cost (Q-DESK-682 B, one step per family): the game stays far from the registry in visible Chestnut (about 30 percent of
 * founders show a red-factor coat after the step, against 72.7), in Grey (15, against 5.7) and in Tobiano (10, against 12.8); the Dun
 * family (3.33) still exceeds the 0.2 percent Grulla/Roan bin because True Dun is unchanged: a step down would remove a colour whose
 * only support is the combined bin, and no frequency for separate Buckskin, Dun or Roan is inferred. SB1 (6 percent) and Pearl (1 percent)
 * have no direct registry rate and are left for Dot's research. White markings are not changed (no per-breed answer, no Q-DESK-783 A finding).
 *
 * Statistics: three seeded streams through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole    1,000,000 rolls, the seed as it is;
 *   rare       800,000 rolls, Gray fixed off, and Cream, True Dun, Roan and Pearl each forced to "absent or one copy" at one half, so every
 *              rare family and every combination of them rolls (forced loci);
 *   seal       1,013,000 rolls, forced Seal Brown loci (Gray off, E/e or E/E, At/a or At/At, nothing else), so the six Seal Brown shades
 *              roll at one sixth of the family each.
 * Every expected share is hard-coded in percent of its stream, measured by exact enumeration of the genotype weights through the real
 * generator, the real namer and the real shade slots (never read from the seed under test). Every check's tolerance is the smaller of
 * its cap (0.15 points for a coat, 0.3 for a family, a gray share or a genotype) and 4.2 sampling deviations of its own share; a
 * meta-test fails when any check is under 4 sampling deviations. Seeds: arbitrary and fixed before any run (none chosen to pass).
 * Five other seed sets were also run by script on these three streams (seeds 7101.., 8201.., 9301.., 11401.., 12501..) and all passed:
 * worst deviation 3.67 sampling deviations (0.0357 points, rare Seal Dun); this test's own seed set: worst 2.53 deviations (0.0075 points, Dunskin).
 *
 * Coverage table (tolerance in points; sd multiple is tolerance over the sampling deviation of its own share):
 *   check                              streams (rolls)        count  tolerance        sd multiple
 *   every coat of the whole breed     whole (1.0M)           46     0.003-0.150      4.20-4.20
 *   every coat the rare stream names  rare (0.8M)            45     0.016-0.138      4.20-4.20
 *   Seal Brown, each of 6 shades      seal (0.9M), 16.6667   6      0.150-0.150      4.07-4.07
 *   11 families and gray              whole (1.0M)           12     0.010-0.189      4.20-4.20
 *   rare-stream families              rare (0.8M)            11     0.029-0.227      4.20-4.20
 *   genotypes and flags               whole (1.0M)           28     0.042-0.205      4.20-4.20
 * Families under 5 percent of founders (Dun 3.32, Roan 1.70, Pearl 0.06, Palomino 1.90, Smoky Black 1.13, Buckskin 2.07, Seal Brown
 * 4.56, Seal Buckskin 0.33) are checked by name on the whole stream and again inside the rare or the Seal Brown forced-loci stream, where
 * the rarest checked coat (a Seal Brown shade, 0.10957%) still rolls 500 or more times. Every Seal Brown modifier the namer can produce
 * here has its own named check (Seal Buckskin, Seal Brown Roan, Seal Dun, Seal Brown Dunskin, Seal Brown Pearl Cream); the ones only
 * breeding can name never roll on a founder. Tobiano doubles from 5 to 10 percent: the genotype share and the flag share both fail a
 * 0.05 weight shift (tested below).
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
 * Two Creams and two Pearls are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it
 * authorizes changing this test). Old contract: a new horse has at most one Cream and one Pearl, two are for foals. New
 * contract: a new horse can have two Creams (0.13 percent) or two Pearls (0.1 percent), taken from the share of one copy
 * (6.87 and 0.9 percent), so the totals of 7 percent Cream and 1 percent Pearl carriers stay.
 * In the whole stream a color with one Cream is 98.14 percent of what it was and a color without Cream 99.9 percent; 23
 * names of two Creams or two Pearls are new in wholeNames, each expected at least once, and the two groups have a share of
 * their own. The rarer names are in the group and proven from the genes. The rare and the Seal Brown stream fix Cream and
 * Pearl at no or one copy, as before, so their shares do not change, and no two-copy name may roll there.
 * This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { namesWithPearls } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedsDir = join(here, '..', '..', '..', 'data', 'breeds');
const readBreed = file => parseBreedSourceFile(readFileSync(join(breedsDir, file), 'utf8'), file);
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Each stream: rolls, seeds (genotype, phenotype shade), and the loci it forces (weights normalised by the generator).
const gray = { 'g/g': 1 };
const streams = {
  whole: { rolls: 1000000, seeds: [20261941, 20261942], forced: {} },
  rare: {
    rolls: 800000,
    seeds: [20261943, 20261944],
    forced: {
      G_Gray: gray,
      Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.5 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.5 },
    },
  },
  seal: {
    rolls: 1013000,
    seeds: [20261945, 20261946],
    forced: {
      G_Gray: gray,
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Prl_Pearl: { 'n/n': 1 },
    },
  },
};

// Hard-coded expectations, percent of the stream (measured by exact enumeration of the genotype weights through the real
// generator, namer and shade slots; never read from the seed under test).
const grayShare = 15;
const wholeNames = [
  ['Standard Bay', 13.73651],
  ['Red Chestnut', 8.32114],
  ['Fading Black', 7.72677],
  ['Nonfading Black', 7.72677],
  ['Standard Chestnut', 7.54103],
  ['Mahogany Bay', 4.48539],
  ['Blood Bay', 3.36404],
  ['Light Chestnut', 2.86039],
  ['Dark Chestnut', 2.73037],
  ['Liver Chestnut', 2.73037],
  ['Copper Bay', 2.52303],
  ['Golden Bay', 2.52303],
  ['Golden Chestnut', 1.82025],
  ['Honey Bay', 1.40168],
  ['Bay Dun', 1.17833],
  ['Smoky Black', 1.13128],
  ['Red Dun', 1.08348],
  ['Classic Buckskin', 0.9235],
  ['Black Seal Brown', 0.7598],
  ['Chocolate Seal Brown', 0.7598],
  ['Dark Seal Brown', 0.7598],
  ['Light Seal Brown', 0.7598],
  ['Mahogany Seal Brown', 0.7598],
  ['Standard Seal Brown', 0.7598],
  ['Classic Palomino', 0.66626],
  ['Grulla', 0.6439],
  ['Bay Roan', 0.5789],
  ['Golden Buckskin', 0.57462],
  ['Red Roan', 0.5323],
  ['Golden Palomino', 0.4759],
  ['Buttermilk Buckskin', 0.34888],
  ['Blue Roan', 0.33943],
  ['Seal Buckskin', 0.33373],
  ['Light Palomino', 0.28554],
  ['Wild Bay', 0.24629],
  ['Dark Palomino', 0.22843],
  ['Copper Buckskin', 0.20522],
  ['Seal Dun', 0.18995],
  ['Chocolate Palomino', 0.15229],
  ['Seal Brown Roan', 0.10401],
  ['Isabella Palomino', 0.09518],
  ['Dunskin', 0.08626],
  ['Dunalino', 0.07932],
  ['Smoky Grulla', 0.04714],
  ['Buckskin Roan', 0.04225],
  ['Palomino Roan', 0.03885],
  ['Perlino', 0.03883],
  ['Cremello', 0.03676],
  ['Bay Pearl', 0.02864],
  ['Chestnut Pearl', 0.02603],
  ['Bay Dun Roan', 0.02405],
  ['Red Dun Roan', 0.02211],
  ['Buckskin Pearl', 0.02205],
  ['Smoky Cream', 0.02184],
  ['Palomino Pearl', 0.02044],
  ['Wild Buckskin', 0.01803],
  ['Black Pearl', 0.01547],
  ['Seal Brown Dunskin', 0.01391],
  ['Grulla Roan', 0.01314],
  ['Smoky Black Pearl', 0.01215],
  ['Seal Perlino', 0.00671],
  ['Seal Pearl', 0.00466],
  ['Seal Brown Pearl Cream', 0.00358],
  ['Perlino Dun', 0.00167],
  ['Cremello Dun', 0.00153],
  ['Bay Pearl Dun', 0.0012],
  ['Chestnut Pearl Dun', 0.00111],
  ['Smoky Cream Dun', 0.00091],
  ['Perlino Roan', 0.0008],
  ['Black Pearl Dun', 0.00066],
  ['Chestnut Pearl Roan', 0.00053],
  ['Perlino Pearl', 0.00042],
  ['Cremello Pearl', 0.00039],
  ['Wild Perlino', 0.00034],
  ['Black Pearl Roan', 0.00032],
  ['Wild Bay Pearl', 0.00025],
  ['Smoky Cream Pearl', 0.00023],
  ['Seal Pearl Dun', 0.00019],
  ['Wild Buckskin Pearl', 0.00018],
];
const rareNames = [
  ['Buckskin Pearl', 9.49528],
  ['Palomino Pearl', 8.75],
  ['Bay Roan', 7.137],
  ['Red Roan', 6.5625],
  ['Blue Roan', 5.2],
  ['Smoky Black Pearl', 5.2],
  ['Bay Dun', 4.758],
  ['Bay Dun Roan', 4.758],
  ['Red Dun', 4.375],
  ['Red Dun Roan', 4.375],
  ['Grulla', 2.6],
  ['Grulla Roan', 2.6],
  ['Buckskin Roan', 2.379],
  ['Dunskin', 2.379],
  ['Standard Bay', 2.31112],
  ['Seal Brown Roan', 2.301],
  ['Dunalino', 2.1875],
  ['Palomino Roan', 2.1875],
  ['Seal Brown Pearl Cream', 1.534],
  ['Red Chestnut', 1.4],
  ['Smoky Grulla', 1.3],
  ['Fading Black', 1.3],
  ['Nonfading Black', 1.3],
  ['Smoky Black', 1.3],
  ['Standard Chestnut', 1.26875],
  ['Classic Buckskin', 1.06123],
  ['Seal Dun', 0.767],
  ['Classic Palomino', 0.76562],
  ['Mahogany Bay', 0.75465],
  ['Golden Buckskin', 0.66032],
  ['Blood Bay', 0.56599],
  ['Golden Palomino', 0.54688],
  ['Light Chestnut', 0.48125],
  ['Dark Chestnut', 0.45937],
  ['Liver Chestnut', 0.45937],
  ['Copper Bay', 0.42449],
  ['Golden Bay', 0.42449],
  ['Buttermilk Buckskin', 0.40091],
  ['Seal Brown Dunskin', 0.3835],
  ['Light Palomino', 0.32812],
  ['Golden Chestnut', 0.30625],
  ['Seal Buckskin', 0.38351],
  ['Dark Palomino', 0.2625],
  ['Honey Bay', 0.23583],
  ['Copper Buckskin', 0.23583],
  ['Chocolate Palomino', 0.175],
  ['Black Seal Brown', 0.12783],
  ['Chocolate Seal Brown', 0.12783],
  ['Dark Seal Brown', 0.12783],
  ['Light Seal Brown', 0.12783],
  ['Mahogany Seal Brown', 0.12783],
  ['Standard Seal Brown', 0.12783],
  ['Isabella Palomino', 0.10937],
  ['Wild Bay', 0.04144],
  ['Wild Buckskin', 0.02072],
  ['Wild Buckskin Pearl', 0.02072],
];
const wholeFamilies = [
  {
    label: 'Dun',
    names: ['Bay Dun', 'Dunalino', 'Dunskin', 'Grulla', 'Red Dun', 'Seal Brown Dunskin', 'Seal Dun', 'Smoky Grulla'],
    percent: 3.3223,
  },
  {
    label: 'Roan',
    names: [
      'Bay Dun Roan',
      'Bay Roan',
      'Blue Roan',
      'Buckskin Roan',
      'Grulla Roan',
      'Palomino Roan',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown Roan',
    ],
    percent: 1.695,
  },
  {
    label: 'Chestnut',
    names: [
      'Dark Chestnut',
      'Light Chestnut',
      'Liver Chestnut',
      'Red Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 26.0036,
  },
  {
    label: 'Pearl',
    names: ['Buckskin Pearl', 'Palomino Pearl', 'Seal Brown Pearl Cream', 'Smoky Black Pearl', 'Wild Buckskin Pearl'],
    percent: 0.0584,
  },
  {
    label: 'Palomino',
    names: [
      'Dark Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 1.9036,
  },
  { label: 'Black', names: ['Fading Black', 'Nonfading Black'], percent: 15.4535 },
  { label: 'Smoky Black', names: ['Smoky Black'], percent: 1.1313 },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Mahogany Bay', 'Standard Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 28.28,
  },
  {
    label: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Classic Buckskin', 'Golden Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 2.0702,
  },
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Chocolate Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Mahogany Seal Brown',
      'Standard Seal Brown',
    ],
    percent: 4.5588,
  },
  { label: 'Seal Buckskin', names: ['Seal Buckskin'], percent: 0.3337 },
];
const rareFamilies = [
  {
    label: 'Dun',
    names: ['Bay Dun', 'Dunalino', 'Dunskin', 'Grulla', 'Red Dun', 'Seal Brown Dunskin', 'Seal Dun', 'Smoky Grulla'],
    percent: 18.75,
  },
  {
    label: 'Roan',
    names: [
      'Bay Dun Roan',
      'Bay Roan',
      'Blue Roan',
      'Buckskin Roan',
      'Grulla Roan',
      'Palomino Roan',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown Roan',
    ],
    percent: 37.5,
  },
  {
    label: 'Chestnut',
    names: [
      'Dark Chestnut',
      'Light Chestnut',
      'Liver Chestnut',
      'Red Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 4.375,
  },
  {
    label: 'Pearl',
    names: ['Buckskin Pearl', 'Palomino Pearl', 'Seal Brown Pearl Cream', 'Smoky Black Pearl', 'Wild Buckskin Pearl'],
    percent: 25,
  },
  {
    label: 'Palomino',
    names: [
      'Dark Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 2.1875,
  },
  { label: 'Black', names: ['Fading Black', 'Nonfading Black'], percent: 2.6 },
  { label: 'Smoky Black', names: ['Smoky Black'], percent: 1.3 },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Mahogany Bay', 'Standard Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 4.758,
  },
  {
    label: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Classic Buckskin', 'Golden Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 2.379,
  },
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Chocolate Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Mahogany Seal Brown',
      'Standard Seal Brown',
    ],
    percent: 0.767,
  },
  { label: 'Seal Buckskin', names: ['Seal Buckskin'], percent: 0.3835 },
];

const sealShades = [
  ['Standard Seal Brown', 16.6667],
  ['Dark Seal Brown', 16.6667],
  ['Light Seal Brown', 16.6667],
  ['Black Seal Brown', 16.6667],
  ['Mahogany Seal Brown', 16.6667],
  ['Chocolate Seal Brown', 16.6667],
];
// Every name of a new horse with two Creams, and of one with two Pearls and no Cream, that is not gray. wholeNames asks for
// each one expected at least once in the whole stream; the others are in the shares of the two groups.
const twoCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Cremello Pearl',
  'Perlino',
  'Perlino Dun',
  'Perlino Pearl',
  'Perlino Roan',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Smoky Cream Pearl',
  'Wild Perlino',
  'Wild Perlino Pearl',
];
const twoPearlNames = [
  'Bay Pearl',
  'Bay Pearl Dun',
  'Black Pearl',
  'Black Pearl Dun',
  'Black Pearl Roan',
  'Chestnut Pearl',
  'Chestnut Pearl Dun',
  'Chestnut Pearl Roan',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Wild Bay Pearl',
];
const twoCopyFamilies = [
  { label: 'two Creams', names: twoCreamNames, percent: 0.1105 },
  { label: 'two Pearls', names: twoPearlNames, percent: 0.07905 },
];
const genotypeShares = [
  ['E_Extension', 'e/e', 35],
  ['E_Extension', 'E/e', 39],
  ['E_Extension', 'E/E', 26],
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
  ['D_Dun', 'D/nd1', 4],
  ['D_Dun', 'nd1/nd1', 10],
  ['D_Dun', 'nd1/nd2', 15],
  ['D_Dun', 'nd2/nd2', 71],
  ['G_Gray', 'g/g', 85],
  ['G_Gray', 'G/g', 13],
  ['G_Gray', 'G/G', 2],
  ['Rn_Roan', 'rn/rn', 98],
  ['Rn_Roan', 'Rn/rn', 2],
  ['TO_Tobiano', 'to/to', 90],
  ['TO_Tobiano', 'TO/to', 10],
  ['SB1_Sabino1', 'n/n', 94],
  ['SB1_Sabino1', 'SB1/n', 6],
  ['Prl_Pearl', 'n/n', 99],
  ['Prl_Pearl', 'n/prl', 0.9],
  ['Prl_Pearl', 'prl/prl', 0.1],
];
const flagShares = [
  ['hasTobiano', 10],
  ['hasSabino', 6],
];
const neverFlags = ['hasFrameOvero', 'hasSplash', 'isAppaloosa', 'isBrindle', 'isWhite'];
const sealRolling = [
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Perlino',
];
// At most two of these are expected in the whole stream, so none has to roll there; the genes prove that they are sold.
const sealTooRare = ['Seal Pearl Dun', 'Seal Perlino Pearl'];
const allRollingNames = [...new Set([...wholeNames.map(([name]) => name), ...twoCreamNames, ...twoPearlNames])];

const forcedProfile = (profile, forced) => {
  const copy = JSON.parse(JSON.stringify(profile));
  for (const [locus, weights] of Object.entries(forced)) {
    copy.alleleWeights[locus] = weights;
  }
  return copy;
};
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
    for (const flag of [
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'hasTobiano',
      'isAppaloosa',
      'isBrindle',
      'isWhite',
    ]) {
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

describe('Mangalarga coat colors (Equoria-doqnk)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let seal;

  beforeAll(() => {
    ({ name: breedName, profile, defaultTrait } = readBreed('Mangalarga.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Mangalarga (not the Marchador), and only listed genotypes roll', () => {
    expect(breedName).toBe('Mangalarga');
    expect(defaultTrait).toBe('Gaited');
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
    expect(whole.offList + rare.offList + seal.offList).toBe(0);
  });

  it('allows two Creams and two Pearls, keeps the other allowed pairs and adds no lethal genetics', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g', 'G/G']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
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
  });

  it('moves exactly four weight maps one 5-point step and leaves every other weight and the totals of Cream and Pearl alone (Q-DESK-682 B)', () => {
    const w = profile.alleleWeights;
    expect(w.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.39, 'E/E': 0.26 });
    expect(w.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.13, 'G/G': 0.02 });
    expect(w.Rn_Roan).toEqual({ 'rn/rn': 0.98, 'Rn/rn': 0.02 });
    expect(w.TO_Tobiano).toEqual({ 'to/to': 0.9, 'TO/to': 0.1 });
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
    expect(w.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(w.SB1_Sabino1).toEqual({ 'n/n': 0.94, 'SB1/n': 0.06 });
    expect(w.Prl_Pearl).toEqual({ 'n/n': 0.99, 'n/prl': 0.009, 'prl/prl': 0.001 });
    expect(profile.markingBias.face).toEqual({ none: 0.32, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(`${locus} ${pair}`) ?? 0) / whole.rolls) * 100;
      near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
    }
  });

  it('rolls Tobiano at 10 percent and Sabino at 6 percent, and never Frame, Splash, Appaloosa, Brindle or White', () => {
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

  it('rolls gray at 15 percent and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of wholeFamilies) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of the whole breed within 0.15 points', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
  });

  it('sells exactly these colors with two Creams or with two Pearls, each group at its share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    expect(namesWithPearls(profile, 'prl/prl')).toEqual(twoPearlNames);
    expect(namesWithPearls(profile, 'n/prl').filter(name => name.includes('Pearl'))).toEqual([]);
    for (const { label, names, percent } of twoCopyFamilies) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat the rare-gene stream (Cream, Dun, Roan, Pearl each half) can name, and its rare families, within tolerance', () => {
    for (const [name, percent] of rareNames) {
      near(name, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    for (const { label, names, percent } of rareFamilies) {
      near(`rare ${label}`, shareOf(rare, names), percent, rare.rolls, familyCap);
    }
    expect([...rare.names.keys()].filter(name => !rareNames.some(([coat]) => coat === name))).toEqual([]);
    expect([...whole.names.keys()].filter(name => name !== 'GREY' && !allRollingNames.includes(name))).toEqual([]);
  });

  it('rolls each of the six Seal Brown shades at one sixth of the family (forced Seal Brown loci)', () => {
    expect(sealShades).toHaveLength(6);
    for (const [name, percent] of sealShades) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect([...seal.names.keys()].filter(name => !sealShades.some(([shade]) => shade === name))).toEqual([]);
  });

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const multiples = [
      ...genotypeShares.map(([l, p, percent]) => [
        l + p,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ...flagShares.map(([flag, percent]) => [
        flag,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ['gray', deviationsInTolerance(grayShare, whole.rolls, familyCap), familyCap, grayShare, whole.rolls],
      ...[...wholeFamilies, ...twoCopyFamilies].map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
      ]),
      ...rareFamilies.map(({ label, percent }) => [
        `rare ${label}`,
        deviationsInTolerance(percent, rare.rolls, familyCap),
        familyCap,
        percent,
        rare.rolls,
      ]),
      ...wholeNames.map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, whole.rolls, shadeCap),
        shadeCap,
        percent,
        whole.rolls,
      ]),
      ...rareNames.map(([name, percent]) => [
        `rare ${name}`,
        deviationsInTolerance(percent, rare.rolls, shadeCap),
        shadeCap,
        percent,
        rare.rolls,
      ]),
      ...sealShades.map(([name, percent]) => [
        `seal ${name}`,
        deviationsInTolerance(percent, seal.rolls, shadeCap),
        shadeCap,
        percent,
        seal.rolls,
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
    for (const [label, , cap, percent, rolls] of multiples) {
      expect([label, shareTolerance(percent, rolls, cap) <= cap]).toEqual([label, true]);
    }
  });

  it('would fail on a 0.05 weight shift: each of the four moved weights is far outside its tolerance (old contract fails)', () => {
    const oldShares = { 'E_Extension e/e': 30, 'G_Gray G/g': 17, 'Rn_Roan Rn/rn': 7, 'TO_Tobiano TO/to': 5 };
    for (const [key, oldPercent] of Object.entries(oldShares)) {
      const [locus, pair] = key.split(' ');
      const newPercent = genotypeShares.find(([l, p]) => l === locus && p === pair)[2];
      expect([key, Math.abs(newPercent - oldPercent) > shareTolerance(newPercent, whole.rolls, familyCap)]).toEqual([
        key,
        true,
      ]);
    }
    expect(Math.abs(10 - 5) > shareTolerance(10, whole.rolls, familyCap)).toBe(true);
    for (const [name, percent] of rareNames) {
      expect([name, percent / 2 > shareTolerance(percent, rare.rolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('documents the cost of one step (constants only, Q-DESK-682 B): the game stays short of the registry in Chestnut and Tobiano and above it in Grey', () => {
    const registry = { visibleChestnut: 72.7, tobiano: 12.8, grey: 5.7, grullaRoanBin: 0.2 };
    const redFactorCoats = 29.75;
    expect(redFactorCoats).toBeLessThan(registry.visibleChestnut);
    expect(profile.alleleWeights.TO_Tobiano['TO/to'] * 100).toBeLessThan(registry.tobiano);
    expect(grayShare).toBeGreaterThan(registry.grey);
    // one 5-point step only: the game never moved to the quoted number
    expect(profile.alleleWeights.E_Extension['e/e'] * 100).toBe(35);
    expect(profile.alleleWeights.G_Gray['g/g'] * 100).toBeCloseTo(85, 10);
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
    const checked = new Set(['Seal Brown', ...sealRolling, ...sealTooRare]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it.each(sealRolling)('rolls the Seal Brown modifier %s, at its own checked share', name => {
    const shares = [...wholeNames, ...rareNames].filter(([coat]) => coat === name);
    expect(shares.length).toBeGreaterThan(0);
    expect((rare.names.get(name) ?? 0) + (whole.names.get(name) ?? 0)).toBeGreaterThan(0);
  });
});
