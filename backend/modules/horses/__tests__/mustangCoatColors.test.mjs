/**
 * Mustang coat colors (Equoria-u3dwe, Q-DESK-681 A, Q-DESK-534), part 1 of 2: the whole-breed, seal-forced and lp-forced streams.
 * Part 2 (mustangRareFamilyCoatColors.test.mjs) holds the silver, champagne and pearl streams and the W20 colour check, so each
 * file stays near 150 s. Targets are game estimates, never shown to players.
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
 * Checks: name tolerance min(0.15 points, 4.2 sampling deviations), family and genotype tolerance min(0.3, 4.2). Rare names whose
 * own tolerance would exceed half their share are pinned together as one tail group per stream. Worst single-seed deviation of any
 * genotype share over the 6 whole-breed seeds: 2.60 sd (A_Agouti A/a); of any flag share: hasFrameOvero 0.83, hasSabino 1.26, hasSplash 1.79, isAppaloosa 1.53, hasTobiano 0.72, isWhite 0.00 sd.
 *
 * Coverage table (families, shares of the stream, tolerance in points, multiple = tolerance / sampling deviation, worst = largest
 * single-seed deviation of the family share from its constant in sampling deviations, over 6 seeds per stream):
 *   kind      family                   share      stream            rolls    tolerance multiple worst
 *   family    Bay                      25.8738%   whole             800000   0.2056    4.20     1.21
 *   family    Dun (not Roan)           8.0964%    whole             800000   0.1281    4.20     1.72
 *   family    Chestnut                 18.8298%   whole             800000   0.1836    4.20     1.54
 *   family    Black                    12.9616%   whole             800000   0.1577    4.20     1.71
 *   family    Roan (any base)          6.0062%    whole             800000   0.1116    4.20     1.43
 *   family    Grey                     7.9802%    whole             800000   0.1272    4.20     1.26
 *   family    Cream (not Dun or Roan)  10.9365%   whole             800000   0.1466    4.20     1.94
 *   family    Seal Brown               4.3168%    whole             800000   0.0954    4.20     2.35
 *   family    Appaloosa pattern        2.7662%    whole             800000   0.0770    4.20     1.65
 *   family    Silver                   1.2020%    whole             800000   0.0512    4.20     1.90
 *   family    Champagne                0.8962%    whole             800000   0.0443    4.20     1.93
 *   family    Pearl                    0.1343%    whole             800000   0.0172    4.20     0.81
 *   family    Dun (not Roan)           8.5856%    seal-forced       800000   0.1316    4.20     0.90
 *   family    Roan (any base)          6.4586%    seal-forced       800000   0.1154    4.20     1.59
 *   family    Cream (not Dun or Roan)  12.2325%   seal-forced       800000   0.1539    4.20     1.55
 *   family    Seal Brown               66.9594%   seal-forced       800000   0.2209    4.20     1.50
 *   family    Appaloosa pattern        3.0086%    seal-forced       800000   0.0802    4.20     0.61
 *   family    Silver                   1.6344%    seal-forced       800000   0.0595    4.20     0.87
 *   family    Champagne                0.9773%    seal-forced       800000   0.0462    4.20     1.03
 *   family    Pearl                    0.1436%    seal-forced       800000   0.0178    4.20     0.97
 *   family    Grey                     7.9939%    lp-forced         1650000  0.0887    4.20     2.09
 *   family    Appaloosa pattern        92.0061%   lp-forced         1650000  0.0887    4.20     2.09
 *   whole names: 124 names in 89 rows (36 rarest names pinned as one group), 800000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1430, smallest multiple 4.20 sd), worst single-seed deviation of any row 3.53 sd over 6 seeds
 *   seal-forced names: 40 names in 30 rows (11 rarest names pinned as one group), 800000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1429, smallest multiple 4.20 sd), worst single-seed deviation of any row 2.47 sd over 6 seeds
 *   lp-forced names: 17 names in 17 rows (no tail group), 1650000 rolls, tolerance min(0.15, 4.2 sd) each (largest 0.1500, smallest multiple 4.06 sd), worst single-seed deviation of any row 2.24 sd over 6 seeds
 *   Seal Brown (about 4.3% of founders), Appaloosa patterns (about 2.8%), Silver (about 1.2%), Champagne (about 0.9%) and Pearl (about 0.1%)
 *   are each under 5%. Seal Brown and Appaloosa get their forced-loci streams here: seal-forced (E/e 0.4, E/E 0.3; At/a 0.09, At/At 0.01;
 *   g/g; every other locus at the seed's weights) names every Seal Brown shade and every seal-brown modifier the namer produced
 *   (Sable Champagne, Sable Champagne Dun, Sable Cream Champagne, Sable Cream Dun Champagne, Sable Cream Pearl Champagne, Seal Brown Dunskin, Seal Brown Pearl Cream, Seal Brown Roan, Seal Buckskin, Seal Dun, Seal Perlino, Seal Perlino Pearl, Silver Sable Champagne, Silver Sable Cream Champagne, Silver Sable Cream Dun Champagne, Silver Sable Dun Champagne, Silver Seal, Silver Seal Brown Dun) by its own name; lp-forced (LP/lp 1) names every Appaloosa pattern. Silver, Champagne and Pearl are in part 2.
 * Seeds (fixed arbitrary before any run; none was picked to pass):
 *   whole: 20264301 (test seed); other five 20264312, 20264313, 20264314, 20264315, 20264316
 *   seal-forced: 20264302 (test seed); other five 20264313, 20264314, 20264315, 20264316, 20264317
 *   lp-forced: 20264303 (test seed); other five 20264314, 20264315, 20264316, 20264317, 20264318
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateMarkings, whiteEnhancementLevel } from '../services/markingGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mustang.txt');
const streamSpecs = {
  whole: { seed: 20264301, rolls: 800000 },
  seal: { seed: 20264302, rolls: 800000 },
  lp: { seed: 20264303, rolls: 1650000 },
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
const wholeTargets = [
  { names: ['Standard Bay'], percent: 10.3378 },
  { names: ['Golden Bay'], percent: 7.7765 },
  { names: ['Mahogany Bay'], percent: 7.7595 },
  { names: ['Red Chestnut'], percent: 7.5265 },
  { names: ['Nonfading Black'], percent: 6.4829 },
  { names: ['Fading Black'], percent: 6.4787 },
  { names: ['Light Chestnut'], percent: 5.6659 },
  { names: ['Dark Chestnut'], percent: 3.9617 },
  { names: ['Bay Dun'], percent: 2.8762 },
  { names: ['Rose Grey'], percent: 2.3616 },
  { names: ['Red Dun'], percent: 2.0976 },
  { names: ['Bay Roan'], percent: 1.9844 },
  { names: ['Smoky Black'], percent: 1.9572 },
  { names: ['White Grey'], percent: 1.7446 },
  { names: ['Dapple Grey'], percent: 1.7438 },
  { names: ['Liver Chestnut'], percent: 1.6757 },
  { names: ['Golden Buckskin'], percent: 1.5643 },
  { names: ['Red Roan'], percent: 1.4361 },
  { names: ['Grulla'], percent: 1.4328 },
  { names: ['Classic Buckskin'], percent: 1.1858 },
  { names: ['Buttermilk Buckskin'], percent: 1.179 },
  { names: ['Golden Palomino'], percent: 1.1492 },
  { names: ['Blue Roan'], percent: 1.1389 },
  { names: ['Snowcap'], percent: 1.028 },
  { names: ['Fewspot Leopard'], percent: 0.8884 },
  { names: ['Dark Palomino'], percent: 0.8561 },
  { names: ['Light Palomino'], percent: 0.8544 },
  { names: ['Light Dapple Grey'], percent: 0.803 },
  { names: ['Varnish Roan'], percent: 0.7651 },
  { names: ['Steel Grey'], percent: 0.7254 },
  { names: ['Seal Buckskin'], percent: 0.6668 },
  { names: ['Mahogany Seal Brown'], percent: 0.6227 },
  { names: ['Sealskin'], percent: 0.6181 },
  { names: ['Standard Seal Brown'], percent: 0.618 },
  { names: ['Light Seal Brown'], percent: 0.617 },
  { names: ['Black Seal Brown'], percent: 0.6158 },
  { names: ['Chocolate Seal Brown'], percent: 0.613 },
  { names: ['Dark Seal Brown'], percent: 0.6122 },
  { names: ['Perlino'], percent: 0.607 },
  { names: ['Fleabitten Grey'], percent: 0.6018 },
  { names: ['Silver Bay'], percent: 0.5247 },
  { names: ['Seal Dun'], percent: 0.4795 },
  { names: ['Cremello'], percent: 0.47 },
  { names: ['Dunskin'], percent: 0.4388 },
  { names: ['Seal Brown Roan'], percent: 0.4138 },
  { names: ['Smoky Cream'], percent: 0.3231 },
  { names: ['Dunalino'], percent: 0.3199 },
  { names: ['Buckskin Roan'], percent: 0.2953 },
  { names: ['Amber Champagne'], percent: 0.281 },
  { names: ['Silver Black'], percent: 0.259 },
  { names: ['Palomino Roan'], percent: 0.2158 },
  { names: ['Smoky Grulla'], percent: 0.2143 },
  { names: ['Bay Dun Roan'], percent: 0.2125 },
  { names: ['Gold Champagne'], percent: 0.2027 },
  { names: ['Red Dun Roan'], percent: 0.1558 },
  { names: ['Classic Champagne'], percent: 0.1314 },
  { names: ['Seal Perlino'], percent: 0.1237 },
  { names: ['Grulla Roan'], percent: 0.1072 },
  { names: ['Silver Seal'], percent: 0.0912 },
  { names: ['Silver Buckskin'], percent: 0.0801 },
  { names: ['Seal Brown Dunskin'], percent: 0.0743 },
  { names: ['Perlino Dun'], percent: 0.0728 },
  { names: ['Silver Bay Dun'], percent: 0.063 },
  { names: ['Cremello Dun'], percent: 0.0543 },
  { names: ['Buckskin Pearl'], percent: 0.0489 },
  { names: ['Sable Champagne'], percent: 0.0474 },
  { names: ['Perlino Roan'], percent: 0.0463 },
  { names: ['Amber Cream Champagne'], percent: 0.0444 },
  { names: ['Silver Smoky Black'], percent: 0.0418 },
  { names: ['Silver Bay Roan'], percent: 0.0401 },
  { names: ['Smoky Cream Dun'], percent: 0.036 },
  { names: ['Palomino Pearl'], percent: 0.0345 },
  { names: ['Gold Cream Champagne'], percent: 0.0309 },
  { names: ['Silver Grulla'], percent: 0.0308 },
  { names: ['Amber Champagne Dun'], percent: 0.0304 },
  { names: ['Smoky Black Pearl'], percent: 0.0242 },
  { names: ['Gold Champagne Dun'], percent: 0.0239 },
  { names: ['Silver Blue Roan'], percent: 0.0235 },
  { names: ['Classic Cream Champagne'], percent: 0.0217 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0203 },
  { names: ['Classic Champagne Dun'], percent: 0.0163 },
  { names: ['Ivory Champagne'], percent: 0.0161 },
  { names: ['Silver Perlino'], percent: 0.0152 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.0147 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0124 },
  { names: ['Classic Champagne Roan'], percent: 0.0105 },
  { names: ['Silver Seal Brown Dun'], percent: 0.0101 },
  { names: ['Blanket'], percent: 0.0089 },
  {
    names: tail(
      'Amber Cream Dun Champagne|Amber Cream Pearl Champagne|Classic Cream Dun Champagne|Classic Cream Pearl Champagne|Cremello Pearl|Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Heavy Frost Roan Varnish|Ivory Dun Champagne|Leopard|Light Frost Roan Varnish|Light Snowflake Leopard|Perlino Pearl|Sable Champagne Dun|Sable Cream Champagne|Sable Cream Dun Champagne|Sable Cream Pearl Champagne|Seal Brown Pearl Cream|Seal Perlino Pearl|Silver Amber Champagne|Silver Amber Cream Champagne|Silver Amber Cream Dun Champagne|Silver Amber Dun Champagne|Silver Classic Champagne|Silver Classic Cream Champagne|Silver Classic Cream Dun Champagne|Silver Classic Dun Champagne|Silver Dapple Grulla|Silver Dunskin|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Cream Champagne|Silver Sable Dun Champagne|Silver Smoky Cream|Smoky Cream Pearl',
    ),
    percent: 0.1173,
  },
];
const wholeFamilies = [
  { label: 'Bay', percent: 25.8738 },
  { label: 'Dun (not Roan)', percent: 8.0964 },
  { label: 'Chestnut', percent: 18.8298 },
  { label: 'Black', percent: 12.9616 },
  { label: 'Roan (any base)', percent: 6.0062 },
  { label: 'Grey', percent: 7.9802 },
  { label: 'Cream (not Dun or Roan)', percent: 10.9365 },
  { label: 'Seal Brown', percent: 4.3168 },
  { label: 'Appaloosa pattern', percent: 2.7662 },
  { label: 'Silver', percent: 1.202 },
  { label: 'Champagne', percent: 0.8962 },
  { label: 'Pearl', percent: 0.1343 },
];
const sealTargets = [
  { names: ['Seal Buckskin'], percent: 10.3324 },
  { names: ['Chocolate Seal Brown'], percent: 9.5812 },
  { names: ['Dark Seal Brown'], percent: 9.5748 },
  { names: ['Mahogany Seal Brown'], percent: 9.5647 },
  { names: ['Sealskin'], percent: 9.5646 },
  { names: ['Light Seal Brown'], percent: 9.5633 },
  { names: ['Standard Seal Brown'], percent: 9.5608 },
  { names: ['Black Seal Brown'], percent: 9.5501 },
  { names: ['Seal Dun'], percent: 7.4338 },
  { names: ['Seal Brown Roan'], percent: 6.4586 },
  { names: ['Seal Perlino'], percent: 1.9 },
  { names: ['Silver Seal'], percent: 1.4713 },
  { names: ['Snowcap'], percent: 1.3112 },
  { names: ['Varnish Roan'], percent: 1.2711 },
  { names: ['Seal Brown Dunskin'], percent: 1.1518 },
  { names: ['Sable Champagne'], percent: 0.7346 },
  { names: ['Fewspot Leopard'], percent: 0.3351 },
  { names: ['Silver Seal Brown Dun'], percent: 0.163 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.1245 },
  { names: ['Sable Cream Champagne'], percent: 0.11 },
  { names: ['Sable Champagne Dun'], percent: 0.0802 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.0238 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.0217 },
  { names: ['Seal Perlino Pearl'], percent: 0.0191 },
  { names: ['Ivory Champagne'], percent: 0.0172 },
  { names: ['Silver Sable Champagne'], percent: 0.0146 },
  { names: ['Blanket'], percent: 0.0135 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.0125 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.0092 },
  {
    names: tail(
      'Ivory Dun Champagne|Leopard|Light Frost Roan Varnish|Light Snowflake Leopard|Moderate Snowflake Leopard|Sable Cream Pearl Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne',
    ),
    percent: 0.0313,
  },
];
const sealFamilies = [
  { label: 'Dun (not Roan)', percent: 8.5856 },
  { label: 'Roan (any base)', percent: 6.4586 },
  { label: 'Cream (not Dun or Roan)', percent: 12.2325 },
  { label: 'Seal Brown', percent: 66.9594 },
  { label: 'Appaloosa pattern', percent: 3.0086 },
  { label: 'Silver', percent: 1.6344 },
  { label: 'Champagne', percent: 0.9773 },
  { label: 'Pearl', percent: 0.1436 },
];
const lpTargets = [
  { names: ['Snowcap'], percent: 34.2068 },
  { names: ['Fewspot Leopard'], percent: 29.631 },
  { names: ['Varnish Roan'], percent: 25.4065 },
  { names: ['Rose Grey'], percent: 2.3945 },
  { names: ['Dapple Grey'], percent: 1.8477 },
  { names: ['Steel Grey'], percent: 1.1619 },
  { names: ['Fleabitten Grey'], percent: 1.1147 },
  { names: ['Light Dapple Grey'], percent: 1.0884 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.6581 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.476 },
  { names: ['White Grey'], percent: 0.3867 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.3835 },
  { names: ['Blanket'], percent: 0.3059 },
  { names: ['Light Frost Roan Varnish'], percent: 0.2934 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.2671 },
  { names: ['Leopard'], percent: 0.2145 },
  { names: ['Light Snowflake Leopard'], percent: 0.1635 },
];
const lpFamilies = [
  { label: 'Grey', percent: 7.9939 },
  { label: 'Appaloosa pattern', percent: 92.0061 },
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
// Percent of the whole-breed stream showing each pattern flag.
const flagTargets = [
  { flag: 'hasFrameOvero', percent: 1.9976 },
  { flag: 'hasSabino', percent: 4.0046 },
  { flag: 'hasSplash', percent: 1.9916 },
  { flag: 'isAppaloosa', percent: 3.0034 },
  { flag: 'hasTobiano', percent: 3.9917 },
];
// Genotype shares of the whole-breed stream, hard-coded from the seed's documented weights (percent).
const genotypeTargets = {
  E_Extension: { 'e/e': 30, 'E/e': 40, 'E/E': 30 },
  A_Agouti: { 'a/a': 30, 'A/a': 36, 'A/A': 16, 'A/At': 8, 'At/At': 1, 'At/a': 9 },
  Cr_Cream: { 'n/n': 85, 'n/Cr': 13, 'Cr/Cr': 2 },
  D_Dun: { 'D/nd1': 10, 'nd1/nd1': 12, 'nd1/nd2': 18, 'nd2/nd2': 60 },
  Z_Silver: { 'n/n': 98, 'Z/n': 2 },
  Ch_Champagne: { 'n/n': 99, 'Ch/n': 1 },
  G_Gray: { 'g/g': 92, 'G/g': 8 },
  Rn_Roan: { 'rn/rn': 93, 'Rn/rn': 7 },
  W_DominantWhite: { 'w/w': 99.5, 'W20/w': 0.5 },
  TO_Tobiano: { 'to/to': 96, 'TO/to': 4 },
  O_FrameOvero: { 'n/n': 98, 'O/n': 2 },
  SB1_Sabino1: { 'n/n': 96, 'SB1/n': 4 },
  SW_SplashWhite: { 'n/n': 98, 'SW1/n': 2 },
  LP_LeopardComplex: { 'lp/lp': 97, 'LP/lp': 3 },
  PATN1_Pattern1: { 'patn1/patn1': 97, 'PATN1/patn1': 3 },
  EDXW: { 'n/n': 100 },
  MFSD12_Mushroom: { 'N/N': 100 },
  Prl_Pearl: { 'n/n': 99, 'n/prl': 1 },
  BR1_Brindle1: { 'n/n': 100 },
};
// Every seal-brown modifier name the namer produced on the seal-forced stream, each checked by its own name below.
const sealModifierNames = [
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
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
];
// The ones that also occur on the test seed's stream, which must be named there.
const sealModifierPinned = [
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
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
];

describe('Mustang coat colors, part 1 (Equoria-u3dwe)', () => {
  let breedName;
  let profile;
  let offList = 0;
  const flagCounts = { hasTobiano: 0, hasFrameOvero: 0, hasSabino: 0, hasSplash: 0, isAppaloosa: 0, isWhite: 0 };
  const genotypeCounts = {};
  const counts = { whole: new Map(), seal: new Map(), lp: new Map() };

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mustang.txt'));
    const wholeRng = seededRng(streamSpecs.whole.seed);
    for (let i = 0; i < streamSpecs.whole.rolls; i++) {
      const genotype = generateGenotype(profile, wholeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
        const key = `${locus}=${pair}`;
        genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      for (const flag of Object.keys(flagCounts)) {
        if (phenotype[flag]) {
          flagCounts[flag]++;
        }
      }
      counts.whole.set(phenotype.colorName, (counts.whole.get(phenotype.colorName) ?? 0) + 1);
    }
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
      weights.E_Extension = { 'E/e': 0.4, 'E/E': 0.3 };
      weights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.01 };
      weights.G_Gray = { 'g/g': 1 };
    }, 'seal');
    forcedStream(weights => {
      weights.LP_LeopardComplex = { 'LP/lp': 1 };
    }, 'lp');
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

  it('reads its own seed file: the parsed breed name is exactly Mustang, only listed genotypes roll, streams ran in full', () => {
    expect(breedName).toBe('Mustang');
    expect(offList).toBe(0);
    for (const stream of Object.keys(counts)) {
      expect([stream, total(stream)]).toEqual([stream, streamSpecs[stream].rolls]);
    }
  });

  it('carries W20 as a one-copy founder roll of 0.005 (w/w 0.995), never two copies, and no white or dominant-white horse', () => {
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.005 });
    expect(genotypeCounts['W_DominantWhite=W20/w']).toBeGreaterThan(0);
    expect(genotypeCounts['W_DominantWhite=W20/W20'] ?? 0).toBe(0);
    expect(flagCounts.isWhite).toBe(0);
    for (const stream of Object.keys(counts)) {
      expect([stream, [...counts[stream].keys()].filter(name => /Dominant White/.test(name))]).toEqual([stream, []]);
    }
  });

  it('W20 adds face and leg white: one white step for W20/w, none for w/w, and fewer bare faces and more marked legs on the Mustang marking odds', () => {
    const genes = pair => ({
      E_Extension: 'E/e',
      A_Agouti: 'A/a',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Z_Silver: 'n/n',
      Ch_Champagne: 'n/n',
      G_Gray: 'g/g',
      Rn_Roan: 'rn/rn',
      W_DominantWhite: pair,
      LP_LeopardComplex: 'lp/lp',
      PATN1_Pattern1: 'patn1/patn1',
      EDXW: 'n/n',
      MFSD12_Mushroom: 'N/N',
      Prl_Pearl: 'n/n',
      BR1_Brindle1: 'n/n',
    });
    expect(whiteEnhancementLevel(genes('w/w'))).toBe(0);
    expect(whiteEnhancementLevel(genes('W20/w'))).toBe(1);
    const bareFaces = { 'w/w': 0, 'W20/w': 0 };
    const markedLegs = { 'w/w': 0, 'W20/w': 0 };
    for (const pair of ['w/w', 'W20/w']) {
      const rng = seededRng(20264399);
      for (let i = 0; i < 6000; i++) {
        const markings = generateMarkings(profile, 'Standard Bay', rng, genes(pair));
        if (markings.faceMarking === 'none') {
          bareFaces[pair]++;
        }
        markedLegs[pair] += Object.values(markings.legMarkings).filter(leg => leg !== 'none').length;
      }
    }
    // Measured over 4 seeds of 6000 horses: bare faces W20/w 0.34-0.37 of w/w; marked legs W20/w 1.64-1.66 of w/w.
    expect(bareFaces['W20/w']).toBeLessThan(bareFaces['w/w'] * 0.5);
    expect(markedLegs['W20/w']).toBeGreaterThan(markedLegs['w/w'] * 1.4);
  });

  it('leaves Champagne and Pearl at their seed weights (0 of 44 in Avila, no counted Mustang source) and the other white loci alone', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.99, 'Ch/n': 0.01 });
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n', 'n/prl']);
    expect(profile.alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.99, 'n/prl': 0.01 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.96, 'TO/to': 0.04 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.98, 'O/n': 0.02 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.96, 'SB1/n': 0.04 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.98, 'SW1/n': 0.02 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.97, 'LP/lp': 0.03 });
    expect(profile.alleleWeights.PATN1_Pattern1).toEqual({ 'patn1/patn1': 0.97, 'PATN1/patn1': 0.03 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    for (const { flag, percent } of flagTargets) {
      const got = (flagCounts[flag] / streamSpecs.whole.rolls) * 100;
      expect([flag, Math.abs(got - percent) < tolerance(percent, streamSpecs.whole.rolls, familyCap)]).toEqual([
        flag,
        true,
      ]);
    }
  });

  it('rolls every genotype at its seeded share and nothing else (cap 0.3 points)', () => {
    for (const [locus, pairs] of Object.entries(genotypeTargets)) {
      for (const [pair, percent] of Object.entries(pairs)) {
        const got = ((genotypeCounts[`${locus}=${pair}`] ?? 0) / streamSpecs.whole.rolls) * 100;
        const tol = percent === 100 ? 0.0001 : tolerance(percent, streamSpecs.whole.rolls, familyCap);
        expect([locus, pair, Math.abs(got - percent) < tol]).toEqual([locus, pair, true]);
      }
    }
    const rolled = Object.keys(genotypeCounts).filter(key => genotypeTargets[key.split('=')[0]]);
    const listed = Object.entries(genotypeTargets).flatMap(([locus, pairs]) =>
      Object.keys(pairs).map(pair => `${locus}=${pair}`),
    );
    expect(rolled.filter(key => !listed.includes(key))).toEqual([]);
  });

  it('rolls only the named coats on each stream (every name sits in a row or the rare-name group), with no Wild Bay', () => {
    const targets = { whole: wholeTargets, seal: sealTargets, lp: lpTargets };
    for (const stream of Object.keys(counts)) {
      const known = named(targets[stream]);
      expect([stream, [...counts[stream].keys()].filter(name => !known.has(name))]).toEqual([stream, []]);
    }
    expect(counts.whole.has('Wild Bay')).toBe(false);
  });

  it('rolls every coat name of the whole-breed stream within its tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of wholeTargets) {
      near('whole', names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Bay, Chestnut, Black, Seal Brown, Grey, Dun, Roan, Cream, Appaloosa, Silver, Champagne, Pearl; cap 0.3 points)', () => {
    for (const { label, percent } of wholeFamilies) {
      near('whole', colourFamilies[label], percent, familyCap);
    }
  });

  it('names every seal-brown modifier and every Seal Brown shade on the seal-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const name of sealModifierPinned) {
      expect([name, counts.seal.has(name)]).toEqual([name, true]);
    }
    for (const name of ['Seal Dun', 'Seal Brown Roan', 'Seal Buckskin', 'Seal Perlino', 'Seal Brown Dunskin']) {
      expect([name, sealModifierNames.includes(name)]).toEqual([name, true]);
    }
    for (const { names, percent } of sealTargets) {
      near('seal', names, percent, shadeCap);
    }
    for (const { label, percent } of sealFamilies) {
      near('seal', colourFamilies[label], percent, familyCap);
    }
  });

  it('names every Appaloosa pattern on the lp-forced stream, each within its tolerance (cap 0.15)', () => {
    for (const { names, percent } of lpTargets) {
      near('lp', names, percent, shadeCap);
    }
    for (const { label, percent } of lpFamilies) {
      near('lp', colourFamilies[label], percent, familyCap);
    }
  });

  it('sizes every check at 4 sampling deviations or more unless a cap binds, and each below half its own share (halving or doubling fails)', () => {
    const rows = [
      ...wholeTargets.map(({ names, percent }) => [`whole ${names[0]}`, percent, streamSpecs.whole.rolls, shadeCap]),
      ...wholeFamilies.map(({ label, percent }) => [`whole ${label}`, percent, streamSpecs.whole.rolls, familyCap]),
      ...sealTargets.map(({ names, percent }) => [`seal ${names[0]}`, percent, streamSpecs.seal.rolls, shadeCap]),
      ...sealFamilies.map(({ label, percent }) => [`seal ${label}`, percent, streamSpecs.seal.rolls, familyCap]),
      ...lpTargets.map(({ names, percent }) => [`lp ${names[0]}`, percent, streamSpecs.lp.rolls, shadeCap]),
      ...lpFamilies.map(({ label, percent }) => [`lp ${label}`, percent, streamSpecs.lp.rolls, familyCap]),
    ];
    expect(rows.filter(([, percent, rolls, cap]) => multiple(percent, rolls, cap) < 4)).toEqual([]);
    expect(rows.filter(([, percent, rolls, cap]) => tolerance(percent, rolls, cap) >= percent / 2)).toEqual([]);
    // Halving or doubling the W20 weight (0.5 points of founders) is far outside the W20/w genotype tolerance.
    expect(tolerance(0.5, streamSpecs.whole.rolls, familyCap)).toBeLessThan(0.25);
  });
});
