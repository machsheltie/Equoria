/**
 * Kiso horse founder colors (Equoria-upc1k, Dot's color audit, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master 7b20a0582): E_Extension e/e 0.10, E/e 0.40, E/E 0.50; A_Agouti a/a 0.10, A/a 0.36, A/A 0.288,
 * A/At 0.144, At/At 0.018, At/a 0.09. Before Dun and Cream that was Chestnut 10, Black 9 and Bay family 81 percent.
 * Evidence: Nakamura et al. 2019 (J Vet Med Sci 81, tables 2-3) typed 149 Kiso horses registered 2009-2015: 140 Bay, three
 * Chestnut and six Buckskin, no Black; Takasu et al. 2011 lists 116 of 125 as Bay or Dark Bay, four Chestnut and five called
 * buckskin dun, with a small historical comparison naming Black. Both studies tested Extension, Agouti and Cream, not TBX3.
 * New ruling (Q-DESK-682 B as applied in review: every color, receivers included, moves at most one 5-point step, never to a
 * quoted number): ONE step this round. Black 9 -> 4 (a/a 0.10 -> 0.0445, so Black is 0.90 x 0.0445 = 4.005 percent, a move of
 * 4.995 points). The freed 4.995 points go to the Bay and Seal Brown family the studies show is typical (81 -> 85.995 percent
 * before Dun and Cream, one step and not two: none to Chestnut, Black or Dun). Chestnut is NOT changed (E_Extension is as on
 * master: e/e 0.10, E/e 0.40, E/E 0.50; Chestnut keeps its step for a later round). The other A_Agouti genotypes are scaled
 * together and keep the Q-DESK-672 splits (A/A 0.64, A/At 0.32, At/At 0.04 of the A_ group; A/a 0.8, At/a 0.2 of the second
 * group): A/a 0.3822, A/A 0.3058, A/At 0.1529, At/At 0.0191, At/a 0.0955 (four places, sum 1). By exact enumeration (every
 * E, A, Cr and D genotype of the real generator, the shade rolled at every slot of the real namer, 70,000 slots per genotype)
 * no visible color moves 5 points of the breed: the largest moves are Nonfading and Fading Black, each 3.4560 -> 1.5379
 * (-1.9181), Standard Bay 21.8972 -> 23.2492 (+1.3520), Golden and Mahogany Bay 16.4229 -> 17.4369 (+1.0140 each) and Bay Dun
 * 13.6858 -> 14.5308 (+0.8450); the genotype groups move 4.995 points (Black down, Bay family up), the one 5-point step.
 * True Dun (20 percent, D/nd1 and D/nd2), the single Cream (4 percent), Chestnut (10 percent), white markings, modifiers,
 * shade maps, ratings and temperaments are unchanged: neither study tested TBX3, so routine Dun is left for Dot's research.
 * Existing horses keep their coats.
 *
 * Colors by name (the engine names them): every Chestnut shade, every Bay shade and Wild Bay, Nonfading and
 * Fading Black, six Seal Brown shades, Bay Dun, Red Dun, Grulla, Dunskin, Dunalino, Smoky Grulla, Smoky Black, five Buckskin
 * and six Palomino names, and on the seal brown base Seal Dun, Seal Buckskin and Seal Brown Dunskin, each checked by its own
 * name. The breed has no Grey, Roan, Silver, Champagne, Pearl, Mushroom or pattern gene and a single Cream copy only, so no
 * other name rolls; every other seal brown modifier the namer can produce has a never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over
 * every E, A, Cr and D genotype of the real generator, with the shade rolled at every slot of the real namer (70,000 slots per
 * genotype), never read from the seed under test. Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15
 * points for a name or shade and 0.3 for a family or genotype. The E, A, D and Cream weight maps and the shade maps are also
 * pinned exactly, so a weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; shares of the whole breed; rolls and
 * tolerances in points; "worst" is the largest deviation in sampling deviations over the committed seed and six more, offsets
 * 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2; measured by script on this seed):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Bay                58.1230%       whole-breed names, 3 (1.6M)              0.1260-0.1403   4.20         2.10
 *                                     whole-breed family, plain (1.6M)         0.1638          4.20         1.94
 *   Bay Dun            14.5308%       whole-breed name (1.6M)                  0.1170          4.20         2.09
 *                                     direct selectShade, 3 shades (2.0M)      0.1361-0.1455   4.20         2.83
 *   Seal Brown          7.9212%       whole-breed names, 7 (1.6M)              0.0351          4.20         2.47
 *                                     whole-breed family, plain (1.6M)         0.0897          4.20         1.49
 *                                     direct selectShade, 7 names (2.0M)       0.1039          4.20         2.07
 *   Black               3.0758%       whole-breed names, 2 (1.6M)              0.0409          4.20         3.14
 *                                     whole-breed family, plain (1.6M)         0.0573          4.20         3.53
 *                                     direct selectShade, 2 names (2.0M)       0.1485          4.20         1.04
 *   Buckskin            2.4218%       whole-breed names, 3 (1.6M)              0.0282-0.0325   4.20         3.08
 *                                     direct selectShade, 3 names (2.0M)       0.1361-0.1455   4.20         2.86
 *   Palomino            0.3200%       whole-breed names, 3 (1.6M)              0.0103-0.0119   4.20         1.76
 *                                     direct selectShade, 3 names (2.0M)       0.1361-0.1455   4.20         1.59
 *   Grulla              0.7690%       whole-breed name (1.6M)                  0.0290          4.20         2.74
 *                                     direct selectShade, 5 shades (2.0M)      0.1188          4.20         1.78
 *   Red Dun             1.9200%       whole-breed name (1.6M)                  0.0456          4.20         1.23
 *                                     direct selectShade, 3 shades (2.0M)      0.1361-0.1455   4.20         2.41
 *   Smoky Black         0.1282%       whole-breed name (1.6M)                  0.0119          4.20         0.47
 *                                     lockstep only, 1 shade (2.0M)            exact           -            -
 *   No shadeBias entry, whole-breed names (1.6M), all 4.20 sampling deviations: Standard Chestnut 7.6800% (0.0884, worst 2.02),
 *   Seal Dun 1.9803% (0.0463, 1.18), Dunskin 0.6055% (0.0258, 2.11), Seal Buckskin 0.3301% (0.0190, 1.11), Seal Brown Dunskin
 *   0.0825% (0.0095, 1.22), Dunalino 0.0800% (0.0094, 1.57), Smoky Grulla 0.0320% (0.0059, 2.37).
 *   Dun names 20% (0.1328, 4.20, worst 0.87) and the twelve one-Cream names 4% (0.0651, 4.20, worst 2.07), both whole-breed.
 *   Genotype shares on the same stream (4.20, worst 3.41 over all five and all seven seeds): e/e 10 (0.0996), Black E_ with
 *   a/a 4.005 (0.0651), Bay family 85.995 (0.1152), Cream carriers 4 (0.0651), true Dun 20 (0.1328).
 * Worst deviation over all checks and the seven seeds: 3.53 sampling deviations (Black whole-breed family, plain). The shades
 * of every family are within the 4.2 limit on all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's
 * shade and color name equal the direct roll's on the same random numbers (zero mismatches). Smoky Black has one shade (standard
 * 1), so its forced stream only proves the lockstep and its share is checked on the whole-breed stream. Standard Chestnut,
 * Seal Dun, Dunskin, Seal Buckskin, Seal Brown Dunskin, Dunalino and Smoky Grulla have no shade split, so there is nothing to
 * force inside them; each is a whole-breed name check at 4.2 sampling deviations of its own tiny share (halving or doubling it
 * fails). Seeds: whole-breed 20261501, forced 20261502 to 20261509. The committed seeds were fixed before any run.
 *
 * Documented cost (Q-DESK-682 B): Nakamura's 149 horses are 93.96 percent Bay, 2.01 percent Chestnut and 4.03 percent Buckskin;
 * after one step Black is 3.0758 percent plain (4.005 with the Dun and Cream coats), Chestnut-based coats stay at 10 percent
 * and true Dun at 20 percent (Takasu: five of 125 called buckskin dun). Later steps, and the TBX3 question, await Stacey and Dot.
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
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Kiso horse.txt');
const wholeRolls = 1600000;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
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
const blackNameOfShade = { standard: 'Nonfading Black', faded: 'Fading Black' };
const buckskinNameOfShade = {
  standard: 'Classic Buckskin',
  golden: 'Golden Buckskin',
  cream: 'Buttermilk Buckskin',
  copper: 'Copper Buckskin',
};
const palominoNameOfShade = {
  standard: 'Classic Palomino',
  golden: 'Golden Palomino',
  light: 'Light Palomino',
  dark: 'Dark Palomino',
  chocolate: 'Chocolate Palomino',
  isabella: 'Isabella Palomino',
};

// Equoria-upc1k: forced-loci streams for every family with a shade split under about 6 percent of the breed (Seal Brown,
// Black, Buckskin, Palomino, Grulla, Red Dun) plus Bay Dun and Smoky Black. Each share is a hard-coded percent of the family.
// The roll is the engine's own selectShade on the seed weights, the call calculateBreedPhenotype makes.
const common = { G_Gray: 'g/g', Rn_Roan: 'rn/rn' };
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261502,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: sealNameOfShade,
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Black',
    seed: 20261503,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: blackNameOfShade,
    shares: { 'Nonfading Black': 50, 'Fading Black': 50 },
  },
  {
    family: 'Buckskin',
    seed: 20261504,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: buckskinNameOfShade,
    shares: { 'Classic Buckskin': 45, 'Golden Buckskin': 28, 'Buttermilk Buckskin': 17, 'Copper Buckskin': 10 },
  },
  {
    family: 'Palomino',
    seed: 20261505,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    nameOfShade: palominoNameOfShade,
    shares: {
      'Classic Palomino': 35,
      'Golden Palomino': 25,
      'Light Palomino': 15,
      'Dark Palomino': 12,
      'Chocolate Palomino': 8,
      'Isabella Palomino': 5,
    },
  },
  {
    family: 'Grulla',
    seed: 20261506,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261507,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Bay Dun',
    seed: 20261508,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/n', D_Dun: 'D/nd1', ...common },
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Smoky Black',
    seed: 20261509,
    loci: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'nd2/nd2', ...common },
    shares: { standard: 100 },
  },
];
// Seal brown modifiers the profile can roll: Dun (D/nd1, D/nd2) and Cream, one copy or two, on the seal brown base.
const rollingSealModifierNames = ['Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin', 'Seal Perlino'];
// Every other name the namer gives a seal brown base: the profile has no gene for it.
const absentSealModifierNames = [
  'Seal Brown Roan',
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
// Other base colors the profile cannot produce (no Grey, Roan or pattern).
const neverRollNames = ['Brindle', 'Champagne', 'Silver Bay'];
// Equoria-upc1k: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 28.2466 },
  { names: ['Golden Bay'], percent: 5.1881 },
  { names: ['Mahogany Bay'], percent: 9.2234 },
  { names: ['Blood Bay'], percent: 6.9175 },
  { names: ['Copper Bay'], percent: 5.1881 },
  { names: ['Honey Bay'], percent: 2.8823 },
  { names: ['Wild Bay'], percent: 0.4769 },
  { names: ['Standard Chestnut'], percent: 2.2272 },
  { names: ['Red Chestnut'], percent: 2.4576 },
  { names: ['Light Chestnut'], percent: 0.8448 },
  { names: ['Golden Chestnut'], percent: 0.5376 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.6128 },
  { names: ['Nonfading Black'], percent: 1.53792 },
  { names: ['Fading Black'], percent: 1.53792 },
  ...sealNames.map(name => ({ names: [name], percent: 1.3202 })),
  { names: ['Bay Dun'], percent: 14.53075 },
  { names: ['Red Dun'], percent: 1.92 },
  { names: ['Grulla'], percent: 0.76896 },
  { names: ['Seal Dun'], percent: 1.98029 },
  { names: ['Dunskin'], percent: 0.59031 },
  { names: ['Dunalino'], percent: 0.078 },
  { names: ['Smoky Grulla'], percent: 0.03124 },
  { names: ['Seal Brown Dunskin'], percent: 0.08045 },
  { names: ['Golden Buckskin'], percent: 0.6557 },
  { names: ['Buttermilk Buckskin'], percent: 0.3981 },
  { names: ['Classic Buckskin'], percent: 1.0538 },
  { names: ['Copper Buckskin'], percent: 0.2342 },
  { names: ['Wild Buckskin'], percent: 0.0194 },
  { names: ['Seal Buckskin'], percent: 0.3218 },
  { names: ['Smoky Black'], percent: 0.12496 },
  { names: ['Golden Palomino'], percent: 0.078 },
  { names: ['Light Palomino'], percent: 0.0468 },
  { names: ['Dark Palomino'], percent: 0.03744 },
  { names: ['Classic Palomino'], percent: 0.1092 },
  { names: ['Chocolate Palomino'], percent: 0.02496 },
  { names: ['Isabella Palomino'], percent: 0.0156 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 7.68,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 58.12301,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.92115 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 3.07584 },
  {
    // Dun carriers 20 less the seal brown ones with two Creams, which are named Seal Perlino:
    // 20 x 0.9 (E_) x 0.1146 (At/At, At/a) x 0.001 = 0.0020628.
    label: 'Dun (all names)',
    names: [
      'Bay Dun',
      'Red Dun',
      'Grulla',
      'Seal Dun',
      'Dunskin',
      'Dunalino',
      'Smoky Grulla',
      'Seal Brown Dunskin',
      'Cremello Dun',
      'Perlino Dun',
      'Smoky Cream Dun',
    ],
    percent: 19.9979372,
  },
  {
    label: 'Cream, one copy (all names)',
    names: [
      'Golden Buckskin',
      'Buttermilk Buckskin',
      'Classic Buckskin',
      'Copper Buckskin',
      'Wild Buckskin',
      'Seal Buckskin',
      'Smoky Black',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
      'Dunskin',
      'Dunalino',
      'Smoky Grulla',
      'Seal Brown Dunskin',
    ],
    percent: 3.9,
  },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 10 },
  { label: 'Black (E_ with a/a)', percent: 4.005 },
  { label: 'Bay family (E_ with A_)', percent: 85.995 },
  { label: 'Cream carriers (n/Cr, Cr/Cr)', percent: 4 },
  { label: 'Two Creams (Cr/Cr)', percent: 0.1 },
  { label: 'true Dun (D/nd1, D/nd2)', percent: 20 },
];
const knownNames = new Set(shadeTargets.flatMap(target => target.names));
// Two Creams: some are too rare for a stream, so they may appear there and are proven from the genes.
const doubleCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Seal Perlino',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Kiso horse coat colors (Equoria-upc1k)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const flags = new Set();
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Kiso horse.txt'));
    const rng = seededRng(20261501);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        bump('chestnut');
      } else if (genotype.A_Agouti === 'a/a') {
        bump('black');
      } else {
        bump('bayFamily');
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        bump('cream');
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        bump('twoCreams');
      }
      if (genotype.D_Dun.includes('D/')) {
        bump('dun');
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, loci, nameOfShade } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = nameOfShade ? nameOfShade[shade] : shade;
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal rolls prove the direct stream above is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(family, profile.shadeBias, 0, twinRng);
        colorNames.add(phenotype.colorName);
        const expectedName = nameOfShade ? nameOfShade[shade] : family;
        if (phenotype.shade !== (nameOfShade ? 'standard' : shade) || phenotype.colorName !== expectedName) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Kiso horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Kiso horse');
    expect(offList).toBe(0);
  });

  it('takes Black one 5-point step (Q-DESK-682 B), leaves Chestnut as it was, and keeps every weight map summing to 1', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.0445,
      'A/a': 0.3784,
      'A/A': 0.3027,
      'A/At': 0.1529,
      'At/At': 0.0191,
      'At/a': 0.0955,
      'A+/A': 0.0031,
      'A+/a': 0.0038,
    });
    for (const locus of ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // Old Black 9 (0.90 x 0.10): now 0.90 x 0.0445 = 4.005 percent, a move of 4.995 points, one 5-point step and not more.
    const black = (1 - profile.alleleWeights.E_Extension['e/e']) * profile.alleleWeights.A_Agouti['a/a'];
    expect(0.09 - black).toBeGreaterThan(0.0495);
    expect(0.09 - black).toBeLessThanOrEqual(0.05);
  });
  it('keeps the Q-DESK-672 seal brown splits of the A_ group (0.64, 0.32, 0.04) and of the second group (0.8, 0.2)', () => {
    const weights = profile.alleleWeights.A_Agouti;
    // The A+ pairs (Wild Bay) came out of A/A and A/a, so each split counts them with the plain pair they left.
    const bayTwo = weights['A/A'] + weights['A+/A'];
    const bayOne = weights['A/a'] + weights['A+/a'];
    const p = bayTwo + weights['A/At'] + weights['At/At'];
    const q = bayOne + weights['At/a'];
    expect(bayTwo / p).toBeCloseTo(0.64, 3);
    expect(weights['A/At'] / p).toBeCloseTo(0.32, 3);
    expect(weights['At/At'] / p).toBeCloseTo(0.04, 2);
    expect(bayOne / q).toBeCloseTo(0.8, 3);
    expect(weights['At/a'] / q).toBeCloseTo(0.2, 3);
  });

  it('fails if the old weights return: the old A_Agouti map is not the seed and the rolled Black is not the old 9 percent', () => {
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.1);
    expect(profile.alleleWeights.A_Agouti).not.toEqual({
      'a/a': 0.1,
      'A/a': 0.36,
      'A/A': 0.288,
      'A/At': 0.144,
      'At/At': 0.018,
      'At/a': 0.09,
    });
    expect(Math.abs((genotypeCounts.black / wholeRolls) * 100 - 9)).toBeGreaterThan(4);
    // The first round's Chestnut 5 (e/e 0.05) is not the seed either: Chestnut moves no step this round.
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.05);
    expect(Math.abs((genotypeCounts.chestnut / wholeRolls) * 100 - 5)).toBeGreaterThan(4);
  });
  it('leaves true Dun, the total of Cream, every other locus, the shade maps and the white markings as they were', () => {
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.1,
      'D/nd2': 0.1,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.15,
      'nd2/nd2': 0.55,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.96, 'n/Cr': 0.039, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    for (const locus of ['G_Gray', 'Rn_Roan', 'Z_Silver', 'Ch_Champagne', 'Prl_Pearl']) {
      expect([locus, Object.values(profile.alleleWeights[locus])]).toEqual([locus, [1]]);
    }
    expect(profile.shadeBias).toEqual({
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Black: { standard: 0.5, faded: 0.5 },
      Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
      Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
      'Smoky Black': { standard: 1 },
      Dunalino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Cremello Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Cremello: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Cream Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunskin: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Perlino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
      'Smoky Cream': { standard: 0.5, dark: 0.5 },
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
    });
    expect(profile.markingBias.face).toEqual({ none: 0.58, star: 0.18, strip: 0.12, blaze: 0.04, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0.04 });
  });

  it('moves no visible color more than one 5-point step: every color share of the real engine stays within 5 points of the old one', () => {
    // Old shares (seed on master 7b20a0582), enumerated by script over every genotype and shade slot of the real engine; the new
    // shares are the rolled shares from the whole-breed stream, so a weight moved by more than a step fails here.
    const oldPercent = {
      'Standard Bay': 21.89722,
      'Golden Bay': 16.42291,
      'Mahogany Bay': 16.42291,
      'Standard Chestnut': 7.68,
      'Nonfading Black': 3.456,
      'Fading Black': 3.456,
      'Bay Dun': 13.68576,
      'Red Dun': 1.92,
    };
    const family = names => (names.reduce((sum, name) => sum + shadeCounts.get(name), 0) / wholeRolls) * 100;
    // Bay and Chestnut are compared as whole colors: the owner's rulings of 2026-12-17 and 2026-12-22 spread each over
    // all of its names, so a single name (Golden Bay) can move further; the shade targets above pin each of them.
    const wholeColors = [
      ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
      ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
    ];
    for (const names of wholeColors) {
      const before = names.reduce((sum, name) => sum + (oldPercent[name] ?? 0), 0);
      expect([names, Math.abs(family(names) - before) < 5]).toEqual([names, true]);
    }
    for (const [name, before] of Object.entries(oldPercent).filter(([name]) => !wholeColors.flat().includes(name))) {
      expect([name, Math.abs(family([name]) - before) < 5]).toEqual([name, true]);
    }
    // Bay family (E_ with A_) was 81 and rises by one step; Black was 9 and falls by one step; Chestnut is unchanged at 10.
    const bayFamilyAfter = (genotypeCounts.bayFamily / wholeRolls) * 100;
    const blackAfter = (genotypeCounts.black / wholeRolls) * 100;
    expect(bayFamilyAfter - 81).toBeGreaterThan(4.85);
    expect(bayFamilyAfter - 81).toBeLessThan(5.12);
    expect(9 - blackAfter).toBeGreaterThan(4.85);
    expect(9 - blackAfter).toBeLessThan(5.12);
    expect(
      Math.abs(
        family([
          'Standard Chestnut',
          'Red Chestnut',
          'Light Chestnut',
          'Golden Chestnut',
          'Dark Chestnut',
          'Liver Chestnut',
        ]) - 7.68,
      ),
    ).toBeLessThan(0.3);
    expect(
      family([
        ...[
          'Standard Chestnut',
          'Red Chestnut',
          'Light Chestnut',
          'Golden Chestnut',
          'Dark Chestnut',
          'Liver Chestnut',
        ],
        'Red Dun',
        'Golden Palomino',
        'Light Palomino',
        'Dark Palomino',
        'Classic Palomino',
        'Chocolate Palomino',
        'Isabella Palomino',
        'Dunalino',
      ]),
    ).toBeCloseTo(10, 0);
  });
  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls the genotype families within their tolerance of the hard-coded shares', () => {
    const counts = {
      'Chestnut carriers (e/e)': genotypeCounts.chestnut,
      'Black (E_ with a/a)': genotypeCounts.black,
      'Bay family (E_ with A_)': genotypeCounts.bayFamily,
      'Cream carriers (n/Cr, Cr/Cr)': genotypeCounts.cream,
      'Two Creams (Cr/Cr)': genotypeCounts.twoCreams,
      'true Dun (D/nd1, D/nd2)': genotypeCounts.dun,
    };
    for (const { label, percent } of genotypeTargets) {
      const share = (counts[label] / wholeRolls) * 100;
      expect([label, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, familyCap)]).toEqual([
        label,
        true,
      ]);
    }
  });

  it('rolls only the named coats: no Grey, Roan, Silver, Champagne, Pearl, Mushroom, pattern or white', () => {
    expect([...shadeCounts.keys()].filter(name => !knownNames.has(name) && !doubleCreamNames.includes(name))).toEqual(
      [],
    );
    for (const name of knownNames) {
      expect([name, shadeCounts.has(name)]).toEqual([name, true]);
    }
    expect([...flags]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (Chestnut, Bay, Seal Brown, Black, Dun, Cream; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(rollingSealModifierNames)('rolls %s by its own name (the modifier on the seal brown base)', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  for (const { family, nameOfShade, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { colorNames, tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      const expectedNames = nameOfShade ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = percent === 100 ? 0 : shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) <= limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares)
          .filter(([, percent]) => percent < 100)
          .map(([key, percent]) => [`${family} ${key}`, deviationsInTolerance(percent, forcedRolls, shadeCap)]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each([...neverRollNames, ...absentSealModifierNames])('never rolls %s (no gene for it in this profile)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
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
    const checked = new Set(['Seal Brown', ...rollingSealModifierNames, ...absentSealModifierNames]);
    expect([...named].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !named.has(name)).sort()).toEqual([]);
  });
});
// throwaway: run by name for Equoria-lvdh1
