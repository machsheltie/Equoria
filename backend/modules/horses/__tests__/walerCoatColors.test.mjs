/**
 * Waler founder colors (Equoria-8fwqq; Q-DESK-681, Q-DESK-682 B, Q-DESK-760). Targets are game estimates, never shown to
 * players.
 *
 * Evidence: the volunteer-run Waler Database roster of registered foundation station horses and offspring
 * (walerdatabase.online/horse-search, 422 entries with a color; not a society studbook): Grey 17.5%, Chestnut 12.3%,
 * Buckskin plus Palomino 1.4%, no cremello or perlino, about 11.6% pinto. WHOBA standard (walerhorses.org) names Tobiano.
 *
 * Old contract (seed before this bead): G_Gray G/g 0.10; E_Extension e/e 0.30, E/e 0.42, E/E 0.28; Cr_Cream n/n 0.92,
 * n/Cr 0.07, Cr/Cr 0.01; TO_Tobiano locked at to/to. New contract: G/g 0.15; e/e 0.25, E/e 0.47, E/E 0.28; n/n 0.98,
 * n/Cr 0.02, Cr/Cr 0 (still listed, so foals keep it); TO/to 0.05, to/to 0.95, no TO/TO founders. Agouti, Dun, Silver,
 * Roan, shades, markings and modifiers do not move. Existing horses keep their genes.
 *
 * Visible families before -> after, percent of founders (exact enumeration through the real namer), every move within 5
 * points: Grey 10 -> 15 (+5.000), Chestnut 22.654 -> 18.992 (-3.662; solid, not pinto, chestnut 18.043, -4.611), Bay
 * 33.568 -> 36.183 (+2.615), Seal Brown 5.284 -> 5.695, Black 12.951 -> 13.959, Buckskin 2.554 -> 0.738, Palomino 1.724 ->
 * 0.388, Smoky Black 0.985 -> 0.285, Seal Buckskin 0.410 -> 0.119, Perlino 0.365 -> 0, Cremello 0.259 -> 0. Pinto
 * (Tobiano) 0 -> 5.
 *
 * Expected shares are hard-coded (percent), never read from the seed under test. Tolerances are 4.2 sampling deviations
 * capped at 0.15 points for a name, shade or modifier and 0.3 for a family or a main genotype pair. Every name is also
 * pinned exactly by enumeration (no sampling), which covers the names too rare to sample (under 0.0033% of founders).
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the
 * committed ones plus offsets 11, 22, 33, 44, 55 and 66, against a limit of 4.2):
 *   family / check              founder share %   stream              rolls   tolerance (points)  sd mult  worst
 *   Chestnut family             18.9924           whole               1.5M    0.1345              4.20     0.70
 *     Chestnut names            1.3024-7.597      whole               1.5M    0.0389-0.0909       4.20     1.63
 *   Bay family                  36.1828           whole               1.5M    0.1648              4.20     1.40
 *     Bay names                 10.8548-14.4731   whole               1.5M    0.1067-0.1207       4.20     2.64
 *   Seal Brown family           5.6954            whole               1.5M    0.0795              4.20     1.49
 *     Seal Brown names          0.8136            whole               1.5M    0.0308              4.20     1.61
 *   Black family                13.9594           whole               1.5M    0.1188              4.20     2.51
 *     Black names               6.9797            whole               1.5M    0.0874              4.20     2.19
 *   Grey family                 15                whole               1.5M    0.1224              4.20     0.98
 *     Grey names                0.9625-4.3345     whole               1.5M    0.0335-0.0698       4.20     2.79
 *   Palomino family             0.3876            whole               1.5M    0.0213              4.20     0.96
 *     Palomino names            0.1163-0.155      whole               1.5M    0.0117-0.0135       4.20     1.40
 *   Buckskin family             0.7384            whole               1.5M    0.0294              4.20     1.01
 *     Buckskin names            0.2215-0.2954     whole               1.5M    0.0161-0.0186       4.20     2.05
 *   Bay Dun Roan                0.0793            whole               1.5M    0.0097              4.20     2.52
 *   Bay Dun                     1.5076            whole               1.5M    0.0418              4.20     1.87
 *   Bay Roan                    1.9068            whole               1.5M    0.0469              4.20     1.42
 *   Blue Roan                   0.7503            whole               1.5M    0.0296              4.20     1.91
 *   Buckskin Roan               0.0389            whole               1.5M    0.0068              4.20     0.91
 *   Dunalino                    0.0162            whole               1.5M    0.0044              4.20     1.94
 *   Dunskin                     0.0308            whole               1.5M    0.0060              4.20     3.10
 *   Grulla Roan                 0.0306            whole               1.5M    0.0060              4.20     1.48
 *   Grulla                      0.5816            whole               1.5M    0.0261              4.20     1.07
 *   Palomino Roan               0.0204            whole               1.5M    0.0049              4.20     2.69
 *   Red Dun Roan                0.0416            whole               1.5M    0.0070              4.20     2.29
 *   Red Dun                     0.7913            whole               1.5M    0.0304              4.20     1.63
 *   Red Roan                    1.0005            whole               1.5M    0.0341              4.20     1.88
 *   Seal Brown Dunskin          0.0049            whole               1.5M    0.0024              4.20     1.99
 *   Seal Brown Roan             0.3188            whole               1.5M    0.0193              4.20     0.97
 *   Seal Buckskin               0.1186            whole               1.5M    0.0118              4.20     1.09
 *   Seal Dun                    0.2373            whole               1.5M    0.0167              4.20     1.05
 *   Silver Bay Dun              0.0324            whole               1.5M    0.0062              4.20     1.14
 *   Silver Bay Roan             0.0389            whole               1.5M    0.0068              4.20     2.15
 *   Silver Bay                  0.7384            whole               1.5M    0.0294              4.20     2.63
 *   Silver Black                0.2849            whole               1.5M    0.0183              4.20     1.63
 *   Silver Blue Roan            0.0153            whole               1.5M    0.0042              4.20     1.75
 *   Silver Buckskin             0.0151            whole               1.5M    0.0042              4.20     1.20
 *   Silver Grulla               0.0125            whole               1.5M    0.0038              4.20     2.16
 *   Silver Seal Brown Dun       0.0051            whole               1.5M    0.0024              4.20     1.77
 *   Silver Seal                 0.1224            whole               1.5M    0.0120              4.20     1.28
 *   Silver Smoky Black          0.0058            whole               1.5M    0.0026              4.20     2.33
 *   Smoky Black                 0.2849            whole               1.5M    0.0183              4.20     2.84
 *   Smoky Grulla                0.0119            whole               1.5M    0.0037              4.20     1.27
 *   every genotype pair         9-98              whole (cap 0.3)     1.5M    0.0480-0.1712       4.20     2.84
 *     pairs at 5% or less       1.2-5             whole               1.5M    0.0373-0.0747       4.20     2.84
 *   Tobiano horses              5                 whole               1.5M    0.0747              4.20     1.27
 *   seal shades (of At/At)      12.5126           forced At/At        0.9M    0.1465              4.20     3.50
 *     Seal Brown Roan           4.902             forced At/At        0.9M    0.0956              4.20     1.24
 *     Seal Dun                  3.6495            forced At/At        0.9M    0.0830              4.20     1.14
 *     Silver Seal               1.8816            forced At/At        0.9M    0.0602              4.20     1.45
 *     Seal Buckskin             1.824             forced At/At        0.9M    0.0592              4.20     1.47
 *     Silver Seal Brown Dun     0.0784            forced At/At        0.9M    0.0124              4.20     0.77
 *     Seal Brown Dunskin        0.076             forced At/At        0.9M    0.0122              4.20     1.64
 *   Palomino shades (of family)     0.3876            forced              2M      0.1361-0.1455       4.20     1.27
 *   Buckskin shades (of family)     0.7384            forced              2M      0.1361-0.1455       4.20     1.87
 *   Smoky Black (one shade)     0.284886          forced              2M      exact
 *   Red Dun shades (of family)      0.7913            forced              2M      0.1361-0.1455       4.20     2.95
 *   Bay Dun shades (of family)      1.5076            forced              2M      0.1361-0.1455       4.20     2.83
 *   Grulla shades (of family)       0.5816            forced              2M      0.1188              4.20     1.99
 *   Red Roan shades (of family)     1.0005            forced              2M      0.1145-0.1479       4.20     1.47
 *   Blue Roan shades (of family)    0.7503            forced              2M      0.1188-0.1455       4.20     1.85
 *   Silver Bay shades (of family)   0.7384            forced              2M      0.1361-0.1455       4.20     2.59
 *   Silver Black shades (of family) 0.2849            forced              2M      0.1361-0.1455       4.20     3.48
 * Largest deviation over all seven seeds and every sampled check: 3.50 sampling deviations.
 * Seeds: whole-breed 20261222, seal forced 20261223, shade streams 20261231 onwards; fixed before any run, none chosen to
 * pass. Cremello, Perlino and Smoky Cream keep shade maps for foals only: no founder rolls them.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namedBreedPhenotype, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Waler.txt');
const wholeSeed = 20261222;
const sealSeed = 20261223;
const shadeSeed = 20261231;
const wholeRolls = 1500000;
const sealRolls = 1000000;
const shadeRolls = 2000000;
const lockstepRolls = 10000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
const rarestSampled = 0.0033;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Percent of the whole breed, hard-coded (Equoria-8fwqq). Every name a founder can have.
const nameTargets = {
  'Bay Dun': 1.507617,
  'Bay Dun Roan': 0.079348,
  'Bay Roan': 1.906681,
  'Black Seal Brown': 0.94924,
  'Blood Bay': 4.305083,
  'Blue Roan': 0.749544,
  'Buckskin Roan': 0.036921,
  'Buttermilk Buckskin': 0.118243,
  'Chocolate Palomino': 0.029458,
  'Chocolate Seal Brown': 0.94924,
  'Classic Buckskin': 0.312997,
  'Classic Palomino': 0.128877,
  'Copper Bay': 3.228812,
  'Copper Buckskin': 0.069555,
  Cremello: 0.0204,
  'Cremello Dun': 0.00085,
  'Dapple Grey': 3.333333,
  'Dark Chestnut': 1.994202,
  'Dark Palomino': 0.044186,
  'Dark Seal Brown': 0.94924,
  Dunalino: 0.015343,
  Dunskin: 0.029229,
  'Fading Black': 6.979707,
  'Fleabitten Grey': 1.666667,
  'Golden Bay': 3.228812,
  'Golden Buckskin': 0.194754,
  'Golden Chestnut': 1.329468,
  'Golden Palomino': 0.092055,
  Grulla: 0.581642,
  'Grulla Roan': 0.030613,
  'Honey Bay': 1.793785,
  'Isabella Palomino': 0.018411,
  'Light Chestnut': 2.089164,
  'Light Dapple Grey': 1.666667,
  'Light Palomino': 0.055233,
  'Light Seal Brown': 0.94924,
  'Liver Chestnut': 1.994202,
  'Mahogany Bay': 5.740111,
  'Mahogany Seal Brown': 0.94924,
  'Nonfading Black': 6.979707,
  'Palomino Roan': 0.01938,
  Perlino: 0.036608,
  'Perlino Dun': 0.001619,
  'Perlino Roan': 0.001943,
  'Red Chestnut': 6.077568,
  'Red Dun': 0.79135,
  'Red Dun Roan': 0.04165,
  'Red Roan': 1.000407,
  'Rose Grey': 5,
  'Seal Brown Dunskin': 0.004695,
  'Seal Brown Roan': 0.318427,
  'Seal Buckskin': 0.112675,
  'Seal Dun': 0.23731,
  'Seal Perlino': 0.006503,
  'Silver Bay': 0.738425,
  'Silver Bay Dun': 0.032387,
  'Silver Bay Roan': 0.038864,
  'Silver Black': 0.284886,
  'Silver Blue Roan': 0.015285,
  'Silver Buckskin': 0.014316,
  'Silver Dapple Grulla': 0.000242,
  'Silver Dunskin': 0.000597,
  'Silver Grulla': 0.012495,
  'Silver Perlino': 0.000826,
  'Silver Seal': 0.122351,
  'Silver Seal Brown Dun': 0.005098,
  'Silver Smoky Black': 0.005523,
  'Silver Smoky Cream': 0.000319,
  'Smoky Black': 0.270642,
  'Smoky Cream': 0.014994,
  'Smoky Cream Dun': 0.000625,
  'Smoky Grulla': 0.011277,
  'Standard Bay': 17.57909,
  'Standard Chestnut': 5.507796,
  'Standard Seal Brown': 0.94924,
  'Steel Grey': 1.666667,
  'White Grey': 1.666667,
  'Wild Bay': 0.307107,
  'Wild Buckskin': 0.005954,
  'Wild Perlino': 0.000313,
};
const familyTargets = [
  {
    label: 'Chestnut',
    names: [
      'Light Chestnut',
      'Red Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Standard Chestnut',
      'Golden Chestnut',
    ],
    percent: 18.9924,
  },
  {
    label: 'Bay',
    names: ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 36.1828,
  },
  { label: 'Seal Brown', names: sealNames, percent: 5.69544 },
  { label: 'Black', names: ['Nonfading Black', 'Fading Black'], percent: 13.95941 },
  { label: 'Grey', names: greyNames, percent: 15 },
  {
    label: 'Palomino',
    names: [
      'Light Palomino',
      'Golden Palomino',
      'Dark Palomino',
      'Classic Palomino',
      'Chocolate Palomino',
      'Isabella Palomino',
    ],
    percent: 0.36822,
  },
  {
    label: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Golden Buckskin', 'Classic Buckskin', 'Copper Buckskin', 'Wild Buckskin'],
    percent: 0.7015,
  },
];
// Percent of founders for each genotype pair of every locus that varies.
const genotypeTargets = {
  E_Extension: { 'e/e': 25, 'E/e': 47, 'E/E': 28 },
  // Equoria-j6cg4: 1% of A/A and of A/a carries Wild Bay (A+).
  A_Agouti: { 'a/a': 25, 'A/a': 35.64, 'A/A': 19.01, 'A/At': 9.6, 'At/At': 1.2, 'At/a': 9, 'A+/A': 0.19, 'A+/a': 0.36 },
  Cr_Cream: { 'n/n': 98, 'n/Cr': 1.9, 'Cr/Cr': 0.1 },
  D_Dun: { 'D/nd1': 4, 'nd1/nd1': 10, 'nd1/nd2': 15, 'nd2/nd2': 71 },
  Z_Silver: { 'n/n': 98, 'Z/n': 2 },
  G_Gray: { 'g/g': 85, 'G/g': 15 },
  Rn_Roan: { 'rn/rn': 95, 'Rn/rn': 5 },
  TO_Tobiano: { 'to/to': 95, 'TO/to': 5 },
};
// Names on the seal brown base, as percent of At/At, not-grey horses (every modifier the profile can give it).
const sealTargets = {
  ...Object.fromEntries(sealNames.map(name => [name, 14.59808])),
  'Seal Brown Roan': 4.897,
  'Seal Dun': 3.64952,
  'Silver Seal': 1.8816,
  'Seal Buckskin': 1.7328,
  'Seal Perlino': 0.1,
  'Silver Seal Brown Dun': 0.0784,
  'Seal Brown Dunskin': 0.0722,
};
// Every shade family under 5% of founders: its own forced-loci stream, shares in percent of the family.
const plain = { Cr_Cream: 'n/n', D_Dun: 'nd2/nd2', Z_Silver: 'n/n', G_Gray: 'g/g', Rn_Roan: 'rn/rn' };
const bay = { E_Extension: 'E/e', A_Agouti: 'A/a' };
const black = { E_Extension: 'E/e', A_Agouti: 'a/a' };
const chestnut = { E_Extension: 'e/e' };
const threeShades = { light: 30, standard: 40, dark: 30 };
// The seed says 0.45 / 0.35 / 0.20; the engine's ten shade slots round that to 5 : 4 : 2 (game-wide, coatShade.mjs).
const redRoanShades = { light: 500 / 11, standard: 400 / 11, dark: 200 / 11 };
const shadeStreams = [
  {
    family: 'Palomino',
    loci: { ...plain, ...chestnut, Cr_Cream: 'n/Cr' },
    names: {
      standard: 'Classic Palomino',
      golden: 'Golden Palomino',
      light: 'Light Palomino',
      dark: 'Dark Palomino',
      chocolate: 'Chocolate Palomino',
      isabella: 'Isabella Palomino',
    },
    shares: { standard: 35, golden: 25, light: 15, dark: 12, chocolate: 8, isabella: 5 },
  },
  {
    family: 'Buckskin',
    loci: { ...plain, ...bay, Cr_Cream: 'n/Cr' },
    names: {
      standard: 'Classic Buckskin',
      golden: 'Golden Buckskin',
      cream: 'Buttermilk Buckskin',
      copper: 'Copper Buckskin',
    },
    shares: { standard: 45, golden: 28, cream: 17, copper: 10 },
  },
  { family: 'Smoky Black', loci: { ...plain, ...black, Cr_Cream: 'n/Cr' }, shares: { standard: 100 } },
  { family: 'Red Dun', loci: { ...plain, ...chestnut, D_Dun: 'D/nd1' }, shares: { light: 40, standard: 30, dark: 30 } },
  { family: 'Bay Dun', loci: { ...plain, ...bay, D_Dun: 'D/nd1' }, shares: threeShades },
  {
    family: 'Grulla',
    loci: { ...plain, ...black, D_Dun: 'D/nd1' },
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  { family: 'Red Roan', loci: { ...plain, ...chestnut, Rn_Roan: 'Rn/rn' }, shares: redRoanShades },
  {
    family: 'Blue Roan',
    loci: { ...plain, ...black, Rn_Roan: 'Rn/rn' },
    shares: { light: 40, standard: 40, dark: 20 },
  },
  { family: 'Silver Bay', loci: { ...plain, ...bay, Z_Silver: 'Z/n' }, shares: threeShades },
  { family: 'Silver Black', loci: { ...plain, ...black, Z_Silver: 'Z/n' }, shares: threeShades },
].map((stream, index) => ({ ...stream, seed: shadeSeed + index }));

describe('Waler coat colors (Equoria-8fwqq)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const colorCounts = new Map();
  const genotypeCounts = new Map();
  const sealCounts = new Map();
  const shadeResults = new Map();
  const tobianoCoats = new Set();
  const wrongCreamNames = new Set();
  let tobianoHorses = 0;
  let tobianoMismatch = 0;
  let otherWhite = 0;

  const bump = (map, key, by = 1) => map.set(key, (map.get(key) ?? 0) + by);

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Waler.txt'));
    const rng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of Object.keys(genotypeTargets)) {
        bump(genotypeCounts, `${locus} ${genotype[locus]}`);
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      bump(colorCounts, phenotype.colorName);
      if (phenotype.hasTobiano) {
        tobianoHorses++;
        tobianoCoats.add(phenotype.colorName);
      }
      if (phenotype.hasTobiano !== (genotype.TO_Tobiano === 'TO/to')) {
        tobianoMismatch++;
      }
      if (phenotype.hasFrameOvero || phenotype.hasSabino || phenotype.hasSplash || phenotype.isWhite) {
        otherWhite++;
      }
    }
    const sealRng = seededRng(sealSeed);
    for (let i = 0; i < sealRolls; i++) {
      const genotype = {
        ...generateGenotype(profile, sealRng),
        E_Extension: 'E/E',
        A_Agouti: 'At/At',
        G_Gray: 'g/g',
      };
      const { colorName } = calculateBreedPhenotype(genotype, profile, sealRng);
      noteWrongCreamName(wrongCreamNames, genotype, colorName);
      bump(sealCounts, colorName);
    }
    // Shade streams: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    for (const { family, seed, loci, names } of shadeStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < shadeRolls; i++) {
        bump(tallies, selectShade(family, profile.shadeBias, 0, rollRng));
      }
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotype = { ...generateGenotype(profile, seededRng(seed)), ...loci };
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(family, profile.shadeBias, 0, twinRng);
        const matches = names
          ? phenotype.colorName === names[shade]
          : phenotype.colorName === family && phenotype.shade === shade;
        if (!matches) {
          mismatches++;
        }
      }
      shadeResults.set(family, { tallies, mismatches });
    }
  }, 600000);

  const percentOf = (map, keys, total) => (keys.reduce((sum, key) => sum + (map.get(key) ?? 0), 0) / total) * 100;
  const near = (label, share, percent, count, cap) =>
    expect([label, share, Math.abs(share - percent) < shareTolerance(percent, count, cap)]).toEqual([
      label,
      share,
      true,
    ]);

  it('reads its own seed file: the parsed breed name is exactly Waler, and only listed genotypes roll', () => {
    expect(breedName).toBe('Waler');
    expect(offList).toBe(0);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...wrongCreamNames]).toEqual([]);
  });

  it('has the corrected founder weights, two Creams on 1 in 1,000', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.47, 'E/E': 0.28 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.98, 'n/Cr': 0.019, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.95, 'TO/to': 0.05 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to', 'TO/to']);
  });

  it('leaves Agouti, Dun, Silver, Roan, shades, markings and modifiers as before', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.3564,
      'A/A': 0.1901,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
      'A+/A': 0.0019,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.98, 'Z/n': 0.02 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.5, faded: 0.5 });
    expect(Object.values(profile.shadeBias['Seal Brown'])).toEqual(Array(6).fill(0.167));
    for (const family of ['Cremello', 'Perlino']) {
      expect(profile.shadeBias[family]).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    }
    expect(profile.shadeBias['Smoky Cream']).toEqual({ standard: 0.5, dark: 0.5 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.08, rabicano: 0.05 });
  });

  it('gives every name its exact share, by enumerating every founder genotype through the real namer', () => {
    const loci = Object.keys(genotypeTargets);
    const names = new Map();
    const slots = 1800; // hundredths, the two halves of a 21% dark shade, sixths, quarters and ninths all divide it
    const walk = (index, genotype, weight) => {
      if (index === loci.length) {
        for (let k = 0; k < slots; k++) {
          const { colorName } = namedBreedPhenotype(genotype, profile, () => (k + 0.5) / slots);
          bump(names, colorName, (weight / slots) * 100);
        }
        return;
      }
      for (const [pair, share] of Object.entries(profile.alleleWeights[loci[index]])) {
        if (share > 0) {
          walk(index + 1, { ...genotype, [loci[index]]: pair }, weight * share);
        }
      }
    };
    walk(0, generateGenotype(profile, seededRng(1)), 1);
    expect([...names.keys()].sort()).toEqual(Object.keys(nameTargets).sort());
    for (const [name, percent] of Object.entries(nameTargets)) {
      expect([name, Math.abs(names.get(name) - percent) < 0.00001]).toEqual([name, true]);
    }
  }, 240000);

  it('rolls no name outside the list, and every name common enough to sample', () => {
    expect([...colorCounts.keys()].filter(name => !(name in nameTargets))).toEqual([]);
    const sampled = Object.keys(nameTargets).filter(name => nameTargets[name] >= rarestSampled);
    expect(sampled.filter(name => !colorCounts.has(name))).toEqual([]);
  });

  it.each(Object.entries(nameTargets).filter(([, percent]) => percent >= rarestSampled))(
    'rolls %s at its share (within 0.15 points)',
    (name, percent) => {
      near(name, percentOf(colorCounts, [name], wholeRolls), percent, wholeRolls, shadeCap);
    },
  );

  it.each(familyTargets)('rolls the $label family at its share (within 0.3 points)', ({ label, names, percent }) => {
    near(label, percentOf(colorCounts, names, wholeRolls), percent, wholeRolls, familyCap);
  });

  it('rolls every genotype pair at its share on the generator', () => {
    for (const [locus, pairs] of Object.entries(genotypeTargets)) {
      for (const [pair, percent] of Object.entries(pairs)) {
        const cap = percent <= 5 ? shadeCap : familyCap;
        near(`${locus} ${pair}`, percentOf(genotypeCounts, [`${locus} ${pair}`], wholeRolls), percent, wholeRolls, cap);
      }
    }
    expect(genotypeCounts.get('TO_Tobiano TO/TO') ?? 0).toBe(0);
  });

  it('rolls Tobiano on 1 in 20 horses, shown exactly on the carriers, on many coats, and no other white pattern', () => {
    near('tobiano horses', (tobianoHorses / wholeRolls) * 100, 5, wholeRolls, shadeCap);
    expect(tobianoMismatch).toBe(0);
    expect(tobianoCoats.has('Standard Bay')).toBe(true);
    expect(tobianoCoats.has('Red Chestnut')).toBe(true);
    expect(otherWhite).toBe(0);
  });

  it.each(Object.entries(sealTargets))('gives the seal brown base %s at its share of that base', (name, percent) => {
    expect([...sealCounts.keys()].sort()).toEqual(Object.keys(sealTargets).sort());
    near(name, percentOf(sealCounts, [name], sealRolls), percent, sealRolls, shadeCap);
  });

  it.each(shadeStreams)(
    'rolls the $family shades within 0.15 points of the family on its own forced-loci stream',
    ({ family, shares }) => {
      const { tallies, mismatches } = shadeResults.get(family);
      expect(mismatches).toBe(0);
      expect([...tallies.keys()].sort()).toEqual(Object.keys(shares).sort());
      for (const [shade, percent] of Object.entries(shares)) {
        const share = percentOf(tallies, [shade], shadeRolls);
        if (percent === 100) {
          expect(share).toBe(100);
        } else {
          near(`${family} ${shade}`, share, percent, shadeRolls, shadeCap);
        }
      }
    },
  );

  it('still lets foals inherit both Cream genes and both Tobiano genes from carrier parents', () => {
    const parent = { ...generateGenotype(profile, seededRng(5)), Cr_Cream: 'n/Cr', TO_Tobiano: 'TO/to' };
    const rng = seededRng(20261224);
    const seen = new Set();
    for (let i = 0; i < 500; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      seen.add(foal.Cr_Cream).add(foal.TO_Tobiano);
    }
    expect([...seen].sort()).toEqual(['Cr/Cr', 'Cr/n', 'TO/TO', 'TO/to', 'n/n', 'to/to']);
  });
});
