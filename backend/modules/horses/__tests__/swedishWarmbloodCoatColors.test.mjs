/**
 * Swedish Warmblood coat colors with the new Silver roll (Equoria-me7mk). Targets are game estimates (never shown to
 * players).
 *
 * Old contract: Z_Silver n/n only, so no Swedish Warmblood could carry Silver. Dot's color audit (2026-12-12) found that
 * Brunberg et al. typed two PMEL Silver heterozygotes among five selected Swedish Warmbloods (PMC1617113, Table 1).
 * Five horses cannot set a breed-wide rate, so the rare default of Q-DESK-681 A applies: about 1 founder in 200.
 *
 * New contract: Z/n 0.005, n/n 0.995, single copy only (no Z/Z). Hidden carriers count (a chestnut, palomino, seal buckskin
 * or grey founder can carry Silver without showing it), so 0.5 percent of all founders are Silver carriers and 0.315766
 * percent of all founders show a Silver color. Every other weight, marking and the shade sets of the seven older colors
 * are unchanged (Q-DESK-682 B: at most one 5-point step per colour; Silver moves 0.5 points and no older colour moves
 * more than 0.22 points). Silver Bay, Silver Black and Silver Buckskin take the light/standard/dark sets (30/40/30) of
 * every other breed; Silver Seal and Silver Smoky Black take the sets the Saddlebred and the Brumby already carry. The
 * seed allows no dun (nd1/nd2 are not dun), roan, tobiano, frame, sabino, splash, leopard, pattern, brindle, pearl,
 * champagne or white, so none is rolled here.
 *
 * Founder shares of the whole breed by exact enumeration of the seed, old (Z n/n 1) -> new (percent; nothing estimated):
 *   Bay family 42.480599 -> 42.268196, Chestnut 23.9008 (same: silver on chestnut is hidden), Black 12.29184 -> 12.230381,
 *   Grey 12 (same), Seal Brown 6.686761 -> 6.653327, Buckskin 1.313833 -> 1.307264, Palomino 0.7392 (same), Smoky Black
 *   0.38016 -> 0.378259, Seal Buckskin 0.206807 (same), and the five Silver colors (new) Silver Bay 0.212403, Silver
 *   Black 0.061459, Silver Seal 0.033434, Silver Buckskin 0.006569, Silver Smoky Black 0.001901, together 0.315766. The
 *   older colors' names carry their shade (Golden Bay, Light Chestnut ...); the Silver colors carry the stored shade
 *   (light, standard, dark; brushed bronze, burnished; steel, rich black).
 *
 * Every expected value below is a hard-coded constant, never read from the seed under test. Each check's tolerance is
 * 4.2 sampling standard deviations of its own share (the cap on the whole-breed share of any shade is 0.15 points, of any
 * family 0.3), so halving or doubling any weight fails. Streams (each has its own seed; none was chosen after a run):
 *   family  1,000,000 founders of the real profile, seed 20261222901: Bay, Chestnut, Black, Seal Brown shades, Grey,
 *           Silver colors together, carriers, and the small families' shares.
 *   seal      400,000 forced seal brown base (E-positive, At/At or At/a, no Grey), seed 20261222902: six shades, Seal Buckskin.
 *   buckskin  300,000 forced E-positive, non-black, n/Cr, no Grey, seed 20261222903: three shades and Seal Buckskin.
 *   palomino  300,000 forced e/e, n/Cr, no Grey, seed 20261222904: three shades.
 *   smoky      20,000 forced E-positive, a/a, n/Cr, no Grey, seed 20261222905: every one is a Smoky Black.
 *   silver    600,000 forced Z/n, no Grey, seed 20261222906: every Silver color and the hidden carriers.
 *   five single-color streams, 100,000 rolls each, seeds 20261222911..915: the shades of Silver Bay, Silver Black, Silver
 *   Buckskin, Silver Seal and Silver Smoky Black, each from one fixed genotype.
 *
 * MEASURED coverage table (by scratch script on the real engine; percent of the whole breed; tolerance is in points of
 * the whole breed, 4.2 sampling sd of the check's own share and never over the 0.15 shade or 0.3 family cap, so every
 * check is 4.2 sd or more except Standard Bay (capped at 0.15 = 4.0 sd); a forced stream's tolerance is scaled by its
 * population's share of the breed; worst deviation is the largest |measured - expected| over five other seeds, committed
 * seed + 11000, 22000, 33000, 44000, 55000, with its size in sd of the allowed 4.2):
 *   family (shadeBias entry)             | founder share | stream (rolls)         | tolerance range | sd mult | worst deviation, 5 other seeds
 *   Bay, 3 shades                        | 42.268196     | family 1.0M            | 0.1398-0.2075   | 4.0-4.2 | 0.1764 (3.57 sd)
 *   Chestnut, 4 names                    | 23.9008       | family 1.0M            | 0.1084-0.1791   | 4.2     | 0.1086 (2.55 sd)
 *   Black, 2 shades                      | 12.230381     | family 1.0M            | 0.1006-0.1376   | 4.2     | 0.0507 (2.12 sd)
 *   Grey (no shade table, 6 names)       | 12            | family 1.0M            | 0.1365          | 4.2     | 0.029 (0.89 sd)
 *   Seal Brown, 7 shades                 | 6.653327      | family 1.0M; seal 400k | 0.0408-0.1047; 0.0157 | 4.2 | 0.0591 (2.37 sd); seal stream 0.0097 (2.59 sd)
 *   Seal Buckskin (named modifier)       | 0.206807      | family 1.0M; seal 400k; buckskin 300k; silver 600k | 0.0191; 0.0078; 0.0040; 0.0001 | 4.2 | 0.0080 (1.76 sd); 0.0030 (1.6 sd); 0.0026 (2.74 sd); 0.00008 (3.07 sd)
 *   Buckskin, 3 shades                   | 1.307264      | family 1.0M; buckskin 300k | 0.0477; 0.0051-0.0055 | 4.2 | 0.0239 (2.11 sd); 0.0046 (3.48 sd)
 *   Palomino, 3 shades                   | 0.7392        | family 1.0M; palomino 300k | 0.0360; 0.0026-0.0028 | 4.2 | 0.0137 (1.6 sd); 0.0021 (3.37 sd)
 *   Smoky Black, 1 shade                 | 0.378259      | family 1.0M; smoky 20k (all Smoky Black) | 0.0258 | 4.2 | 0.0142 (2.32 sd)
 *   Silver colors together               | 0.315766      | family 1.0M            | 0.0236          | 4.2     | 0.0163 (2.91 sd)
 *   Silver carriers (Z/n)                | 0.5           | family 1.0M            | 0.0296          | 4.2     | 0.0193 (2.74 sd)
 *   Silver Bay, 3 shades                 | 0.212403      | silver 600k; own 100k  | 0.0012; 0.0013-0.0014 | 4.2 | 0.0008 (2.87 sd); 0.0009 (2.86 sd)
 *   Silver Black, 3 shades               | 0.061459      | silver 600k; own 100k  | 0.0008; 0.0004 | 4.2    | 0.0005 (2.41 sd); 0.0003 (3.3 sd)
 *   Silver Seal, 3 shades                | 0.033434      | silver 600k; own 100k  | 0.0006; 0.0002 | 4.2    | 0.0003 (2.17 sd); 0.0001 (1.83 sd)
 *   Silver Buckskin, 3 shades            | 0.006569      | silver 600k; own 100k  | 0.0003; 0.00004 | 4.2   | 0.0001 (1.56 sd); 0.00002 (1.72 sd)
 *   Silver Smoky Black, 2 shades         | 0.001901      | silver 600k; own 100k  | 0.0002; 0.00001 | 4.2   | 0.00004 (1.04 sd); 0.00001 (1.85 sd)
 *   Silver hidden on chestnut / palomino | 0.001195 / 0.000037 | silver 600k           | 0.0011; 0.0002  | 4.2   | 0.0004 (1.41 sd); 0.0001 (2.26 sd)
 * The committed seeds were run too (worst single check: 2.24 sd of the allowed 4.2). Every Silver color is also named in
 * the exhaustive name check below: 35 names over every allowed genotype, no dun, roan, spotting or white flag ever set. On
 * the old seed (Z_Silver n/n only) the Silver checks fail: no founder is ever a carrier and no Silver color exists.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
 * Light, standard and dark (Equoria-2zivy; owner rulings Q-DESK-810 and 2026-12-22, every shade; they
 * authorise changing this test).
 * Old contract: Silver Seal was light, brushed bronze and burnished, and Silver Smoky Black steel and rich black, half
 * each. New contract: three words each; Silver Seal keeps its even thirds and Silver Smoky Black is 30/40/30. The colors are
 * as common as they were; the measured table above was made with the two older sets.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams, noteWrongCreamName } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Swedish Warmblood.txt');
const parsed = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Swedish Warmblood.txt');
const profile = parsed.profile;

const seeds = {
  family: 20261222901,
  seal: 20261222902,
  buckskin: 20261222903,
  palomino: 20261222904,
  smoky: 20261222905,
  silver: 20261222906,
  silverBay: 20261222911,
  silverBlack: 20261222912,
  silverBuckskin: 20261222913,
  silverSeal: 20261222914,
  silverSmoky: 20261222915,
};
// Equoria-j6cg4: 1,200,000 family rolls, not 1,000,000, so the largest shade holds four sampling deviations at the 0.15 cap.
const familyRolls = 1200000;
const sealRolls = 400000;
const buckskinRolls = 300000;
const palominoRolls = 300000;
const smokyRolls = 20000;
const silverRolls = 600000;
const colorRolls = 100000;
const sigmas = 4.2;
const shadeCap = 0.15;
const familyCap = 0.3;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
];
const palominoNames = [
  'Light Palomino',
  'Golden Palomino',
  'Dark Palomino',
  'Classic Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const silverNames = [
  'Silver Bay',
  'Silver Black',
  'Silver Buckskin',
  'Silver Seal',
  'Silver Smoky Black',
  // Two Creams.
  'Silver Perlino',
  'Silver Smoky Cream',
];
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
// The seal brown modifier of one cream; two creams make Seal Perlino (checked apart). (No dun: nd1/nd2 are not dun.)
const sealModifierNames = ['Seal Buckskin'];
// Every name any founder of this breed can be given on any seed (checked exhaustively over every allowed genotype).
const everyName = [
  ...bayNames,
  ...chestnutNames,
  ...blackNames,
  ...sealBrownNames,
  ...buckskinNames,
  ...palominoNames,
  ...greyNames,
  ...silverNames,
  ...sealModifierNames,
  ...twoCreamNames,
  'Smoky Black',
].sort();

// Percent of the whole breed per family, by exact enumeration of the seed's weights (Silver 0.995 / 0.005).
const familyPercent = {
  Bay: 42.268196,
  Chestnut: 23.9008,
  Black: 12.230381,
  Grey: 12,
  SealBrown: 6.653327,
  Buckskin: 1.263689,
  Palomino: 0.71456,
  SmokyBlack: 0.36565,
  SealBuckskin: 0.199913,
  // 0.88 not Grey x 0.72 x 0.1088 seal brown x 0.001.
  SealPerlino: 0.006894,
  // 0.1 x 0.88 not Grey, less the 0.000282 that show Silver.
  TwoCreams: 0.087718,
  SilverTogether: 0.315766,
};
// Shade shares inside a family (the seed's shade weights; names carry the shade for the older colors).
const shadeShare = {
  // Wild Bay (the A+ pairs) is 0.0058 of the 0.6912 A pairs; the six weighted shades share the rest of bay.
  'Standard Bay': 0.48589,
  'Golden Bay': 0.08924,
  'Mahogany Bay': 0.15866,
  'Blood Bay': 0.11899,
  'Copper Bay': 0.08924,
  'Honey Bay': 0.04958,
  'Wild Bay': 0.00839,
  'Red Chestnut': 0.32,
  'Light Chestnut': 0.11,
  'Standard Chestnut': 0.29,
  'Golden Chestnut': 0.07,
  'Dark Chestnut + Liver Chestnut': 0.21,
  'Nonfading Black': 0.5,
  'Fading Black': 0.5,
};
const sealShadeShare = 1 / 6;
// Silver carriers are 0.005 of all founders (0.5 percent), 0.00440 of them non-grey.
const carrierPercent = 0.5;
// Inside the forced Z/n, no-Grey stream: the color of each carrier, by exact enumeration.
const silverPopulation = {
  'Silver Bay': 0.482734,
  'Silver Black': 0.13968,
  'Silver Seal': 0.075986,
  'Silver Buckskin': 0.014432,
  'Silver Smoky Black': 0.004176,
  'Silver Perlino': 0.000498,
  'Silver Smoky Cream': 0.000144,
  'Seal Buckskin': 0.002272,
  hiddenChestnut: 0.2716,
  hiddenPalomino: 0.00812,
};
// Inside the forced seal brown base: one cream (0.029) makes Seal Buckskin, two (0.001) Seal Perlino, the other 0.97 share the six shades.
const creamInSeal = { 'Seal Buckskin': 0.029, 'Seal Perlino': 0.001 };
const plainInSeal = 0.97;
const sealBuckskinSplit = { 'Seal Buckskin': 1 };
// Inside the forced buckskin population: seal brown share of the non-black agouti weights (At/At 0.0128, At/a 0.096 of 0.796).
const sealInBuckskin = 0.1088 / 0.796;
// The Wild Bay pairs (A+/A 0.002, A+/a 0.0038) make Wild Buckskin, which has no shade name.
const wildInBuckskin = 0.0058 / 0.796;
const buckskinShadeShare = {
  'Classic Buckskin': 0.45,
  'Golden Buckskin': 0.28,
  'Buttermilk Buckskin': 0.17,
  'Copper Buckskin': 0.1,
};
const palominoShadeShare = {
  'Classic Palomino': 0.35,
  'Golden Palomino': 0.25,
  'Light Palomino': 0.15,
  'Dark Palomino': 0.12,
  'Chocolate Palomino': 0.08,
  'Isabella Palomino': 0.05,
};
// Stored shade of each silver color (the shadeBias sets of the seed).
const silverShadeShare = {
  'Silver Bay': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Black': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
  'Silver Seal': { light: 1 / 3, standard: 1 / 3, dark: 1 / 3 },
  'Silver Smoky Black': { light: 0.3, standard: 0.4, dark: 0.3 },
};
const silverGenotypes = {
  'Silver Bay': { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/n' },
  'Silver Black': { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/n' },
  'Silver Buckskin': { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
  'Silver Seal': { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/n' },
  'Silver Smoky Black': { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
};
const silverSeedKey = {
  'Silver Bay': 'silverBay',
  'Silver Black': 'silverBlack',
  'Silver Buckskin': 'silverBuckskin',
  'Silver Seal': 'silverSeal',
  'Silver Smoky Black': 'silverSmoky',
};

const forceLoci = (source, fixed) => {
  const forced = JSON.parse(JSON.stringify(source));
  for (const [locus, alleles] of Object.entries(fixed)) {
    forced.allowedAlleles[locus] = alleles;
    forced.alleleWeights[locus] = Object.fromEntries(alleles.map(allele => [allele, 1 / alleles.length]));
  }
  return forced;
};

const flagNames = ['isAppaloosa', 'isWhite', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasTobiano', 'isRoan'];
const tally = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const sum = (map, names) => names.reduce((total, name) => total + (map.get(name) ?? 0), 0);

/** One check: measured and expected share of a population of n rolls that is `scale` of the whole breed. */
function check(label, measuredCount, n, expectedShare, scale, cap) {
  const measured = measuredCount / n;
  const sd = Math.sqrt((expectedShare * (1 - expectedShare)) / n);
  // Tolerance in whole-breed points: 4.2 sd of the whole-breed share, never more than the cap.
  const tolerance = Math.min(cap, sigmas * sd * scale * 100);
  const deviation = Math.abs(measured - expectedShare) * scale * 100;
  return { label, measured, expected: expectedShare, deviation, tolerance, sd: sd * scale * 100 };
}

