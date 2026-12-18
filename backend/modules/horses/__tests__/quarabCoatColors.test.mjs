/**
 * Quarab coat colors (Equoria-zztft). Targets are game estimates, never observations, never shown to players.
 *
 * Owner ruling Q-DESK-946 C (2026-12-18): the Quarab is an approved crossbreed like the Welara (Q-DESK-813). It carries
 * everything the American Quarter Horse and the Arabian seed files carry, an explicit exception to Q-DESK-760, so the
 * two parent seeds are the evidence here, not outside sources.
 *
 * Old contract (seed before this bead): Cream n/n and n/Cr (0.89 / 0.11), True Dun D/nd1, nd1/nd1, nd1/nd2, nd2/nd2,
 * Gray g/g and G/g (0.82 / 0.18), Roan rn/rn and Rn/rn (0.97 / 0.03); no Champagne, Pearl, dominant white, Frame, Sabino,
 * Splash or double-copy pair; shade families for the plain coats only.
 * New contract: every allowed pair of the Quarter Horse and the Arabian is allowed (union per locus: Cr/Cr, D/D, D/nd2,
 * G/G, Rn/Rn, Ch/n, Ch/Ch, W3/w, W4/w, W20/w, W20/W20, O/n, SB1/n, SW1/n, SW1/SW1, n/prl, prl/prl, cr/prl). Tobiano stays
 * to/to only because neither parent carries it, so no Quarab is born Tobiano. O/O is not allowed (lethal white overo, the
 * Quarter Horse lists only O/n) and the Quarter Horse's W4/W4 rule is kept in disallowedCombinations. Each gene new to the
 * Quarab starts at 0.005, about 1 in 200 founders (Q-DESK-681 A): Ch/n, W3/w, W4/w, W20/w, O/n, SB1/n, SW1/n, n/prl, with
 * the rest of each locus carved in proportion. The other new pairs (Cr/Cr, D/D, D/nd2, G/G, Rn/Rn, Ch/Ch, W20/W20,
 * SW1/SW1, prl/prl, cr/prl) are allowed at weight 0: they come only from breeding. No existing weight, white marking,
 * modifier, rating or temperament moves. Shade families the Quarter Horse has and the Quarab lacked are added with the
 * Quarter Horse's shade weights. Q-DESK-752/684 research items: none (every added gene has a parent-breed source here).
 * Breeding keeps any non-lethal genotype whose alleles belong to the breed; this test covers starting horses only.
 * Frame, Sabino and Splash are flags on the horse, not coat names, so they are checked as flag shares.
 *
 * Statistics: three seeded streams through the real generator and namer, each on its own pair of seeds (genotype, shade):
 *   whole    1,000,000 rolls, the seed as it is;
 *   rare       800,000 rolls, Gray fixed off, White fixed off, and Cream, True Dun, Roan, Champagne and Pearl each forced to
 *              "absent or one copy" at one half, so every rare family and every combination of them rolls (forced loci);
 *   seal       900,000 rolls, forced Seal Brown loci (Gray off, White off, E/e or E/E, At/a or At/At, nothing else),
 *              so the seven Seal Brown shades roll at one seventh of the family each.
 * Every expected share is hard-coded in percent of its stream, measured by exact enumeration of the genotype weights through
 * the real namer and the real shade slots (never read from the seed under test). Every check's tolerance is the smaller of its
 * cap (0.15 points for a coat, 0.3 for a family, a gray share or a genotype) and 4.2 sampling deviations of its own share; a
 * meta-test fails when any check is under 4 sampling deviations. Seeds: arbitrary and fixed before any run (none chosen to
 * pass); five other seed sets were also run by script on these loops and all passed (worst deviation 0.1158 points (3.35 sd) over five other seed sets, none failed).
 *
 * Coverage table (tolerance in points; sd multiple is tolerance over the sampling deviation of its own share):
 *   check                              streams (rolls)        count  tolerance        sd multiple
 *   every coat of 0.01% or more        whole (1.0M)             49   0.005-0.138      4.20-4.20
 *   every coat the rare stream names   rare (0.8M)              67   0.012-0.114      4.20-4.20
 *   Seal Brown, each of 7 shades       seal (0.9M), 14.2857     7   0.150-0.150      4.07-4.07
 *   13 families and gray               whole (1.0M)             14   0.009-0.194      4.20-4.20
 *   every genotype with a weight       whole (1.0M)             33   0.030-0.207      4.20-4.20
 * Families under 5 percent of founders (Dun 1.57, White 1.00, Roan 2.42, Champagne 0.41, Pearl 0.04, Palomino 2.52, Smoky Black
 * 1.47, Buckskin 3.81, Seal Brown 4.88, Seal Buckskin 0.60) are checked by name on the whole stream and again inside the rare or
 * the Seal Brown forced-loci stream, where the rarest checked coat (Chocolate Seal Brown, 0.06375%) still rolls 500 or more times.
 * Every Seal Brown modifier the namer can produce here has its own named check (Seal Buckskin, Seal Brown Roan, Seal Dun,
 * Seal Brown Dunskin, Seal Brown Pearl Cream, Sable Champagne, Sable Champagne Dun, Sable Cream Champagne, Sable Cream Dun
 * Champagne, Sable Cream Pearl Champagne, Ivory Dun Champagne); the ones only breeding can name never roll on a founder.
 * Halving or doubling any 0.005 weight moves its genotype share by 0.25 or 0.5 points against a 0.03 tolerance, and each named
 * coat's share by at least half of itself against 4.2 sampling deviations (tested below).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { isLethalCombination } from '../services/allelePairRules.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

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
const noWhite = { 'w/w': 1 };
const streams = {
  whole: { rolls: 1000000, seeds: [20261901, 20261902], forced: {} },
  rare: {
    rolls: 800000,
    seeds: [20261903, 20261904],
    forced: {
      G_Gray: gray,
      W_DominantWhite: noWhite,
      Cr_Cream: { 'n/n': 0.5, 'n/Cr': 0.5 },
      D_Dun: { 'nd2/nd2': 0.5, 'D/nd1': 0.5 },
      Rn_Roan: { 'rn/rn': 0.5, 'Rn/rn': 0.5 },
      Ch_Champagne: { 'n/n': 0.5, 'Ch/n': 0.5 },
      Prl_Pearl: { 'n/n': 0.5, 'n/prl': 0.5 },
    },
  },
  seal: {
    rolls: 900000,
    seeds: [20261905, 20261906],
    forced: {
      G_Gray: gray,
      W_DominantWhite: noWhite,
      E_Extension: { 'E/e': 0.5, 'E/E': 0.5 },
      A_Agouti: { 'At/a': 0.5, 'At/At': 0.5 },
      Cr_Cream: { 'n/n': 1 },
      D_Dun: { 'nd2/nd2': 1 },
      Rn_Roan: { 'rn/rn': 1 },
      Ch_Champagne: { 'n/n': 1 },
      Prl_Pearl: { 'n/n': 1 },
    },
  },
};

// Hard-coded expectations, percent of the stream (measured by exact enumeration of the genotype weights through the real
// namer and the shade slots; never read from the seed under test).
const grayShare = 17.82;
const wholeNames = [
  ['Standard Bay', 12.39918],
  ['Golden Bay', 9.29939],
  ['Mahogany Bay', 9.29939],
  ['Red Chestnut', 8.20052],
  ['Light Chestnut', 6.15039],
  ['Nonfading Black', 5.97954],
  ['Fading Black', 5.97954],
  ['Dark Chestnut', 4.72322],
  ['Golden Buckskin', 1.52482],
  ['Smoky Black', 1.4707],
  ['Liver Chestnut', 1.42717],
  ['Buttermilk Buckskin', 1.14362],
  ['Classic Buckskin', 1.14362],
  ['Golden Palomino', 1.00848],
  ['Dominant White', 1],
  ['Bay Roan', 0.96111],
  ['Light Palomino', 0.75636],
  ['Dark Palomino', 0.75636],
  ['Standard Seal Brown', 0.69704],
  ['Dark Seal Brown', 0.69704],
  ['Light Seal Brown', 0.69704],
  ['Sealskin', 0.69704],
  ['Black Seal Brown', 0.69704],
  ['Mahogany Seal Brown', 0.69704],
  ['Chocolate Seal Brown', 0.69704],
  ['Red Roan', 0.63565],
  ['Bay Dun', 0.63261],
  ['Seal Buckskin', 0.60005],
  ['Red Dun', 0.41839],
  ['Blue Roan', 0.41628],
  ['Grulla', 0.24406],
  ['Seal Brown Roan', 0.17292],
  ['Amber Champagne', 0.16059],
  ['Buckskin Roan', 0.1179],
  ['Gold Champagne', 0.10621],
  ['Seal Dun', 0.09958],
  ['Palomino Roan', 0.07798],
  ['Dunskin', 0.0778],
  ['Classic Champagne', 0.0601],
  ['Dunalino', 0.05145],
  ['Smoky Grulla', 0.03001],
  ['Sable Champagne', 0.02528],
  ['Buckskin Pearl', 0.02015],
  ['Amber Cream Champagne', 0.01975],
  ['Bay Dun Roan', 0.01957],
  ['Palomino Pearl', 0.01333],
  ['Gold Cream Champagne', 0.01306],
  ['Red Dun Roan', 0.01294],
  ['Seal Brown Dunskin', 0.01225],
];
const rareNames = [
  ['Ivory Dun Champagne', 6.25],
  ['Amber Champagne', 5.67],
  ['Amber Champagne Dun', 5.67],
  ['Buckskin Pearl', 5.67],
  ['Bay Roan', 4.2525],
  ['Gold Champagne', 3.75],
  ['Gold Champagne Dun', 3.75],
  ['Palomino Pearl', 3.75],
  ['Bay Dun', 2.835],
  ['Amber Cream Champagne', 2.835],
  ['Bay Dun Roan', 2.835],
  ['Amber Cream Pearl Champagne', 2.835],
  ['Amber Cream Dun Champagne', 2.835],
  ['Red Roan', 2.8125],
  ['Blue Roan', 2.1875],
  ['Classic Champagne Dun', 2.1875],
  ['Smoky Black Pearl', 2.1875],
  ['Red Dun', 1.875],
  ['Gold Cream Champagne', 1.875],
  ['Red Dun Roan', 1.875],
  ['Gold Cream Pearl Champagne', 1.875],
  ['Gold Cream Dun Champagne', 1.875],
  ['Buckskin Roan', 1.4175],
  ['Dunskin', 1.4175],
  ['Seal Brown Roan', 1.33875],
  ['Standard Bay', 1.134],
  ['Classic Champagne', 1.09375],
  ['Grulla', 1.09375],
  ['Classic Cream Champagne', 1.09375],
  ['Classic Champagne Roan', 1.09375],
  ['Grulla Roan', 1.09375],
  ['Classic Cream Pearl Champagne', 1.09375],
  ['Classic Cream Dun Champagne', 1.09375],
  ['Palomino Roan', 0.9375],
  ['Dunalino', 0.9375],
  ['Sable Champagne', 0.8925],
  ['Sable Champagne Dun', 0.8925],
  ['Seal Brown Pearl Cream', 0.8925],
  ['Golden Bay', 0.8505],
  ['Mahogany Bay', 0.8505],
  ['Red Chestnut', 0.75],
  ['Golden Buckskin', 0.567],
  ['Light Chestnut', 0.5625],
  ['Nonfading Black', 0.54688],
  ['Fading Black', 0.54688],
  ['Smoky Black', 0.54688],
  ['Smoky Grulla', 0.54688],
  ['Seal Dun', 0.44625],
  ['Sable Cream Champagne', 0.44625],
  ['Sable Cream Pearl Champagne', 0.44625],
  ['Sable Cream Dun Champagne', 0.44625],
  ['Buttermilk Buckskin', 0.42525],
  ['Classic Buckskin', 0.42525],
  ['Dark Chestnut', 0.38756],
  ['Golden Palomino', 0.375],
  ['Light Palomino', 0.28125],
  ['Dark Palomino', 0.28125],
  ['Seal Buckskin', 0.22313],
  ['Seal Brown Dunskin', 0.22313],
  ['Liver Chestnut', 0.17494],
  ['Standard Seal Brown', 0.06375],
  ['Dark Seal Brown', 0.06375],
  ['Light Seal Brown', 0.06375],
  ['Sealskin', 0.06375],
  ['Black Seal Brown', 0.06375],
  ['Mahogany Seal Brown', 0.06375],
  ['Chocolate Seal Brown', 0.06375],
];
const sealShades = [
  ['Standard Seal Brown', 14.28571],
  ['Dark Seal Brown', 14.28571],
  ['Light Seal Brown', 14.28571],
  ['Sealskin', 14.28571],
  ['Black Seal Brown', 14.28571],
  ['Mahogany Seal Brown', 14.28571],
  ['Chocolate Seal Brown', 14.28571],
];
const families = [
  {
    label: 'Dun',
    names: ['Bay Dun', 'Dunalino', 'Dunskin', 'Grulla', 'Red Dun', 'Seal Brown Dunskin', 'Seal Dun', 'Smoky Grulla'],
    percent: 1.5662,
  },
  { label: 'White', names: ['Dominant White'], percent: 1 },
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
    percent: 2.4219,
  },
  {
    label: 'Champagne',
    names: [
      'Amber Champagne',
      'Amber Champagne Dun',
      'Amber Cream Champagne',
      'Amber Cream Dun Champagne',
      'Amber Cream Pearl Champagne',
      'Classic Champagne',
      'Classic Champagne Dun',
      'Classic Champagne Roan',
      'Classic Cream Champagne',
      'Classic Cream Dun Champagne',
      'Classic Cream Pearl Champagne',
      'Gold Champagne',
      'Gold Champagne Dun',
      'Gold Cream Champagne',
      'Gold Cream Dun Champagne',
      'Gold Cream Pearl Champagne',
      'Ivory Dun Champagne',
      'Sable Champagne',
      'Sable Champagne Dun',
      'Sable Cream Champagne',
      'Sable Cream Dun Champagne',
      'Sable Cream Pearl Champagne',
    ],
    percent: 0.4059,
  },
  { label: 'Chestnut', names: ['Dark Chestnut', 'Light Chestnut', 'Liver Chestnut', 'Red Chestnut'], percent: 20.5013 },
  {
    label: 'Pearl',
    names: ['Buckskin Pearl', 'Palomino Pearl', 'Seal Brown Pearl Cream', 'Smoky Black Pearl'],
    percent: 0.0444,
  },
  { label: 'Palomino', names: ['Dark Palomino', 'Golden Palomino', 'Light Palomino'], percent: 2.5212 },
  { label: 'Black', names: ['Fading Black', 'Nonfading Black'], percent: 11.9591 },
  { label: 'Smoky Black', names: ['Smoky Black'], percent: 1.4707 },
  { label: 'Bay', names: ['Golden Bay', 'Mahogany Bay', 'Standard Bay'], percent: 30.998 },
  { label: 'Buckskin', names: ['Buttermilk Buckskin', 'Classic Buckskin', 'Golden Buckskin'], percent: 3.8121 },
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Chocolate Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Mahogany Seal Brown',
      'Sealskin',
      'Standard Seal Brown',
    ],
    percent: 4.8793,
  },
  { label: 'Seal Buckskin', names: ['Seal Buckskin'], percent: 0.6 },
];
const genotypeShares = [
  ['E_Extension', 'e/e', 30],
  ['E_Extension', 'E/e', 42],
  ['E_Extension', 'E/E', 28],
  ['A_Agouti', 'a/a', 25],
  ['A_Agouti', 'A/a', 36],
  ['A_Agouti', 'A/A', 19.2],
  ['A_Agouti', 'A/At', 9.6],
  ['A_Agouti', 'At/At', 1.2],
  ['A_Agouti', 'At/a', 9],
  ['Cr_Cream', 'n/n', 89],
  ['Cr_Cream', 'n/Cr', 11],
  ['Cr_Cream', 'Cr/Cr', 0],
  ['D_Dun', 'D/nd1', 2],
  ['D_Dun', 'nd1/nd1', 10],
  ['D_Dun', 'nd1/nd2', 15],
  ['D_Dun', 'nd2/nd2', 73],
  ['D_Dun', 'D/D', 0],
  ['D_Dun', 'D/nd2', 0],
  ['Ch_Champagne', 'n/n', 99.5],
  ['Ch_Champagne', 'Ch/n', 0.5],
  ['Ch_Champagne', 'Ch/Ch', 0],
  ['G_Gray', 'g/g', 82],
  ['G_Gray', 'G/g', 18],
  ['G_Gray', 'G/G', 0],
  ['Rn_Roan', 'rn/rn', 97],
  ['Rn_Roan', 'Rn/rn', 3],
  ['Rn_Roan', 'Rn/Rn', 0],
  ['W_DominantWhite', 'w/w', 98.5],
  ['W_DominantWhite', 'W3/w', 0.5],
  ['W_DominantWhite', 'W4/w', 0.5],
  ['W_DominantWhite', 'W20/w', 0.5],
  ['W_DominantWhite', 'W20/W20', 0],
  ['O_FrameOvero', 'n/n', 99.5],
  ['O_FrameOvero', 'O/n', 0.5],
  ['SB1_Sabino1', 'n/n', 99.5],
  ['SB1_Sabino1', 'SB1/n', 0.5],
  ['SW_SplashWhite', 'n/n', 99.5],
  ['SW_SplashWhite', 'SW1/n', 0.5],
  ['SW_SplashWhite', 'SW1/SW1', 0],
  ['Prl_Pearl', 'n/n', 99.5],
  ['Prl_Pearl', 'n/prl', 0.5],
  ['Prl_Pearl', 'prl/prl', 0],
  ['Prl_Pearl', 'cr/prl', 0],
];
const flagShares = [
  ['hasFrameOvero', 0.5],
  ['hasSabino', 0.5],
  ['hasSplash', 0.5],
];
const neverFlags = ['hasTobiano', 'isAppaloosa', 'isBrindle'];
const sealRolling = [
  'Ivory Dun Champagne',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
];
const sealZero = [
  'Ivory Champagne',
  'Sable Champagne Pearl',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
];
const allRollingNames = [
  'Amber Champagne',
  'Amber Champagne Dun',
  'Amber Cream Champagne',
  'Amber Cream Dun Champagne',
  'Amber Cream Pearl Champagne',
  'Bay Dun',
  'Bay Dun Roan',
  'Bay Roan',
  'Black Seal Brown',
  'Blue Roan',
  'Buckskin Pearl',
  'Buckskin Roan',
  'Buttermilk Buckskin',
  'Chocolate Seal Brown',
  'Classic Buckskin',
  'Classic Champagne',
  'Classic Champagne Dun',
  'Classic Champagne Roan',
  'Classic Cream Champagne',
  'Classic Cream Dun Champagne',
  'Classic Cream Pearl Champagne',
  'Dark Chestnut',
  'Dark Palomino',
  'Dark Seal Brown',
  'Dominant White',
  'Dunalino',
  'Dunskin',
  'Fading Black',
  'Gold Champagne',
  'Gold Champagne Dun',
  'Gold Cream Champagne',
  'Gold Cream Dun Champagne',
  'Gold Cream Pearl Champagne',
  'Golden Bay',
  'Golden Buckskin',
  'Golden Palomino',
  'Grulla',
  'Grulla Roan',
  'Ivory Dun Champagne',
  'Light Chestnut',
  'Light Palomino',
  'Light Seal Brown',
  'Liver Chestnut',
  'Mahogany Bay',
  'Mahogany Seal Brown',
  'Nonfading Black',
  'Palomino Pearl',
  'Palomino Roan',
  'Red Chestnut',
  'Red Dun',
  'Red Dun Roan',
  'Red Roan',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Sealskin',
  'Smoky Black',
  'Smoky Black Pearl',
  'Smoky Grulla',
  'Standard Bay',
  'Standard Seal Brown',
];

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
    const phenotype = calculateBreedPhenotype(genotype, use, shadeRng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
      const key = `${locus} ${pair}`;
      genotypes.set(key, (genotypes.get(key) ?? 0) + 1);
    }
    for (const flag of ['hasFrameOvero', 'hasSabino', 'hasSplash', 'hasTobiano', 'isAppaloosa', 'isBrindle']) {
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

describe('Quarab coat colors (Equoria-zztft, Q-DESK-946 C)', () => {
  let breedName;
  let profile;
  let defaultTrait;
  let whole;
  let rare;
  let seal;

  beforeAll(() => {
    ({ name: breedName, profile, defaultTrait } = readBreed('Quarab.txt'));
    whole = runStream(profile, streams.whole);
    rare = runStream(profile, streams.rare);
    seal = runStream(profile, streams.seal);
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Quarab, and only listed genotypes roll', () => {
    expect(breedName).toBe('Quarab');
    expect(defaultTrait).toBe('Reining');
    expect(whole.offList + rare.offList + seal.offList).toBe(0);
  });

  it('carries every pair the Quarter Horse and the Arabian carry, and nothing else (Q-DESK-946 C, like the Welara Q-DESK-813)', () => {
    const quarterHorse = readBreed('American Quarter Horse.txt').profile;
    const arabian = readBreed('Arabian.txt').profile;
    const loci = Object.keys(profile.allowedAlleles);
    expect(loci.sort()).toEqual(Object.keys(quarterHorse.allowedAlleles).sort());
    for (const locus of loci) {
      const union = new Set([...quarterHorse.allowedAlleles[locus], ...(arabian.allowedAlleles[locus] ?? [])]);
      expect([locus, [...profile.allowedAlleles[locus]].sort()]).toEqual([locus, [...union].sort()]);
    }
    // Neither parent carries Tobiano, Leopard Complex, Pattern 1, Silver, Brindle or Mushroom: the Quarab has none.
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.BR1_Brindle1).toEqual(['n/n']);
  });

  it('adds no lethal genetics: no allowed pair is lethal or disallowed, and the Quarter Horse W4/W4 rule is kept', () => {
    expect(profile.disallowedCombinations).toEqual({ W_DominantWhite: ['W4/W4'] });
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n', 'O/n']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      for (const pair of pairs) {
        expect([locus, pair, isLethalCombination(locus, pair)]).toEqual([locus, pair, false]);
        expect([locus, pair, (profile.disallowedCombinations[locus] ?? []).includes(pair)]).toEqual([
          locus,
          pair,
          false,
        ]);
      }
    }
  });

  it('starts every gene new to the Quarab at 1 in 200 founders (Q-DESK-681 A) and lets the other new pairs come only from breeding', () => {
    const rareWeights = {
      Ch_Champagne: ['Ch/n'],
      W_DominantWhite: ['W3/w', 'W4/w', 'W20/w'],
      O_FrameOvero: ['O/n'],
      SB1_Sabino1: ['SB1/n'],
      SW_SplashWhite: ['SW1/n'],
      Prl_Pearl: ['n/prl'],
    };
    for (const [locus, pairs] of Object.entries(rareWeights)) {
      for (const pair of pairs) {
        expect([locus, pair, profile.alleleWeights[locus][pair]]).toEqual([locus, pair, 0.005]);
      }
    }
    const breedingOnly = {
      Cr_Cream: ['Cr/Cr'],
      D_Dun: ['D/D', 'D/nd2'],
      G_Gray: ['G/G'],
      Rn_Roan: ['Rn/Rn'],
      Ch_Champagne: ['Ch/Ch'],
      W_DominantWhite: ['W20/W20'],
      SW_SplashWhite: ['SW1/SW1'],
      Prl_Pearl: ['prl/prl', 'cr/prl'],
    };
    for (const [locus, pairs] of Object.entries(breedingOnly)) {
      for (const pair of pairs) {
        expect([locus, pair, profile.alleleWeights[locus][pair]]).toEqual([locus, pair, 0]);
        expect([locus, pair, whole.genotypes.get(`${locus} ${pair}`) ?? 0]).toEqual([locus, pair, 0]);
      }
    }
    expect(profile.shadeBias).toBeDefined();
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
        ...new Set([
          ...Object.keys(readBreed('American Quarter Horse.txt').profile.shadeBias),
          ...Object.keys(readBreed('Arabian.txt').profile.shadeBias),
          ...Object.keys(profile.shadeBias),
        ]),
      ].sort(),
    );
  });

  it('rolls every genotype at its seed weight on the whole breed (cap 0.3 points)', () => {
    for (const [locus, pair, percent] of genotypeShares) {
      const share = ((whole.genotypes.get(`${locus} ${pair}`) ?? 0) / whole.rolls) * 100;
      if (percent === 0) {
        expect([locus, pair, share]).toEqual([locus, pair, 0]);
      } else {
        near(`${locus} ${pair}`, share, percent, whole.rolls, familyCap);
      }
    }
  });

  it('rolls Frame, Sabino and Splash at 0.5 percent each and never Tobiano, Appaloosa or Brindle', () => {
    for (const [flag, percent] of flagShares) {
      near(flag, ((whole.flags.get(flag) ?? 0) / whole.rolls) * 100, percent, whole.rolls, familyCap);
    }
    for (const flag of neverFlags) {
      expect([flag, whole.flags.get(flag) ?? 0, rare.flags.get(flag) ?? 0]).toEqual([flag, 0, 0]);
    }
  });

  it('rolls gray at its share and every family of the whole breed within 0.3 points', () => {
    near('gray', shareOf(whole, ['GREY']), grayShare, whole.rolls, familyCap);
    for (const { label, names, percent } of families) {
      near(label, shareOf(whole, names), percent, whole.rolls, familyCap);
    }
  });

  it('rolls every coat of 0.01 percent or more on the whole breed within 0.15 points', () => {
    for (const [name, percent] of wholeNames) {
      near(name, shareOf(whole, [name]), percent, whole.rolls, shadeCap);
    }
  });

  it('rolls every coat the rare-gene stream (Cream, Dun, Roan, Champagne, Pearl each half) can name, within 0.15 points', () => {
    for (const [name, percent] of rareNames) {
      near(name, shareOf(rare, [name]), percent, rare.rolls, shadeCap);
    }
    expect([...rare.names.keys()].filter(name => !allRollingNames.includes(name))).toEqual([]);
    expect([...whole.names.keys()].filter(name => name !== 'GREY' && !allRollingNames.includes(name))).toEqual([]);
  });

  it('rolls each of the seven Seal Brown shades at one seventh of the family (forced Seal Brown loci)', () => {
    expect(sealShades).toHaveLength(7);
    for (const [name, percent] of sealShades) {
      near(name, shareOf(seal, [name]), percent, seal.rolls, shadeCap);
    }
    expect([...seal.names.keys()].filter(name => !sealShades.some(([shade]) => shade === name))).toEqual([]);
  });

  it('keeps every tolerance at or under its cap and at 4 sampling deviations or more', () => {
    const multiples = [
      ...genotypeShares
        .filter(([, , percent]) => percent > 0)
        .map(([l, p, percent]) => [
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
      ...families.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, whole.rolls, familyCap),
        familyCap,
        percent,
        whole.rolls,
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

  it('would fail if a new gene weight were halved or doubled: each 0.5 percent weight moves its share by 0.25 or more, far outside its tolerance', () => {
    for (const [locus, pair, percent] of genotypeShares.filter(([, , p]) => p === 0.5)) {
      const tolerance = shareTolerance(percent, whole.rolls, familyCap);
      expect([`${locus} ${pair}`, percent / 2 > tolerance]).toEqual([`${locus} ${pair}`, true]);
    }
    for (const [name, percent] of rareNames) {
      expect([name, percent / 2 > shareTolerance(percent, rare.rolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('names every Seal Brown coat the real namer can produce here: a name added to the namer fails until it is listed', () => {
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of profile.allowedAlleles.Cr_Cream) {
        for (const Prl_Pearl of profile.allowedAlleles.Prl_Pearl) {
          for (const D_Dun of profile.allowedAlleles.D_Dun) {
            for (const Ch_Champagne of profile.allowedAlleles.Ch_Champagne) {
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
                  Ch_Champagne,
                  MFSD12_Mushroom: 'N/N',
                };
                expect(getBaseColor(genotype)).toBe('sealBrown');
                named.add(dilutedColorName(genotype, roanShows));
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...sealRolling, ...sealZero]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });

  it.each(sealRolling)(
    'rolls the Seal Brown modifier %s, at its own checked share where the stream is big enough',
    name => {
      const shares = [...wholeNames, ...rareNames].filter(([coat]) => coat === name);
      expect(shares.length).toBeGreaterThan(0);
      expect((rare.names.get(name) ?? 0) + (whole.names.get(name) ?? 0)).toBeGreaterThan(0);
    },
  );

  it.each(sealZero)('never rolls %s on a founder (it needs a pair that only breeding can give)', name => {
    expect([name, whole.names.has(name) || rare.names.has(name)]).toEqual([name, false]);
  });
});
