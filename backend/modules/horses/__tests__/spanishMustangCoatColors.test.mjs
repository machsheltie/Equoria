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
 *
 * Champagne is in (Equoria-kd8vf; owner ruling Q-DESK-969 A, which authorizes changing this test: a lab study of owner-
 * labelled horses proves that the gene exists in the breed). Cook et al. 2008, Table 2, has one horse listed as a Spanish
 * Mustang, with one Champagne copy. Old contract: no Champagne. New contract: 0.5% of new horses have it, in one copy or
 * two, so each coat that is not grey or leopard gives 0.5% of its own share to the Champagne coats. The new shares are
 * worked out from the weights, not from a run. A Champagne-forced stream (seed 20264204, 400,000 rolls, cap 0.3) checks each
 * of the 21 Champagne coats. No tolerance, seed or roll count that was here changed. This replaces any line above that says
 * otherwise.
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
const champagneSeed = 20264204;
const wholeRolls = 1000000;
const sealRolls = 1100000;
const lpRolls = 1800000;
const champagneRolls = 400000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const tolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const multiple = (percent, count, cap) => tolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of the Champagne-forced stream (every horse has one Champagne copy or two): all 21 Champagne coats.
const champagneTargets = [
  { names: ['Amber Champagne'], percent: 26.9921 },
  { names: ['Gold Champagne'], percent: 15.1109 },
  { names: ['Classic Champagne'], percent: 11.9678 },
  { names: ['Amber Champagne Dun'], percent: 8.1245 },
  { names: ['Sable Champagne'], percent: 4.5333 },
  { names: ['Gold Champagne Dun'], percent: 4.5136 },
  { names: ['Classic Champagne Dun'], percent: 4.0623 },
  { names: ['Amber Cream Champagne'], percent: 2.7295 },
  { names: ['Classic Champagne Roan'], percent: 1.632 },
  { names: ['Gold Cream Champagne'], percent: 1.5281 },
  { names: ['Classic Cream Champagne'], percent: 1.3753 },
  { names: ['Ivory Champagne'], percent: 1.3583 },
  { names: ['Sable Champagne Dun'], percent: 1.3541 },
  { names: ['Amber Cream Dun Champagne'], percent: 0.8216 },
  { names: ['Sable Cream Champagne'], percent: 0.4584 },
  { names: ['Gold Cream Dun Champagne'], percent: 0.4564 },
  { names: ['Classic Cream Dun Champagne'], percent: 0.4108 },
  { names: ['Ivory Dun Champagne'], percent: 0.4057 },
  { names: ['Wild Amber Champagne'], percent: 0.2074 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.1369 },
  { names: ['Wild Amber Cream Champagne'], percent: 0.021 },
];
// Too few horses in the whole-breed stream for a check of each.
const rareChampagnes = champagneTargets.slice(10).flatMap(target => target.names);
// Percent of the whole-breed stream for each coat name the namer rolls.
const wholeTargets = [
  { names: ['Standard Bay'], percent: 11.5687 },
  { names: ['Bay Dun'], percent: 7.1139 },
  { names: ['Nonfading Black'], percent: 5.954 },
  { names: ['Fading Black'], percent: 5.954 },
  { names: ['Red Chestnut'], percent: 4.2339 },
  { names: ['Red Dun'], percent: 3.9521 },
  { names: ['Standard Chestnut'], percent: 3.837 },
  { names: ['Mahogany Bay'], percent: 3.7775 },
  { names: ['Grulla'], percent: 3.5569 },
  { names: ['Bay Roan'], percent: 3.3457 },
  { names: ['Rose Grey'], percent: 3.3333 },
  { names: ['Blood Bay'], percent: 2.8332 },
  { names: ['Dapple Grey'], percent: 2.2222 },
  { names: ['Golden Bay'], percent: 2.1248 },
  { names: ['Copper Bay'], percent: 2.1248 },
  { names: ['Red Roan'], percent: 1.8588 },
  { names: ['Blue Roan'], percent: 1.8371 },
  { names: ['Light Chestnut'], percent: 1.4554 },
  { names: ['Dark Chestnut'], percent: 1.3892 },
  { names: ['Liver Chestnut'], percent: 1.3892 },
  { names: ['Smoky Black'], percent: 1.2041 },
  { names: ['Seal Dun'], percent: 1.1856 },
  { names: ['Honey Bay'], percent: 1.1805 },
  { names: ['Steel Grey'], percent: 1.1111 },
  { names: ['White Grey'], percent: 1.1111 },
  { names: ['Fleabitten Grey'], percent: 1.1111 },
  { names: ['Light Dapple Grey'], percent: 1.1111 },
  { names: ['Classic Buckskin'], percent: 1.0744 },
  { names: ['Bay Dun Roan'], percent: 0.97 },
  { names: ['Golden Chestnut'], percent: 0.9261 },
  { names: ['Seal Brown Roan'], percent: 0.774 },
  { names: ['Dunskin'], percent: 0.7194 },
  { names: ['Golden Buckskin'], percent: 0.6685 },
  { names: ['Standard Seal Brown'], percent: 0.6616 },
  { names: ['Dark Seal Brown'], percent: 0.6616 },
  { names: ['Light Seal Brown'], percent: 0.6616 },
  { names: ['Black Seal Brown'], percent: 0.6616 },
  { names: ['Mahogany Seal Brown'], percent: 0.6616 },
  { names: ['Chocolate Seal Brown'], percent: 0.6616 },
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
  { names: ['Red Dun Roan'], percent: 0.5389 },
  { names: ['Perlino'], percent: 0.5305 },
  { names: ['Grulla Roan'], percent: 0.4851 },
  { names: ['Classic Palomino'], percent: 0.4682 },
  { names: ['Buttermilk Buckskin'], percent: 0.4059 },
  { names: ['Dunalino'], percent: 0.3997 },
  { names: ['Smoky Grulla'], percent: 0.3597 },
  { names: ['Cremello'], percent: 0.3379 },
  { names: ['Golden Palomino'], percent: 0.3345 },
  { names: ['Buckskin Roan'], percent: 0.3284 },
  { names: ['Smoky Cream'], percent: 0.3041 },
  { names: ['Seal Buckskin'], percent: 0.4015 },
  { names: ['Copper Buckskin'], percent: 0.2387 },
  { names: ['Wild Bay'], percent: 0.2064 },
  { names: ['Light Palomino'], percent: 0.2007 },
  { names: ['Palomino Roan'], percent: 0.1825 },
  { names: ['Perlino Dun'], percent: 0.1817 },
  { names: ['Dark Palomino'], percent: 0.1606 },
  { names: ['Seal Perlino'], percent: 0.1316 },
  { names: ['Seal Brown Dunskin'], percent: 0.1199 },
  { names: ['Chocolate Palomino'], percent: 0.1071 },
  { names: ['Cremello Dun'], percent: 0.1009 },
  { names: ['Smoky Cream Dun'], percent: 0.0908 },
  { names: ['Perlino Roan'], percent: 0.0729 },
  { names: ['Isabella Palomino'], percent: 0.0669 },
  { names: ['Wild Buckskin'], percent: 0.0209 },
  {
    names: ['Light Snowflake Leopard', 'Wild Perlino'],
    percent: 0.0535,
  },
  // the looks of two leopard copies
  { names: ['Snowcap'], percent: 0.05076 },
  { names: ['Fewspot Leopard'], percent: 0.0099 },
  // Equoria-kd8vf: the Champagne coats. The ones too rare for this stream are one group here, and each has a share of its own
  // in the Champagne-forced stream.
  { names: ['Amber Champagne'], percent: 0.13496 },
  { names: ['Gold Champagne'], percent: 0.07555 },
  { names: ['Classic Champagne'], percent: 0.05984 },
  { names: ['Amber Champagne Dun'], percent: 0.04062 },
  { names: ['Sable Champagne'], percent: 0.02267 },
  { names: ['Gold Champagne Dun'], percent: 0.02257 },
  { names: ['Classic Champagne Dun'], percent: 0.02031 },
  { names: ['Amber Cream Champagne'], percent: 0.01365 },
  { names: ['Classic Champagne Roan'], percent: 0.00816 },
  { names: ['Gold Cream Champagne'], percent: 0.00764 },
  { names: rareChampagnes, percent: 0.03502 },
];
const wholeFamilies = [
  {
    label: 'Bay',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 23.8159,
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
    percent: 17.7806,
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
    percent: 13.2311,
  },
  {
    label: 'Black',
    names: ['Fading Black', 'Nonfading Black'],
    percent: 11.908,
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
    percent: 10.3935,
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
    percent: 6.6607,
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
    percent: 3.9694,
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
  { label: 'Champagne', names: champagneTargets.flatMap(target => target.names), percent: 0.441 },
];
// Percent of the seal-forced stream (horses with a seal brown base, before modifiers).
const sealTargets = [
  { names: ['Seal Dun'], percent: 17.565 },
  { names: ['Seal Brown Roan'], percent: 11.4672 },
  { names: ['Standard Seal Brown'], percent: 9.8007 },
  { names: ['Dark Seal Brown'], percent: 9.8007 },
  { names: ['Light Seal Brown'], percent: 9.8007 },
  { names: ['Black Seal Brown'], percent: 9.8007 },
  { names: ['Mahogany Seal Brown'], percent: 9.8007 },
  { names: ['Chocolate Seal Brown'], percent: 9.8007 },
  { names: ['Seal Buckskin'], percent: 5.9465 },
  { names: ['Seal Perlino'], percent: 1.9502 },
  { names: ['Seal Brown Dunskin'], percent: 1.7763 },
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
  { names: ['Sable Champagne'], percent: 0.3358 },
  { names: ['Sable Champagne Dun'], percent: 0.1003 },
  { names: ['Sable Cream Champagne'], percent: 0.03396 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.01014 },
  { names: ['Ivory Champagne', 'Ivory Dun Champagne'], percent: 0.0098 },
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
    percent: 58.8048,
  },
  {
    label: 'Dun (not Roan)',
    names: ['Seal Dun', 'Seal Brown Dunskin'],
    percent: 19.3413,
  },
  {
    label: 'Roan (any base)',
    names: ['Seal Brown Roan'],
    percent: 11.4672,
  },
  {
    label: 'Cream (not Dun or Roan)',
    names: ['Seal Buckskin', 'Seal Perlino'],
    percent: 7.8967,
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
  {
    label: 'Champagne',
    names: [
      'Sable Champagne',
      'Sable Champagne Dun',
      'Sable Cream Champagne',
      'Sable Cream Dun Champagne',
      'Ivory Champagne',
      'Ivory Dun Champagne',
    ],
    percent: 0.49,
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
  Ch_Champagne: {
    'n/n': 99.5,
    'Ch/n': 0.4,
    'Ch/Ch': 0.1,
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
  const champagneCounts = new Map();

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
    forcedStream(
      weights => {
        weights.Ch_Champagne = { 'Ch/n': 0.004, 'Ch/Ch': 0.001 };
      },
      champagneSeed,
      champagneRolls,
      champagneCounts,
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

  // Equoria-kd8vf (owner ruling Q-DESK-969 A; it authorizes this change). Old contract: no Champagne, undecided. New contract:
  // new horses can have one copy or two, together at the ruled share.
  it('has Champagne in one copy or two at the ruled share, no Pearl, and rolls no white or silver', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n', 'Ch/Ch']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.995, 'Ch/n': 0.004, 'Ch/Ch': 0.001 });
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(flagCounts.isWhite).toBe(0);
    expect([...wholeCounts.keys()].filter(name => /Pearl|Silver|Tobiano/.test(name))).toEqual([]);
  });

  it('gives each of the 21 Champagne coats its share and shade odds, and no Champagne horse another coat but grey and leopard', () => {
    expect([...champagneCounts.values()].reduce((a, b) => a + b, 0)).toBe(champagneRolls);
    expect(champagneTargets).toHaveLength(21);
    const names = champagneTargets.map(target => target.names[0]);
    expect(names.filter(name => !profile.shadeBias[name])).toEqual([]);
    const others = wholeFamilies.filter(({ label }) => /Grey|Appaloosa/.test(label)).flatMap(family => family.names);
    expect([...champagneCounts.keys()].filter(name => ![...names, ...others].includes(name))).toEqual([]);
    for (const { names: coat, percent } of champagneTargets) {
      near(champagneCounts, champagneRolls, coat, percent, familyCap);
    }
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

  it('rolls only the named coats on each stream, Wild Bay among them', () => {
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

  it('rolls each color family within its tolerance (Bay, Chestnut, Black, Seal Brown, Grey, Dun, Roan, Cream, Appaloosa, Champagne; cap 0.3 points)', () => {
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
      ...champagneTargets.map(({ names, percent }) => [`champagne ${names[0]}`, percent, champagneRolls, familyCap]),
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