/** Rolls every stream and returns the counts and the checks. */
function runStreams(source, seed) {
  const flags = new Set();
  const allNames = new Set();
  const wrongCreamNames = new Set();
  const note = (phenotype, genotype) => {
    noteWrongCreamName(wrongCreamNames, genotype, phenotype.colorName);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
    allNames.add(phenotype.colorName);
  };
  const checks = [];
  let greyMismatch = 0;

  // Family stream.
  const familyRng = seededRng(seed.family);
  const shadeRng = seededRng(seed.family + 100);
  const names = new Map();
  let carriers = 0;
  let homozygous = 0;
  let greys = 0;
  for (let i = 0; i < familyRolls; i++) {
    const genotype = generateGenotype(source, familyRng);
    if (genotype.Z_Silver === 'Z/n') {
      carriers++;
    }
    if (genotype.Z_Silver === 'Z/Z') {
      homozygous++;
    }
    const phenotype = calculateBreedPhenotype(genotype, source, shadeRng);
    note(phenotype, genotype);
    tally(names, phenotype.colorName);
    if (genotype.G_Gray.includes('G')) {
      greys++;
    }
    if (phenotype.isGrey !== genotype.G_Gray.includes('G')) {
      greyMismatch++;
    }
  }
  const family = (label, list, percent, cap = familyCap) =>
    checks.push(check(`family ${label}`, sum(names, list), familyRolls, percent / 100, 1, cap));
  family('Bay (every shade)', bayNames, familyPercent.Bay);
  family('Chestnut (every shade)', chestnutNames, familyPercent.Chestnut);
  family('Black', blackNames, familyPercent.Black);
  family('Grey (six names)', greyNames, familyPercent.Grey);
  family('Seal Brown (six names)', sealBrownNames, familyPercent.SealBrown);
  family('Buckskin', buckskinNames, familyPercent.Buckskin);
  family('Palomino', palominoNames, familyPercent.Palomino);
  family('Smoky Black', ['Smoky Black'], familyPercent.SmokyBlack);
  family('Seal Buckskin (named modifier)', sealModifierNames, familyPercent.SealBuckskin);
  family('two Creams (five names)', twoCreamNames, familyPercent.TwoCreams);
  family('Silver colors together', silverNames, familyPercent.SilverTogether);
  checks.push(check('Silver carriers (Z/n genotype)', carriers, familyRolls, carrierPercent / 100, 1, familyCap));
  const shade = (name, list, percent) =>
    checks.push(
      check(`shade ${name}`, sum(names, list), familyRolls, (percent * shadeShareOf(name)) / 100, 1, shadeCap),
    );
  function shadeShareOf(name) {
    return shadeShare[name];
  }
  shade('Standard Bay', ['Standard Bay'], familyPercent.Bay);
  shade('Golden Bay', ['Golden Bay'], familyPercent.Bay);
  shade('Mahogany Bay', ['Mahogany Bay'], familyPercent.Bay);
  for (const name of ['Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay']) {
    shade(name, [name], familyPercent.Bay);
  }
  for (const name of ['Standard Chestnut', 'Golden Chestnut']) {
    shade(name, [name], familyPercent.Chestnut);
  }
  shade('Red Chestnut', ['Red Chestnut'], familyPercent.Chestnut);
  shade('Light Chestnut', ['Light Chestnut'], familyPercent.Chestnut);
  shade('Dark Chestnut + Liver Chestnut', ['Dark Chestnut', 'Liver Chestnut'], familyPercent.Chestnut);
  shade('Nonfading Black', ['Nonfading Black'], familyPercent.Black);
  shade('Fading Black', ['Fading Black'], familyPercent.Black);
  for (const name of sealBrownNames) {
    checks.push(
      check(
        `shade ${name}`,
        names.get(name) ?? 0,
        familyRolls,
        (familyPercent.SealBrown / 100) * sealShadeShare,
        1,
        shadeCap,
      ),
    );
  }

  // Forced seal brown base.
  const sealProfile = forceLoci(source, {
    E_Extension: ['E/e', 'E/E'],
    A_Agouti: ['At/At', 'At/a'],
    G_Gray: ['g/g'],
    Z_Silver: ['n/n'],
  });
  const sealRng = seededRng(seed.seal);
  const seal = new Map();
  for (let i = 0; i < sealRolls; i++) {
    const genotype = generateGenotype(sealProfile, sealRng);
    const phenotype = calculateBreedPhenotype(genotype, sealProfile, sealRng);
    note(phenotype, genotype);
    tally(seal, phenotype.colorName);
  }
  const sealScale = (familyPercent.SealBrown + familyPercent.SealBuckskin + familyPercent.SealPerlino) / 100;
  for (const [name, share] of Object.entries(creamInSeal)) {
    checks.push(
      check(`seal stream ${name} (named modifier)`, seal.get(name) ?? 0, sealRolls, share, sealScale, shadeCap),
    );
  }
  for (const name of sealBrownNames) {
    checks.push(
      check(`seal stream ${name}`, seal.get(name) ?? 0, sealRolls, plainInSeal * sealShadeShare, sealScale, shadeCap),
    );
  }

  // Forced buckskin: E-positive, not a/a, n/Cr, no Grey, no Silver.
  const buckskinProfile = forceLoci(source, {
    E_Extension: ['E/e', 'E/E'],
    Cr_Cream: ['n/Cr'],
    G_Gray: ['g/g'],
    Z_Silver: ['n/n'],
  });
  const nonBlack = {
    'A/a': 0.3802,
    'A/A': 0.2028,
    'A/At': 0.1024,
    'At/At': 0.0128,
    'At/a': 0.096,
    'A+/A': 0.002,
    'A+/a': 0.0038,
  };
  buckskinProfile.allowedAlleles.A_Agouti = Object.keys(nonBlack);
  const nonBlackTotal = Object.values(nonBlack).reduce((total, weight) => total + weight, 0);
  buckskinProfile.alleleWeights.A_Agouti = Object.fromEntries(
    Object.entries(nonBlack).map(([pair, weight]) => [pair, weight / nonBlackTotal]),
  );
  const buckskinRng = seededRng(seed.buckskin);
  const buckskin = new Map();
  for (let i = 0; i < buckskinRolls; i++) {
    const genotype = generateGenotype(buckskinProfile, buckskinRng);
    const phenotype = calculateBreedPhenotype(genotype, buckskinProfile, buckskinRng);
    note(phenotype, genotype);
    tally(buckskin, phenotype.colorName);
  }
  const buckskinScale = (familyPercent.Buckskin + familyPercent.SealBuckskin) / 100;
  for (const [name, split] of Object.entries(sealBuckskinSplit)) {
    checks.push(
      check(
        `buckskin stream ${name} (named modifier)`,
        buckskin.get(name) ?? 0,
        buckskinRolls,
        sealInBuckskin * split,
        buckskinScale,
        shadeCap,
      ),
    );
  }
  checks.push(
    check(
      'buckskin stream Wild Buckskin',
      buckskin.get('Wild Buckskin') ?? 0,
      buckskinRolls,
      wildInBuckskin,
      buckskinScale,
      shadeCap,
    ),
  );
  for (const [name, share] of Object.entries(buckskinShadeShare)) {
    checks.push(
      check(
        `buckskin stream ${name}`,
        buckskin.get(name) ?? 0,
        buckskinRolls,
        (1 - sealInBuckskin - wildInBuckskin) * share,
        buckskinScale,
        shadeCap,
      ),
    );
  }

  // Forced palomino: e/e, n/Cr, no Grey, no Silver.
  const palominoProfile = forceLoci(source, {
    E_Extension: ['e/e'],
    Cr_Cream: ['n/Cr'],
    G_Gray: ['g/g'],
    Z_Silver: ['n/n'],
  });
  const palominoRng = seededRng(seed.palomino);
  const palomino = new Map();
  for (let i = 0; i < palominoRolls; i++) {
    const genotype = generateGenotype(palominoProfile, palominoRng);
    const phenotype = calculateBreedPhenotype(genotype, palominoProfile, palominoRng);
    note(phenotype, genotype);
    tally(palomino, phenotype.colorName);
  }
  for (const [name, share] of Object.entries(palominoShadeShare)) {
    checks.push(
      check(
        `palomino stream ${name}`,
        palomino.get(name) ?? 0,
        palominoRolls,
        share,
        familyPercent.Palomino / 100,
        shadeCap,
      ),
    );
  }

  // Forced Smoky Black: E-positive, a/a, n/Cr, no Grey, no Silver.
  const smokyProfile = forceLoci(source, {
    E_Extension: ['E/e', 'E/E'],
    A_Agouti: ['a/a'],
    Cr_Cream: ['n/Cr'],
    G_Gray: ['g/g'],
    Z_Silver: ['n/n'],
  });
  const smokyRng = seededRng(seed.smoky);
  const smoky = new Map();
  for (let i = 0; i < smokyRolls; i++) {
    const genotype = generateGenotype(smokyProfile, smokyRng);
    const phenotype = calculateBreedPhenotype(genotype, smokyProfile, smokyRng);
    note(phenotype, genotype);
    tally(smoky, phenotype.colorName);
  }

  // Forced Silver carriers: Z/n, no Grey.
  const silverProfile = forceLoci(source, { Z_Silver: ['Z/n'], G_Gray: ['g/g'] });
  const silverRng = seededRng(seed.silver);
  const silver = new Map();
  for (let i = 0; i < silverRolls; i++) {
    const genotype = generateGenotype(silverProfile, silverRng);
    const phenotype = calculateBreedPhenotype(genotype, silverProfile, silverRng);
    note(phenotype, genotype);
    tally(silver, phenotype.colorName);
  }
  const silverScale = (carrierPercent / 100) * 0.88;
  for (const name of [...silverNames, ...sealModifierNames]) {
    checks.push(
      check(`silver stream ${name}`, silver.get(name) ?? 0, silverRolls, silverPopulation[name], silverScale, shadeCap),
    );
  }
  checks.push(
    check(
      'silver stream hidden on chestnut',
      sum(silver, chestnutNames),
      silverRolls,
      silverPopulation.hiddenChestnut,
      silverScale,
      shadeCap,
    ),
  );
  checks.push(
    check(
      'silver stream hidden on palomino',
      sum(silver, palominoNames),
      silverRolls,
      silverPopulation.hiddenPalomino,
      silverScale,
      shadeCap,
    ),
  );

  // One fixed genotype per silver color: the stored shade.
  const colorShades = {};
  for (const [colorName, loci] of Object.entries(silverGenotypes)) {
    const genotype = {
      ...generateGenotype(silverProfile, seededRng(1)),
      ...loci,
      D_Dun: 'nd2/nd2',
      G_Gray: 'g/g',
      Z_Silver: 'Z/n',
    };
    const rng = seededRng(seed[silverSeedKey[colorName]]);
    const shades = new Map();
    let wrongName = 0;
    for (let i = 0; i < colorRolls; i++) {
      const phenotype = calculateBreedPhenotype(genotype, source, rng);
      note(phenotype, genotype);
      if (phenotype.colorName !== colorName) {
        wrongName++;
      }
      tally(shades, phenotype.shade);
    }
    colorShades[colorName] = { shades, wrongName };
    const colorScale = (silverPopulation[colorName] * carrierPercent * 0.88) / 100;
    for (const [shadeKey, share] of Object.entries(silverShadeShare[colorName])) {
      checks.push(
        check(`${colorName} shade ${shadeKey}`, shades.get(shadeKey) ?? 0, colorRolls, share, colorScale, shadeCap),
      );
    }
  }

  return {
    checks,
    flags,
    allNames,
    wrongCreamNames,
    carriers,
    homozygous,
    greys,
    greyMismatch,
    smoky,
    colorShades,
  };
}

