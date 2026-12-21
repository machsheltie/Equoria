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
 *   family    Bay                      25.8278%   pearl-forced      700000   0.2197    4.20     1.84
 *   family    Dun (not Roan)           6.8974%    pearl-forced      700000   0.1272    4.20     0.53
 *   family    Chestnut                 18.8571%   pearl-forced      700000   0.1964    4.20     1.73
 *   family    Black                    12.9281%   pearl-forced      700000   0.1684    4.20     1.57
 *   family    Roan (any base)          5.1903%    pearl-forced      700000   0.1114    4.20     1.50
 *   family    Grey                     8.0035%    pearl-forced      700000   0.1362    4.20     1.04
 *   family    Seal Brown               4.3138%    pearl-forced      700000   0.1020    4.20     2.02
 *   family    Appaloosa pattern        2.7659%    pearl-forced      700000   0.0823    4.20     0.89
 *   family    Silver                   1.0459%    pearl-forced      700000   0.0511    4.20     2.15
 *   family    Champagne                0.9009%    pearl-forced      700000   0.0474    4.20     1.04
 *   family    Pearl                    13.2693%   pearl-forced      700000   0.1703    4.20     1.24
 *   silver-forced names: 79 names in 70 rows (10 rarest names pinned as one group), 1400000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.03 sd), worst single-seed deviation of any row 3.23 sd over 6 seeds
 *   champagne-forced names: 54 names in 52 rows (3 rarest names pinned as one group), 1450000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.02 sd), worst single-seed deviation of any row 2.93 sd over 6 seeds
 *   pearl-forced names: 83 names in 71 rows (13 rarest names pinned as one group), 700000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.12 sd), worst single-seed deviation of any row 2.57 sd over 6 seeds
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
  pearl: { seed: 20264306, rolls: 700000 },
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

