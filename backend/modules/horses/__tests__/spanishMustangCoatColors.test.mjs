/**
 * Spanish Mustang coat colors (Equoria-z1ys9, Q-DESK-680 A, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (pinned seed d7440739f and master c77fb4dab): TO_Tobiano allowed [to/to, TO/to], weights to/to 0.96, TO/to 0.04,
 * so 4.0191% of founders on the 1M-roll whole-breed stream (seed 20264201) rolled the Tobiano gene and showed
 * visible Tobiano (hasTobiano 4.0191%).
 * New ruling: the Spanish Mustang Registry characteristics page excludes visible Tobiano, and a breed stands for its home
 * registry (Q-DESK-680 A), so the Tobiano gene leaves the breed: allowed [to/to], weight to/to 1. The 4 points go to one class
 * only, the plain non-Tobiano pattern state (96 -> 100, +4 points, within the 5-point step of Q-DESK-682 B); no color, family or
 * other locus gains or loses. Champagne stays out (one breed-labelled horse of unknown studbook is not breed evidence): undecided.
 * Existing horses keep their coats (data-only migration 20261222190000, no horses row touched).
 *
 * Every number below was measured by scratch script on the real generator and namer, never read from the seed under test, and
 * is a hard-coded percent of the stream. Name and family constants are the mean of 6 independent seeds (the test seed plus
 * five others). Checks: name/shade tolerance min(0.15 points, 4.2 sampling deviations), family tolerance min(0.3, 4.2),
 * genotype tolerance min(0.3, 4.2). Worst single-seed deviation of any genotype share over the 6 whole-breed seeds:
 * 2.61 sd; of any flag share below 2.06 sd; of any name 3.71 sd.
 *
 * Coverage table (families, shares of the stream, tolerance in points, multiple = tolerance / sampling deviation, worst = largest
 * single-seed deviation of the family share from its constant in sampling deviations, over 6 seeds per stream):
 *   kind      family                   share      stream        rolls    tolerance multiple worst
 *   family    Bay                      23.948%    whole         1000000  0.1792   4.20  1.83
 *   family    Dun (not Roan)           17.870%    whole         1000000  0.1609   4.20  1.49
 *   family    Chestnut                 13.305%    whole         1000000  0.1426   4.20  2.03
 *   family    Black                    11.958%    whole         1000000  0.1363   4.20  1.98
 *   family    Roan (any base)          10.434%    whole         1000000  0.1284   4.20  0.95
 *   family    Grey                     10.002%    whole         1000000  0.1260   4.20  0.94
 *   family    Cream (not Dun or Roan)  6.705%     whole         1000000  0.1050   4.20  1.56
 *   family    Seal Brown               3.982%     whole         1000000  0.0821   4.20  0.73
 *   family    Appaloosa pattern        1.797%     whole         1000000  0.0558   4.20  1.16
 *   family    Seal Brown               59.076%    seal-forced   1100000  0.1969   4.20  1.01
 *   family    Dun (not Roan)           19.452%    seal-forced   1100000  0.1585   4.20  1.66
 *   family    Roan (any base)          11.519%    seal-forced   1100000  0.1278   4.20  0.54
 *   family    Cream (not Dun or Roan)  7.945%     seal-forced   1100000  0.1083   4.20  1.39
 *   family    Appaloosa pattern        2.007%     seal-forced   1100000  0.0562   4.20  1.79
 *   family    Appaloosa pattern        89.990%    lp-forced     1600000  0.0997   4.20  0.72
 *   family    Grey                     10.009%    lp-forced     1600000  0.0997   4.20  0.71
 *   whole stream names: 66 names, tolerance min(0.15, 4.2 sd) each (largest 0.1236, smallest multiple 4.20 sd), worst single-seed deviation of any name 3.21 sd over 6 seeds
 *   seal-forced names: 23 names, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.13 sd), worst single-seed deviation of any name 2.23 sd over 6 seeds
 *   lp-forced names: 17 names, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.10 sd), worst single-seed deviation of any name 3.71 sd over 6 seeds
 *   Seal Brown is 3.98% of founders and Appaloosa patterns 1.80%, both under 5%, so each gets a forced-loci
 *   stream checked within the base: seal-forced (E/e 0.42, E/E 0.33; At/a 0.09, At/At 0.01; g/g; every other locus at the seed's
 *   weights) names every Seal Brown shade and every seal-brown modifier the namer produced (Seal Dun, Seal Brown Roan, Seal
 *   Buckskin, Seal Perlino, Seal Brown Dunskin) by its own name; lp-forced (LP/lp 1) names every Appaloosa pattern.
 * Seeds (fixed arbitrary before any run): whole 20264201, seal-forced 20264202, lp-forced 20264203. The five other seeds per
 * stream (whole 20264211-15, seal 20264221-25, lp 20264231-35) were measured by the same script; none was picked to pass.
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
 * Leopard patterns (Equoria-2shnm; owner ruling Q-DESK-1252, which authorises changing this test). Old contract: a hash
 * of all the genes picked the pattern name. New contract: a new horse draws it by its LP copies and PATN1, so a horse
 * with one copy is never a Snowcap or a Fewspot Leopard. The shares are worked out from the breed's gene shares and the
 * approved pattern shares, not from a run; the share of all leopard horses together is unchanged. This replaces any
 * line above that says otherwise.
 * Sample size: Blanket is now 50.76% of the lp-forced stream, and 0.15 points at 4 sampling deviations needs
 * 1,777,368 rolls for that, so the stream has 1,800,000 (was 1,600,000). No tolerance changed.
 *
 * Two leopard copies and two splash genes are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-
 * colors; it authorizes changing this test). Old contract: a new horse has at most one leopard copy, two are for
 * foals. New contract: a new horse can have two, taken from the share of one copy, so the total of leopard horses
 * stays; only two copies make a Snowcap or a Fewspot Leopard. Old contract: a new horse has at most one splash gene,
 * two are for foals. New contract: a new horse can have two, taken from the share of one copy, so the total of splash
 * horses stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesByLpCopies } from './leopardSpellings.mjs';
import { namesWithLeopards } from './twoCopiesSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Spanish Mustang.txt');
const wholeSeed = 20264201;
const sealSeed = 20264202;
const lpSeed = 20264203;
const wholeRolls = 1000000;
const sealRolls = 1100000;
const lpRolls = 1800000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const tolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const multiple = (percent, count, cap) => tolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of the whole-breed stream for each coat name the namer rolls.
const wholeTargets = [
  { names: ['Standard Bay'], percent: 11.6268 },
  { names: ['Bay Dun'], percent: 7.1496 },
  { names: ['Nonfading Black'], percent: 5.9839 },
  { names: ['Fading Black'], percent: 5.9839 },
  { names: ['Red Chestnut'], percent: 4.2552 },
  { names: ['Red Dun'], percent: 3.972 },
  { names: ['Standard Chestnut'], percent: 3.8563 },
  { names: ['Mahogany Bay'], percent: 3.7965 },
  { names: ['Grulla'], percent: 3.5748 },
  { names: ['Bay Roan'], percent: 3.3625 },
  { names: ['Rose Grey'], percent: 3.3333 },
  { names: ['Blood Bay'], percent: 2.8474 },
  { names: ['Dapple Grey'], percent: 2.2222 },
  { names: ['Golden Bay'], percent: 2.1355 },
  { names: ['Copper Bay'], percent: 2.1355 },
  { names: ['Red Roan'], percent: 1.8681 },
  { names: ['Blue Roan'], percent: 1.8463 },
  { names: ['Light Chestnut'], percent: 1.4627 },
  { names: ['Dark Chestnut'], percent: 1.3962 },
  { names: ['Liver Chestnut'], percent: 1.3962 },
  { names: ['Smoky Black'], percent: 1.2102 },
  { names: ['Seal Dun'], percent: 1.1916 },
  { names: ['Honey Bay'], percent: 1.1864 },
  { names: ['Steel Grey'], percent: 1.1111 },
  { names: ['White Grey'], percent: 1.1111 },
  { names: ['Fleabitten Grey'], percent: 1.1111 },
  { names: ['Light Dapple Grey'], percent: 1.1111 },
  { names: ['Classic Buckskin'], percent: 1.0798 },
  { names: ['Bay Dun Roan'], percent: 0.9749 },
  { names: ['Golden Chestnut'], percent: 0.9308 },
  { names: ['Seal Brown Roan'], percent: 0.7779 },
  { names: ['Dunskin'], percent: 0.723 },
  { names: ['Golden Buckskin'], percent: 0.6719 },
  { names: ['Standard Seal Brown'], percent: 0.6649 },
  { names: ['Dark Seal Brown'], percent: 0.6649 },
  { names: ['Light Seal Brown'], percent: 0.6649 },
  { names: ['Black Seal Brown'], percent: 0.6649 },
  { names: ['Mahogany Seal Brown'], percent: 0.6649 },
  { names: ['Chocolate Seal Brown'], percent: 0.6649 },
  { names: ['Blanket'], percent: 0.96444 },
  { names: ['Varnish Roan'], percent: 0.2934 },
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.1881 },
  { names: ['Leopard'], percent: 0.13167 },
  { names: ['Near Leopard'], percent: 0.047025 },
  { names: ['Peacock Leopard'], percent: 0.009405 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0489 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0489 },
  { names: ['Light Frost Roan Varnish'], percent: 0.0489 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0489 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0489 },
  { names: ['Red Dun Roan'], percent: 0.5416 },
  { names: ['Perlino'], percent: 0.5332 },
  { names: ['Grulla Roan'], percent: 0.4875 },
  { names: ['Classic Palomino'], percent: 0.4706 },
  { names: ['Buttermilk Buckskin'], percent: 0.4079 },
  { names: ['Dunalino'], percent: 0.4017 },
  { names: ['Smoky Grulla'], percent: 0.3615 },
  { names: ['Cremello'], percent: 0.3396 },
  { names: ['Golden Palomino'], percent: 0.3362 },
  { names: ['Buckskin Roan'], percent: 0.3301 },
  { names: ['Smoky Cream'], percent: 0.3056 },
  { names: ['Seal Buckskin'], percent: 0.4035 },
  { names: ['Copper Buckskin'], percent: 0.2399 },
  { names: ['Wild Bay'], percent: 0.2074 },
  { names: ['Light Palomino'], percent: 0.2017 },
  { names: ['Palomino Roan'], percent: 0.1834 },
  { names: ['Perlino Dun'], percent: 0.1826 },
  { names: ['Dark Palomino'], percent: 0.1614 },
  { names: ['Seal Perlino'], percent: 0.1323 },
  { names: ['Seal Brown Dunskin'], percent: 0.1205 },
  { names: ['Chocolate Palomino'], percent: 0.1076 },
  { names: ['Cremello Dun'], percent: 0.1014 },
  { names: ['Smoky Cream Dun'], percent: 0.0913 },
  { names: ['Perlino Roan'], percent: 0.0733 },
  { names: ['Isabella Palomino'], percent: 0.0672 },
  { names: ['Wild Buckskin'], percent: 0.021 },
  {
    names: ['Light Snowflake Leopard', 'Wild Perlino'],
    percent: 0.0537,
  },
  // the looks of two leopard copies
  { names: ['Snowcap'], percent: 0.05076 },
  { names: ['Fewspot Leopard'], percent: 0.0099 },
];
const wholeFamilies = [
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 23.9356,
  },
  {
    label: 'Dun (not Roan)',
    names: [
      'Bay Dun',
      'Red Dun',
      'Grulla',
      'Seal Dun',
      'Dunskin',
      'Dunalino',
      'Smoky Grulla',
      'Perlino Dun',
      'Seal Brown Dunskin',
      'Cremello Dun',
      'Smoky Cream Dun',
    ],
    percent: 17.8699,
  },
  {
    label: 'Chestnut',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 13.2976,
  },
  {
    label: 'Black',
    names: ['Fading Black', 'Nonfading Black'],
    percent: 11.9678,
  },
  {
    label: 'Roan (any base)',
    names: [
      'Bay Roan',
      'Red Roan',
      'Blue Roan',
      'Bay Dun Roan',
      'Seal Brown Roan',
      'Red Dun Roan',
      'Grulla Roan',
      'Buckskin Roan',
      'Palomino Roan',
      'Perlino Roan',
    ],
    percent: 10.4457,
  },
  {
    label: 'Grey',
    names: ['Rose Grey', 'White Grey', 'Dapple Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'],
    percent: 10,
  },
  {
    label: 'Cream (not Dun or Roan)',
    names: [
      'Smoky Black',
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Classic Buckskin',
      'Copper Buckskin',
      'Golden Palomino',
      'Perlino',
      'Seal Buckskin',
      'Light Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
      'Cremello',
      'Smoky Cream',
      'Seal Perlino',
      'Wild Buckskin',
      'Wild Perlino',
    ],
    percent: 6.6942,
  },
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
      'Chocolate Seal Brown',
      'Standard Seal Brown',
    ],
    percent: 3.9893,
  },
  {
    label: 'Appaloosa pattern',
    names: [
      'Snowcap',
      'Fewspot Leopard',
      'Varnish Roan',
      'Moderate Frost Roan Varnish',
      'Moderate Snowflake Leopard',
      'Heavy Snowflake Leopard',
      'Light Frost Roan Varnish',
      'Heavy Frost Roan Varnish',
      'Blanket',
      'Leopard',
      'Near Leopard',
      'Peacock Leopard',
      'Light Snowflake Leopard',
    ],
    percent: 1.8,
  },
];
// Percent of the seal-forced stream (horses with a seal brown base, before modifiers).
const sealTargets = [
  { names: ['Seal Dun'], percent: 17.6533 },
  { names: ['Seal Brown Roan'], percent: 11.5248 },
  { names: ['Standard Seal Brown'], percent: 9.85 },
  { names: ['Dark Seal Brown'], percent: 9.85 },
  { names: ['Light Seal Brown'], percent: 9.85 },
  { names: ['Black Seal Brown'], percent: 9.85 },
  { names: ['Mahogany Seal Brown'], percent: 9.85 },
  { names: ['Chocolate Seal Brown'], percent: 9.85 },
  { names: ['Seal Buckskin'], percent: 5.9764 },
  { names: ['Seal Perlino'], percent: 1.96 },
  { names: ['Seal Brown Dunskin'], percent: 1.7852 },
  { names: ['Blanket'], percent: 1.0716 },
  { names: ['Varnish Roan'], percent: 0.326 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.209 },
  { names: ['Leopard'], percent: 0.1463 },
  { names: ['Near Leopard'], percent: 0.05225 },
  { names: ['Peacock Leopard'], percent: 0.01045 },
  { names: ['Light Snowflake Leopard'], percent: 0.05433 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.05433 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.05433 },
  { names: ['Light Frost Roan Varnish'], percent: 0.05433 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.05433 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.05433 },
  // the looks of two leopard copies
  { names: ['Snowcap'], percent: 0.0564 },
  { names: ['Fewspot Leopard'], percent: 0.011 },
];
const sealFamilies = [
  {
    label: 'Seal Brown',
    names: [
      'Black Seal Brown',
      'Mahogany Seal Brown',
      'Chocolate Seal Brown',
      'Standard Seal Brown',
      'Dark Seal Brown',
      'Light Seal Brown',
    ],
    percent: 59.1003,
  },
  {
    label: 'Dun (not Roan)',
    names: ['Seal Dun', 'Seal Brown Dunskin'],
    percent: 19.4385,
  },
  {
    label: 'Roan (any base)',
    names: ['Seal Brown Roan'],
    percent: 11.5248,
  },
  {
    label: 'Cream (not Dun or Roan)',
    names: ['Seal Buckskin', 'Seal Perlino'],
    percent: 7.9364,
  },
  {
    label: 'Appaloosa pattern',
    names: [
      'Snowcap',
      'Varnish Roan',
      'Fewspot Leopard',
      'Heavy Snowflake Leopard',
      'Heavy Frost Roan Varnish',
      'Moderate Frost Roan Varnish',
      'Light Frost Roan Varnish',
      'Blanket',
      'Light Snowflake Leopard',
      'Moderate Snowflake Leopard',
      'Leopard',
      'Near Leopard',
      'Peacock Leopard',
    ],
    percent: 2,
  },
];
// Percent of the lp-forced stream (every horse carries LP/lp).
const lpTargets = [
  { names: ['Blanket'], percent: 50.76 },
  { names: ['Varnish Roan'], percent: 14.67 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 9.9 },
  { names: ['Leopard'], percent: 6.93 },
  { names: ['Near Leopard'], percent: 2.475 },
  { names: ['Peacock Leopard'], percent: 0.495 },
  { names: ['Light Snowflake Leopard'], percent: 2.445 },
  { names: ['Moderate Snowflake Leopard'], percent: 2.445 },
  { names: ['Heavy Snowflake Leopard'], percent: 2.445 },
  { names: ['Light Frost Roan Varnish'], percent: 2.445 },
  { names: ['Moderate Frost Roan Varnish'], percent: 2.445 },
  { names: ['Heavy Frost Roan Varnish'], percent: 2.445 },
  { names: ['Rose Grey'], percent: 3.3333 },
  { names: ['Dapple Grey'], percent: 2.2222 },
  { names: ['Steel Grey'], percent: 1.1111 },
  { names: ['White Grey'], percent: 1.1111 },
  { names: ['Fleabitten Grey'], percent: 1.1111 },
  { names: ['Light Dapple Grey'], percent: 1.1111 },
];
// Percent of the whole-breed stream showing each pattern flag.
const flagTargets = [
  { flag: 'hasFrameOvero', percent: 5.0063 },
  { flag: 'hasSabino', percent: 8.0222 },
  { flag: 'hasSplash', percent: 2.0059 },
  { flag: 'isAppaloosa', percent: 1.9956 },
];
// Genotype shares of the whole-breed stream, read from the seed's documented weights (percent).
const genotypeTargets = {
  E_Extension: {
    'e/e': 25,
    'E/e': 42,
    'E/E': 33,
  },
  // Equoria-j6cg4: 1% of A/A and of A/a carries Wild Bay (A+).
  A_Agouti: { 'a/a': 30, 'A/a': 35.64, 'A/A': 15.84, 'A/At': 8, 'At/At': 1, 'At/a': 9, 'A+/A': 0.16, 'A+/a': 0.36 },
  Cr_Cream: {
    'n/n': 89,
    'n/Cr': 9,
    'Cr/Cr': 2,
  },
  D_Dun: {
    'D/nd1': 16,
    'D/nd2': 7,
    'nd1/nd1': 10,
    'nd1/nd2': 15,
    'nd2/nd2': 52,
  },
  G_Gray: {
    'g/g': 90,
    'G/g': 10,
  },
  Rn_Roan: {
    'rn/rn': 88,
    'Rn/rn': 12,
  },
  TO_Tobiano: {
    'to/to': 100,
  },
  O_FrameOvero: {
    'n/n': 95,
    'O/n': 5,
  },
  SB1_Sabino1: {
    'n/n': 92,
    'SB1/n': 8,
  },
  SW_SplashWhite: {
    'n/n': 98,
    'SW1/n': 1.9,
    'SW1/SW1': 0.1,
  },
  LP_LeopardComplex: {
    'lp/lp': 98,
    'LP/lp': 1.9,
    'LP/LP': 0.1,
  },
  PATN1_Pattern1: {
    'patn1/patn1': 92,
    'PATN1/patn1': 8,
  },
};
// Every seal-brown modifier name the namer produced on the seal-forced stream, each checked by its own name above.
const sealModifierNames = ['Seal Dun', 'Seal Brown Roan', 'Seal Buckskin', 'Seal Perlino', 'Seal Brown Dunskin'];

describe('Spanish Mustang coat colors (Equoria-z1ys9)', () => {
  let breedName;
  let profile;
  let offList = 0;
  let tobianoGenes = 0;
  const flagCounts = { hasTobiano: 0, hasFrameOvero: 0, hasSabino: 0, hasSplash: 0, isAppaloosa: 0, isWhite: 0 };
  const genotypeCounts = {};
  const wholeCounts = new Map();
  const sealCounts = new Map();
  const lpCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Spanish Mustang.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
        const key = `${locus}=${pair}`;
        genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
      }
      if (genotype.TO_Tobiano.includes('TO')) {
        tobianoGenes++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of Object.keys(flagCounts)) {
        if (phenotype[flag]) {
          flagCounts[flag]++;
        }
      }
      wholeCounts.set(phenotype.colorName, (wholeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    const forcedStream = (mutate, seed, rolls, counts) => {
      const forced = JSON.parse(JSON.stringify(profile));
      mutate(forced.alleleWeights);
      const forcedRng = seededRng(seed);
      for (let i = 0; i < rolls; i++) {
        const genotype = generateGenotype(forced, forcedRng);
        const phenotype = calculateBreedPhenotype(genotype, forced, forcedRng);
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    };
    forcedStream(
      weights => {
        weights.E_Extension = { 'E/e': 0.42, 'E/E': 0.33 };
        weights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.01 };
        weights.G_Gray = { 'g/g': 1 };
      },
      sealSeed,
      sealRolls,
      sealCounts,
    );
    forcedStream(
      weights => {
        weights.LP_LeopardComplex = { 'LP/lp': 1 };
      },
      lpSeed,
      lpRolls,
      lpCounts,
    );
  }, 330000);

  const near = (counts, rolls, names, percent, cap) => {
    const got = (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls) * 100;
    expect([names, Math.abs(got - percent) < tolerance(percent, rolls, cap)]).toEqual([names, true]);
  };

  it('reads its own seed file: the parsed breed name is exactly Spanish Mustang, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Spanish Mustang');
    expect(offList).toBe(0);
    expect([...wholeCounts.values()].reduce((a, b) => a + b, 0)).toBe(wholeRolls);
    expect([...sealCounts.values()].reduce((a, b) => a + b, 0)).toBe(sealRolls);
    expect([...lpCounts.values()].reduce((a, b) => a + b, 0)).toBe(lpRolls);
  });

  it('has no Tobiano gene: allowed to/to only at weight 1, no TO/to genotype and no visible Tobiano over a whole-breed stream (SMR excludes it)', () => {
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(tobianoGenes).toBe(0);
    expect(flagCounts.hasTobiano).toBe(0);
    expect(genotypeCounts['TO_Tobiano=to/to']).toBe(wholeRolls);
  });

  it('leaves Champagne out (undecided: one breed-labelled horse, studbook unknown) and rolls no white or silver', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(flagCounts.isWhite).toBe(0);
    expect([...wholeCounts.keys()].filter(name => /Champagne|Silver|Tobiano/.test(name))).toEqual([]);
  });

  it('keeps the other pinto loci at the seed weights (Frame 5, Sabino 1 8, Splash 2, Leopard 2) and the other pattern flags', () => {
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.95, 'O/n': 0.05 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.92, 'SB1/n': 0.08 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.98, 'SW1/n': 0.019, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.98, 'LP/lp': 0.019, 'LP/LP': 0.001 });
    for (const { flag, percent } of flagTargets) {
      const got = (flagCounts[flag] / wholeRolls) * 100;
      expect([flag, Math.abs(got - percent) < tolerance(percent, wholeRolls, familyCap)]).toEqual([flag, true]);
    }
  });

  it('rolls every genotype at its seeded share and nothing else (cap 0.3 points)', () => {
    for (const [locus, pairs] of Object.entries(genotypeTargets)) {
      for (const [pair, percent] of Object.entries(pairs)) {
        const got = ((genotypeCounts[`${locus}=${pair}`] ?? 0) / wholeRolls) * 100;
        const tol = percent === 100 ? 0.0001 : tolerance(percent, wholeRolls, familyCap);
        expect([locus, pair, Math.abs(got - percent) < tol]).toEqual([locus, pair, true]);
      }
    }
    const rolled = Object.keys(genotypeCounts).filter(key => genotypeTargets[key.split('=')[0]]);
    const listed = Object.entries(genotypeTargets).flatMap(([locus, pairs]) =>
      Object.keys(pairs).map(pair => `${locus}=${pair}`),
    );
    expect(rolled.filter(key => !listed.includes(key))).toEqual([]);
  });

  it('rolls only the named coats on each stream, Wild Bay among them, with no Champagne', () => {
    const known = names => new Set(names.flatMap(target => target.names));
    expect([...wholeCounts.keys()].filter(name => !known(wholeTargets).has(name))).toEqual([]);
    expect([...sealCounts.keys()].filter(name => !known(sealTargets).has(name))).toEqual([]);
    expect([...lpCounts.keys()].filter(name => !known(lpTargets).has(name))).toEqual([]);
    expect(wholeCounts.has('Wild Bay')).toBe(true);
  });

  it('rolls every coat name of the whole-breed stream within its tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of wholeTargets) {
      near(wholeCounts, wholeRolls, names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Chestnut, Black, Seal Brown, Grey, Dun, Roan, Cream, Appaloosa; cap 0.3 points)', () => {
    for (const { names, percent } of wholeFamilies) {
      near(wholeCounts, wholeRolls, names, percent, familyCap);
    }
  });

  it('names every seal-brown modifier and every Seal Brown shade on the seal-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const name of sealModifierNames) {
      expect([name, sealCounts.has(name)]).toEqual([name, true]);
    }
    for (const { names, percent } of sealTargets) {
      near(sealCounts, sealRolls, names, percent, shadeCap);
    }
    for (const { names, percent } of sealFamilies) {
      near(sealCounts, sealRolls, names, percent, familyCap);
    }
  });

  it('names every Appaloosa pattern on the lp-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const { names, percent } of lpTargets) {
      near(lpCounts, lpRolls, names, percent, shadeCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more unless a cap binds, and each below half its own share (halving or doubling fails)', () => {
    const rows = [
      ...wholeTargets.map(({ names, percent }) => [names[0], percent, wholeRolls, shadeCap]),
      ...wholeFamilies.map(({ label, percent }) => [label, percent, wholeRolls, familyCap]),
      ...sealTargets.map(({ names, percent }) => [`seal ${names[0]}`, percent, sealRolls, shadeCap]),
      ...lpTargets.map(({ names, percent }) => [`lp ${names[0]}`, percent, lpRolls, shadeCap]),
    ];
    expect(rows.filter(([, percent, rolls, cap]) => multiple(percent, rolls, cap) < 4)).toEqual([]);
    expect(rows.filter(([, percent, rolls, cap]) => tolerance(percent, rolls, cap) >= percent / 2)).toEqual([]);
    // A 0.05 move of the Tobiano weight (5 points of founders) is far outside the genotype tolerance.
    expect(tolerance(4, wholeRolls, familyCap)).toBeLessThan(0.1);
  });

  it('makes a Snowcap or a Fewspot Leopard only with two leopard copies, and never a Leopard or a Blanket with them', () => {
    expect(namesWithLeopards(profile, 'LP/lp')).toEqual([...namesByLpCopies[1]].sort());
    expect(namesWithLeopards(profile, 'LP/LP')).toEqual([...namesByLpCopies[2]].sort());
  });
});
