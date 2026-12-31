/**
 * Icelandic horse founder colors (Equoria-p6wbk, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): classic Roan carriers 10% of founders (Rn/rn 0.10, rn/rn 0.90). Founder shares then:
 * Red Roan 2.1784%, Bay Roan 2.1146%, Blue Roan 1.4986%, every name with Roan 7.8222% of horses (Grey hides Roan, and
 * Cream hides it on Cremello, Smoky Cream and the Silver creams).
 * New contract: Roan carriers 5% (Rn/rn 0.05, rn/rn 0.95): Red Roan 1.0892%, Bay Roan 1.0573%, Blue Roan 0.7493%, Seal
 * Brown Roan 0.2134%, every name with Roan 3.9112%. Every non-roan coat gains share in proportion (Red Chestnut
 * 7.7112% -> 8.1396%, Standard Bay 7.3781% -> 7.788%); coats that Roan never shows on (Cremello, Smoky Cream, Silver
 * Perlino, Silver Seal, Silver Grulla, Silver Bay Dun and the other cream or Dun-silver coats) keep their share.
 * Evidence (Dot's audit; Q-DESK-680 home studbook and purebred only, Q-DESK-760 pure-breed evidence): the international
 * WorldFengur study (Genes 2020;11(6):680) found about 0.5% registered Roan appearances (2,494 horses) in the historical
 * Icelandic record. Per Q-DESK-682 B the move follows the research direction only, one 5-point step, never to the
 * quoted number: 10% -> 5%. Order is not claimed settled (0.5% is far below 5%); further steps await Stacey's answer.
 * Nothing else moves: Grey 20%, true Dun 10%, Silver 8%, Cream 15%, the pinto genes, the documented W8/W21 provenance,
 * white markings, modifiers and shades are checked unchanged below.
 *
 * Colors by name: the enumeration of the real generator and namer gives 69 coat names (six Grey names, plain Chestnut,
 * Bay, Black and six Seal Brown shade names, Palomino, Buckskin, Dun, Grulla, Cream, Silver and Roan names). Every
 * expected share is a hard-coded percent of the whole breed, worked once outside this file by exact enumeration of every
 * genotype the profile can draw (weights multiplied, every Grey name taken from the real namer's genotype hash, every shade
 * split by the engine's own slot counts) and never read from the seed. A tolerance is 4.2 sampling deviations of its own
 * share, capped at 0.15 points for a shade or name and 0.3 for a family or genotype, so the cap never binds and every
 * check measures 4.20 sampling deviations (limit / deviation, by script).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; whole-breed stream seed 20261222,
 * 1,350,000 rolls of the real generator and real namer; tolerances are percentage points over the checks of that family,
 * all measured; "worst other" is the largest deviation in sampling deviations of any whole-breed name, shade, family or
 * genotype check over five other seeds, offsets 11, 22, 33, 44 and 55 added to the seed, against a limit of 4.20: 2.89).
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple
 *   Chestnut            20.3490%  whole-breed, 4 names (1.35M)        0.0425-0.0988    4.20
 *   Bay                 19.4700%  whole-breed, 3 names (1.35M)        0.0848-0.0969    4.20
 *   Seal Brown           3.1290%  whole-breed, 7 names (1.35M)        0.0241-0.0241    4.20
 *   Black               12.1688%  whole-breed, 2 names (1.35M)        0.0864-0.0864    4.20
 *   Palomino             3.1123%  whole-breed, 3 names (1.35M)        0.0348-0.0401    4.20
 *   Buckskin             2.9777%  whole-breed, 3 names (1.35M)        0.0340-0.0392    4.20
 *   Smoky Black          1.8611%  whole-breed, 1 name + 1 shades (1.35M) 0.0489-0.0489    4.20
 *   Cremello             0.5040%  whole-breed, 1 name + 3 shades (1.35M) 0.0140-0.0256    4.20
 *   Perlino              0.4581%  whole-breed, 1 name + 3 shades (1.35M) 0.0134-0.0244    4.20
 *   Smoky Cream          0.3014%  whole-breed, 1 name + 2 shades (1.35M) 0.0140-0.0198    4.20
 *   Grulla               1.3521%  whole-breed, 1 name + 5 shades (1.35M) 0.0188-0.0417    4.20
 *   Red Dun              2.2610%  whole-breed, 1 name + 3 shades (1.35M) 0.0297-0.0537    4.20
 *   Bay Dun              2.1633%  whole-breed, 1 name + 3 shades (1.35M) 0.0290-0.0526    4.20
 *   Silver Bay           1.6930%  whole-breed, 1 name + 3 shades (1.35M) 0.0257-0.0466    4.20
 *   Silver Black         1.0581%  whole-breed, 1 name + 3 shades (1.35M) 0.0203-0.0370    4.20
 *   Silver Grulla        0.1238%  whole-breed, 1 name + 3 shades (1.35M) 0.0070-0.0127    4.20
 *   Red Roan             1.0892%  whole-breed, 1 name + 3 shades (1.35M) 0.0161-0.0375    4.20
 *   Blue Roan            0.7493%  whole-breed, 1 name + 3 shades (1.35M) 0.0140-0.0312    4.20
 *   Seal Brown (7 names) forced loci, within family (1.0M)               0.1470          4.20  (seed 20261223, worst other 2.24)
 * Within-family streams (added in fix round 1 of the review of this bead): every family under 5% of founders with a shade
 * split (13 families; Smoky Black has one shade, Chestnut, Bay and Black are over 5%) is also rolled 2,000,000 times through
 * the engine's own selectShade on the seed's weights, each on its own stream (seed 20261230 + index), and every shade is checked
 * within the family against a hard-coded share (percent of the family, from the engine's 10-slot counts), tolerance 4.2
 * sampling deviations at the 0.15 point cap (the cap never binds). A 0.05 move of one shade weight shifts that shade's share by
 * about 5 points of the family, 30 or more sampling deviations away. Worst deviation over six other seed sets (offsets
 * 1000 to 5000 added to every seed, scratch script, 40 shade checks each): 3.60 sampling deviations against the 4.20 limit.
 *   family (within family)  stream seed  rolls       tolerance (points)  sd multiple
 *   Palomino              20261230     2,000,000   0.1361-0.1455       4.20
 *   Buckskin              20261231     2,000,000   0.1361-0.1455       4.20
 *   Cremello              20261232     2,000,000   0.1361-0.1455       4.20
 *   Perlino               20261233     2,000,000   0.1361-0.1455       4.20
 *   Smoky Cream           20261234     2,000,000   0.1485              4.20
 *   Grulla                20261235     2,000,000   0.1188              4.20
 *   Red Dun               20261236     2,000,000   0.1361-0.1455       4.20
 *   Bay Dun               20261237     2,000,000   0.1361-0.1455       4.20
 *   Silver Bay            20261238     2,000,000   0.1361-0.1455       4.20
 *   Silver Black          20261239     2,000,000   0.1361-0.1455       4.20
 *   Silver Grulla         20261240     2,000,000   0.1361-0.1455       4.20
 *   Red Roan              20261241     2,000,000   0.1145-0.1479       4.20
 *   Blue Roan             20261242     2,000,000   0.1188-0.1455       4.20
 *   Seal Brown (above) is the fourteenth: 1,000,000 rolls, seed 20261223, 0.1470, 4.20, worst other 2.24.
 * No-shadeBias coats are checked by their own name on the same stream: the six Grey names (20% in all, tolerance 0.0418-0.0851),
 * Seal Buckskin, Seal Dun, Seal Brown Roan, Seal Brown Dunskin, Seal Perlino, Silver Seal and Silver Seal Brown Dun (the seven seal
 * brown modifiers this profile rolls), Dunalino, Dunskin, the Roan coats on other bases and every Silver or Cream coat,
 * 69 names in all, at 4.20 sampling deviations each. Family checks (Chestnut, Bay, Seal Brown, Black plain; Grey; every
 * name with Roan; every name with Silver) and genotype checks (Roan 5, Grey 20, Silver 8, Cream 15, true Dun 10, e/e 35)
 * are also 4.20 sampling deviations at the 0.3 cap.
 * Families under 5% of founders: all but Chestnut, Bay and Black. Each also has a within-family stream (table above), checked
 * within the family at 0.15 points or less, so a halved, doubled or 0.05-shifted shade weight fails there. Seal Brown (3.129%,
 * six names) additionally has a lockstep check of 30,000 real generator draws (loci forced to a plain seal brown base)
 * named by the real namer against a twin direct roll (zero mismatches). The whole-breed stream still checks every shade through
 * the real generator and namer.
 * Name lists (Roan, Silver, Grey) list every name the profile can roll on any seed; a test fails when a rolled name with
 * Roan, Silver or Grey in it is missing from them. A test also enumerates every seal brown name the real namer can produce
 * (33 besides the plain family) and names each: the seven that roll have their own share check, the other 26 never roll.
 *
 * Seeds: whole-breed stream 20261222, Seal Brown forced stream 20261223, family streams 20261230 to 20261242 (fixed arbitrary values, never picked until a
 * test passed; five other seeds were tried by scratch script and every check passed on each).
 * Runtime: whole file 171 s measured on 2026-12-18 with other agents running (about 110 s idle, plus 7 s for the family streams; beforeAll limit 230 s).
 *
 * The old Roan weight fails this file: the Roan family check, the Red Roan, Bay Roan and Blue Roan name checks, the
 * genotype share, the Seal Brown Roan check and the seal modifier shares (Seal Buckskin, Seal Dun) all failed on the
 * old seed (12 failures in the first run: 8 in this file, 4 in the database test).
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Roan carriers at 5% against about 0.5% registered in
 * WorldFengur; further steps await Stacey's answer.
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
 * Two rare white pattern genes (Equoria-5faem, Q-DESK-681 A; authorises changing this test). Old contract: W_DominantWhite
 * is w/w for every horse and no horse is white. New contract: w/w 0.99, W8/w 0.005, W21/w 0.005, so 1% of horses are
 * Dominant White Sabino. White hides every other coat, also Grey, and the genes are independent, so every other name and
 * family keeps exactly 99% of the share it had. The tables below still hold the shares of the horses that are not white.
 * No tolerance moved. The seal brown lockstep check asks for horses without a white gene.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Icelandic horse.txt');
const wholeRolls = 1350000;
const wholeSeed = 20261222;
const sealSeed = 20261223;
const sealRolls = 1000000;
const lockstepRolls = 30000;
const familyRolls = 2000000;
const familySeedBase = 20261230;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Percent of the whole breed, hard-coded (header: how they were worked). A key 'name|shade' is the engine's own
// shade for that named coat; a plain name is the coat name (plain Chestnut, Bay, Black and Seal Brown carry their shade
// in the name).
// Equoria-5faem: these are percent of the horses that are not white; shareTargets below turns them into the whole breed.
const notWhite = 0.99;
const ofWholeBreed = target => ({ ...target, percent: target.percent * notWhite });
const coloredShareTargets = [
  { key: 'Red Chestnut', percent: 6.5117 },
  { key: 'Standard Bay', percent: 9.4585 },
  { key: 'Light Chestnut', percent: 2.2384 },
  { key: 'Nonfading Black', percent: 6.0844 },
  { key: 'Fading Black', percent: 6.0844 },
  { key: 'Rose Grey', percent: 6.6667 },
  { key: 'Golden Bay', percent: 1.7373 },
  { key: 'Mahogany Bay', percent: 3.0885 },
  { key: 'Dapple Grey', percent: 4.4445 },
  { key: 'Dark Chestnut', percent: 2.1366 },
  { key: 'White Grey', percent: 2.2222 },
  { key: 'Red Dun', percent: 2.261 },
  { key: 'Red Dun|dark', percent: 0.6783 },
  { key: 'Red Dun|light', percent: 0.9044 },
  { key: 'Red Dun|standard', percent: 0.6783 },
  { key: 'Bay Dun', percent: 2.1633 },
  { key: 'Bay Dun|dark', percent: 0.649 },
  { key: 'Bay Dun|light', percent: 0.649 },
  { key: 'Bay Dun|standard', percent: 0.8653 },
  { key: 'Steel Grey', percent: 2.2222 },
  { key: 'Smoky Black', percent: 1.8611 },
  { key: 'Smoky Black|standard', percent: 1.8611 },
  { key: 'Silver Bay', percent: 1.693 },
  { key: 'Silver Bay|dark', percent: 0.5079 },
  { key: 'Silver Bay|light', percent: 0.5079 },
  { key: 'Silver Bay|standard', percent: 0.6772 },
  { key: 'Light Dapple Grey', percent: 2.2222 },
  { key: 'Liver Chestnut', percent: 2.1366 },
  { key: 'Fleabitten Grey', percent: 2.2222 },
  { key: 'Grulla', percent: 1.3521 },
  { key: 'Grulla|dark', percent: 0.2704 },
  { key: 'Grulla|light', percent: 0.2704 },
  { key: 'Grulla|mouse', percent: 0.2704 },
  { key: 'Grulla|slate', percent: 0.2704 },
  { key: 'Grulla|standard', percent: 0.2704 },
  { key: 'Golden Palomino', percent: 0.778 },
  { key: 'Golden Buckskin', percent: 0.8266 },
  { key: 'Red Roan', percent: 1.0892 },
  { key: 'Red Roan|dark', percent: 0.198 },
  { key: 'Red Roan|light', percent: 0.4951 },
  { key: 'Red Roan|standard', percent: 0.3961 },
  { key: 'Silver Black', percent: 1.0581 },
  { key: 'Silver Black|dark', percent: 0.3174 },
  { key: 'Silver Black|light', percent: 0.3174 },
  { key: 'Silver Black|standard', percent: 0.4233 },
  { key: 'Bay Roan', percent: 1.0573 },
  { key: 'Light Palomino', percent: 0.4668 },
  { key: 'Dark Palomino', percent: 0.3735 },
  { key: 'Buttermilk Buckskin', percent: 0.5019 },
  { key: 'Classic Buckskin', percent: 1.3285 },
  { key: 'Blue Roan', percent: 0.7493 },
  { key: 'Blue Roan|dark', percent: 0.1499 },
  { key: 'Blue Roan|light', percent: 0.2997 },
  { key: 'Blue Roan|standard', percent: 0.2997 },
  { key: 'Seal Buckskin', percent: 0.5201 },
  { key: 'Cremello', percent: 0.504 },
  { key: 'Cremello|dark', percent: 0.1512 },
  { key: 'Cremello|light', percent: 0.1512 },
  { key: 'Cremello|standard', percent: 0.2016 },
  { key: 'Perlino', percent: 0.4542 },
  { key: 'Perlino|dark', percent: 0.1363 },
  { key: 'Perlino|light', percent: 0.1363 },
  { key: 'Perlino|standard', percent: 0.1817 },
  { key: 'Standard Seal Brown', percent: 0.5215 },
  { key: 'Dark Seal Brown', percent: 0.5215 },
  { key: 'Light Seal Brown', percent: 0.5215 },
  { key: 'Black Seal Brown', percent: 0.5215 },
  { key: 'Mahogany Seal Brown', percent: 0.5215 },
  { key: 'Chocolate Seal Brown', percent: 0.5215 },
  { key: 'Seal Dun', percent: 0.3477 },
  { key: 'Dunalino', percent: 0.3458 },
  { key: 'Dunskin', percent: 0.3309 },
  { key: 'Smoky Cream', percent: 0.3014 },
  { key: 'Smoky Cream|dark', percent: 0.1507 },
  { key: 'Smoky Cream|standard', percent: 0.1507 },
  { key: 'Silver Seal', percent: 0.2864 },
  { key: 'Silver Buckskin', percent: 0.2589 },
  { key: 'Seal Brown Roan', percent: 0.2134 },
  { key: 'Smoky Grulla', percent: 0.2068 },
  { key: 'Silver Bay Dun', percent: 0.198 },
  { key: 'Palomino Roan', percent: 0.1638 },
  { key: 'Silver Smoky Black', percent: 0.1618 },
  { key: 'Buckskin Roan', percent: 0.1567 },
  { key: 'Silver Grulla', percent: 0.1238 },
  { key: 'Silver Grulla|dark', percent: 0.0371 },
  { key: 'Silver Grulla|light', percent: 0.0371 },
  { key: 'Silver Grulla|standard', percent: 0.0495 },
  { key: 'Red Dun Roan', percent: 0.119 },
  { key: 'Bay Dun Roan', percent: 0.1139 },
  { key: 'Seal Perlino', percent: 0.0936 },
  { key: 'Silver Bay Roan', percent: 0.0891 },
  { key: 'Grulla Roan', percent: 0.0712 },
  { key: 'Silver Blue Roan', percent: 0.0642 },
  { key: 'Seal Brown Dunskin', percent: 0.0578 },
  { key: 'Cremello Dun', percent: 0.056 },
  { key: 'Perlino Dun', percent: 0.0536 },
  { key: 'Silver Perlino', percent: 0.0466 },
  { key: 'Smoky Cream Dun', percent: 0.0335 },
  { key: 'Silver Seal Brown Dun', percent: 0.0318 },
  { key: 'Silver Smoky Cream', percent: 0.0291 },
  { key: 'Silver Dunskin', percent: 0.0288 },
  { key: 'Perlino Roan', percent: 0.0241 },
  { key: 'Silver Dapple Grulla', percent: 0.0189 },
  { key: 'Standard Chestnut', percent: 5.9012 },
  { key: 'Golden Chestnut', percent: 1.4244 },
  { key: 'Blood Bay', percent: 2.3164 },
  { key: 'Copper Bay', percent: 1.7373 },
  { key: 'Honey Bay', percent: 0.9652 },
  { key: 'Wild Bay', percent: 0.1669 },
  { key: 'Classic Palomino', percent: 1.0893 },
  { key: 'Chocolate Palomino', percent: 0.249 },
  { key: 'Isabella Palomino', percent: 0.1556 },
  { key: 'Copper Buckskin', percent: 0.2952 },
  { key: 'Wild Buckskin', percent: 0.0255 },
  { key: 'Wild Perlino', percent: 0.0039 },
];
const whiteName = 'Dominant White Sabino';
const shareTargets = [...coloredShareTargets.map(ofWholeBreed), { key: whiteName, percent: 1 }];
// Within-family shade shares (percent of the family), hard-coded from the engine's slot counts on the seed's weights
// (weights are multiples of 0.05, so selectShade scales them to 10 slots and rounds: Red Roan 0.45 : 0.35 : 0.20 is
// 5 : 4 : 2 slots, 45.4545 : 36.3636 : 18.1818 percent). Every family here is under 5% of founders and has a shade split.
const familyShadeTargets = [
  { family: 'Palomino', shades: { standard: 35, golden: 25, light: 15, dark: 12, chocolate: 8, isabella: 5 } },
  { family: 'Buckskin', shades: { standard: 45, golden: 28, cream: 17, copper: 10 } },
  { family: 'Cremello', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Perlino', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Smoky Cream', shades: { standard: 50, dark: 50 } },
  { family: 'Grulla', shades: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 } },
  { family: 'Red Dun', shades: { light: 40, standard: 30, dark: 30 } },
  { family: 'Bay Dun', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Silver Bay', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Silver Black', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Silver Grulla', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Red Roan', shades: { light: 45.4545, standard: 36.3636, dark: 18.1818 } },
  { family: 'Blue Roan', shades: { light: 40, standard: 40, dark: 20 } },
];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const greyNames = ['Rose Grey', 'Dapple Grey', 'White Grey', 'Steel Grey', 'Light Dapple Grey', 'Fleabitten Grey'];
// Every name with Roan or Silver in it that the profile can roll (any seed): both lists are complete, and a test below
// fails when a rolled name with Roan or Silver in it is missing from them.
const roanNames = [
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
  'Seal Brown Roan',
  'Bay Dun Roan',
  'Buckskin Roan',
  'Palomino Roan',
  'Red Dun Roan',
  'Grulla Roan',
  'Perlino Roan',
  'Silver Bay Roan',
  'Silver Blue Roan',
];
const silverNames = [
  'Silver Bay',
  'Silver Black',
  'Silver Seal',
  'Silver Bay Dun',
  'Silver Buckskin',
  'Silver Grulla',
  'Silver Smoky Black',
  'Silver Seal Brown Dun',
  'Silver Dunskin',
  'Silver Dapple Grulla',
  'Silver Perlino',
  'Silver Smoky Cream',
  'Silver Bay Roan',
  'Silver Blue Roan',
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Red Chestnut',
      'Light Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 20.349,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 19.47,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 3.129 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 12.1688 },
  { label: 'Grey (all six names)', names: greyNames, percent: 20 },
  { label: 'Named Roan (every name with Roan)', names: roanNames, percent: 3.9112 },
  { label: 'Visible Silver (every name with Silver)', names: silverNames, percent: 4.0885 },
].map(ofWholeBreed);
// Percent of the whole breed, from the generator weights (independent loci), hard-coded.
const genotypeShareTargets = [
  { label: 'Roan carriers', percent: 5 },
  { label: 'Grey carriers', percent: 20 },
  { label: 'Silver carriers', percent: 8 },
  { label: 'Cream carriers (one or two copies)', percent: 15 },
  { label: 'True Dun (D/nd1 or D/nd2)', percent: 10 },
  { label: 'Chestnut carriers (e/e)', percent: 35 },
  { label: 'White pattern carriers (W8 or W21)', percent: 1 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the seven
// the breed's Cream, Dun, Roan and Silver genes roll, and all the rest, which it has no gene for. The namer lockstep
// test keeps this complete.
const rollingSealModifierNames = [
  'Seal Buckskin',
  'Seal Dun',
  'Seal Brown Roan',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Silver Seal',
  'Silver Seal Brown Dun',
];
const absentSealModifierNames = [
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Pearl Cream',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set(shareTargets.map(({ key }) => key.split('|')[0]));

describe('Icelandic horse coat colors (Equoria-p6wbk, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sealTallies;
  let sealLockstepMismatches = 0;
  const familyTallies = new Map();
  const genotypeCounts = { roan: 0, grey: 0, silver: 0, cream: 0, dun: 0, 'e/e': 0, white: 0 };
  const nameCounts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Icelandic horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        genotypeCounts.roan++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.Z_Silver.includes('Z')) {
        genotypeCounts.silver++;
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        genotypeCounts.cream++;
      }
      if (genotype.D_Dun.startsWith('D/')) {
        genotypeCounts.dun++;
      }
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts['e/e']++;
      }
      if (genotype.W_DominantWhite !== 'w/w') {
        genotypeCounts.white++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(shadeKey, (shadeCounts.get(shadeKey) ?? 0) + 1);
    }
    // Seal Brown is under 5 percent of founders (3.129): its six names get a forced-loci stream checked within the
    // family. The shade roll is the engine's own selectShade on the family's seed weights; a lockstep stream of
    // real generator draws (loci forced to a plain seal brown base) proves the namer rolls the same shade.
    const sealRng = seededRng(sealSeed);
    sealTallies = new Map();
    for (let i = 0; i < sealRolls; i++) {
      const name = sealNameOfShade[selectShade('Seal Brown', profile.shadeBias, 0, sealRng)];
      sealTallies.set(name, (sealTallies.get(name) ?? 0) + 1);
    }
    const namerRng = seededRng(sealSeed + 1);
    const twinRng = seededRng(sealSeed + 1);
    const genotypeRng = seededRng(sealSeed + 1000);
    const forced = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      Z_Silver: 'n/n',
      G_Gray: 'g/g',
      Rn_Roan: 'rn/rn',
      W_DominantWhite: 'w/w',
    };
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...forced };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      if (phenotype.colorName !== sealNameOfShade[shade]) {
        sealLockstepMismatches++;
      }
    }
    // Every other family under 5 percent with a shade split: engine selectShade on the seed's weights, 2M rolls each on
    // its own stream, checked within the family (the whole-breed stream checks the same shades through the real namer).
    familyShadeTargets.forEach(({ family }, index) => {
      const familyRng = seededRng(familySeedBase + index);
      const tally = new Map();
      for (let i = 0; i < familyRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        tally.set(shade, (tally.get(shade) ?? 0) + 1);
      }
      familyTallies.set(family, tally);
    });
  }, 230000);

  it('reads its own seed file: the parsed breed name is exactly Icelandic horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Icelandic horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Roan (Rn/rn 0.10 -> 0.05) and leaves every other locus weight where it was', () => {
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.4, 'E/E': 0.25 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3168,
      'A/A': 0.1584,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.08,
      'A+/A': 0.0016,
      'A+/a': 0.0032,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.85, 'n/Cr': 0.13, 'Cr/Cr': 0.02 });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.05,
      'D/nd2': 0.05,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.67,
    });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.92, 'Z/n': 0.08 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8, 'G/g': 0.17, 'G/G': 0.03 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.85, 'TO/to': 0.13, 'TO/TO': 0.02 });
    // Owner rulings 2026-12-30 (chat-1230-no-foal-only-colors, Q-DESK-1286; Equoria-dklvd.3; they authorize this change).
    // Old contract: SW1/n 0.05, and two splash genes only in foals. New contract: 0.049 and 0.001.
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 0.95, 'SW1/n': 0.049, 'SW1/SW1': 0.001 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.995, 'SB1/n': 0.005 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.15, pangare: 0.1, rabicano: 0.08 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 544, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.22, strip: 0.16, blaze: 0.18, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.26,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.22,
    });
  });

  const genotypeShare = label =>
    ({
      'Roan carriers': genotypeCounts.roan,
      'Grey carriers': genotypeCounts.grey,
      'Silver carriers': genotypeCounts.silver,
      'Cream carriers (one or two copies)': genotypeCounts.cream,
      'True Dun (D/nd1 or D/nd2)': genotypeCounts.dun,
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'White pattern carriers (W8 or W21)': genotypeCounts.white,
    })[label] / wholeRolls;

  it('rolls the genotypes at the hard-coded shares (Roan 5, Grey 20, Silver 8, Cream 15, true Dun 10, e/e 35, white 1)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  const countOf = key => (key.includes('|') ? shadeCounts : nameCounts).get(key) ?? 0;
  const shareOf = keys => keys.reduce((sum, key) => sum + countOf(key), 0) / wholeRolls;
  const near = (keys, percent, cap) =>
    expect([keys, Math.abs(shareOf(keys) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      keys,
      true,
    ]);

  it('rolls only the named coats and every named coat appears', () => {
    expect([...nameCounts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of knownNames) {
      expect([name, nameCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('keeps the Roan and Silver name lists complete: every rolled name with Roan or Silver in it is listed', () => {
    expect([...knownNames].filter(name => /Roan$/.test(name)).sort()).toEqual([...roanNames].sort());
    expect([...knownNames].filter(name => /^Silver /.test(name)).sort()).toEqual([...silverNames].sort());
    expect([...knownNames].filter(name => /Grey$/.test(name)).sort()).toEqual([...greyNames].sort());
  });

  it('rolls every coat name and engine shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { key, percent } of shareTargets) {
      near([key], percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Roan, Silver; cap 0.3)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls classic Roan at the new Roan weight: the Roan names total 3.8721 percent, and fail at the old weight (7.8222)', () => {
    // Old contract (Rn/rn 0.10) rolled the same names at 7.8222 percent of horses, 3.9110 points above the new share and
    // 94 sampling deviations away from it, so this check, and the Red Roan and Bay Roan name checks above, fail on the old seed.
    // Equoria-5faem: 3.9112 of the horses that are not white is 3.8721 of all.
    const rollsPercent = shareOf(roanNames) * 100;
    expect(Math.abs(rollsPercent - 3.8721)).toBeLessThan(shareTolerance(3.8721, wholeRolls, familyCap));
    expect(Math.abs(rollsPercent - 7.8222)).toBeGreaterThan(3);
    expect(Math.abs(shareOf(['Red Roan']) * 100 - 2.1784)).toBeGreaterThan(1);
  });

  it('pins white patterns to what the breed carries: Tobiano, Splash, Sabino and rarely white appear; leopard, frame and brindle never', () => {
    expect([...flags].sort()).toEqual(['hasSabino', 'hasSplash', 'hasTobiano', 'isWhite']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W8/w', 'W21/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.99, 'W8/w': 0.005, 'W21/w': 0.005 });
    for (const locus of ['LP_LeopardComplex', 'O_FrameOvero', 'Ch_Champagne', 'BR1_Brindle1']) {
      expect([locus, profile.allowedAlleles[locus].length]).toEqual([locus, 1]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family, genotype) point cap', () => {
    const multiples = [
      ...shareTargets.map(({ key, percent }) => [key, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...sealNames.map(name => [name, deviationsInTolerance(100 / 6, sealRolls, shadeCap)]),
      ...familyShadeTargets.flatMap(({ family, shades }) =>
        Object.entries(shades).map(([shade, percent]) => [
          `${family}|${shade}`,
          deviationsInTolerance(percent, familyRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('Seal Brown forced-loci stream: each of the six names is one sixth of the family within 0.15 points', () => {
    const limit = shareTolerance(100 / 6, sealRolls, shadeCap);
    for (const name of sealNames) {
      expect([name, Math.abs(((sealTallies.get(name) ?? 0) / sealRolls) * 100 - 16.6667) < limit]).toEqual([
        name,
        true,
      ]);
    }
    expect(sealLockstepMismatches).toBe(0);
  });

  it.each(familyShadeTargets.map(({ family }) => family))(
    '%s (under 5 percent of founders): each shade is its hard-coded share of the family within 0.15 points, 2M forced-stream rolls',
    family => {
      const { shades } = familyShadeTargets.find(target => target.family === family);
      expect(Object.keys(profile.shadeBias[family]).sort()).toEqual(Object.keys(shades).sort());
      const tally = familyTallies.get(family);
      for (const [shade, percent] of Object.entries(shades)) {
        const limit = shareTolerance(percent, familyRolls, shadeCap);
        const rolled = ((tally.get(shade) ?? 0) / familyRolls) * 100;
        expect([`${family}|${shade}`, Math.abs(rolled - percent) < limit]).toEqual([`${family}|${shade}`, true]);
      }
      // A 0.05 move of one shade weight shifts its share by about 5 points of the family (3.2 to 10 here): far outside
      // the 0.15 limit, so it fails above.
    },
  );

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s by its own name', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, true]);
    near([name], shareTargets.find(({ key }) => key === name).percent, shadeCap);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const named = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        named.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.3).
