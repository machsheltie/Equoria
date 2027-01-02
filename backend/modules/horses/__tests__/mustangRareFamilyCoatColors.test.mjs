/**
 * Mustang coat colors (Equoria-u3dwe, Q-DESK-681 A, Q-DESK-534), part 2 of 2: the silver-forced, champagne-forced and pearl-forced
 * streams, and the check that W20 keeps the horse its own colour. Part 1 (mustangCoatColors.test.mjs) holds the whole-breed, seal-forced
 * and lp-forced streams. Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master 843761e5d): W_DominantWhite allowed [w/w], weight w/w 1, so no founder carried W20.
 * New ruling: W20 (an enhancer that only adds face and leg white; the horse keeps its own colour) was found in 14 of 44
 * Mustang-labelled horses in Avila et al. 2022 (Table 2). Presence evidence only (a coat-test sample, so its 0.20 frequency is not
 * used), and a gene known from a few horses is a very rare roll, about 1 in 200 founders (Q-DESK-681 A): allowed [w/w, W20/w],
 * weights w/w 0.995 and W20/w 0.005. Champagne 0.01 and Pearl 0.01 stay (0 of 44 in Avila, no counted Mustang source). Every other
 * weight is unchanged; the colour mix is the same as before, W20 only adds face and leg white. Existing horses keep their coats
 * (data-only migration 20261222410000_mustang_w20, no horses row touched). Mustang had no coat test before this bead.
 *
 * Every number below was measured by scratch script on the real generator and namer, never read from the seed under test, and is a
 * hard-coded percent of its stream. Name and family constants are the mean of 6 independent seeds (the test seed plus five others).
 * Checks: name tolerance min(0.15 points, 4.2 sampling deviations), family tolerance min(0.3, 4.2). Rare names whose own tolerance
 * would exceed half their share are pinned together as one tail group per stream.
 *
 * Coverage table (families, shares of the stream, tolerance in points, multiple = tolerance / sampling deviation, worst = largest
 * single-seed deviation of the family share from its constant in sampling deviations, over 6 seeds per stream):
 *   kind      family                   share      stream            rolls    tolerance multiple worst
 *   family    Dun (not Roan)           2.5400%    silver-forced     1400000  0.0558    4.20     1.15
 *   family    Chestnut                 18.8615%   silver-forced     1400000  0.1389    4.20     2.39
 *   family    Roan (any base)          2.2100%    silver-forced     1400000  0.0522    4.20     2.37
 *   family    Grey                     8.0133%    silver-forced     1400000  0.0964    4.20     0.57
 *   family    Cream (not Dun or Roan)  4.1268%    silver-forced     1400000  0.0706    4.20     1.69
 *   family    Appaloosa pattern        2.7591%    silver-forced     1400000  0.0581    4.20     1.26
 *   family    Silver                   60.4611%   silver-forced     1400000  0.1736    4.20     1.94
 *   family    Champagne                0.8956%    silver-forced     1400000  0.0334    4.20     1.58
 *   family    Pearl                    0.1327%    silver-forced     1400000  0.0129    4.20     1.34
 *   family    Grey                     8.0016%    champagne-forced  1450000  0.0946    4.20     0.76
 *   family    Appaloosa pattern        2.7578%    champagne-forced  1450000  0.0571    4.20     1.52
 *   family    Champagne                89.2406%   champagne-forced  1450000  0.1081    4.20     0.42
 *   family    Bay                      25.8278%   pearl-forced      800000   0.2197    4.20     1.84
 *   family    Dun (not Roan)           6.8974%    pearl-forced      800000   0.1272    4.20     0.53
 *   family    Chestnut                 18.8571%   pearl-forced      800000   0.1964    4.20     1.73
 *   family    Black                    12.9281%   pearl-forced      800000   0.1684    4.20     1.57
 *   family    Roan (any base)          5.1903%    pearl-forced      800000   0.1114    4.20     1.50
 *   family    Grey                     8.0035%    pearl-forced      800000   0.1362    4.20     1.04
 *   family    Seal Brown               4.3138%    pearl-forced      800000   0.1020    4.20     2.02
 *   family    Appaloosa pattern        2.7659%    pearl-forced      800000   0.0823    4.20     0.89
 *   family    Silver                   1.0459%    pearl-forced      800000   0.0511    4.20     2.15
 *   family    Champagne                0.9009%    pearl-forced      800000   0.0474    4.20     1.04
 *   family    Pearl                    13.2693%   pearl-forced      800000   0.1703    4.20     1.24
 *   silver-forced names: 79 names in 70 rows (10 rarest names pinned as one group), 1400000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.03 sd), worst single-seed deviation of any row 3.23 sd over 6 seeds
 *   champagne-forced names: 54 names in 52 rows (3 rarest names pinned as one group), 1450000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.02 sd), worst single-seed deviation of any row 2.93 sd over 6 seeds
 *   pearl-forced names: 83 names in 71 rows (13 rarest names pinned as one group), 800000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.12 sd), worst single-seed deviation of any row 2.57 sd over 6 seeds
 *   Silver (about 1.2% of founders), Champagne (about 0.9%) and Pearl (about 0.1%) are each under 5%, so each gets a forced-loci
 *   stream: silver-forced (Z/n 1), champagne-forced (Ch/n 1) and pearl-forced (n/prl 1), every other locus at the seed's weights, naming
 *   every Silver, Champagne and Pearl coat by its own name.
 * W20 keeps the horse its own colour: 100000 paired rolls give each genotype once with w/w and once with W20/w (same phenotype seed);
 * measured over 200000 pairs on the scratch script, 0 pairs changed colour family (a shade within the same family can differ, because
 * the shade draw reads the whole genotype) and no horse was white.
 * Seeds (fixed arbitrary before any run; none was picked to pass):
 *   silver-forced: 20264304 (test seed); other five 20264315, 20264316, 20264317, 20264318, 20264319
 *   champagne-forced: 20264305 (test seed); other five 20264316, 20264317, 20264318, 20264319, 20264320
 *   pearl-forced: 20264306 (test seed); other five 20264317, 20264318, 20264319, 20264320, 20264321
 *   paired W20 colour check: genotypes 20264331, phenotype seed i + 1 for pair i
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
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * a new horse has one copy of W20, splash, leopard or Pearl at most; two are for foals. New contract: 0.1 percent of new horses
 * have two copies of each, and no more horses carry any of them. Snowcap, Fewspot Leopard and the coats of two Pearls are sold and
 * have shares here. The pearl-forced stream keeps one Pearl, so it moves only by the two leopard copies. Shares worked out
 * from the weights, as above. This replaces any line above that says otherwise.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mustang.txt');
const streamSpecs = {
  silver: { seed: 20264304, rolls: 1400000 },
  champagne: { seed: 20264305, rolls: 1450000 },
  pearl: { seed: 20264306, rolls: 800000 },
};
const tail = text => text.split('|');
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const tolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const multiple = (percent, count, cap) => tolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of each stream for each coat name the namer rolls (exact enumeration of the founder genotypes, Equoria-j6cg4).
const silverTargets = [
  { names: ['Silver Bay'], percent: 26.3727 },
  { names: ['Silver Black'], percent: 13.1863 },
  { names: ['Red Chestnut'], percent: 6.028 },
  { names: ['Standard Chestnut'], percent: 5.4629 },
  { names: ['Silver Seal'], percent: 4.7263 },
  { names: ['Silver Buckskin'], percent: 3.9971 },
  { names: ['Silver Bay Dun'], percent: 3.1509 },
  { names: ['Rose Grey'], percent: 2.6667 },
  { names: ['Red Dun'], percent: 2.0931 },
  { names: ['Light Chestnut'], percent: 2.0721 },
  { names: ['Silver Smoky Black'], percent: 1.9986 },
  { names: ['Silver Bay Roan'], percent: 1.985 },
  { names: ['Dark Chestnut'], percent: 1.9779 },
  { names: ['Liver Chestnut'], percent: 1.9779 },
  { names: ['Dapple Grey'], percent: 1.7778 },
  { names: ['Silver Grulla'], percent: 1.5754 },
  { names: ['Red Roan'], percent: 1.4418 },
  { names: ['Golden Chestnut'], percent: 1.3186 },
  { names: ['Silver Blue Roan'], percent: 1.1429 },
  { names: ['Classic Palomino'], percent: 0.9993 },
  { names: ['Blanket'], percent: 1.56478 },
  { names: ['Varnish Roan'], percent: 0.47058 },
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.1934 },
  { names: ['Leopard'], percent: 0.1354 },
  { names: ['Near Leopard'], percent: 0.048357 },
  { names: ['Peacock Leopard'], percent: 0.009671 },
  { names: ['Light Snowflake Leopard'], percent: 0.07843 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.07843 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.07843 },
  { names: ['Light Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Steel Grey'], percent: 0.8889 },
  { names: ['White Grey'], percent: 0.8889 },
  { names: ['Fleabitten Grey'], percent: 0.8889 },
  { names: ['Light Dapple Grey'], percent: 0.8889 },
  { names: ['Silver Perlino'], percent: 0.7347 },
  { names: ['Golden Palomino'], percent: 0.7138 },
  { names: ['Silver Seal Brown Dun'], percent: 0.5251 },
  { names: ['Seal Buckskin'], percent: 0.6661 },
  { names: ['Cremello'], percent: 0.4723 },
  { names: ['Silver Dunskin'], percent: 0.4441 },
  { names: ['Light Palomino'], percent: 0.4283 },
  { names: ['Silver Smoky Cream'], percent: 0.3673 },
  { names: ['Dark Palomino'], percent: 0.3426 },
  { names: ['Bay Roan'], percent: 0.3343 },
  { names: ['Dunalino'], percent: 0.3172 },
  { names: ['Silver Amber Champagne'], percent: 0.2867 },
  { names: ['Silver Dapple Grulla'], percent: 0.2388 },
  { names: ['Chocolate Palomino'], percent: 0.2284 },
  { names: ['Palomino Roan'], percent: 0.2149 },
  { names: ['Gold Champagne'], percent: 0.2046 },
  { names: ['Red Dun Roan'], percent: 0.1575 },
  { names: ['Silver Classic Champagne'], percent: 0.1434 },
  { names: ['Isabella Palomino'], percent: 0.1428 },
  { names: ['Seal Perlino'], percent: 0.1224 },
  { names: ['Seal Brown Dunskin'], percent: 0.074 },
  { names: ['Seal Brown Roan'], percent: 0.0557 },
  { names: ['Cremello Dun'], percent: 0.0525 },
  { names: ['Buckskin Pearl'], percent: 0.0482 },
  { names: ['Silver Sable Champagne'], percent: 0.0478 },
  { names: ['Silver Amber Cream Champagne'], percent: 0.0434 },
  { names: ['Palomino Pearl'], percent: 0.0345 },
  { names: ['Silver Amber Dun Champagne'], percent: 0.0319 },
  { names: ['Gold Cream Champagne'], percent: 0.031 },
  { names: ['Smoky Black Pearl'], percent: 0.0241 },
  { names: ['Gold Champagne Dun'], percent: 0.0228 },
  { names: ['Silver Classic Cream Champagne'], percent: 0.0217 },
  { names: ['Silver Classic Dun Champagne'], percent: 0.0159 },
  { names: ['Silver Ivory Champagne'], percent: 0.012 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.008 },
  { names: ['Perlino Pearl'], percent: 0.0074 },
  { names: ['Silver Sable Cream Champagne'], percent: 0.0072 },
  { names: ['Snowcap'], percent: 0.05396 },
  { names: ['Silver Bay Pearl'], percent: 0.03154 },
  { names: ['Chestnut Pearl'], percent: 0.01886 },
  { names: ['Silver Black Pearl'], percent: 0.01577 },
  { names: ['Fewspot Leopard'], percent: 0.00667 },
  {
    names: tail(
      'Chestnut Pearl Dun|Chestnut Pearl Roan|Cremello Pearl|Gold Champagne Pearl|Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Ivory Champagne|Ivory Dun Champagne|Seal Pearl|Seal Pearl Dun|Seal Perlino Pearl|Silver Amber Cream Dun Champagne|Silver Classic Cream Dun Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne|Smoky Cream Pearl',
    ),
    percent: 0.0432,
  },
];
const silverFamilies = [
  { label: 'Dun (not Roan)', percent: 2.5368 },
  { label: 'Chestnut', percent: 18.8376 },
  { label: 'Roan (any base)', percent: 2.2042 },
  { label: 'Grey', percent: 8 },
  { label: 'Cream (not Dun or Roan)', percent: 4.116 },
  { label: 'Appaloosa pattern', percent: 2.76 },
  { label: 'Silver', percent: 60.4926 },
  { label: 'Champagne', percent: 0.8924 },
  { label: 'Pearl', percent: 0.1603 },
];
const champagneTargets = [
  { names: ['Amber Champagne'], percent: 27.845 },
  { names: ['Gold Champagne'], percent: 20.4601 },
  { names: ['Classic Champagne'], percent: 13.0531 },
  { names: ['Sable Champagne'], percent: 4.6785 },
  { names: ['Amber Cream Champagne'], percent: 4.2203 },
  { names: ['Amber Champagne Dun'], percent: 3.1222 },
  { names: ['Gold Cream Champagne'], percent: 3.101 },
  { names: ['Rose Grey'], percent: 2.6667 },
  { names: ['Gold Champagne Dun'], percent: 2.2756 },
  { names: ['Classic Cream Champagne'], percent: 2.1273 },
  { names: ['Dapple Grey'], percent: 1.7778 },
  { names: ['Ivory Champagne'], percent: 1.5838 },
  { names: ['Classic Champagne Dun'], percent: 1.5611 },
  { names: ['Blanket'], percent: 1.56478 },
  { names: ['Varnish Roan'], percent: 0.47058 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.1934 },
  { names: ['Leopard'], percent: 0.1354 },
  { names: ['Near Leopard'], percent: 0.048358 },
  { names: ['Peacock Leopard'], percent: 0.009672 },
  { names: ['Light Snowflake Leopard'], percent: 0.07843 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.07843 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.07843 },
  { names: ['Light Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Classic Champagne Roan'], percent: 0.9825 },
  { names: ['Steel Grey'], percent: 0.8889 },
  { names: ['White Grey'], percent: 0.8889 },
  { names: ['Fleabitten Grey'], percent: 0.8889 },
  { names: ['Light Dapple Grey'], percent: 0.8889 },
  { names: ['Sable Cream Champagne'], percent: 0.7091 },
  { names: ['Silver Amber Champagne'], percent: 0.5735 },
  { names: ['Sable Champagne Dun'], percent: 0.5204 },
  { names: ['Amber Cream Dun Champagne'], percent: 0.4727 },
  { names: ['Gold Cream Dun Champagne'], percent: 0.3446 },
  { names: ['Silver Classic Champagne'], percent: 0.2867 },
  { names: ['Classic Cream Dun Champagne'], percent: 0.2364 },
  { names: ['Wild Amber Champagne'], percent: 0.2263 },
  { names: ['Ivory Dun Champagne'], percent: 0.1874 },
  { names: ['Silver Sable Champagne'], percent: 0.0956 },
  { names: ['Silver Amber Cream Champagne'], percent: 0.0868 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.0788 },
  { names: ['Silver Amber Dun Champagne'], percent: 0.0637 },
  { names: ['Silver Classic Cream Champagne'], percent: 0.0434 },
  { names: ['Amber Cream Pearl Champagne'], percent: 0.0426 },
  { names: ['Wild Amber Cream Champagne'], percent: 0.0343 },
  { names: ['Silver Classic Dun Champagne'], percent: 0.0319 },
  { names: ['Gold Cream Pearl Champagne'], percent: 0.0313 },
  { names: ['Silver Ivory Champagne'], percent: 0.024 },
  { names: ['Classic Cream Pearl Champagne'], percent: 0.0215 },
  { names: ['Silver Sable Cream Champagne'], percent: 0.0145 },
  { names: ['Silver Sable Dun Champagne'], percent: 0.0106 },
  { names: ['Silver Amber Cream Dun Champagne'], percent: 0.0096 },
  { names: ['Sable Cream Pearl Champagne'], percent: 0.0072 },
  { names: ['Snowcap'], percent: 0.05396 },
  { names: ['Amber Champagne Pearl'], percent: 0.02787 },
  { names: ['Gold Champagne Pearl'], percent: 0.02048 },
  { names: ['Classic Champagne Pearl'], percent: 0.01405 },
  { names: ['Fewspot Leopard'], percent: 0.00667 },
  {
    names: tail(
      'Sable Champagne Pearl|Silver Classic Cream Dun Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Dun Champagne|Wild Amber Champagne Pearl|Wild Amber Cream Champagne Pearl',
    ),
    percent: 0.0143,
  },
];
const champagneFamilies = [
  { label: 'Grey', percent: 8 },
  { label: 'Appaloosa pattern', percent: 2.76 },
  { label: 'Champagne', percent: 89.24 },
];
const pearlTargets = [
  { names: ['Standard Bay'], percent: 12.567 },
  { names: ['Nonfading Black'], percent: 6.4678 },
  { names: ['Fading Black'], percent: 6.4678 },
  { names: ['Red Chestnut'], percent: 6.0341 },
  { names: ['Standard Chestnut'], percent: 5.4684 },
  { names: ['Buckskin Pearl'], percent: 4.7895 },
  { names: ['Mahogany Bay'], percent: 4.1035 },
  { names: ['Palomino Pearl'], percent: 3.4456 },
  { names: ['Blood Bay'], percent: 3.0776 },
  { names: ['Bay Dun'], percent: 2.8746 },
  { names: ['Rose Grey'], percent: 2.6667 },
  { names: ['Smoky Black Pearl'], percent: 2.4119 },
  { names: ['Golden Bay'], percent: 2.3082 },
  { names: ['Copper Bay'], percent: 2.3082 },
  { names: ['Red Dun'], percent: 2.0952 },
  { names: ['Light Chestnut'], percent: 2.0742 },
  { names: ['Dark Chestnut'], percent: 1.9799 },
  { names: ['Liver Chestnut'], percent: 1.9799 },
  { names: ['Bay Roan'], percent: 1.9473 },
  { names: ['Dapple Grey'], percent: 1.7778 },
  { names: ['Grulla'], percent: 1.4373 },
  { names: ['Red Roan'], percent: 1.4193 },
  { names: ['Golden Chestnut'], percent: 1.32 },
  { names: ['Honey Bay'], percent: 1.2823 },
  { names: ['Blanket'], percent: 1.56478 },
  { names: ['Varnish Roan'], percent: 0.47058 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.1934 },
  { names: ['Leopard'], percent: 0.1354 },
  { names: ['Near Leopard'], percent: 0.048357 },
  { names: ['Peacock Leopard'], percent: 0.009671 },
  { names: ['Light Snowflake Leopard'], percent: 0.07843 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.07843 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.07843 },
  { names: ['Light Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.07843 },
  { names: ['Blue Roan'], percent: 0.9736 },
  { names: ['Steel Grey'], percent: 0.8889 },
  { names: ['White Grey'], percent: 0.8889 },
  { names: ['Fleabitten Grey'], percent: 0.8889 },
  { names: ['Light Dapple Grey'], percent: 0.8889 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.804 },
  { names: ['Perlino Pearl'], percent: 0.7368 },
  { names: ['Standard Seal Brown'], percent: 0.7186 },
  { names: ['Dark Seal Brown'], percent: 0.7186 },
  { names: ['Light Seal Brown'], percent: 0.7186 },
  { names: ['Black Seal Brown'], percent: 0.7186 },
  { names: ['Mahogany Seal Brown'], percent: 0.7186 },
  { names: ['Chocolate Seal Brown'], percent: 0.7186 },
  { names: ['Cremello Pearl'], percent: 0.5301 },
  { names: ['Silver Bay'], percent: 0.528 },
  { names: ['Seal Dun'], percent: 0.4791 },
  { names: ['Smoky Cream Pearl'], percent: 0.3711 },
  { names: ['Seal Brown Roan'], percent: 0.3606 },
  { names: ['Amber Champagne'], percent: 0.2787 },
  { names: ['Silver Black'], percent: 0.264 },
  { names: ['Wild Bay'], percent: 0.2242 },
  { names: ['Bay Dun Roan'], percent: 0.2164 },
  { names: ['Gold Champagne'], percent: 0.2048 },
  { names: ['Red Dun Roan'], percent: 0.1577 },
  { names: ['Classic Champagne'], percent: 0.1307 },
  { names: ['Seal Perlino Pearl'], percent: 0.1237 },
  { names: ['Grulla Roan'], percent: 0.1082 },
  { names: ['Silver Seal'], percent: 0.0946 },
  { names: ['Silver Bay Dun'], percent: 0.0631 },
  { names: ['Sable Champagne'], percent: 0.0468 },
  { names: ['Amber Cream Pearl Champagne'], percent: 0.0426 },
  { names: ['Silver Bay Roan'], percent: 0.0397 },
  { names: ['Wild Buckskin Pearl'], percent: 0.0343 },
  { names: ['Silver Grulla'], percent: 0.0315 },
  { names: ['Gold Cream Pearl Champagne'], percent: 0.0313 },
  { names: ['Amber Champagne Dun'], percent: 0.0312 },
  { names: ['Gold Champagne Dun'], percent: 0.0228 },
  { names: ['Classic Cream Pearl Champagne'], percent: 0.0215 },
  { names: ['Silver Blue Roan'], percent: 0.0199 },
  { names: ['Ivory Champagne'], percent: 0.0158 },
  { names: ['Classic Champagne Dun'], percent: 0.0156 },
  { names: ['Ivory Dun Champagne'], percent: 0.0132 },
  { names: ['Snowcap'], percent: 0.05396 },
  {
    names: tail(
      'Classic Champagne Roan|Fewspot Leopard|Sable Champagne Dun|Sable Cream Pearl Champagne|Silver Amber Champagne|Silver Amber Dun Champagne|Silver Classic Champagne|Silver Classic Dun Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Dun Champagne|Silver Seal Brown Dun|Wild Amber Champagne|Wild Amber Cream Champagne Pearl|Wild Perlino Pearl',
    ),
    percent: 0.0598,
  },
];
const pearlFamilies = [
  { label: 'Bay', percent: 25.8711 },
  { label: 'Dun (not Roan)', percent: 6.8861 },
  { label: 'Chestnut', percent: 18.8565 },
  { label: 'Black', percent: 12.9355 },
  { label: 'Roan (any base)', percent: 5.1831 },
  { label: 'Grey', percent: 8 },
  { label: 'Seal Brown', percent: 4.3118 },
  { label: 'Appaloosa pattern', percent: 2.76 },
  { label: 'Silver', percent: 1.0513 },
  { label: 'Champagne', percent: 0.8924 },
  { label: 'Pearl', percent: 13.2521 },
];
const colourFamilies = {
  Bay: tail('Blood Bay|Copper Bay|Golden Bay|Honey Bay|Mahogany Bay|Standard Bay|Wild Bay'),
  'Dun (not Roan)': tail(
    'Bay Dun|Cremello Dun|Dunalino|Dunskin|Grulla|Perlino Dun|Red Dun|Seal Brown Dunskin|Seal Dun|Smoky Cream Dun|Smoky Grulla',
  ),
  Chestnut: tail('Dark Chestnut|Golden Chestnut|Light Chestnut|Liver Chestnut|Red Chestnut|Standard Chestnut'),
  Black: tail('Fading Black|Nonfading Black'),
  'Roan (any base)': tail(
    'Bay Dun Roan|Bay Roan|Blue Roan|Buckskin Roan|Grulla Roan|Palomino Roan|Perlino Roan|Red Dun Roan|Red Roan|Seal Brown Roan',
  ),
  Grey: tail('Dapple Grey|Fleabitten Grey|Light Dapple Grey|Rose Grey|Steel Grey|White Grey'),
  'Cream (not Dun or Roan)': tail(
    'Buttermilk Buckskin|Chocolate Palomino|Classic Buckskin|Classic Palomino|Copper Buckskin|Cremello|Dark Palomino|Golden Buckskin|Golden Palomino|Isabella Palomino|Light Palomino|Perlino|Seal Buckskin|Seal Perlino|Smoky Black|Smoky Cream|Wild Buckskin|Wild Perlino',
  ),
  'Seal Brown': tail(
    'Black Seal Brown|Chocolate Seal Brown|Dark Seal Brown|Light Seal Brown|Mahogany Seal Brown|Standard Seal Brown',
  ),
  'Appaloosa pattern': tail(
    'Blanket|Fewspot Leopard|Heavy Frost Roan Varnish|Heavy Snowflake Leopard|Leopard|Light Frost Roan Varnish|Light Snowflake Leopard|Moderate Frost Roan Varnish|Moderate Snowflake Leopard|Near Leopard|Peacock Leopard|Snowcap|Varnish Roan',
  ),
  Silver: tail(
    'Silver Bay|Silver Bay Dun|Silver Bay Pearl|Silver Bay Roan|Silver Black|Silver Black Pearl|Silver Blue Roan|Silver Buckskin|Silver Dapple Grulla|Silver Dunskin|Silver Grulla|Silver Perlino|Silver Seal|Silver Seal Brown Dun|Silver Smoky Black|Silver Smoky Cream',
  ),
  Champagne: tail(
    'Amber Champagne|Amber Champagne Dun|Amber Champagne Pearl|Amber Cream Champagne|Amber Cream Dun Champagne|Amber Cream Pearl Champagne|Classic Champagne|Classic Champagne Dun|Classic Champagne Pearl|Classic Champagne Roan|Classic Cream Champagne|Classic Cream Dun Champagne|Classic Cream Pearl Champagne|Gold Champagne|Gold Champagne Dun|Gold Champagne Pearl|Gold Cream Champagne|Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Ivory Champagne|Ivory Dun Champagne|Sable Champagne|Sable Champagne Dun|Sable Champagne Pearl|Sable Cream Champagne|Sable Cream Dun Champagne|Sable Cream Pearl Champagne|Silver Amber Champagne|Silver Amber Cream Champagne|Silver Amber Cream Dun Champagne|Silver Amber Dun Champagne|Silver Classic Champagne|Silver Classic Cream Champagne|Silver Classic Cream Dun Champagne|Silver Classic Dun Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Cream Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne|Wild Amber Champagne|Wild Amber Champagne Pearl|Wild Amber Cream Champagne|Wild Amber Cream Champagne Pearl',
  ),
  Pearl: tail(
    'Bay Pearl|Bay Pearl Dun|Black Pearl|Black Pearl Dun|Black Pearl Roan|Buckskin Pearl|Chestnut Pearl|Chestnut Pearl Dun|Chestnut Pearl Roan|Cremello Pearl|Palomino Pearl|Perlino Pearl|Seal Brown Pearl Cream|Seal Pearl|Seal Pearl Dun|Seal Perlino Pearl|Smoky Black Pearl|Smoky Cream Pearl|Wild Bay Pearl|Wild Buckskin Pearl|Wild Perlino Pearl',
  ),
};

describe('Mustang coat colors, part 2 (Equoria-u3dwe)', () => {
  let breedName;
  let profile;
  const counts = { silver: new Map(), champagne: new Map(), pearl: new Map() };

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mustang.txt'));
    const forcedStream = (mutate, stream) => {
      const forced = JSON.parse(JSON.stringify(profile));
      mutate(forced.alleleWeights);
      const forcedRng = seededRng(streamSpecs[stream].seed);
      for (let i = 0; i < streamSpecs[stream].rolls; i++) {
        const genotype = generateGenotype(forced, forcedRng);
        const phenotype = calculateBreedPhenotype(genotype, forced, forcedRng);
        counts[stream].set(phenotype.colorName, (counts[stream].get(phenotype.colorName) ?? 0) + 1);
      }
    };
    forcedStream(weights => {
      weights.Z_Silver = { 'Z/n': 1 };
    }, 'silver');
    forcedStream(weights => {
      weights.Ch_Champagne = { 'Ch/n': 1 };
    }, 'champagne');
    forcedStream(weights => {
      weights.Prl_Pearl = { 'n/prl': 1 };
    }, 'pearl');
  }, 540000);

  const percentOf = (stream, names) => {
    const got = names.reduce((sum, name) => sum + (counts[stream].get(name) ?? 0), 0);
    return (got / streamSpecs[stream].rolls) * 100;
  };
  const near = (stream, names, percent, cap) => {
    const got = percentOf(stream, names);
    expect([stream, names, Math.abs(got - percent) < tolerance(percent, streamSpecs[stream].rolls, cap)]).toEqual([
      stream,
      names,
      true,
    ]);
  };
  const total = stream => [...counts[stream].values()].reduce((a, b) => a + b, 0);
  const named = targets => new Set(targets.flatMap(target => target.names));

  it('reads its own seed file: the parsed breed name is exactly Mustang and the forced streams ran in full', () => {
    expect(breedName).toBe('Mustang');
    for (const stream of Object.keys(counts)) {
      expect([stream, total(stream)]).toEqual([stream, streamSpecs[stream].rolls]);
    }
  });

  it('rolls only the named coats on each stream (every name sits in a row or the rare-name group)', () => {
    const targets = { silver: silverTargets, champagne: champagneTargets, pearl: pearlTargets };
    for (const stream of Object.keys(counts)) {
      const known = named(targets[stream]);
      expect([stream, [...counts[stream].keys()].filter(name => !known.has(name))]).toEqual([stream, []]);
    }
  });

  it('names every Silver, Champagne and Pearl coat on its own forced stream, each within its tolerance (cap 0.15)', () => {
    for (const [stream, targets, families] of [
      ['silver', silverTargets, silverFamilies],
      ['champagne', champagneTargets, champagneFamilies],
      ['pearl', pearlTargets, pearlFamilies],
    ]) {
      for (const { names, percent } of targets) {
        near(stream, names, percent, shadeCap);
      }
      for (const { label, percent } of families) {
        near(stream, colourFamilies[label], percent, familyCap);
      }
    }
  });

  it('W20 keeps the horse its own colour: the same genotype with and without W20 stays in the same colour family and is never white', () => {
    const familyOf = {};
    for (const [label, names] of Object.entries(colourFamilies)) {
      for (const name of names) {
        familyOf[name] = label;
      }
    }
    const rng = seededRng(20264331);
    let changed = 0;
    let white = 0;
    let unknown = 0;
    const pairs = 100000;
    for (let i = 0; i < pairs; i++) {
      const genotype = generateGenotype(profile, rng);
      const plain = calculateBreedPhenotype({ ...genotype, W_DominantWhite: 'w/w' }, profile, seededRng(i + 1));
      const enhanced = calculateBreedPhenotype({ ...genotype, W_DominantWhite: 'W20/w' }, profile, seededRng(i + 1));
      if (!familyOf[plain.colorName] || !familyOf[enhanced.colorName]) {
        unknown++;
      } else if (familyOf[plain.colorName] !== familyOf[enhanced.colorName]) {
        changed++;
      }
      if (enhanced.isWhite) {
        white++;
      }
    }
    expect({ changed, white, unknown }).toEqual({ changed: 0, white: 0, unknown: 0 });
  });

  it('sizes every check at 4 sampling deviations or more unless a cap binds, and each below half its own share (halving or doubling fails)', () => {
    const rows = [
      ...silverTargets.map(({ names, percent }) => [`silver ${names[0]}`, percent, streamSpecs.silver.rolls, shadeCap]),
      ...silverFamilies.map(({ label, percent }) => [`silver ${label}`, percent, streamSpecs.silver.rolls, familyCap]),
      ...champagneTargets.map(({ names, percent }) => [
        `champagne ${names[0]}`,
        percent,
        streamSpecs.champagne.rolls,
        shadeCap,
      ]),
      ...champagneFamilies.map(({ label, percent }) => [
        `champagne ${label}`,
        percent,
        streamSpecs.champagne.rolls,
        familyCap,
      ]),
      ...pearlTargets.map(({ names, percent }) => [`pearl ${names[0]}`, percent, streamSpecs.pearl.rolls, shadeCap]),
      ...pearlFamilies.map(({ label, percent }) => [`pearl ${label}`, percent, streamSpecs.pearl.rolls, familyCap]),
    ];
    expect(rows.filter(([, percent, rolls, cap]) => multiple(percent, rolls, cap) < 4)).toEqual([]);
    expect(rows.filter(([, percent, rolls, cap]) => tolerance(percent, rolls, cap) >= percent / 2)).toEqual([]);
  });
});
