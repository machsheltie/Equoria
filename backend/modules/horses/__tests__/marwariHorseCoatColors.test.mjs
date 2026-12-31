/**
 * Marwari horse founder colors (Equoria-rewjo, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.42, E/e 0.38, E/E 0.20 (Chestnut base 42%); G_Gray g/g 0.65, G/g 0.28,
 * G/G 0.07 (Grey 35%). Founder shares then: Grey 35% in all (six names), plain Chestnut 25.1597% (Red Chestnut 10.0639),
 * plain Bay 27.5175% (Standard Bay 11.007), plain Black 3.4744%, Seal Brown 3.7524% (0.5361 per name).
 * New contract: e/e 0.37, E/e 0.43, E/E 0.20 (Chestnut base 37%, the 5 freed points to the Bay side), g/g 0.70, G/g 0.25,
 * G/G 0.05 (Grey 30%). Plain Chestnut 23.8694% (Red Chestnut 9.5478, Light 7.1608, Dark 5.4581, Liver 1.7027), plain Bay
 * 32.1889% (Standard Bay 12.8756, Mahogany 9.6567, Golden 9.6567), plain Black 4.0643%, Seal Brown 4.3894% (0.6271 per
 * name), Grey 30% (Rose 8.2373, White 6.5669, Dapple 6.4219, Steel 3.2857, Fleabitten 2.8329, Light Dapple 2.6553).
 * Visible moves (points of the whole breed): Grey -5.0, plain Chestnut -1.29, plain Bay +4.67, Seal Brown +0.64, Black
 * +0.59, so no colour moves more than one 5-point step (the Grey step also hands its points back to every other colour in
 * proportion, which is why Chestnut falls less than its own weight does).
 * Evidence (Dot's audit; Q-DESK-680 home studbook and purebred only, Q-DESK-760 pure-breed evidence): Gupta et al., FAO
 * phenotype study, chose 50 breed-typical Marwari: 56% Bay, 18% Chestnut, 14% Grey, 12% pie/skewbald in that sample (a
 * selected sample cannot set a breed rate, so no number is copied). Per Q-DESK-682 B each move follows the research
 * direction only, one 5-point step, never to a quoted number: Chestnut base 42 -> 37 with the points to E/e (the Bay side;
 * E/E unchanged), Grey 35 -> 30 (G/g 0.28 -> 0.25, G/G 0.07 -> 0.05). Agouti does not move. Order is not claimed settled
 * (Chestnut and Grey stay above the sample); further steps await Stacey's answer.
 * Nothing else moves: Roan (the lead is not settled, no Roan allele added; the breed has none), Cream 4%, true Dun 4%,
 * nd1/nd2 (not true Dun), Tobiano 10%, Frame 2%, Sabino 1 5%, white markings, modifiers and shades are checked unchanged
 * below, and the derived Agouti appearance mean is checked unchanged.
 *
 * Colors by name: the enumeration of the real generator and namer gives 37 coat names. Every expected share is a
 * hard-coded percent of the whole breed, worked once outside this file by exact enumeration of every genotype the profile
 * can draw (1,728 genotypes of eight varying loci, weights multiplied, every Grey name taken from the real namer's genotype
 * hash, every shade split by the engine's own slot counts, the shade intervals found by bisection on the real namer) and
 * never read from the seed. A tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or
 * name and 0.3 for a family or genotype; every check measures at least 4.20 sampling deviations (limit / deviation).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script: Chestnut, Bay, Seal Brown, Palomino,
 * Buckskin, Red Dun, Bay Dun, Grulla, Smoky Black; whole-breed stream seed 20261226, 1,500,000 rolls of the real generator
 * and real namer; tolerances are percentage points over the checks of that family, all measured by script; "worst other"
 * is the largest deviation, in sampling deviations, of any whole-breed name, engine shade or genotype check and of any
 * within-family shade check over five other seed sets, offsets 11, 22, 33, 44 and 55 added to every seed, against a limit of
 * 4.20: 2.97 (seed+33; the others 2.39, 2.39, 2.29, 2.10; the committed seeds 2.47)).
 *   family (shadeBias)    founder share  stream (rolls)                          tolerance      sd multiple
 *   Chestnut               23.8694%  whole-breed, 4 names (1.5M)                 0.0444-0.1008  4.20
 *   Bay                    32.1889%  whole-breed, 3 names (1.5M)                 0.1013-0.1149  4.20
 *   Seal Brown (plain)      4.3894%  whole-breed, 7 names (1.5M)                 0.0271         4.20
 *   Palomino                0.9946%  whole-breed, 3 names (1.5M)                 0.0187-0.0216  4.20
 *   Buckskin                1.3412%  whole-breed, 3 names (1.5M)                 0.0217-0.0251  4.20
 *   Red Dun                 0.9946%  whole-breed, 1 name + 3 shades (1.5M)       0.0187-0.0340  4.20
 *   Bay Dun                 1.3412%  whole-breed, 1 name + 3 shades (1.5M)       0.0217-0.0394  4.20
 *   Grulla                  0.1693%  whole-breed, 1 name + 5 shades (1.5M)       0.0063-0.0141  4.20
 *   Smoky Black             0.1693%  whole-breed, 1 name (1.5M)                 0.0141         4.20
 *   Seal Brown (7 names)    within family, forced engine stream (2.0M, seed 20261240)  0.1039  4.20
 *   Palomino (3 shades)     within family (2.0M, seed 20261241)                  0.1361-0.1455  4.20
 *   Buckskin (3 shades)     within family (2.0M, seed 20261242)                  0.1361-0.1455  4.20
 *   Red Dun (3 shades)      within family (2.0M, seed 20261243)                  0.1361-0.1455  4.20
 *   Bay Dun (3 shades)      within family (2.0M, seed 20261244)                  0.1361-0.1455  4.20
 *   Grulla (5 shades)       within family (2.0M, seed 20261245)                  0.1188         4.20
 * No-shadeBias coats are checked by their own name on the same whole-breed stream: Black 4.0643 (tolerance 0.0677), the six
 * Grey names (30% in all, tolerance 0.0551-0.0943), Dunskin 0.0559 (0.0081), Dunalino 0.0414 (0.0070), Smoky Grulla 0.0071
 * (0.0029), Seal Dun and Seal Buckskin 0.1829 each (0.0147) and Seal Brown Dunskin 0.0076 (0.0030), the three seal brown
 * modifiers this profile rolls. Family checks (plain Chestnut 0.1462, plain Bay 0.1602, Seal Brown 0.0703, Black 0.0677,
 * Grey 0.1571, Palomino 0.0340, Buckskin 0.0394) and genotype checks (e/e 37 at 0.1656, Grey carriers 30 at 0.1571, Cream
 * 4 and true Dun 4 at 0.0672, Tobiano 10 at 0.1029, Frame 2 at 0.0480, Sabino 1 5 at 0.0747) are also 4.20 sampling
 * deviations. Families under 5% of founders: all but Chestnut, Bay and Grey. Each with a shade split (Seal Brown, Palomino,
 * Buckskin, Red Dun, Bay Dun, Grulla) has a within-family stream checked at 0.15 points or less, so a halved, doubled or
 * 0.05-shifted shade weight fails there; the rarest names (Smoky Grulla, Seal Brown Dunskin, Dunalino, Dunskin) fail if their
 * share is halved or doubled. Seal Brown additionally has a lockstep check of 30,000 real generator draws (loci forced to a
 * plain seal brown base) named by the real namer against a twin direct roll (zero mismatches).
 * Runtime: whole file 151 s measured on 2026-12-18 (beforeAll limit 300 s).
 *
 * Name lists (Grey, Dun and Cream names) list every name the profile can roll on any seed; a test fails when a rolled
 * name with Roan, Grey, Dun, Palomino, Buckskin, Cream, Silver or Champagne in it is missing from them. A test also
 * enumerates every seal brown name the real namer can produce (33 besides the plain family) and names each: Seal Dun, Seal
 * Buckskin and Seal Brown Dunskin roll and have their own share checks; the other 30 (Seal Brown Roan, Seal Perlino,
 * Silver Seal and the rest) never roll.
 *
 * Seeds: fixed arbitrary values, never picked until a test passed; five other seed sets were tried by scratch script and
 * every check passed on each.
 *
 * The old Chestnut and Grey weights fail this file: the family checks (plain Chestnut, plain Bay, Grey), the Standard Bay,
 * Red Chestnut and six Grey name checks, the e/e and Grey-carrier genotype shares and the one-step weight check all fail
 * on the old seed.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Chestnut (23.87% visible) and Grey (30%) above the 18%
 * and 14% of the 50-horse sample and Bay below it; further steps await Stacey's answer. The Roan lead needs identified
 * horses and is Dot's research, so no Roan allele is added; the pie/skewbald bin does not validate the game's Tobiano,
 * Frame or SB1 inputs, which stay as they are.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.3; owner ruling 2026-12-30, chat-1230-no-foal-only-colors and Q-DESK-1307; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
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
import { namedBreedPhenotype, namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Marwari horse.txt');
const wholeRolls = 1500000;
const wholeSeed = 20261226;
const lockstepRolls = 30000;
const lockstepSeed = 20261227;
const familyRolls = 2000000;
const familySeedBase = 20261240;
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
// Largest deviation seen, in sampling deviations of the checked share (read by the seed sweep, never asserted).
let worstDeviation = 0;
const trackDeviation = (rolledPercent, percent, count) => {
  worstDeviation = Math.max(worstDeviation, Math.abs(rolledPercent - percent) / sampleDeviation(percent, count));
};

// Percent of the whole breed, hard-coded (header: how they were worked). A key 'name|shade' is the engine's own
// shade for that named coat; a plain name is the coat name (plain Chestnut, Bay, Black and Seal Brown carry their shade
// in the name).
const shareTargets = [
  { key: 'Standard Bay', percent: 15.64312 },
  { key: 'Rose Grey', percent: 10 },
  { key: 'Red Chestnut', percent: 7.63822 },
  { key: 'Standard Chestnut', percent: 6.92214 },
  { key: 'Dapple Grey', percent: 6.66667 },
  { key: 'Mahogany Bay', percent: 5.10796 },
  { key: 'Blood Bay', percent: 3.83097 },
  { key: 'Steel Grey', percent: 3.33333 },
  { key: 'White Grey', percent: 3.33333 },
  { key: 'Fleabitten Grey', percent: 3.33333 },
  { key: 'Light Dapple Grey', percent: 3.33333 },
  { key: 'Golden Bay', percent: 2.87323 },
  { key: 'Copper Bay', percent: 2.87323 },
  { key: 'Light Chestnut', percent: 2.62564 },
  { key: 'Dark Chestnut', percent: 2.50629 },
  { key: 'Liver Chestnut', percent: 2.50629 },
  { key: 'Nonfading Black', percent: 2.03213 },
  { key: 'Fading Black', percent: 2.03213 },
  { key: 'Golden Chestnut', percent: 1.67086 },
  { key: 'Honey Bay', percent: 1.59624 },
  { key: 'Bay Dun', percent: 1.3412 },
  { key: 'Red Dun', percent: 0.99456 },
  { key: 'Standard Seal Brown', percent: 0.73157 },
  { key: 'Dark Seal Brown', percent: 0.73157 },
  { key: 'Light Seal Brown', percent: 0.73157 },
  { key: 'Black Seal Brown', percent: 0.73157 },
  { key: 'Mahogany Seal Brown', percent: 0.73157 },
  { key: 'Chocolate Seal Brown', percent: 0.73157 },
  { key: 'Classic Buckskin', percent: 0.58363 },
  { key: 'Bay Dun|standard', percent: 0.53648 },
  { key: 'Bay Dun|light', percent: 0.40236 },
  { key: 'Bay Dun|dark', percent: 0.40236 },
  { key: 'Red Dun|light', percent: 0.39782 },
  { key: 'Golden Buckskin', percent: 0.36315 },
  { key: 'Classic Palomino', percent: 0.3394 },
  { key: 'Red Dun|standard', percent: 0.29837 },
  { key: 'Red Dun|dark', percent: 0.29837 },
  { key: 'Wild Bay', percent: 0.26418 },
  { key: 'Golden Palomino', percent: 0.24242 },
  { key: 'Buttermilk Buckskin', percent: 0.22048 },
  { key: 'Seal Dun', percent: 0.18289 },
  { key: 'Grulla', percent: 0.16934 },
  { key: 'Smoky Black', percent: 0.16511 },
  { key: 'Light Palomino', percent: 0.14545 },
  { key: 'Seal Buckskin', percent: 0.17832 },
  { key: 'Copper Buckskin', percent: 0.12969 },
  { key: 'Dark Palomino', percent: 0.11637 },
  { key: 'Chocolate Palomino', percent: 0.07757 },
  { key: 'Dunskin', percent: 0.05448 },
  { key: 'Isabella Palomino', percent: 0.04849 },
  { key: 'Dunalino', percent: 0.0404 },
  { key: 'Grulla|light', percent: 0.03387 },
  { key: 'Grulla|standard', percent: 0.03387 },
  { key: 'Grulla|mouse', percent: 0.03387 },
  { key: 'Grulla|slate', percent: 0.03387 },
  { key: 'Grulla|dark', percent: 0.03387 },
  { key: 'Wild Buckskin', percent: 0.01073 },
  { key: 'Seal Brown Dunskin', percent: 0.00743 },
  { key: 'Smoky Grulla', percent: 0.00688 },
  // Two Creams.
  { key: 'Perlino', percent: 0.03325 },
  { key: 'Cremello', percent: 0.02486 },
  { key: 'Seal Perlino', percent: 0.00476 },
  { key: 'Smoky Cream', percent: 0.00423 },
];
// Within-family shade shares (percent of the family), hard-coded from the engine's slot counts on the seed's weights
// (Seal Brown is six equal weights of 0.167, so 16.6667 percent each). Every family here is under 5 percent of founders (Seal Brown 4.3894) and
// has a shade split, so each is rolled on its own forced stream of the real engine function.
const familyShadeTargets = [
  {
    family: 'Seal Brown',
    shades: {
      standard: 100 / 6,
      dark: 100 / 6,
      light: 100 / 6,
      black: 100 / 6,
      mahogany: 100 / 6,
      chocolate: 100 / 6,
    },
  },
  { family: 'Palomino', shades: { standard: 35, golden: 25, light: 15, dark: 12, chocolate: 8, isabella: 5 } },
  { family: 'Buckskin', shades: { standard: 45, golden: 28, cream: 17, copper: 10 } },
  { family: 'Red Dun', shades: { light: 40, standard: 30, dark: 30 } },
  { family: 'Bay Dun', shades: { light: 30, standard: 40, dark: 30 } },
  { family: 'Grulla', shades: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 } },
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
// Every name the profile can roll with Dun, Palomino, Buckskin, Smoky or Dunalino in it (any seed): the list is complete,
// and a test below fails when a rolled name of that kind is missing from it. The breed has no Roan, Silver, Champagne,
// Pearl or dominant white; the names of two Creams are listed apart.
const creamAndDunNames = [
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Seal Dun',
  'Dunskin',
  'Dunalino',
  'Seal Brown Dunskin',
  'Smoky Grulla',
  'Smoky Black',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Classic Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
  'Golden Buckskin',
  'Classic Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
  'Seal Buckskin',
];
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream'];
// Two Creams with true Dun or on a wild bay: too rare to ask the stream for them, so they may appear there.
const rareTwoCreamNames = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun', 'Wild Perlino'];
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
    percent: 23.86944,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 32.18891,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.3894 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 4.06426 },
  { label: 'Grey (all six names)', names: greyNames, percent: 30 },
  {
    label: 'Palomino (every shade)',
    names: [
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 0.9697,
  },
  {
    label: 'Buckskin (every shade)',
    names: ['Golden Buckskin', 'Classic Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 1.30767,
  },
];
// Percent of the whole breed, from the generator weights (independent loci), hard-coded.
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 37 },
  { label: 'Grey carriers', percent: 30 },
  { label: 'Single Cream (n/Cr)', percent: 3.9 },
  { label: 'Two Creams (Cr/Cr)', percent: 0.1 },
  { label: 'True Dun (D/nd1)', percent: 4 },
  { label: 'Tobiano carriers', percent: 10 },
  { label: 'Frame carriers', percent: 2 },
  { label: 'Sabino 1 carriers', percent: 5 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the four the
// breed's Cream and true Dun genes roll, and all the rest, which it has no gene for. The namer lockstep test keeps this
// complete.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Dun', 'Seal Brown Dunskin', 'Seal Perlino'];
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
  'Seal Brown Roan',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];
const knownNames = new Set(shareTargets.map(({ key }) => key.split('|')[0]));

describe('Marwari horse coat colors (Equoria-rewjo, Q-DESK-682 B)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let sealLockstepMismatches = 0;
  const familyTallies = new Map();
  const genotypeCounts = { 'e/e': 0, grey: 0, cream: 0, twoCreams: 0, dun: 0, tobiano: 0, frame: 0, sabino: 0 };
  const nameCounts = new Map();
  const shadeCounts = new Map();
  const flags = new Set();
  const wrongCreamNames = new Set();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Marwari horse.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        genotypeCounts['e/e']++;
      }
      if (genotype.G_Gray.includes('G')) {
        genotypeCounts.grey++;
      }
      if (genotype.Cr_Cream === 'n/Cr') {
        genotypeCounts.cream++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        genotypeCounts.twoCreams++;
      }
      if (genotype.D_Dun === 'D/nd1') {
        genotypeCounts.dun++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (phenotype.hasTobiano) {
        genotypeCounts.tobiano++;
      }
      if (phenotype.hasFrameOvero) {
        genotypeCounts.frame++;
      }
      if (phenotype.hasSabino) {
        genotypeCounts.sabino++;
      }
      for (const flag of ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'isRoan']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const shadeKey = `${phenotype.colorName}|${phenotype.shade}`;
      shadeCounts.set(shadeKey, (shadeCounts.get(shadeKey) ?? 0) + 1);
    }
    // A lockstep stream of real generator draws (loci forced to a plain seal brown base) proves the namer rolls the
    // Seal Brown shade exactly as the engine's selectShade does (the within-family share is checked on its own stream).
    const namerRng = seededRng(lockstepSeed);
    const twinRng = seededRng(lockstepSeed);
    const genotypeRng = seededRng(lockstepSeed + 1000);
    const forced = {
      E_Extension: 'E/e',
      A_Agouti: 'At/a',
      Cr_Cream: 'n/n',
      D_Dun: 'nd2/nd2',
      G_Gray: 'g/g',
    };
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...forced };
      const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      if (phenotype.colorName !== sealNameOfShade[shade]) {
        sealLockstepMismatches++;
      }
    }
    // Every family under 5 percent with a shade split: engine selectShade on the seed's weights, 2M rolls each on its
    // own stream, checked within the family (the whole-breed stream checks the same shades through the real namer).
    familyShadeTargets.forEach(({ family }, index) => {
      const familyRng = seededRng(familySeedBase + index);
      const tally = new Map();
      for (let i = 0; i < familyRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, familyRng);
        tally.set(shade, (tally.get(shade) ?? 0) + 1);
      }
      familyTallies.set(family, tally);
    });
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Marwari horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Marwari horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in Chestnut (e/e 0.42 -> 0.37, E/e 0.38 -> 0.43) and in Grey (35 -> 30), and leaves every other locus weight where it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.37, 'E/e': 0.43, 'E/E': 0.2 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.7, 'G/g': 0.25, 'G/G': 0.05 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1,
      'A/a': 0.3564,
      'A/A': 0.2851,
      'A/At': 0.144,
      'At/At': 0.018,
      'At/a': 0.09,
      'A+/A': 0.0029,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.9, 'TO/to': 0.1 });
    expect(profile.alleleWeights.O_FrameOvero).toEqual({ 'n/n': 0.98, 'O/n': 0.02 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 0.95, 'SB1/n': 0.05 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 1 });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.1, pangare: 0.1, rabicano: 0.06 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 533, status: 'derived' });
    expect(profile.markingBias.face).toEqual({ none: 0.28, star: 0.24, strip: 0.16, blaze: 0.18, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.26,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.22,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias['Red Dun']).toEqual({ light: 0.4, standard: 0.3, dark: 0.3 });
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Grey carriers': genotypeCounts.grey,
      'Single Cream (n/Cr)': genotypeCounts.cream,
      'Two Creams (Cr/Cr)': genotypeCounts.twoCreams,
      'True Dun (D/nd1)': genotypeCounts.dun,
      'Tobiano carriers': genotypeCounts.tobiano,
      'Frame carriers': genotypeCounts.frame,
      'Sabino 1 carriers': genotypeCounts.sabino,
    })[label] / wholeRolls;

  it('rolls the genotypes at the hard-coded shares (e/e 37, Grey 30, one Cream 3.9, two 0.1, true Dun 4, Tobiano 10, Frame 2, Sabino 1 5)', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      trackDeviation(genotypeShare(label) * 100, percent, wholeRolls);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  const countOf = key => (key.includes('|') ? shadeCounts : nameCounts).get(key) ?? 0;
  const shareOf = keys => keys.reduce((sum, key) => sum + countOf(key), 0) / wholeRolls;
  const near = (keys, percent, cap) => {
    trackDeviation(shareOf(keys) * 100, percent, wholeRolls);
    expect([keys, Math.abs(shareOf(keys) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      keys,
      true,
    ]);
  };

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Cremello Dun',
      'Perlino',
      'Perlino Dun',
      'Seal Perlino',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Wild Perlino',
    ]);
  });

  it('rolls only the named coats and every named coat appears', () => {
    expect([...nameCounts.keys()].filter(name => !knownNames.has(name) && !rareTwoCreamNames.includes(name))).toEqual(
      [],
    );
    for (const name of knownNames) {
      expect([name, nameCounts.has(name)]).toEqual([name, true]);
    }
  });

  it('keeps the name lists complete: every rolled name with Grey, Dun, Palomino, Buckskin, Smoky or Dunalino in it is listed; the names of two Creams are the four typed ones; no Roan, Silver or Champagne name rolls', () => {
    expect([...knownNames].filter(name => /Grey$/.test(name)).sort()).toEqual([...greyNames].sort());
    // Old contract: no Smoky Cream. It is a name of two Creams with Smoky in it, sold since Equoria-dklvd.3 (Q-DESK-1307).
    expect([...knownNames].filter(name => /Dun|Palomino|Buckskin|Smoky|Grulla|Dunalino/.test(name)).sort()).toEqual(
      [...creamAndDunNames, 'Smoky Cream'].sort(),
    );
    expect(
      [...knownNames]
        .filter(name => /Roan|Silver|Cream|Cremello|Perlino|Champagne|Pearl|Snowdrop|Sunshine/.test(name))
        .sort(),
    ).toEqual(twoCreamNames);
  });

  it('rolls every coat name and engine shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { key, percent } of shareTargets) {
      near([key], percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Palomino, Buckskin; cap 0.3)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Chestnut and Grey at the new weights: plain Chestnut 23.869 percent (old 25.160), Grey 30 percent (old 35), and fails at the old weights', () => {
    // Old contract rolled Grey at 35 percent, Standard Bay at 11.007 and plain Chestnut at 25.1597, all far more than
    // 100 sampling deviations from the new shares, so these checks, the six Grey name checks and the e/e and Grey-carrier
    // genotype checks fail on the old seed.
    expect(Math.abs(shareOf(greyNames) * 100 - 30)).toBeLessThan(shareTolerance(30, wholeRolls, familyCap));
    expect(Math.abs(shareOf(greyNames) * 100 - 35)).toBeGreaterThan(4);
    expect(Math.abs(shareOf(['Standard Bay']) * 100 - 11.007)).toBeGreaterThan(1.5);
    expect(Math.abs(shareOf(familyShareTargets[0].names) * 100 - 25.1597)).toBeGreaterThan(0.8);
  });

  it('pins white patterns to what the breed carries: Tobiano, Frame and Sabino 1 only (no Splash, leopard, Roan, dominant white or brindle)', () => {
    expect([...flags].sort()).toEqual([]);
    for (const locus of [
      'LP_LeopardComplex',
      'W_DominantWhite',
      'Ch_Champagne',
      'BR1_Brindle1',
      'SW_SplashWhite',
      'Rn_Roan',
    ]) {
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
      ...familyShadeTargets.flatMap(({ family, shades }) =>
        Object.entries(shades).map(([shade, percent]) => [
          `${family}|${shade}`,
          deviationsInTolerance(percent, familyRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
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
        trackDeviation(rolled, percent, familyRolls);
        expect([`${family}|${shade}`, Math.abs(rolled - percent) < limit]).toEqual([`${family}|${shade}`, true]);
      }
      // A 0.05 move of one shade weight shifts its share by about 5 points of the family: far outside the 0.15
      // limit, so it fails above.
    },
  );

  it('Seal Brown: the real namer rolls the engine shade in lockstep (30,000 real generator draws, zero mismatches)', () => {
    expect(sealLockstepMismatches).toBe(0);
  });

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
    const wrongSealNames = new Set();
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
                        const name = dilutedColorName(genotype, roanShows);
                        noteWrongCreamName(wrongSealNames, genotype, name);
                        named.add(name);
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
    expect([...wrongSealNames]).toEqual([]);
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
    expect(absentSealModifierNames.length + rollingSealModifierNames.length).toBe(33);
  });
});
// throwaway: run by name for Equoria-lvdh1
