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
 * Sample size: Blanket is now 53.958% of the lp-forced stream, and 0.15 points at 4 sampling deviations needs
 * 1,766,638 rolls for that, so the stream has 1,800,000 (was 1,650,000). The seal-forced tail
 * lost its leopard names, which have rows of their own now; the 0.0077% left in it needs more than 916,000 rolls to be
 * told from half its share, so that stream has 1,050,000 (was 800,000). No tolerance changed.
 *
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * a new horse has one copy of W20, splash, leopard or Pearl at most; two are for foals. New contract: 0.1 percent of new horses
 * have two copies of each, and no more horses carry any of them. Two Pearls show without cream, so the eighteen pearl coats are
 * sold; two leopard copies make Snowcap and Fewspot Leopard. Shares worked out from the weights, as above. The lp-forced
 * stream keeps one leopard copy, so it does not move. This replaces any line above that says otherwise.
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
  seal: { seed: 20264302, rolls: 1050000 },
  lp: { seed: 20264303, rolls: 1800000 },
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
const wholeTargets = [
  { names: ['Standard Bay'], percent: 12.5544 },
  { names: ['Nonfading Black'], percent: 6.4613 },
  { names: ['Fading Black'], percent: 6.4613 },
  { names: ['Red Chestnut'], percent: 6.028 },
  { names: ['Standard Chestnut'], percent: 5.4629 },
  { names: ['Mahogany Bay'], percent: 4.0994 },
  { names: ['Blood Bay'], percent: 3.0745 },
  { names: ['Bay Dun'], percent: 2.8717 },
  { names: ['Rose Grey'], percent: 2.6667 },
  { names: ['Golden Bay'], percent: 2.3059 },
  { names: ['Copper Bay'], percent: 2.3059 },
  { names: ['Red Dun'], percent: 2.0931 },
  { names: ['Light Chestnut'], percent: 2.0721 },
  { names: ['Bay Roan'], percent: 1.9848 },
  { names: ['Dark Chestnut'], percent: 1.9779 },
  { names: ['Liver Chestnut'], percent: 1.9779 },
  { names: ['Smoky Black'], percent: 1.9586 },
  { names: ['Dapple Grey'], percent: 1.7778 },
  { names: ['Classic Buckskin'], percent: 1.7475 },
  { names: ['Red Roan'], percent: 1.4418 },
  { names: ['Grulla'], percent: 1.4358 },
  { names: ['Golden Chestnut'], percent: 1.3186 },
  { names: ['Honey Bay'], percent: 1.2811 },
  { names: ['Blue Roan'], percent: 1.1365 },
  { names: ['Golden Buckskin'], percent: 1.0873 },
  { names: ['Blanket'], percent: 1.56478 },
  { names: ['Varnish Roan'], percent: 0.47058 },
  // Equoria-2kyao, owner ruling Q-DESK-1284 A (2026-12-30; it authorises this change). Old contract: all of this share is
  // named Leopard. New: Leopard, Near Leopard and Peacock Leopard divide it, and together they still have all of it.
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
  { names: ['Classic Palomino'], percent: 0.9993 },
  { names: ['Steel Grey'], percent: 0.8889 },
  { names: ['White Grey'], percent: 0.8889 },
  { names: ['Fleabitten Grey'], percent: 0.8889 },
  { names: ['Light Dapple Grey'], percent: 0.8889 },
  { names: ['Standard Seal Brown'], percent: 0.7179 },
  { names: ['Dark Seal Brown'], percent: 0.7181 },
  { names: ['Light Seal Brown'], percent: 0.7179 },
  { names: ['Black Seal Brown'], percent: 0.7179 },
  { names: ['Mahogany Seal Brown'], percent: 0.7181 },
  { names: ['Chocolate Seal Brown'], percent: 0.7179 },
  { names: ['Golden Palomino'], percent: 0.7138 },
  { names: ['Buttermilk Buckskin'], percent: 0.6602 },
  { names: ['Perlino'], percent: 0.5974 },
  { names: ['Silver Bay'], percent: 0.5275 },
  { names: ['Seal Buckskin'], percent: 0.6661 },
  { names: ['Seal Dun'], percent: 0.4786 },
  { names: ['Cremello'], percent: 0.4723 },
  { names: ['Dunskin'], percent: 0.4352 },
  { names: ['Light Palomino'], percent: 0.4283 },
  { names: ['Seal Brown Roan'], percent: 0.416 },
  { names: ['Copper Buckskin'], percent: 0.3883 },
  { names: ['Dark Palomino'], percent: 0.3426 },
  { names: ['Smoky Cream'], percent: 0.324 },
  { names: ['Dunalino'], percent: 0.3172 },
  { names: ['Buckskin Roan'], percent: 0.2948 },
  { names: ['Amber Champagne'], percent: 0.2785 },
  { names: ['Silver Black'], percent: 0.2637 },
  { names: ['Chocolate Palomino'], percent: 0.2284 },
  { names: ['Wild Bay'], percent: 0.224 },
  { names: ['Smoky Grulla'], percent: 0.2176 },
  { names: ['Bay Dun Roan'], percent: 0.2161 },
  { names: ['Palomino Roan'], percent: 0.2149 },
  { names: ['Gold Champagne'], percent: 0.2046 },
  { names: ['Red Dun Roan'], percent: 0.1575 },
  { names: ['Isabella Palomino'], percent: 0.1428 },
  { names: ['Classic Champagne'], percent: 0.1305 },
  { names: ['Seal Perlino'], percent: 0.1224 },
  { names: ['Grulla Roan'], percent: 0.1081 },
  { names: ['Silver Seal'], percent: 0.0945 },
  { names: ['Silver Buckskin'], percent: 0.0799 },
  { names: ['Seal Brown Dunskin'], percent: 0.074 },
  { names: ['Perlino Dun'], percent: 0.072 },
  { names: ['Silver Bay Dun'], percent: 0.063 },
  { names: ['Cremello Dun'], percent: 0.0525 },
  { names: ['Buckskin Pearl'], percent: 0.0479 },
  { names: ['Sable Champagne'], percent: 0.0468 },
  { names: ['Perlino Roan'], percent: 0.0454 },
  { names: ['Amber Cream Champagne'], percent: 0.0422 },
  { names: ['Silver Smoky Black'], percent: 0.04 },
  { names: ['Silver Bay Roan'], percent: 0.0397 },
  { names: ['Smoky Cream Dun'], percent: 0.036 },
  { names: ['Palomino Pearl'], percent: 0.0345 },
  { names: ['Wild Buckskin'], percent: 0.0339 },
  { names: ['Silver Grulla'], percent: 0.0315 },
  { names: ['Amber Champagne Dun'], percent: 0.0312 },
  { names: ['Gold Cream Champagne'], percent: 0.031 },
  { names: ['Smoky Black Pearl'], percent: 0.0241 },
  { names: ['Silver Blue Roan'], percent: 0.0229 },
  { names: ['Gold Champagne Dun'], percent: 0.0228 },
  { names: ['Classic Cream Champagne'], percent: 0.0213 },
  { names: ['Ivory Champagne'], percent: 0.0158 },
  { names: ['Classic Champagne Dun'], percent: 0.0156 },
  { names: ['Silver Perlino'], percent: 0.0147 },
  { names: ['Silver Seal Brown Dun'], percent: 0.0105 },
  { names: ['Classic Champagne Roan'], percent: 0.0098 },
  { names: ['Snowcap'], percent: 0.05396 },
  { names: ['Bay Pearl'], percent: 0.02759 },
  { names: ['Chestnut Pearl'], percent: 0.01886 },
  { names: ['Black Pearl'], percent: 0.01294 },
  {
    names: tail(
      'Amber Champagne Pearl|Amber Cream Dun Champagne|Amber Cream Pearl Champagne|Bay Pearl Dun|Black Pearl Dun|Black Pearl Roan|Chestnut Pearl Dun|Chestnut Pearl Roan|Classic Champagne Pearl|Classic Cream Dun Champagne|Classic Cream Pearl Champagne|Cremello Pearl|Fewspot Leopard|Gold Champagne Pearl|Gold Cream Dun Champagne|Gold Cream Pearl Champagne|Ivory Dun Champagne|Perlino Pearl|Sable Champagne Dun|Sable Champagne Pearl|Sable Cream Champagne|Sable Cream Dun Champagne|Sable Cream Pearl Champagne|Seal Brown Pearl Cream|Seal Pearl|Seal Pearl Dun|Seal Perlino Pearl|Silver Amber Champagne|Silver Amber Cream Champagne|Silver Amber Cream Dun Champagne|Silver Amber Dun Champagne|Silver Bay Pearl|Silver Black Pearl|Silver Classic Champagne|Silver Classic Cream Champagne|Silver Classic Cream Dun Champagne|Silver Classic Dun Champagne|Silver Dapple Grulla|Silver Dunskin|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Champagne|Silver Sable Cream Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne|Silver Smoky Cream|Smoky Cream Pearl|Wild Amber Champagne|Wild Amber Champagne Pearl|Wild Amber Cream Champagne|Wild Amber Cream Champagne Pearl|Wild Bay Pearl|Wild Buckskin Pearl|Wild Perlino|Wild Perlino Pearl',
    ),
    percent: 0.117,
  },
];
const wholeFamilies = [
  { label: 'Bay', percent: 25.8452 },
  { label: 'Dun (not Roan)', percent: 8.0838 },
  { label: 'Chestnut', percent: 18.8376 },
  { label: 'Black', percent: 12.9226 },
  { label: 'Roan (any base)', percent: 6.0158 },
  { label: 'Grey', percent: 8 },
  { label: 'Cream (not Dun or Roan)', percent: 10.9185 },
  { label: 'Seal Brown', percent: 4.3075 },
  { label: 'Appaloosa pattern', percent: 2.76 },
  { label: 'Silver', percent: 1.2099 },
  { label: 'Champagne', percent: 0.8924 },
  { label: 'Pearl', percent: 0.2067 },
];
const sealTargets = [
  { names: ['Standard Seal Brown'], percent: 11.1467 },
  { names: ['Dark Seal Brown'], percent: 11.1501 },
  { names: ['Light Seal Brown'], percent: 11.1467 },
  { names: ['Black Seal Brown'], percent: 11.1467 },
  { names: ['Mahogany Seal Brown'], percent: 11.1501 },
  { names: ['Chocolate Seal Brown'], percent: 11.1467 },
  { names: ['Seal Buckskin'], percent: 10.3445 },
  { names: ['Seal Dun'], percent: 7.4319 },
  { names: ['Seal Brown Roan'], percent: 6.459 },
  { names: ['Seal Perlino'], percent: 1.9014 },
  { names: ['Silver Seal'], percent: 1.4678 },
  { names: ['Blanket'], percent: 1.7009 },
  { names: ['Varnish Roan'], percent: 0.5115 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 0.2103 },
  { names: ['Leopard'], percent: 0.14718 },
  { names: ['Near Leopard'], percent: 0.052563 },
  { names: ['Peacock Leopard'], percent: 0.010513 },
  { names: ['Light Snowflake Leopard'], percent: 0.08525 },
  { names: ['Moderate Snowflake Leopard'], percent: 0.08525 },
  { names: ['Heavy Snowflake Leopard'], percent: 0.08525 },
  { names: ['Light Frost Roan Varnish'], percent: 0.08525 },
  { names: ['Moderate Frost Roan Varnish'], percent: 0.08525 },
  { names: ['Heavy Frost Roan Varnish'], percent: 0.08525 },
  { names: ['Seal Brown Dunskin'], percent: 1.1494 },
  { names: ['Sable Champagne'], percent: 0.7265 },
  { names: ['Silver Seal Brown Dun'], percent: 0.1631 },
  { names: ['Seal Brown Pearl Cream'], percent: 0.1248 },
  { names: ['Sable Cream Champagne'], percent: 0.1101 },
  { names: ['Sable Champagne Dun'], percent: 0.0808 },
  { names: ['Seal Perlino Pearl'], percent: 0.0192 },
  { names: ['Ivory Champagne'], percent: 0.0171 },
  { names: ['Silver Sable Champagne'], percent: 0.0148 },
  { names: ['Sable Cream Dun Champagne'], percent: 0.0122 },
  { names: ['Seal Pearl'], percent: 0.07346 },
  { names: ['Snowcap'], percent: 0.05865 },
  { names: ['Seal Pearl Dun'], percent: 0.00816 },
  { names: ['Fewspot Leopard'], percent: 0.00725 },
  {
    names: tail(
      'Ivory Dun Champagne|Sable Champagne Pearl|Sable Cream Pearl Champagne|Silver Ivory Champagne|Silver Ivory Dun Champagne|Silver Sable Cream Champagne|Silver Sable Cream Dun Champagne|Silver Sable Dun Champagne',
    ),
    percent: 0.0084,
  },
];
const sealFamilies = [
  { label: 'Dun (not Roan)', percent: 8.5813 },
  { label: 'Roan (any base)', percent: 6.459 },
  { label: 'Cream (not Dun or Roan)', percent: 12.2459 },
  { label: 'Seal Brown', percent: 66.8872 },
  { label: 'Appaloosa pattern', percent: 3 },
  { label: 'Silver', percent: 1.6309 },
  { label: 'Champagne', percent: 0.97 },
  { label: 'Pearl', percent: 0.2257 },
];
const lpTargets = [
  { names: ['Blanket'], percent: 53.958 },
  { names: ['Varnish Roan'], percent: 15.686 },
  { names: ['Leopard', 'Near Leopard', 'Peacock Leopard'], percent: 6.67 },
  { names: ['Leopard'], percent: 4.669 },
  { names: ['Near Leopard'], percent: 1.6675 },
  { names: ['Peacock Leopard'], percent: 0.3335 },
  { names: ['Light Snowflake Leopard'], percent: 2.61433 },
  { names: ['Moderate Snowflake Leopard'], percent: 2.61433 },
  { names: ['Heavy Snowflake Leopard'], percent: 2.61433 },
  { names: ['Light Frost Roan Varnish'], percent: 2.61433 },
  { names: ['Moderate Frost Roan Varnish'], percent: 2.61433 },
  { names: ['Heavy Frost Roan Varnish'], percent: 2.61433 },
  { names: ['Rose Grey'], percent: 2.6667 },
  { names: ['Dapple Grey'], percent: 1.7778 },
  { names: ['Steel Grey'], percent: 0.8889 },
  { names: ['White Grey'], percent: 0.8889 },
  { names: ['Fleabitten Grey'], percent: 0.8889 },
  { names: ['Light Dapple Grey'], percent: 0.8889 },
];
const lpFamilies = [
  { label: 'Grey', percent: 8 },
  { label: 'Appaloosa pattern', percent: 92 },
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
  // Equoria-j6cg4: 1% of A/A and of A/a carries Wild Bay (A+).
  A_Agouti: { 'a/a': 30, 'A/a': 35.64, 'A/A': 15.84, 'A/At': 8, 'At/At': 1, 'At/a': 9, 'A+/A': 0.16, 'A+/a': 0.36 },
  Cr_Cream: { 'n/n': 85, 'n/Cr': 13, 'Cr/Cr': 2 },
  D_Dun: { 'D/nd1': 10, 'nd1/nd1': 12, 'nd1/nd2': 18, 'nd2/nd2': 60 },
  Z_Silver: { 'n/n': 98, 'Z/n': 2 },
  Ch_Champagne: { 'n/n': 99, 'Ch/n': 1 },
  G_Gray: { 'g/g': 92, 'G/g': 8 },
  Rn_Roan: { 'rn/rn': 93, 'Rn/rn': 7 },
  W_DominantWhite: { 'w/w': 99.5, 'W20/w': 0.4, 'W20/W20': 0.1 },
  TO_Tobiano: { 'to/to': 96, 'TO/to': 4 },
  O_FrameOvero: { 'n/n': 98, 'O/n': 2 },
  SB1_Sabino1: { 'n/n': 96, 'SB1/n': 4 },
  SW_SplashWhite: { 'n/n': 98, 'SW1/n': 1.9, 'SW1/SW1': 0.1 },
  LP_LeopardComplex: { 'lp/lp': 97, 'LP/lp': 2.9, 'LP/LP': 0.1 },
  PATN1_Pattern1: { 'patn1/patn1': 97, 'PATN1/patn1': 3 },
  EDXW: { 'n/n': 100 },
  MFSD12_Mushroom: { 'N/N': 100 },
  Prl_Pearl: { 'n/n': 99, 'n/prl': 0.9, 'prl/prl': 0.1 },
  BR1_Brindle1: { 'n/n': 100 },
};
// Every seal-brown modifier name the namer produced on the seal-forced stream, each checked by its own name below.
const sealModifierNames = [
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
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
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Brown Roan',
  'Seal Buckskin',
  'Seal Dun',
  'Seal Pearl',
  'Seal Pearl Dun',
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

  it('carries W20 on 0.005 of new horses, a fifth of them with two copies, and no white or dominant-white horse', () => {
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(genotypeCounts['W_DominantWhite=W20/w']).toBeGreaterThan(0);
    expect(genotypeCounts['W_DominantWhite=W20/W20']).toBeGreaterThan(0);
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

  it('keeps Champagne on 0.01 and Pearl on 0.01 of new horses (0 of 44 in Avila, no counted Mustang source), two Pearls on 0.001, and the other white loci and leopard at their shares', () => {
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n', 'Ch/n']);
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 0.99, 'Ch/n': 0.01 });
    expect(profile.allowedAlleles.Prl_Pearl).toEqual(['n/n', 'n/prl', 'prl/prl']);
    expect(profile.alleleWeights.Prl_Pearl).toEqual({ 'n/n': 0.99, 'n/prl': 0.009, 'prl/prl': 0.001 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.96, 'TO/to': 0.04 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.98, 'O/n': 0.02 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.96, 'SB1/n': 0.04 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.98, 'SW1/n': 0.019, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.LP_LeopardComplex).toEqual({ 'lp/lp': 0.97, 'LP/lp': 0.029, 'LP/LP': 0.001 });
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

  it('rolls only the named coats on each stream (every name sits in a row or the rare-name group), Wild Bay among them', () => {
    const targets = { whole: wholeTargets, seal: sealTargets, lp: lpTargets };
    for (const stream of Object.keys(counts)) {
      const known = named(targets[stream]);
      expect([stream, [...counts[stream].keys()].filter(name => !known.has(name))]).toEqual([stream, []]);
    }
    expect(counts.whole.has('Wild Bay')).toBe(true);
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
    // Halving or doubling either W20 weight (0.4 and 0.1 points of founders) is far outside its genotype tolerance.
    expect(tolerance(0.4, streamSpecs.whole.rolls, familyCap)).toBeLessThan(0.2);
    expect(tolerance(0.1, streamSpecs.whole.rolls, familyCap)).toBeLessThan(0.05);
  });
});