// ---- jest tests ----
const problems = list =>
  list
    .filter(entry => entry.deviation > entry.tolerance)
    .map(
      entry =>
        `${entry.label}: measured ${(entry.measured * 100).toFixed(4)}% of its population, expected ${(entry.expected * 100).toFixed(4)}%, off by ${entry.deviation.toFixed(4)} points of the breed (allowed ${entry.tolerance.toFixed(4)})`,
    );
const only = (checks, prefix) => checks.filter(entry => entry.label.startsWith(prefix));

describe('Swedish Warmblood Silver and the unchanged colors (Equoria-me7mk)', () => {
  let run;
  beforeAll(() => {
    run = runStreams(profile, seeds);
  }, 600000);

  it('reads the Swedish Warmblood seed', () => {
    expect(parsed.defaultTrait).toBe('Dressage');
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n', 'Z/n']);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
  });

  it('makes about 1 in 200 founders Silver carriers (hidden ones counted), never Z/Z', () => {
    expect(run.homozygous).toBe(0);
    expect(problems(only(run.checks, 'Silver carriers'))).toEqual([]);
    expect(run.carriers).toBeGreaterThan(0);
  });

  it('shows Silver on about 0.3158 percent of founders, split over the seven Silver colors by the seed', () => {
    expect(problems(only(run.checks, 'family Silver'))).toEqual([]);
    expect(problems(only(run.checks, 'silver stream'))).toEqual([]);
  });

  it('rolls the shades of every Silver color by the seed sets', () => {
    expect(problems(run.checks.filter(entry => /^Silver .* shade /.test(entry.label)))).toEqual([]);
    for (const [colorName, { shades, wrongName }] of Object.entries(run.colorShades)) {
      expect(wrongName).toBe(0);
      expect([...shades.keys()].sort()).toEqual(Object.keys(silverShadeShare[colorName]).sort());
    }
  });

  it('keeps the Bay, Chestnut, Black, Grey and Seal Brown families and their shades (old share x 0.995 off Silver)', () => {
    expect(problems(run.checks.filter(entry => /^(family|shade) /.test(entry.label)))).toEqual([]);
  });

  it('keeps the seal brown shares, and the named Seal Buckskin modifier on every stream', () => {
    expect(problems(only(run.checks, 'seal stream'))).toEqual([]);
    expect(problems(only(run.checks, 'buckskin stream Seal Buckskin'))).toEqual([]);
    expect(problems(only(run.checks, 'family Seal Buckskin'))).toEqual([]);
    expect(problems(only(run.checks, 'silver stream Seal Buckskin'))).toEqual([]);
  });

  it('keeps the Buckskin, Palomino and Smoky Black families on streams of their own', () => {
    expect(problems(only(run.checks, 'buckskin stream'))).toEqual([]);
    expect(problems(only(run.checks, 'palomino stream'))).toEqual([]);
    expect([...run.smoky.keys()]).toEqual(['Smoky Black']);
  });

  it('rolls the Grey names and rolls no spotting, dun, roan or white', () => {
    expect(run.greyMismatch).toBe(0);
    expect([...run.flags]).toEqual([]);
  });

  it('gives a name of two Creams only to a horse with two Creams, and the right one for its genes', () => {
    expect([...run.wrongCreamNames]).toEqual([]);
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual([
      'Cremello',
      'Perlino',
      'Seal Perlino',
      'Silver Perlino',
      'Silver Smoky Cream',
      'Smoky Cream',
      'Wild Perlino',
    ]);
  });

  it('gives only the names listed above, on every allowed genotype', () => {
    expect([...run.allNames].every(name => everyName.includes(name))).toBe(true);
    const found = new Set();
    const rng = seededRng(20261222921);
    const allowed = profile.allowedAlleles;
    for (const E of allowed.E_Extension) {
      for (const A of allowed.A_Agouti) {
        for (const Cr of allowed.Cr_Cream) {
          for (const G of allowed.G_Gray) {
            for (const Z of allowed.Z_Silver) {
              const genotype = { E_Extension: E, A_Agouti: A, Cr_Cream: Cr, D_Dun: 'nd2/nd2', G_Gray: G, Z_Silver: Z };
              for (let i = 0; i < 150; i++) {
                found.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
              }
            }
          }
        }
      }
    }
    expect([...found].sort()).toEqual(everyName);
  });

  it('changes no other locus and no other allowed pair', () => {
    const { Z_Silver: silverAllowed, ...otherAllowed } = profile.allowedAlleles;
    expect(silverAllowed).toEqual(['n/n', 'Z/n']);
    expect(otherAllowed).toEqual({
      E_Extension: ['e/e', 'E/e', 'E/E'],
      A_Agouti: ['a/a', 'A/a', 'A/A', 'A/At', 'At/At', 'At/a', 'A+/A+', 'A+/a', 'A+/A', 'A+/At'],
      Cr_Cream: ['n/n', 'n/Cr', 'Cr/Cr'],
      D_Dun: ['nd1/nd1', 'nd1/nd2', 'nd2/nd2'],
      Ch_Champagne: ['n/n'],
      G_Gray: ['g/g', 'G/g'],
      Rn_Roan: ['rn/rn'],
      W_DominantWhite: ['w/w'],
      TO_Tobiano: ['to/to'],
      O_FrameOvero: ['n/n'],
      SB1_Sabino1: ['n/n'],
      SW_SplashWhite: ['n/n'],
      LP_LeopardComplex: ['lp/lp'],
      PATN1_Pattern1: ['patn1/patn1'],
      EDXW: ['n/n'],
      MFSD12_Mushroom: ['N/N'],
      Prl_Pearl: ['n/n'],
      BR1_Brindle1: ['n/n'],
    });
    const { Z_Silver: silverWeights, ...otherWeights } = profile.alleleWeights;
    expect(silverWeights).toEqual({ 'n/n': 0.995, 'Z/n': 0.005 });
    expect(otherWeights.E_Extension).toEqual({ 'e/e': 0.28, 'E/e': 0.45, 'E/E': 0.27 });
    expect(otherWeights.A_Agouti).toEqual({
      'a/a': 0.2,
      'A/a': 0.3802,
      'A/A': 0.2028,
      'A/At': 0.1024,
      'At/At': 0.0128,
      'At/a': 0.096,
      'A+/A': 0.002,
      'A+/a': 0.0038,
    });
    expect(otherWeights.Cr_Cream).toEqual({ 'n/n': 0.97, 'n/Cr': 0.029, 'Cr/Cr': 0.001 });
    expect(otherWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(otherWeights.G_Gray).toEqual({ 'g/g': 0.88, 'G/g': 0.12 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.08, pangare: 0.05, rabicano: 0.04 });
  });

  it('holds the shade sets: the seven older colors as they were, the five Silver colors as listed', () => {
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
    expect(profile.shadeBias['Smoky Black']).toEqual({ standard: 1 });
    expect(profile.shadeBias['Silver Bay']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Silver Black']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Silver Buckskin']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Silver Seal']).toEqual({ light: 0.333, standard: 0.333, dark: 0.333 });
    expect(profile.shadeBias['Silver Smoky Black']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(Object.keys(profile.shadeBias)).toHaveLength(21);
  });
});
