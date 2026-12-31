/**
 * Timor Pony coat colors (Equoria-053k3, fix round 1: Q-DESK-684). The bead's targets are proposed starter estimates from
 * broad historical occurrence, never shown to players: Bay 31, Chestnut 25, Black 16, Gray 12, Dun 8, Pinto 5, Palomino 3
 * (exclusive categories, sum 100), with the bead's shade fractions inside Bay, Chestnut, Black and Palomino.
 *
 * Old contract (master before this round): the bead's "Pinto 5%" was mapped to tobiano, TO_Tobiano ["to/to", "TO/to"] with
 * TO/to 0.05, so 5 percent of horses rolled tobiano.
 * New ruling, owner Q-DESK-684 (2026-12-14): a look-alike pattern whose gene is unknown gets no stand-in until Dot clears it.
 * The bead's Pinto has no gene evidence, so TO_Tobiano is to/to only; no pinto or tobiano horse rolls. The 5 percent is
 * redistributed proportionally over every other coat (each share scaled by 100 / 95; the Sandalwood Pony round, Q-DESK-743 B,
 * is the precedent). Every other locus was fitted on the horses the pinto share left (gray G/g 0.1263 = 0.12 / 0.95, dun
 * D/nd2 0.0964 = 0.08 / 0.83), so dropping the tobiano pair moves no weight and every other share scales up by the same factor.
 *
 * Redistributed bead targets (bead / 0.95, percent of all horses): Bay + Seal Brown 32.6316, Chestnut 26.3158, Black 16.8421,
 * Gray 12.6316, Dun 8.4211, Palomino 3.1579. Seal brown is inside the bay total (owner ruling 2026-12-11, Q-DESK-672: 20% of the
 * A copies became At, so 14.66% of the bay families rolls as seal brown).
 *
 * KNOWN COST (documented, owner question answered earlier): cream (n/Cr 0.047) is independent of base colour, so the bead's
 * Palomino 3 (3.1579 redistributed) is only 1.3061, and unlisted Buckskin 1.3744, Seal Buckskin 0.2361 and Smoky Black 0.7939
 * roll. Exact coat-name enumeration of the 144 allowed genotypes through the real namer (hard-coded below, never read from the
 * seed), percent of all horses: Bay 27.8675 + Seal Brown 4.7876 = 32.6551, Chestnut 26.4834, plain Black 16.0984 + Smoky Black
 * 0.7939 = 16.8923, Palomino 1.3061, Buckskin 1.3744 + Seal Buckskin 0.2361, Gray 12.6300, Dun 8.4225 (Bay Dun 2.9730,
 * Red Dun 2.8254, Grulla 1.7175, Seal Dun 0.5108, Dunskin 0.1466, Dunalino 0.1393, Smoky Grulla 0.0847, Seal Brown Dunskin
 * 0.0252). Each shade keeps the bead's exact fraction of its family; the black shades are fractions of PLAIN
 * black. Dark and Liver Chestnut share one shade weight and split it evenly, so the two are tested together. Wild
 * Bay has no
 * shade weight. Gray hides every other coat; dun counts every dun name. Tobiano or any pinto never rolls.
 *
 * Modifiers on the seal brown base have their own names: Seal Buckskin (cream), Seal Dun and Seal Brown Dunskin (dun) roll;
 * the other 30 names the real namer can produce never roll (no gene for them; Seal Perlino and Seal Brown Roan need a gene
 * the breed lacks).
 *
 * Streams: one whole-breed stream through the real generator and namer. The stream size is a hard-coded constant; the sizing
 * test reads that same constant and the same check lists the asserts use, and fails below a literal 4 sampling deviations, so
 * cutting the stream fails it. Every tolerance is the smaller of the cap (0.15 points for a shade or name, 0.3 for a family or
 * locus pair) and 4.2 sampling deviations of its own share. The live breed row equalling the seed is proved against the real
 * database in timorPony.integration.test.mjs.
 * Coverage (percent of all horses; tolerance in points; sd multiple at 850,000 horses, seed 20261501):
 *   family            share    checks                                              tolerance            sd multiple
 *   Bay               27.8675  family; 6 shades 1.3934-13.6551                     0.2042; 0.0534-0.15  4.20; 4.03-4.20
 *   Bay + Seal Brown  32.6551  family                                              0.2136               4.20
 *   Chestnut          26.4834  family; 5 shades 1.8538-8.4747                      0.2010; 0.0614-0.1269 4.20
 *   Black (plain)     16.0984  family; 2 shades 3.7026 and 12.3958                  0.1674; 0.0860-0.15  4.20
 *   Palomino           1.3061  family; 6 shades 0.0653-0.4571                      0.0517; 0.0116-0.0307 4.20
 *   Seal Brown         4.7876  family; 7 equal shades 0.6839                        0.0973; 0.0375       4.20
 *   Buckskin (plain)   1.3744  family; 4 shades 0.1374-0.6185                      0.0530; 0.0169-0.0357 4.20
 *   (no shadeBias entry) Smoky Black 0.7939 (0.0404), Seal Buckskin 0.2361 (0.0221), Dun 8.4225 (0.1265) and its eight names
 *   (Bay Dun 2.9730 at 0.0774 ... Seal Brown Dunskin 0.0252 at 0.0072), Gray 12.6300 (0.1513); twelve locus-pair shares
 *   (cap 0.3, e.g. E E/e 45 at 0.2266, At/At 0.89 at 0.0428); all 4.20.
 * Runtime: about 60 to 70 s for this file; beforeAll limit 150 s.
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
 * The stream grows with it, from 850,000 horses to 900,000: fewer horses are Classic Buckskin, so a 0.05 change of its
 * weight now moves it by 0.0349 points (0.0357 before), and 4.2 sampling deviations of 850,000 horses are 0.0352. The
 * deviations asked for stay 4.2 and no cap moves, so no tolerance is wider than 850,000 horses would give.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype, greyColorNames } from '../services/phenotypeCalculationService.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Timor Pony.txt');
const wholeSeed = 20261501;
// Hard-coded stream size: the need of the tightest check. Classic Buckskin (0.60006) must be held closer than the 0.0349
// points a 0.05 change of its weight moves it, which at 4.2 sampling deviations takes about 863,000 horses. The sizing test
// reads this same constant.
const wholeRolls = 900000;
const spaceGenotypes = 288;
const spaceDraws = 40;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;

const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
// One tolerance function for every check: the cap, or 4.2 sampling deviations of the share if that is smaller.
const shareTolerance = (percent, cap) => Math.min(cap, sigmas * sampleDeviation(percent, wholeRolls));

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealBrownKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
];
const dunNames = [
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Dun',
  'Seal Brown Dunskin',
  // Two Creams.
  'Perlino Dun',
  'Cremello Dun',
  'Smoky Cream Dun',
];

// The bead's targets scaled by 100 / 95 (Q-DESK-684), percent of all horses.
const redistributed = {
  bayPlusSeal: 32.6316,
  chestnut: 26.3158,
  black: 16.8421,
  gray: 12.6316,
  dun: 8.4211,
  palomino: 3.1579,
};
// Exact enumeration of the 144 allowed genotypes through the real namer, percent of all horses (see the header).
const exact = {
  bay: 27.8675,
  bayShaded: 27.6237, // bay without Wild Bay, which has no shade weight
  chestnut: 26.4834,
  blackPlain: 16.0984,
  smokyBlack: 0.777,
  sealBrown: 4.7876,
  palomino: 1.27831,
  buckskinPlain: 1.34516,
  buckskinShaded: 1.33331, // buckskin without Wild Buckskin
  sealBuckskin: 0.23108,
  gray: 12.63,
  dun: 8.422, // the seal brown ones with two Creams are Seal Perlino
};
const bayPlusSeal = 32.6551; // bay 27.8675 + seal brown 4.7876
const blackFamily = 16.8754; // plain black 16.0984 + Smoky Black 0.777
const buckskinFamily = 1.57623; // Buckskin 1.34516 + Seal Buckskin 0.23108

// Each shade check: names counted (percent of all horses = bead fraction x exact family), and the family and
// shadeBias key whose weight sets it.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 13.5356, family: 'Bay', key: 'standard', familyPercent: exact.bayShaded },
  { names: ['Golden Bay'], percent: 2.4861, family: 'Bay', key: 'light', familyPercent: exact.bayShaded },
  { names: ['Blood Bay'], percent: 3.3149, family: 'Bay', key: 'blood', familyPercent: exact.bayShaded },
  { names: ['Copper Bay'], percent: 2.4861, family: 'Bay', key: 'copper', familyPercent: exact.bayShaded },
  { names: ['Mahogany Bay'], percent: 4.4198, family: 'Bay', key: 'dark', familyPercent: exact.bayShaded },
  { names: ['Honey Bay'], percent: 1.3812, family: 'Bay', key: 'honey', familyPercent: exact.bayShaded },
  { names: ['Standard Chestnut'], percent: 7.6802, family: 'Chestnut', key: 'standard', familyPercent: exact.chestnut },
  { names: ['Red Chestnut'], percent: 8.4747, family: 'Chestnut', key: 'medium', familyPercent: exact.chestnut },
  { names: ['Light Chestnut'], percent: 2.9132, family: 'Chestnut', key: 'light', familyPercent: exact.chestnut },
  { names: ['Golden Chestnut'], percent: 1.8538, family: 'Chestnut', key: 'golden', familyPercent: exact.chestnut },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 5.5615,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: exact.chestnut,
  },
  { names: ['Nonfading Black'], percent: 12.3958, family: 'Black', key: 'standard', familyPercent: exact.blackPlain },
  { names: ['Fading Black'], percent: 3.7026, family: 'Black', key: 'faded', familyPercent: exact.blackPlain },
  { names: ['Classic Palomino'], percent: 0.44737, family: 'Palomino', key: 'standard', familyPercent: exact.palomino },
  { names: ['Golden Palomino'], percent: 0.31955, family: 'Palomino', key: 'golden', familyPercent: exact.palomino },
  { names: ['Light Palomino'], percent: 0.19173, family: 'Palomino', key: 'light', familyPercent: exact.palomino },
  { names: ['Dark Palomino'], percent: 0.15337, family: 'Palomino', key: 'dark', familyPercent: exact.palomino },
  {
    names: ['Chocolate Palomino'],
    percent: 0.10228,
    family: 'Palomino',
    key: 'chocolate',
    familyPercent: exact.palomino,
  },
  {
    names: ['Isabella Palomino'],
    percent: 0.06391,
    family: 'Palomino',
    key: 'isabella',
    familyPercent: exact.palomino,
  },
  // seal brown: no bead shade targets, six equal shades (owner ruling) of the exact seal brown share
  ...sealBrownNames.map((name, index) => ({
    names: [name],
    percent: 0.7979,
    family: 'Seal Brown',
    key: sealBrownKeys[index],
    familyPercent: exact.sealBrown,
  })),
  // the unlisted single-cream buckskin coat keeps the documented default shade map every cream breed uses
  {
    names: ['Classic Buckskin'],
    percent: 0.60006,
    family: 'Buckskin',
    key: 'standard',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Golden Buckskin'],
    percent: 0.37338,
    family: 'Buckskin',
    key: 'golden',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Buttermilk Buckskin'],
    percent: 0.22667,
    family: 'Buckskin',
    key: 'cream',
    familyPercent: exact.buckskinShaded,
  },
  {
    names: ['Copper Buckskin'],
    percent: 0.1333,
    family: 'Buckskin',
    key: 'copper',
    familyPercent: exact.buckskinShaded,
  },
];

// Name checks that have no shadeBias map: the eight dun names, Smoky Black and Seal Buckskin.
const nameChecks = [
  { names: ['Bay Dun'], percent: 2.973 },
  { names: ['Red Dun'], percent: 2.8254 },
  { names: ['Grulla'], percent: 1.7175 },
  { names: ['Seal Dun'], percent: 0.5108 },
  { names: ['Dunskin'], percent: 0.14348 },
  { names: ['Dunalino'], percent: 0.13634 },
  { names: ['Smoky Grulla'], percent: 0.0829 },
  { names: ['Seal Brown Dunskin'], percent: 0.02466 },
  { names: ['Smoky Black'], percent: exact.smokyBlack },
  { names: ['Seal Buckskin'], percent: 0.23108 },
  // Wild Bay and its cream coats come from the A+ allele, not from a shade weight (Equoria-j6cg4).
  { names: ['Wild Bay'], percent: 0.2438 },
  { names: ['Wild Buckskin'], percent: 0.01174 },
  // Two Creams.
  { names: ['Perlino'], percent: 0.02899 },
  { names: ['Cremello'], percent: 0.02779 },
  { names: ['Smoky Cream'], percent: 0.01689 },
  { names: ['Seal Perlino'], percent: 0.00556 },
];

// Family checks (cap 0.3) on the whole stream: names counted and the exact percent.
const familyChecks = [
  { label: 'bay', names: bayNames, percent: exact.bay },
  { label: 'bay + seal brown', names: [...bayNames, ...sealBrownNames], percent: bayPlusSeal },
  { label: 'chestnut', names: chestnutNames, percent: exact.chestnut },
  { label: 'plain black', names: plainBlackNames, percent: exact.blackPlain },
  { label: 'black with Smoky Black', names: blackNames, percent: blackFamily },
  { label: 'seal brown', names: sealBrownNames, percent: exact.sealBrown },
  { label: 'palomino', names: palominoNames, percent: exact.palomino },
  {
    label: 'buckskin with Seal Buckskin',
    names: [...buckskinNames, 'Seal Buckskin'],
    percent: buckskinFamily,
  },
  { label: 'plain buckskin', names: buckskinNames, percent: exact.buckskinPlain },
  { label: 'dun (every dun name)', names: dunNames, percent: exact.dun },
];
// Category checks (cap 0.3): gray is counted before the coat name.
const categoryChecks = [{ label: 'gray', key: 'gray', percent: exact.gray }];
// Locus-pair shares (percent of all horses, cap 0.3): the seed's weights as the breed starts.
const locusChecks = [
  { label: 'E e/e', test: g => g.E_Extension === 'e/e', percent: 35.2 },
  { label: 'E E/e', test: g => g.E_Extension === 'E/e', percent: 45 },
  { label: 'E E/E', test: g => g.E_Extension === 'E/E', percent: 19.8 },
  { label: 'A a/a', test: g => g.A_Agouti === 'a/a', percent: 33.02 },
  { label: 'A A/a', test: g => g.A_Agouti === 'A/a', percent: 35.36 },
  { label: 'A A+/a', test: g => g.A_Agouti === 'A+/a', percent: 0.36 },
  { label: 'A A/A', test: g => g.A_Agouti === 'A/A', percent: 14.15 },
  { label: 'A A+/A', test: g => g.A_Agouti === 'A+/A', percent: 0.14 },
  { label: 'A A/At', test: g => g.A_Agouti === 'A/At', percent: 7.15 },
  { label: 'A At/At', test: g => g.A_Agouti === 'At/At', percent: 0.89 },
  { label: 'A At/a', test: g => g.A_Agouti === 'At/a', percent: 8.93 },
  { label: 'cream n/Cr', test: g => g.Cr_Cream === 'n/Cr', percent: 4.6 },
  { label: 'cream Cr/Cr', test: g => g.Cr_Cream === 'Cr/Cr', percent: 0.1 },
  { label: 'dun D/nd2', test: g => g.D_Dun === 'D/nd2', percent: 9.64 },
  { label: 'gray G/g', test: g => g.G_Gray === 'G/g', percent: 12.63 },
];

// Seal brown modifier names the real namer can produce besides the plain family (Seal Brown, named by shade): the
// four the breed's cream and dun genes roll, and the 29 it has no gene for. The lockstep test keeps this complete.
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
  'Seal Brown Roan',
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

const flagNames = [
  'isAppaloosa',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
  'isWhite',
  'isRoan',
  'hasTobiano',
];

const knownNames = new Set([
  ...bayNames,
  ...sealBrownNames,
  ...chestnutNames,
  ...blackNames,
  ...palominoNames,
  ...buckskinNames,
  ...dunNames,
  'Seal Buckskin',
  'Perlino',
  'Cremello',
  'Smoky Cream',
  'Seal Perlino',
]);
// Two Creams on a wild bay: too rare to ask the stream for it, so it may appear there; the genotype space names it.
const rareTwoCreamName = 'Wild Perlino';

const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

describe('Timor Pony coat colors (Equoria-053k3)', () => {
  let profile;
  let breedName;
  let space;
  const counts = new Map(); // every coat that is not gray, by colour name
  const categories = new Map(); // gray
  const grayNames = new Set();
  const flags = new Set();
  const seen = new Set();
  const wrongCreamNames = new Set();
  const locusCounts = locusChecks.map(() => 0);
  let offList = 0;
  let tobianoLocus = 0; // genotypes whose TO_Tobiano pair is not to/to (TO/to or TO/TO)
  let pintoHorses = 0;
  let named; // the allowed genotype space, named once through the real namer

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Timor Pony.txt'));
    space = allowedGenotypeSpace(profile);

    const genotypeRng = seededRng(wholeSeed);
    const phenotypeRng = seededRng(wholeSeed + 1);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, genotypeRng);
      const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
      noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
      seen.add(space.signature(genotype));
      locusChecks.forEach(({ test }, index) => {
        if (test(genotype)) {
          locusCounts[index]++;
        }
      });
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.TO_Tobiano !== 'to/to') {
        tobianoLocus++;
      }
      if (phenotype.hasTobiano) {
        pintoHorses++;
      }
      for (const flag of flagNames) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isGrey) {
        bump(categories, 'gray');
        grayNames.add(phenotype.colorName);
      } else {
        bump(counts, phenotype.colorName);
      }
    }

    // Every genotype the generator can mint, named by the real namer over many shade draws: the complete name set and
    // pattern flags of the allowed space, however rare a genotype rolls.
    const spaceRng = seededRng(wholeSeed + 2);
    named = { names: new Set(), flagged: new Set(), tobiano: 0, tobianoLocus: 0, offList: 0 };
    for (const genotype of space.genotypes) {
      if (genotype.TO_Tobiano !== 'to/to') {
        named.tobianoLocus++;
      }
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          named.offList++;
        }
      }
      for (let i = 0; i < spaceDraws; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, spaceRng);
        noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
        if (phenotype.hasTobiano) {
          named.tobiano++;
        }
        if (flagNames.some(flag => phenotype[flag])) {
          named.flagged.add(phenotype.colorName);
        }
        if (!phenotype.isGrey) {
          named.names.add(phenotype.colorName);
        }
      }
    }
  }, 150000);

  const sharePercent = names => (names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / wholeRolls) * 100;
  const within = (value, percent, cap) => Math.abs(value - percent) < shareTolerance(percent, cap);
  const near = (names, percent, cap) =>
    expect([names, within(sharePercent(names), percent, cap)]).toEqual([names, true]);
  const category = key => ((categories.get(key) ?? 0) / wholeRolls) * 100;

  it('reads its own seed file: the parsed breed name is Timor Pony and only listed genotypes roll', () => {
    expect(breedName).toBe('Timor Pony');
    expect(offList).toBe(0);
    expect(wholeRolls).toBe(900000);
  });

  it('rolls gray and dun at the exact shares, the bead 12 and 8 scaled up by 100 / 95', () => {
    for (const { label, key, percent } of categoryChecks) {
      expect([label, within(category(key), percent, familyCap)]).toEqual([label, true]);
    }
    near(dunNames, exact.dun, familyCap);
    // the exact shares are the bead targets scaled by 100 / 95 (Q-DESK-684), within 0.01 points
    expect(Math.abs(exact.gray - redistributed.gray)).toBeLessThan(0.01);
    expect(Math.abs(exact.dun - redistributed.dun)).toBeLessThan(0.01);
  });

  it('rolls each family at the exact enumeration (cap 0.3 points)', () => {
    for (const { names, percent } of familyChecks) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the dun names, Smoky Black and Seal Buckskin at their exact shares (cap 0.15 points)', () => {
    for (const { names, percent } of nameChecks) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each bay, chestnut, black, palomino, seal brown and buckskin shade at its share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeChecks) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each locus pair at the seed weights (cap 0.3 points)', () => {
    locusChecks.forEach(({ label, percent }, index) => {
      const share = (locusCounts[index] / wholeRolls) * 100;
      expect([label, within(share, percent, familyCap)]).toEqual([label, true]);
    });
  });

  it('states the cost against the redistributed bead: bay, chestnut and black run near, palomino runs short', () => {
    expect(Math.abs(sharePercent([...bayNames, ...sealBrownNames]) - redistributed.bayPlusSeal)).toBeLessThan(0.5);
    expect(Math.abs(sharePercent(chestnutNames) - redistributed.chestnut)).toBeLessThan(0.5);
    expect(Math.abs(sharePercent(blackNames) - redistributed.black)).toBeLessThan(0.5);
    // one n/Cr rate serves every base, so palomino is well under the bead's share
    expect(sharePercent(palominoNames)).toBeLessThan(redistributed.palomino - 1);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(counts.has('Wild Bay')).toBe(true);
    expect(named.names.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('never rolls a pinto or tobiano horse (Q-DESK-684): no horse, no genotype of the allowed space, no TO allele', () => {
    expect(tobianoLocus).toBe(0);
    expect(pintoHorses).toBe(0);
    expect(named.tobianoLocus).toBe(0);
    expect(named.tobiano).toBe(0);
    expect(space.varying).not.toContain('TO_Tobiano');
    expect(space.genotypes.every(genotype => genotype.TO_Tobiano === 'to/to')).toBe(true);
    expect([...seen].filter(signature => signature.includes('TO'))).toEqual([]);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 1 });
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('rolls only the named coats and no pattern: no roan, white, silver, champagne, leopard, off-list genotype or tobiano', () => {
    const stray = name => !knownNames.has(name) && name !== rareTwoCreamName;
    expect([...counts.keys()].filter(stray)).toEqual([]);
    expect([...grayNames].filter(name => !greyColorNames.includes(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect([...named.flagged]).toEqual([]);
    expect(named.offList).toBe(0);
    expect([...named.names].filter(stray)).toEqual([]);
    expect(named.names.has(rareTwoCreamName)).toBe(true);
    for (const name of knownNames) {
      expect([name, counts.has(name)]).toEqual([name, true]);
    }
  });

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

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, counts.has(name)]).toEqual([name, false]);
    expect([name, named.names.has(name)]).toEqual([name, false]);
  });

  it.each(rollingSealModifierNames)('rolls the seal brown modifier %s, named by the allowed genotype space', name => {
    expect([name, counts.has(name)]).toEqual([name, true]);
    expect([name, named.names.has(name)]).toEqual([name, true]);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const producedNames = new Set();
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
                        producedNames.add(name);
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
    expect(rollingSealModifierNames).toHaveLength(4);
    expect(absentSealModifierNames).toHaveLength(29);
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...producedNames].filter(name => !checked.has(name)).sort()).toEqual([]);
    expect([...checked].filter(name => !producedNames.has(name)).sort()).toEqual([]);
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...seen].filter(signature => !signatures.has(signature))).toEqual([]);
    expect(space.varying.sort()).toEqual(['A_Agouti', 'Cr_Cream', 'D_Dun', 'E_Extension', 'G_Gray']);
  });

  it('keeps every shade and name tolerance at 0.15 points or less and every family tolerance at 0.3 or less', () => {
    for (const { names, percent } of [...shadeChecks, ...nameChecks]) {
      expect([names, shareTolerance(percent, shadeCap) <= 0.15]).toEqual([names, true]);
    }
    for (const { label, percent } of [...familyChecks, ...categoryChecks, ...locusChecks]) {
      expect([label, shareTolerance(percent, familyCap) <= 0.3]).toEqual([label, true]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, percent, family: shadeFamily, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[shadeFamily];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      // the hard-coded share is the seed's own share, so the shift is measured from the right place
      expect([names, Math.abs(base - percent) < 0.001]).toEqual([names, true]);
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, shareTolerance(percent, shadeCap) < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants the asserts use', () => {
    const multiples = [
      ...shadeChecks.map(({ names, percent }) => [
        names.join('/'),
        shareTolerance(percent, shadeCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...nameChecks.map(({ names, percent }) => [
        names.join('/'),
        shareTolerance(percent, shadeCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...[...familyChecks, ...categoryChecks, ...locusChecks].map(({ label, percent }) => [
        label,
        shareTolerance(percent, familyCap) / sampleDeviation(percent, wholeRolls),
      ]),
    ];
    expect(multiples.length).toBeGreaterThan(60);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
    // the tallied horses equal the constant the sizes were computed from
    const tallied =
      [...counts.values()].reduce((sum, value) => sum + value, 0) +
      [...categories.values()].reduce((sum, value) => sum + value, 0);
    expect(tallied).toBe(wholeRolls);
  });

  it('keeps the seed file honest: only E, A, cream, dun and gray vary; the A split is the 20% At rule', () => {
    const varying = ['E_Extension', 'A_Agouti', 'Cr_Cream', 'D_Dun', 'G_Gray'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!varying.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.D_Dun.sort()).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.Cr_Cream.sort()).toEqual(['Cr/Cr', 'n/Cr', 'n/n']);
    expect(profile.allowedAlleles.A_Agouti.sort()).toEqual([
      'A+/A',
      'A+/A+',
      'A+/At',
      'A+/a',
      'A/A',
      'A/At',
      'A/a',
      'At/At',
      'At/a',
      'a/a',
    ]);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Cremello Dun',
      'Dunalino',
      'Dunskin',
      'Grulla',
      'Palomino',
      'Perlino',
      'Perlino Dun',
      'Red Dun',
      'Seal Brown',
      'Seal Brown Dunskin',
      'Seal Buckskin',
      'Seal Dun',
      'Seal Perlino',
      'Smoky Black',
      'Smoky Cream',
      'Smoky Cream Dun',
      'Smoky Grulla',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
  });
});
// throwaway: run by name for Equoria-lvdh1
