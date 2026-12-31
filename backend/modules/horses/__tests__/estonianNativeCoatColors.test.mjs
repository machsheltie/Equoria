/**
 * Estonian Native founder colors (Equoria-yc3bp, Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Targets are game estimates, never shown.
 *
 * Old contract (seed on master 6de37cabd): Cr_Cream n/n only, Z_Silver n/n only, Rn_Roan rn/rn 0.90 and Rn/rn 0.10 (10% classic
 * Roan). Evidence (pure breed only, Q-DESK-760): the EHKAS colour guide and studbook name Silver Black Rokkar 713E, Silver Bay
 * Muuksi Ralla E1144 and Rokk E051 (tested Silver plus one Cream); the guide calls classic Roan uncommon.
 * New ruling: single Silver (Z/n) and single Cream (n/Cr) are each known from a few registered horses, so each is a one-copy founder
 * roll of about 1 in 200 (0.005, the other copy 0.995; Q-DESK-681 A), taken from the plain n/n pair of its own locus only, so no
 * base colour, Grey, Dun or Roan weight is touched by them; Roan moves one 5-point step in the direction of the research (Rn/rn
 * 0.10 -> 0.05, rn/rn 0.90 -> 0.95, Q-DESK-682 B), never to a quoted number. Where the freed points go: all 5 go to rn/rn (non-Roan),
 * the only weight that rises by 5; spread over the coats this lifts the largest single coat name (Standard Bay) by 0.50 points
 * (11.18% -> 11.68%), and Silver and Cream together take 1.0 point from the plain coats, so no colour rises by more than 5 points.
 * No double Silver or double Cream founder is seeded; breeding keeps any non-lethal genotype whose alleles belong to the breed, so
 * Cr/Cr and Z/Z foals of two carriers are viable (checked below). Markings, modifiers, shade maps, Grey, Dun and every other
 * weight are unchanged. Existing horses keep their coats. Whole-breed shares moved (old -> new, percent): Bay Roan 3.1046 -> 1.5377,
 * Red Roan 2.376 -> 1.1827, Blue Roan 1.9404 -> 0.9659, Seal Brown Roan 0.5544 -> 0.2758, Standard Bay 11.1767 -> 11.68,
 * Red Chestnut 8.5536 -> 8.9837; new coats: Silver Bay 0.1467, Silver Black 0.0917, Classic Buckskin 0.1467, Smoky Black 0.0917.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), enumerated by script over
 * all 1,440 combinations of the seven loci that vary (E, A, Cr, D, Z, G, Rn) with the real generator weights and the real namer, rolled
 * at 2,000 even steps of the shade draw per combination, never read from the seed under test. Every tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a name or shade; the seed's shade weights are pinned exactly, so a weight
 * moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the parsed seed, plus the Grey, cream, silver and roan names the namer gives;
 * shares of the whole breed; tolerance in points; "worst" is the largest deviation in sampling deviations over the committed seeds
 * and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2; every number measured by script,
 * sd multiple 4.20 everywhere unless the 0.15 cap binds):
 *   family (shadeBias)  founder share  stream (rolls)                               tolerance        worst
 *   Bay                 29.2000%       whole-breed names, 3 (2.0M)                  0.0840-0.0954    2.37
 *   Chestnut            22.4592%       whole-breed names, 4 (2.0M)                  0.0360-0.0849    2.53
 *                                      forced family, 3 shades (2.0M)               0.1361-0.1455    2.89
 *   Black               18.2500%       whole-breed names, 2 (2.0M)                  0.0855           2.63
 *   Grey (no shade map) 12.0000%       whole-breed names, 6 (2.0M)                  0.0238-0.0527    2.16
 *   Bay Dun              3.2444%       whole-breed name + 3 shades (2.0M)           0.0292-0.0336    2.91
 *   Red Dun              2.4955%       whole-breed name + 3 shades (2.0M)           0.0256-0.0295    2.45
 *   Grulla               2.0278%       whole-breed name + 5 shades (2.0M)           0.0189           1.74
 *   Red Roan             1.1827%       whole-breed name + 3 shades (2.0M)           0.0138-0.0217    1.89
 *                                      forced family, 3 shades (2.0M)               0.1145-0.1479    2.24
 *   Blue Roan            0.9659%       whole-breed name + 3 shades (2.0M)           0.0130-0.0184    1.83
 *                                      forced family, 3 shades (2.0M)               0.1188-0.1429    2.60
 *   Seal Brown           4.6929%       forced family, 7 names (2.0M)                0.1039           2.88
 *                                      whole-breed names, 7 (2.0M)                  0.0242           2.26
 *   Seal Dun 0.5214, Seal Brown Roan 0.2758, Bay Roan 1.5377, Bay Dun Roan 0.1708, Grulla Roan 0.1067, Red Dun Roan 0.1313: whole-breed
 *   names (2.0M), tolerance 0.0097-0.0365 (sd multiple 4.20).
 *   Cream names (Classic Buckskin 0.1467, Classic Palomino 0.1129, Dunskin 0.0163, Dunalino 0.0125, Smoky Black 0.0917, Smoky Grulla
 *   0.0102, Seal Buckskin 0.0237, Seal Brown Dunskin 0.0026, Buckskin Roan 0.0077, Palomino Roan 0.0059) and Silver names (Silver Bay
 *   0.1467, Silver Black 0.0917, Silver Seal 0.0248, Silver Bay Dun 0.0172, Silver Grulla 0.0107, Silver Bay Roan 0.0077, Silver Blue
 *   Roan 0.0049, Silver Seal Brown Dun 0.0028): whole-breed names (2.0M), tolerance 0.0015-0.0114, worst of all of them 4.11 (Dunalino).
 *   Genotype shares on the same 2.0M stream: n/Cr 0.5% and Z/n 0.5% (tolerance 0.0209; worst 1.38 and 1.19), Rn/rn 5% (0.0647; worst
 *   4.08), G/g 12% (0.0965; worst 1.62). Halving or doubling n/Cr or Z/n moves its share by 0.25 points (12 times the 0.0209 tolerance);
 *   a Roan weight moved by 0.05 moves it 5 points.
 * Four names (Silver Buckskin 0.0007, Silver Smoky Black 0.0005, Silver Dunskin 0.0001, Silver Dapple Grulla 0.0001) are the Silver
 * plus Cream combinations and Silver on a rare base: each may appear on a founder roll but fewer than about 15 times in 2.0M, so none is
 * required there; each Silver-plus-Cream name has its own forced-loci name check below.
 * Named checks: Seal Brown Roan, Seal Dun, Seal Buckskin, Seal Brown Dunskin, Silver Seal and Silver Seal Brown Dun each have their own share
 * check and a forced-loci name check (Seal Perlino, Cr/Cr, is a foal-only genotype with a forced-loci name check). Seeds: whole-breed
 * 20261701, forced 20261702 to 20261705. The committed seeds were fixed before any run; the six offset seeds are a scratch sweep, not
 * committed. All checks passed on all seven seeds (largest deviation 4.11 sampling deviations, limit 4.2).
 *
 * Documented cost (Q-DESK-682 B; the weights themselves are asserted from the parsed seed in the one-step test): the guide gives no
 * Roan share, so Roan stays 5% after one 5-point step (5 points remain for later steps); no Silver or Cream frequency is published,
 * so 0.5% each is the Q-DESK-681 A estimate, not a measurement. Two-copy Dun (Voore Amee 4330E) and Cremello Dun (Algus E043) exist
 * in the breed but have no published share: left for Dot's research (Q-DESK-752/684), not seeded here.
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
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Estonian Native.txt');
const shadeRolls = 2000000;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
const inheritanceRolls = 60000;
const shadeCap = 0.15;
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
const chestnutNameOfShade = {
  standard: ['Standard Chestnut'],
  golden: ['Golden Chestnut'],
  light: ['Light Chestnut'],
  medium: ['Red Chestnut'],
  dark: ['Dark Chestnut', 'Liver Chestnut'],
};

// The loci every forced stream fixes besides its base color: no Cream, no Silver, no Grey, no Dun (unless the stream is about it).
const plainLoci = { Cr_Cream: 'n/n', Z_Silver: 'n/n', G_Gray: 'g/g', D_Dun: 'nd2/nd2', Rn_Roan: 'rn/rn' };
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261702,
    loci: { ...plainLoci, E_Extension: 'E/e', A_Agouti: 'At/a' },
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
    keyOf: shade => sealNameOfShade[shade],
    matches: (phenotype, shade) => phenotype.colorName === sealNameOfShade[shade] && phenotype.shade === 'standard',
  },
  {
    family: 'Chestnut',
    seed: 20261703,
    loci: { ...plainLoci, E_Extension: 'e/e', A_Agouti: 'A/a' },
    shares: { standard: 29, medium: 32, light: 11, golden: 7, dark: 21 },
    keyOf: shade => shade,
    matches: (phenotype, shade) =>
      chestnutNameOfShade[shade].includes(phenotype.colorName) && phenotype.shade === 'standard',
  },
  {
    family: 'Red Roan',
    seed: 20261704,
    loci: { ...plainLoci, E_Extension: 'e/e', A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
    keyOf: shade => shade,
    matches: (phenotype, shade) => phenotype.colorName === 'Red Roan' && phenotype.shade === shade,
  },
  {
    family: 'Blue Roan',
    seed: 20261705,
    loci: { ...plainLoci, E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 40, standard: 40, dark: 20 },
    keyOf: shade => shade,
    matches: (phenotype, shade) => phenotype.colorName === 'Blue Roan' && phenotype.shade === shade,
  },
];

// Percent of the whole breed, hard-coded (enumerated by script, see the header).
const nameTargets = {
  'Standard Bay': 14.1853,
  'Nonfading Black': 9.125,
  'Fading Black': 9.125,
  'Red Chestnut': 7.1869,
  'Standard Chestnut': 6.5132,
  'Mahogany Bay': 4.6319,
  'Rose Grey': 4,
  'Blood Bay': 3.474,
  'Bay Dun': 3.2444,
  'Dapple Grey': 2.6667,
  'Golden Bay': 2.6055,
  'Copper Bay': 2.6055,
  'Red Dun': 2.4955,
  'Light Chestnut': 2.4705,
  'Dark Chestnut': 2.3582,
  'Liver Chestnut': 2.3582,
  Grulla: 2.0278,
  'Golden Chestnut': 1.5721,
  'Bay Roan': 1.5377,
  'Honey Bay': 1.4475,
  'White Grey': 1.3333,
  'Steel Grey': 1.3333,
  'Light Dapple Grey': 1.3333,
  'Fleabitten Grey': 1.3333,
  'Red Roan': 1.1827,
  'Blue Roan': 0.9659,
  'Seal Dun': 0.5214,
  'Seal Brown Roan': 0.2758,
  'Wild Bay': 0.2503,
  'Bay Dun Roan': 0.1708,
  'Silver Bay': 0.1467,
  'Red Dun Roan': 0.1313,
  'Grulla Roan': 0.1067,
  'Silver Black': 0.0917,
  'Smoky Black': 0.0734,
  'Classic Buckskin': 0.0524,
  'Golden Buckskin': 0.0326,
  'Classic Palomino': 0.0316,
  'Golden Palomino': 0.0226,
  'Silver Seal': 0.0248,
  'Buttermilk Buckskin': 0.0198,
  'Seal Buckskin': 0.0189,
  'Silver Bay Dun': 0.0172,
  'Light Palomino': 0.0135,
  Dunskin: 0.013,
  'Copper Buckskin': 0.0116,
  'Dark Palomino': 0.0108,
  Dunalino: 0.01,
  'Silver Grulla': 0.0107,
  'Smoky Grulla': 0.0082,
  'Chocolate Palomino': 0.0072,
  'Silver Bay Roan': 0.0077,
  'Buckskin Roan': 0.0062,
  'Palomino Roan': 0.0048,
  'Isabella Palomino': 0.0045,
  'Silver Blue Roan': 0.0049,
  'Silver Seal Brown Dun': 0.0028,
  'Seal Brown Dunskin': 0.0021,
};
// The six Seal Brown shade names, one sixth of the family's 4.6928 each.
const sealTargets = {
  'Standard Seal Brown': 0.7821,
  'Light Seal Brown': 0.7821,
  'Black Seal Brown': 0.7821,
  'Chocolate Seal Brown': 0.7821,
  'Dark Seal Brown': 0.7821,
  'Mahogany Seal Brown': 0.7821,
};
const pairTargets = {
  'Bay Dun|standard': 1.2978,
  'Red Dun|light': 0.9982,
  'Bay Dun|light': 0.9733,
  'Bay Dun|dark': 0.9733,
  'Red Dun|standard': 0.7486,
  'Red Dun|dark': 0.7486,
  'Red Roan|light': 0.5375,
  'Red Roan|standard': 0.4299,
  'Grulla|light': 0.4056,
  'Grulla|standard': 0.4056,
  'Grulla|mouse': 0.4056,
  'Grulla|slate': 0.4056,
  'Grulla|dark': 0.4056,
  'Blue Roan|light': 0.3864,
  'Blue Roan|standard': 0.3864,
  'Red Roan|dark': 0.2153,
  'Blue Roan|dark': 0.1932,
};
const genotypeTargets = [
  { key: 'Cr_Cream:n/Cr', label: 'single Cream n/Cr', percent: 0.4 },
  { key: 'Cr_Cream:Cr/Cr', label: 'two Creams Cr/Cr', percent: 0.1 },
  { key: 'Z_Silver:Z/n', label: 'single Silver Z/n', percent: 0.5 },
  { key: 'Rn_Roan:Rn/rn', label: 'classic Roan carriers', percent: 5 },
  { key: 'G_Gray:G/g', label: 'Grey carriers', percent: 12 },
];
// Names that can roll but only about once in a hundred thousand founders or less (Silver plus Cream, or Silver on a rare
// base): each may appear, none is required, and each has its own forced-loci name check below.
const veryRareNames = [
  'Silver Buckskin',
  'Silver Smoky Black',
  'Silver Dunskin',
  'Silver Dapple Grulla',
  'Wild Buckskin',
];
// Two Creams: some are too rare for a stream, so they may appear there and are proven from the genes.
const doubleCreamNames = [
  'Cremello',
  'Cremello Dun',
  'Perlino',
  'Perlino Dun',
  'Perlino Roan',
  'Seal Perlino',
  'Silver Perlino',
  'Silver Smoky Cream',
  'Smoky Cream',
  'Smoky Cream Dun',
  'Wild Perlino',
];
// Founder names no genotype of this profile can roll (no Champagne, Pearl, Mushroom or pattern gene).
const neverRollNames = ['Seal Pearl', 'Mushroom Seal Brown', 'Sable', 'Champagne', 'Brindle', 'Dominant White'];
// Named forced-loci checks: [label, loci, the one name, or every shade name a plain coat rolls (Equoria-j6cg4)].
const forcedNames = [
  ['Seal Buckskin', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }, 'Seal Buckskin'],
  [
    'Seal Brown Dunskin',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    'Seal Brown Dunskin',
  ],
  ['Seal Dun', { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1' }, 'Seal Dun'],
  ['Seal Brown Roan', { E_Extension: 'E/e', A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' }, 'Seal Brown Roan'],
  ['Silver Seal', { E_Extension: 'E/e', A_Agouti: 'At/a', Z_Silver: 'Z/n' }, 'Silver Seal'],
  [
    'Silver Seal Brown Dun',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Z_Silver: 'Z/n', D_Dun: 'D/nd1' },
    'Silver Seal Brown Dun',
  ],
  ['Seal Perlino (two Creams)', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' }, 'Seal Perlino'],
  [
    'Buckskin (every shade)',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'],
  ],
  ['Dunskin', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Dunskin'],
  [
    'Palomino (every shade)',
    { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    [
      'Classic Palomino',
      'Golden Palomino',
      'Light Palomino',
      'Dark Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
  ],
  ['Dunalino', { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Dunalino'],
  ['Smoky Black', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }, 'Smoky Black'],
  ['Smoky Grulla', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Smoky Grulla'],
  ['Silver Bay', { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n' }, 'Silver Bay'],
  ['Silver Black', { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n' }, 'Silver Black'],
  ['Silver Bay Dun', { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', D_Dun: 'D/nd1' }, 'Silver Bay Dun'],
  ['Silver Grulla', { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', D_Dun: 'D/nd1' }, 'Silver Grulla'],
  [
    'Silver Buckskin (Rokk E051: Silver plus one Cream)',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', Cr_Cream: 'n/Cr' },
    'Silver Buckskin',
  ],
  [
    'Silver Smoky Black',
    { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', Cr_Cream: 'n/Cr' },
    'Silver Smoky Black',
  ],
  [
    'Silver Dunskin',
    { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    'Silver Dunskin',
  ],
  ['Silver Bay Roan', { E_Extension: 'E/e', A_Agouti: 'A/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }, 'Silver Bay Roan'],
  ['Silver Blue Roan', { E_Extension: 'E/e', A_Agouti: 'a/a', Z_Silver: 'Z/n', Rn_Roan: 'Rn/rn' }, 'Silver Blue Roan'],
  ['Perlino (two Creams)', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' }, 'Perlino'],
  ['Cremello (two Creams)', { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' }, 'Cremello'],
];

describe('Estonian Native coat colors (Equoria-yc3bp)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let twoSilverFounders = 0;
  const genotypeCounts = {};
  const nameCounts = new Map();
  const pairCounts = new Map();
  const forcedCounts = new Map();
  const forcedNameResults = [];

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Estonian Native.txt'));
    const rng = seededRng(20261701);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const key of ['Cr_Cream', 'Z_Silver', 'Rn_Roan', 'G_Gray']) {
        const tag = `${key}:${genotype[key]}`;
        genotypeCounts[tag] = (genotypeCounts[tag] ?? 0) + 1;
      }
      if (genotype.Z_Silver === 'Z/Z') {
        twoSilverFounders++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const pairKey = `${phenotype.colorName}|${phenotype.shade}`;
      pairCounts.set(pairKey, (pairCounts.get(pairKey) ?? 0) + 1);
    }
    for (const { family, seed, loci, keyOf, matches } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const key = keyOf(selectShade(family, profile.shadeBias, 0, rollRng));
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the
      // direct roll. Equal rolls prove the direct stream above is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        if (!matches(phenotype, selectShade(family, profile.shadeBias, 0, twinRng))) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { tallies, mismatches });
    }
    const nameRng = seededRng(20261706);
    for (const [label, loci, expected] of forcedNames) {
      const names = new Set();
      // 400 rolls: the rarest shade is 5 in a hundred, so a shade list that is not complete fails.
      for (let i = 0; i < 400; i++) {
        const genotype = { ...generateGenotype(profile, nameRng), ...plainLoci, ...loci };
        names.add(calculateBreedPhenotype(genotype, profile, nameRng).colorName);
      }
      forcedNameResults.push([label, [...names].sort(), expected]);
    }
  }, 600000);

  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));
  const allNameTargets = () => ({ ...nameTargets, ...sealTargets });

  it('reads its own seed file: the parsed breed name is exactly Estonian Native, and only listed genotypes roll', () => {
    expect(breedName).toBe('Estonian Native');
    expect(offList).toBe(0);
    expect(twoSilverFounders).toBe(0);
  });

  it('stores the one-copy Silver roll, Cream with one copy or two and the Roan step, and leaves the other weights as they were', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3168,
      'A/A': 0.1584,
      'A+/A': 0.0016,
      'A+/a': 0.0032,
      'A/At': 0.08,
      'At/At': 0.01,
      'At/a': 0.08,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.05,
      'D/nd2': 0.05,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.67,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    for (const locus of ['Cr_Cream', 'Z_Silver', 'D_Dun', 'Rn_Roan', 'G_Gray', 'E_Extension', 'A_Agouti']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old contract returns: Roan 10%, no Cream and no Silver', () => {
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.1);
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBeGreaterThan(0);
    expect(profile.alleleWeights.Z_Silver['Z/n']).toBeGreaterThan(0);
    expect(Math.abs(((genotypeCounts['Rn_Roan:Rn/rn'] ?? 0) / shadeRolls) * 100 - 10)).toBeGreaterThan(4);
  });

  it('keeps the shade weight maps exactly as the parsed seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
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
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunalino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Palomino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Cremello Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Cremello: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Black': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Blue Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Dapple Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Smoky Black': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Cream Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Smoky Cream': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Bay': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunskin: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Buckskin Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      Perlino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Seal Brown Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Silver Seal': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
      'Smoky Cream': { standard: 0.5, dark: 0.5 },
      Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
      Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
    });
  });

  it.each(genotypeTargets.map(target => [target.label, target]))(
    'rolls %s within its tolerance of the hard-coded founder share',
    (label, { key, percent }) => {
      near(((genotypeCounts[key] ?? 0) / shadeRolls) * 100, percent, shadeRolls, shadeCap);
    },
  );

  it('moved Roan exactly one 5-point step from the old seed weights, and Silver and Cream each take 0.5 points from their own n/n', () => {
    const weights = profile.alleleWeights;
    const points = value => Math.round(value * 10000) / 100;
    // old seed (master 6de37cabd): Rn/rn 0.10, rn/rn 0.90, Cr_Cream n/n 1.0, Z_Silver n/n 1.0
    expect(10 - points(weights.Rn_Roan['Rn/rn'])).toBe(5);
    expect(points(weights.Rn_Roan['rn/rn']) - 90).toBe(5);
    expect(100 - points(weights.Cr_Cream['n/n'])).toBe(0.5);
    expect(100 - points(weights.Z_Silver['n/n'])).toBe(0.5);
  });

  it('rolls only the named coats and every required one of them occurs', () => {
    const known = new Set([...Object.keys(allNameTargets()), ...veryRareNames, ...doubleCreamNames]);
    expect([...nameCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    for (const name of Object.keys(allNameTargets())) {
      expect([name, (nameCounts.get(name) ?? 0) > 0]).toEqual([name, true]);
    }
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('rolls every coat name within 4.2 sampling deviations of its hard-coded share (cap 0.15 points of the breed)', () => {
    for (const [name, percent] of Object.entries(allNameTargets())) {
      const share = ((nameCounts.get(name) ?? 0) / shadeRolls) * 100;
      expect([name, Math.abs(share - percent) < shareTolerance(percent, shadeRolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('rolls the Bay Dun, Red Dun, Grulla, Red Roan and Blue Roan shades within 4.2 sampling deviations of their hard-coded shares', () => {
    for (const [pair, percent] of Object.entries(pairTargets)) {
      const share = ((pairCounts.get(pair) ?? 0) / shadeRolls) * 100;
      expect([pair, Math.abs(share - percent) < shareTolerance(percent, shadeRolls, shadeCap)]).toEqual([pair, true]);
    }
  });

  it.each([
    'Seal Brown Roan',
    'Seal Dun',
    'Seal Buckskin',
    'Seal Brown Dunskin',
    'Seal Perlino',
    'Silver Seal',
    'Silver Seal Brown Dun',
  ])('rolls %s by its own name (a modifier on the seal brown base)', name => {
    expect([name, (nameCounts.get(name) ?? 0) > 0]).toEqual([name, true]);
  });

  it.each(forcedNames.map(([label, , expected], index) => [label, index, expected]))(
    'names the forced %s genotype exactly',
    (label, index, expected) => {
      expect(forcedNameResults[index]).toEqual([label, [expected].flat().sort(), expected]);
    },
  );

  for (const { family, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 point cap', () => {
    const multiples = [
      ...Object.entries(allNameTargets()).map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...Object.entries(pairTargets).map(([pair, percent]) => [
        pair,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, shadeCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s as a founder (no gene for it in this profile)', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, false]);
  });

  it('keeps two-copy Cream and Silver viable for foals of two carrier parents', () => {
    const rng = seededRng(20261707);
    const parentRng = seededRng(20261708);
    const parent = { ...generateGenotype(profile, parentRng), Cr_Cream: 'n/Cr', Z_Silver: 'Z/n' };
    const seen = { Cr_Cream: 0, Z_Silver: 0 };
    for (let i = 0; i < inheritanceRolls; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      if (foal.Cr_Cream === 'Cr/Cr') {
        seen.Cr_Cream++;
      }
      if (foal.Z_Silver === 'Z/Z') {
        seen.Z_Silver++;
      }
    }
    // Only a fatal combination re-rolls (q422); the Cream double lives (owner q399), so a quarter of such foals take two copies.
    for (const [locus, count] of Object.entries(seen)) {
      expect([locus, count > inheritanceRolls * 0.2 && count < inheritanceRolls * 0.3]).toEqual([locus, true]);
    }
  });

  it('leaves white markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.5, star: 0.22, strip: 0.14, blaze: 0.06, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.1, pangare: 0.15, rabicano: 0.06 });
  });
});