// Percent of each stream for each coat name the namer rolls (mean of 6 seeds).
const silverTargets = [
  { names: ['Silver Bay'], percent: 26.3956 },
  { names: ['Silver Black'], percent: 13.2024 },
  { names: ['Red Chestnut'], percent: 7.54 },
  { names: ['Light Chestnut'], percent: 5.6612 },
  { names: ['Silver Seal'], percent: 4.7208 },
  { names: ['Dark Chestnut'], percent: 4.038 },
  { names: ['Silver Buckskin'], percent: 4.0005 },
  { names: ['Silver Bay Dun'], percent: 3.1456 },
  { names: ['Rose Grey'], percent: 2.805 },
  { names: ['Red Dun'], percent: 2.0971 },
  { names: ['Steel Grey'], percent: 2.0248 },
  { names: ['Silver Smoky Black'], percent: 1.9915 },
  { names: ['Silver Bay Roan'], percent: 1.9803 },
  { names: ['Liver Chestnut'], percent: 1.6223 },
  { names: ['Silver Grulla'], percent: 1.5783 },
  { names: ['Red Roan'], percent: 1.444 },
  { names: ['Dapple Grey'], percent: 1.4037 },
  { names: ['Golden Palomino'], percent: 1.1471 },
  { names: ['Silver Blue Roan'], percent: 1.142 },
  { names: ['Fewspot Leopard'], percent: 0.933 },
  { names: ['Snowcap'], percent: 0.8862 },
  { names: ['Light Palomino'], percent: 0.8627 },
  { names: ['Varnish Roan'], percent: 0.8573 },
  { names: ['Dark Palomino'], percent: 0.8535 },
  { names: ['Silver Perlino'], percent: 0.7289 },
  { names: ['White Grey'], percent: 0.7174 },
  { names: ['Seal Buckskin'], percent: 0.6689 },
  { names: ['Fleabitten Grey'], percent: 0.5487 },
  { names: ['Silver Seal Brown Dun'], percent: 0.5256 },
  { names: ['Light Dapple Grey'], percent: 0.5137 },
  { names: ['Cremello'], percent: 0.4738 },
  { names: ['Silver Dunskin'], percent: 0.4431 },
  { names: ['Silver Smoky Cream'], percent: 0.3677 },
  { names: ['Bay Roan'], percent: 0.3366 },
  { names: ['Dunalino'], percent: 0.3153 },
  { names: ['Silver Amber Champagne'], percent: 0.2881 },
  { names: ['Silver Dapple Grulla'], percent: 0.2388 },
  { names: ['Palomino Roan'], percent: 0.2168 },
  { names: ['Gold Champagne'], percent: 0.2048 },
  { names: ['Red Dun Roan'], percent: 0.1572 },
  { names: ['Silver Classic Champagne'], percent: 0.144 },
  { names: ['Seal Perlino'], percent: 0.1208 },
  { names: ['Seal Brown Dunskin'], percent: 0.0749 },
  { names: ['Seal Brown Roan'], percent: 0.0552 },
  { names: ['Cremello Dun'], percent: 0.0527 },
  { names: ['Buckskin Pearl'], percent: 0.0485 },
  { names: ['Silver Sable Champagne'], percent: 0.047 },
  { names: ['Silver Amber Cream Champagne'], percent: 0.0437 },
  { names: ['Palomino Pearl'], percent: 0.0346 },
  { names: ['Silver Amber Dun Champagne'], percent: 0.0324 },
  { names: ['Gold Cream Champagne'], percent: 0.031 },
  { names: ['Smoky Black Pearl'], percent: 0.0242 },
  { names: ['Gold Champagne Dun'], percent: 0.023 },
  { names: ['Silver Classic Cream Champagne'], percent: 0.0217 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0175 },
  { names: ['Silver Classic Dun Champagne'], percent: 0.0163 },
  { names: ['Light Frost Roan Varnish'], percent: 0.0158 },
  { names: ['Silver Ivory Champagne'], percent: 0.0123 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0094 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0094 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0093 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.0083 },
  { names: ['Leopard'], percent: 0.008 },
  { names: ['Silver Sable Cream Champagne'], percent: 0.0078 },
  { names: ['Perlino Pearl'], percent: 0.007 },
  { names: ['Light Snowflake Leopard'], percent: 0.0066 },
  { names: ['Blanket'], percent: 0.0066 },
  { names: ['Silver Sable Dun Champagne'], percent: 0.0052 },
  { names: ['Cremello Pearl'], percent: 0.0051 },
  {
    names: tail(
      'Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Ivory Champagne|Ivory Dun Champagne|Seal Perlino Pearl|Silver Amber Cream Dun Champagne|Silver Classic Cream Dun Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Dun Champagne|Smoky Cream Pearl',
    ),
    percent: 0.0232,
  },
];
const silverFamilies = [
  { label: 'Dun (not Roan)', percent: 2.54 },
  { label: 'Chestnut', percent: 18.8615 },
  { label: 'Roan (any base)', percent: 2.21 },
  { label: 'Grey', percent: 8.0133 },
  { label: 'Cream (not Dun or Roan)', percent: 4.1268 },
  { label: 'Appaloosa pattern', percent: 2.7591 },
  { label: 'Silver', percent: 60.4611 },
  { label: 'Champagne', percent: 0.8956 },
  { label: 'Pearl', percent: 0.1327 },
];
const champagneTargets = [
  { names: ['Amber Champagne'], percent: 28.0665 },
  { names: ['Gold Champagne'], percent: 20.5061 },
  { names: ['Classic Champagne'], percent: 13.0524 },
  { names: ['Sable Champagne'], percent: 4.6796 },
  { names: ['Amber Cream Champagne'], percent: 4.2671 },
  { names: ['Amber Champagne Dun'], percent: 3.121 },
  { names: ['Gold Cream Champagne'], percent: 3.0981 },
  { names: ['Gold Champagne Dun'], percent: 2.2798 },
  { names: ['Rose Grey'], percent: 2.2489 },
  { names: ['Classic Cream Champagne'], percent: 2.1293 },
  { names: ['Steel Grey'], percent: 1.6533 },
  { names: ['Ivory Champagne'], percent: 1.5859 },
  { names: ['Dapple Grey'], percent: 1.568 },
  { names: ['Classic Champagne Dun'], percent: 1.5623 },
  { names: ['Fleabitten Grey'], percent: 1.0839 },
  { names: ['Varnish Roan'], percent: 1.0489 },
  { names: ['White Grey'], percent: 1.0398 },
  { names: ['Classic Champagne Roan'], percent: 0.9812 },
  { names: ['Fewspot Leopard'], percent: 0.8559 },
  { names: ['Snowcap'], percent: 0.7694 },
  { names: ['Sable Cream Champagne'], percent: 0.7148 },
  { names: ['Silver Amber Champagne'], percent: 0.5736 },
  { names: ['Sable Champagne Dun'], percent: 0.5213 },
  { names: ['Amber Cream Dun Champagne'], percent: 0.4737 },
  { names: ['Light Dapple Grey'], percent: 0.4077 },
  { names: ['Gold Cream Dun Champagne'], percent: 0.3446 },
  { names: ['Silver Classic Champagne'], percent: 0.2871 },
  { names: ['Classic Cream Dun Champagne'], percent: 0.2372 },
  { names: ['Ivory Dun Champagne'], percent: 0.1878 },
  { names: ['Silver Sable Champagne'], percent: 0.0959 },
  { names: ['Silver Amber Cream Champagne'], percent: 0.0879 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.0804 },
  { names: ['Silver Amber Dun Champagne'], percent: 0.0631 },
  { names: ['Amber Cream Pearl Champagne'], percent: 0.0437 },
  { names: ['Silver Classic Cream Champagne'], percent: 0.0429 },
  { names: ['Silver Classic Dun Champagne'], percent: 0.0317 },
  { names: ['Gold Cream Pearl Champagne'], percent: 0.0302 },
  { names: ['Silver Ivory Champagne'], percent: 0.0226 },
  { names: ['Classic Cream Pearl Champagne'], percent: 0.0212 },
  { names: ['Light Snowflake Leopard'], percent: 0.0204 },
  { names: ['Silver Sable Cream Champagne'], percent: 0.0139 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.012 },
  { names: ['Silver Sable Dun Champagne'], percent: 0.0118 },
  { names: ['Light Frost Roan Varnish'], percent: 0.0114 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0101 },
  { names: ['Silver Amber Cream Dun Champagne'], percent: 0.0095 },
  { names: ['Blanket'], percent: 0.0091 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0081 },
  { names: ['Sable Cream Pearl Champagne'], percent: 0.0069 },
  { names: ['Leopard'], percent: 0.0069 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0055 },
  {
    names: tail('Silver Classic Cream Dun Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Dun Champagne'),
    percent: 0.0094,
  },
];
const champagneFamilies = [
  { label: 'Grey', percent: 8.0016 },
  { label: 'Appaloosa pattern', percent: 2.7578 },
  { label: 'Champagne', percent: 89.2406 },
];
const pearlTargets = [
  { names: ['Standard Bay'], percent: 10.3306 },
  { names: ['Golden Bay'], percent: 7.7562 },
  { names: ['Mahogany Bay'], percent: 7.741 },
  { names: ['Red Chestnut'], percent: 7.5566 },
  { names: ['Fading Black'], percent: 6.4748 },
  { names: ['Nonfading Black'], percent: 6.4533 },
  { names: ['Light Chestnut'], percent: 5.6539 },
  { names: ['Buckskin Pearl'], percent: 4.8491 },
  { names: ['Palomino Pearl'], percent: 3.4353 },
  { names: ['Bay Dun'], percent: 2.8799 },
  { names: ['Dark Chestnut'], percent: 2.8518 },
  { names: ['Liver Chestnut'], percent: 2.7947 },
  { names: ['Smoky Black Pearl'], percent: 2.4072 },
  { names: ['Rose Grey'], percent: 2.3625 },
  { names: ['Red Dun'], percent: 2.0963 },
  { names: ['Bay Roan'], percent: 1.9542 },
  { names: ['Dapple Grey'], percent: 1.8708 },
  { names: ['Grulla'], percent: 1.4436 },
  { names: ['Red Roan'], percent: 1.4252 },
  { names: ['Fewspot Leopard'], percent: 1.1666 },
  { names: ['Light Dapple Grey'], percent: 1.0277 },
  { names: ['Steel Grey'], percent: 1.017 },
  { names: ['White Grey'], percent: 1.0127 },
  { names: ['Blue Roan'], percent: 0.9701 },
  { names: ['Varnish Roan'], percent: 0.8324 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.8027 },
  { names: ['Perlino Pearl'], percent: 0.7466 },
  { names: ['Fleabitten Grey'], percent: 0.7129 },
  { names: ['Snowcap'], percent: 0.684 },
  { names: ['Chocolate Seal Brown'], percent: 0.623 },
  { names: ['Black Seal Brown'], percent: 0.6221 },
  { names: ['Standard Seal Brown'], percent: 0.6162 },
  { names: ['Dark Seal Brown'], percent: 0.6156 },
  { names: ['Sealskin'], percent: 0.615 },
  { names: ['Light Seal Brown'], percent: 0.614 },
  { names: ['Mahogany Seal Brown'], percent: 0.6079 },
  { names: ['Cremello Pearl'], percent: 0.5321 },
  { names: ['Silver Bay'], percent: 0.5236 },
  { names: ['Seal Dun'], percent: 0.4777 },
  { names: ['Smoky Cream Pearl'], percent: 0.3706 },
  { names: ['Seal Brown Roan'], percent: 0.3581 },
  { names: ['Amber Champagne'], percent: 0.2866 },
  { names: ['Silver Black'], percent: 0.2594 },
  { names: ['Bay Dun Roan'], percent: 0.2171 },
  { names: ['Gold Champagne'], percent: 0.2053 },
  { names: ['Red Dun Roan'], percent: 0.1574 },
  { names: ['Classic Champagne'], percent: 0.1314 },
  { names: ['Seal Perlino Pearl'], percent: 0.1257 },
  { names: ['Grulla Roan'], percent: 0.1082 },
  { names: ['Silver Seal'], percent: 0.0985 },
  { names: ['Silver Bay Dun'], percent: 0.0633 },
  { names: ['Sable Champagne'], percent: 0.0471 },
  { names: ['Amber Cream Pearl Champagne'], percent: 0.041 },
  { names: ['Silver Bay Roan'], percent: 0.0382 },
  { names: ['Gold Cream Pearl Champagne'], percent: 0.0318 },
  { names: ['Silver Grulla'], percent: 0.0318 },
  { names: ['Amber Champagne Dun'], percent: 0.0312 },
  { names: ['Gold Champagne Dun'], percent: 0.0224 },
  { names: ['Classic Cream Pearl Champagne'], percent: 0.0223 },
  { names: ['Silver Blue Roan'], percent: 0.0206 },
  { names: ['Ivory Champagne'], percent: 0.0167 },
  { names: ['Classic Champagne Dun'], percent: 0.0156 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0145 },
  { names: ['Leopard'], percent: 0.0145 },
  { names: ['Ivory Dun Champagne'], percent: 0.0132 },
  { names: ['Blanket'], percent: 0.0119 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0115 },
  { names: ['Classic Champagne Roan'], percent: 0.0106 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0105 },
  { names: ['Silver Seal Brown Dun'], percent: 0.0104 },
  {
    names: tail(
      'Heavy Snowflake Leopard|Light Frost Roan Varnish|Light Snowflake Leopard|Sable Champagne Dun|Sable Cream Pearl Champagne|Silver Amber Champagne|Silver Amber Dun Champagne|Silver Classic Champagne|Silver Classic Dun Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Dun Champagne',
    ),
    percent: 0.046,
  },
];
const pearlFamilies = [
  { label: 'Bay', percent: 25.8278 },
  { label: 'Dun (not Roan)', percent: 6.8974 },
  { label: 'Chestnut', percent: 18.8571 },
  { label: 'Black', percent: 12.9281 },
  { label: 'Roan (any base)', percent: 5.1903 },
  { label: 'Grey', percent: 8.0035 },
  { label: 'Seal Brown', percent: 4.3138 },
  { label: 'Appaloosa pattern', percent: 2.7659 },
  { label: 'Silver', percent: 1.0459 },
  { label: 'Champagne', percent: 0.9009 },
  { label: 'Pearl', percent: 13.2693 },
];
const colourFamilies = {
  Bay: tail('Golden Bay|Mahogany Bay|Standard Bay'),
  'Dun (not Roan)': tail(
    'Bay Dun|Cremello Dun|Dunalino|Dunskin|Grulla|Perlino Dun|Red Dun|Seal Brown Dunskin|Seal Dun|Smoky Cream Dun|Smoky Grulla',
  ),
  Chestnut: tail('Dark Chestnut|Light Chestnut|Liver Chestnut|Red Chestnut'),
  Black: tail('Fading Black|Nonfading Black'),
  'Roan (any base)': tail(
    'Bay Dun Roan|Bay Roan|Blue Roan|Buckskin Roan|Grulla Roan|Palomino Roan|Perlino Roan|Red Dun Roan|Red Roan|Seal Brown Roan',
  ),
  Grey: tail('Dapple Grey|Fleabitten Grey|Light Dapple Grey|Rose Grey|Steel Grey|White Grey'),
  'Cream (not Dun or Roan)': tail(
    'Buttermilk Buckskin|Classic Buckskin|Cremello|Dark Palomino|Golden Buckskin|Golden Palomino|Light Palomino|Perlino|Seal Buckskin|Seal Perlino|Smoky Black|Smoky Cream',
  ),
  'Seal Brown': tail(
    'Black Seal Brown|Chocolate Seal Brown|Dark Seal Brown|Light Seal Brown|Mahogany Seal Brown|Sealskin|Standard Seal Brown',
  ),
  'Appaloosa pattern': tail(
    'Blanket|Fewspot Leopard|Heavy Frost Roan Varnish|Heavy Snowflake Leopard|Leopard|Light Frost Roan Varnish|Light Snowflake Leopard|Moderate Frost Roan Varnish|Moderate Snowflake Leopard|Snowcap|Varnish Roan',
  ),
  Silver: tail(
    'Silver Bay|Silver Bay Dun|Silver Bay Roan|Silver Black|Silver Blue Roan|Silver Buckskin|Silver Dapple Grulla|Silver Dunskin|Silver Grulla|Silver Perlino|Silver Seal|Silver Seal Brown Dun|Silver Smoky Black|Silver Smoky Cream',
  ),
  Champagne: tail(
    'Amber Champagne|Amber Champagne Dun|Amber Cream Champagne|Amber Cream Dun Champagne|Amber Cream Pearl Champagne|Classic Champagne|Classic Champagne Dun|Classic Champagne Roan|Classic Cream Champagne|Classic Cream Dun Champagne|Classic Cream Pearl Champagne|Gold Champagne|Gold Champagne Dun|Gold Cream Champagne|Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Ivory Champagne|Ivory Dun Champagne|Sable Champagne|Sable Champagne Dun|Sable Cream Champagne|Sable Cream Dun Champagne|Sable Cream Pearl Champagne|Silver Amber Champagne|Silver Amber Cream Champagne|Silver Amber Cream Dun Champagne|Silver Amber Dun Champagne|Silver Classic Champagne|Silver Classic Cream Champagne|Silver Classic Cream Dun Champagne|Silver Classic Dun Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Cream Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne',
  ),
  Pearl: tail(
    'Buckskin Pearl|Cremello Pearl|Palomino Pearl|Perlino Pearl|Seal Brown Pearl Cream|Seal Perlino Pearl|Smoky Black Pearl|Smoky Cream Pearl',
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
