/**
 * Belarusian Harness Horse coat colors (Equoria-m0yjs, rare golden starters Equoria-2oe5m, Q-DESK-793 A). Targets are game
 * estimates, never observations, never shown to players.
 *
 * Old contract (Equoria-m0yjs): no Cream at all (Cr_Cream n/n only); the coats were Bay, seven Seal Brown shades, Chestnut,
 * Black and four dun coats (Bay Dun, Red Dun, Grulla, Seal Dun), with the bead's unknown 6% spread in proportion (Bay 38.30,
 * Chestnut 24.47, Black 14.89, Dun 22.34 of every 100 horses).
 * New ruling (Q-DESK-793 A, with Q-DESK-719): the breed's own accounts name a golden coat with black points and a golden
 * coat with a pale mane but give no horses and no rate, so the breed gets rare golden starters, palomino about 1 in 400 and
 * buckskin about 1 in 200, and foals can still inherit them. One Cream copy independent of base, n/Cr 0.0125 (1 in 80
 * founders, no double copy). A single Cream rate fixes palomino : buckskin near chestnut : bay, so 0.0125 is the closest
 * fit: Palomino 0.3060 (target 0.25) and Buckskin 0.4171 (0.4788 with Seal Buckskin; target 0.5). Nothing else moves: the
 * base mix, Dun (D/nd2 0.2234, Q-DESK-716), Seal Brown (20% At) and every white-marking value are unchanged.
 *
 * Colors by name (the engine names them): Standard, Golden, Blood, Copper, Mahogany and Honey Bay; six Seal Brown shades;
 * five Chestnut names (Dark and Liver Chestnut share one shade key); Nonfading and Fading Black; Bay Dun, Red Dun, Grulla and
 * Seal Dun; and the Cream coats Classic, Golden, Light, Dark, Chocolate and Isabella Palomino, Classic, Golden, Buttermilk
 * and Copper Buckskin, Seal Buckskin, Smoky Black, Dunalino, Dunskin, Seal Brown Dunskin and Smoky Grulla. The breed carries
 * no Grey, Roan, Silver, Champagne, pinto or white gene, so none of those ever rolls.
 * Every share below is a hard-coded percent of the whole breed (or of the family on a forced stream), enumerated over every
 * E, A, Cr and D genotype through the real namer with the engine's own shade slots (the 10,000-slot scale for the Bay,
 * Chestnut, Black, Palomino and Buckskin maps; 7 equal Seal Brown slots), never read from the seed. Arithmetic: E_ is 0.6849,
 * of which a/a 0.28 is Black, At/At and At/a 0.0928 Seal Brown and the other 0.6272 Bay; dun D/nd2 is 0.2234; Cream n/Cr is
 * 0.0125. Plain Bay = 0.6849 x 0.6272 x 0.7766 x 0.9875 = 32.9433 over its six shades; Palomino = 0.3151 x 0.7766 x 0.0125 =
 * 0.3060; Buckskin = 0.6849 x 0.6272 x 0.7766 x 0.0125 = 0.4171; Seal Buckskin = 0.6849 x 0.0928 x 0.7766 x 0.0125 = 0.0617.
 * Every shade check is capped at 0.15 points and every family check at 0.3, each at 4.2 sampling deviations of its own
 * share (the cap binds only for shares above about 15%, where it is still 4.09 deviations).
 *
 * Coverage table (every family with a shadeBias entry in the seed; rolls; tolerances in points; "worst other" is the largest
 * deviation in sampling deviations over six other seeds, offsets 11..66 added to every seed, and offset 0, against 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                      tolerance       sd multiple  worst other
 *   Bay                 32.9433%       whole-breed shade, 6 shades (1.0M)  0.0535-0.1500  4.09-4.20    2.10
 *   Chestnut            24.1647%       whole-breed shade, 5 names (1.0M)   0.0542-0.1122  4.20         2.22
 *   Seal Brown           4.8741%       whole-breed shade, 7 names (1.0M)   0.0349         4.20         2.22
 *   Black               14.7069%       whole-breed shade, 2 shades (1.0M)  0.0759-0.1331  4.20         1.46
 *   Bay Dun              9.4766%       whole-breed name, standard only     0.1230         4.20         2.10 (in the Bay row)
 *   Red Dun              6.9513%       whole-breed name, standard only     0.1068         4.20         2.90
 *   Grulla               4.2306%       whole-breed name, standard only     0.0845         4.20         1.67
 *   Palomino             0.3060%       whole-breed, 6 names (1.0M)         0.0052-0.0137  4.20         2.04
 *                                      forced loci, within family (2.0M)   0.0647-0.1417  4.20         2.70
 *   Buckskin             0.4171%       whole-breed, 4 names (1.0M)         0.0086-0.0182  4.20         2.73
 *                                      forced loci, within family (2.0M)   0.0891-0.1477  4.20         1.66
 *   Smoky Black          0.1862%       whole-breed name and 1 shade (1M)  0.0181 / 0.0128  4.20       2.62
 *                                      forced loci, within family (2.0M)   0.1485         4.20         2.66
 *   (no shadeBias entry) Seal Dun 1.4022% (0.0494), Seal Buckskin, Dunalino, Dunskin, Seal Brown Dunskin and Smoky Grulla
 *   (0.0056-0.0145) are named checks on the whole-breed stream; worst other 3.31 (Seal Brown Dunskin, 0.0177%). Palomino,
 *   Buckskin and Smoky Black are under 5% of founders and get a forced-loci within-family stream; the engine's own shade is
 *   proved equal to the direct roll by a lockstep of 30,000 real horses per family (zero mismatches). Whole-breed family
 *   checks (cap 0.3, 4.2 sd): Bay 0.1974, Seal Brown 0.0904, Chestnut 0.1798, Black 0.1488, Dun 0.1749, Palomino 0.0232,
 *   Buckskin 0.0271, every Cream coat 0.0467, worst other 1.93.
 *   Genotype shares on the whole stream, 4.2 sampling deviations (0.3 points at most): Chestnut carriers (e/e) 31.51%, E/e
 *   30%, E/E 38.49%, Dun carriers 22.34%, Cream carriers 1.25%; worst other 2.07. Largest deviation anywhere: 3.31 of 4.2.
 * Every seal brown name the real namer can produce (33 besides the plain family, enumerated over its coat loci in a test)
 * has its own check: Seal Dun, Seal Buckskin and Seal Brown Dunskin roll at their shares, the other 30 never roll.
 * Runtime: 89.5 s for this file (Jest time, measured through the test lock); beforeAll limit 300 s.
 * Seeds: whole-breed 20261501, forced 20261502-20261504 (arbitrary, fixed before any run; none was chosen to pass).
 *
 * Documented cost: palomino and buckskin cannot both hit their targets with one independent Cream rate (see above), and the
 * real breed's color frequencies are unpublished; the odds are the owner's. Head and leg white, the full dun share and the
 * open-standard variants stay unverified (Dot's sources give no number), so they are not touched.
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
import { dilutedColorName, familyShadeName, getBaseColor } from '../services/coatColorNaming.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Belarusian Harness Horse.txt');
const wholeRolls = 1000000;
const forcedRolls = 2000000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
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
const wholeSeed = 20261501;
// Families under 5% of founders, each on its own forced-loci stream (shade share within the family, in percent).
const forcedBase = { G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2', Cr_Cream: 'n/Cr' };
const forcedStreams = [
  {
    family: 'Palomino',
    seed: 20261502,
    loci: { ...forcedBase, E_Extension: 'e/e', A_Agouti: 'a/a' },
    shares: { standard: 35, golden: 25, light: 15, dark: 12, chocolate: 8, isabella: 5 },
  },
  {
    family: 'Buckskin',
    seed: 20261503,
    loci: { ...forcedBase, E_Extension: 'E/e', A_Agouti: 'A/a' },
    shares: { standard: 45, golden: 28, cream: 17, copper: 10 },
  },
  {
    family: 'Smoky Black',
    seed: 20261504,
    loci: { ...forcedBase, E_Extension: 'E/e', A_Agouti: 'a/a' },
    shares: { standard: 100 },
  },
];
// Percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 16.0071 },
  { names: ['Golden Bay'], percent: 2.9401 },
  { names: ['Blood Bay'], percent: 3.9201 },
  { names: ['Copper Bay'], percent: 2.9401 },
  { names: ['Mahogany Bay'], percent: 5.2268 },
  { names: ['Honey Bay'], percent: 1.6334 },
  { names: ['Wild Bay'], percent: 0.2756 },
  { names: ['Standard Chestnut'], percent: 7.0078 },
  { names: ['Red Chestnut'], percent: 7.7327 },
  { names: ['Light Chestnut'], percent: 2.6581 },
  { names: ['Golden Chestnut'], percent: 1.6915 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.0746 },
  { names: ['Nonfading Black'], percent: 11.3243 },
  { names: ['Fading Black'], percent: 3.3826 },
  ...sealNames.map(name => ({ names: [name], percent: 0.8124 })),
  { names: ['Bay Dun'], percent: 9.4766 },
  { names: ['Red Dun'], percent: 6.9513 },
  { names: ['Grulla'], percent: 4.2306 },
  { names: ['Seal Dun'], percent: 1.4022 },
  { names: ['Classic Palomino'], percent: 0.0985 },
  { names: ['Golden Palomino'], percent: 0.0704 },
  { names: ['Light Palomino'], percent: 0.0422 },
  { names: ['Dark Palomino'], percent: 0.0338 },
  { names: ['Chocolate Palomino'], percent: 0.0225 },
  { names: ['Isabella Palomino'], percent: 0.0141 },
  { names: ['Classic Buckskin'], percent: 0.1712 },
  { names: ['Golden Buckskin'], percent: 0.1065 },
  { names: ['Buttermilk Buckskin'], percent: 0.0647 },
  { names: ['Copper Buckskin'], percent: 0.038 },
  { names: ['Seal Buckskin'], percent: 0.0568 },
  { names: ['Smoky Black'], percent: 0.1713 },
  { names: ['Dunalino'], percent: 0.081 },
  { names: ['Dunskin'], percent: 0.1104 },
  { names: ['Seal Brown Dunskin'], percent: 0.0163 },
  { names: ['Smoky Grulla'], percent: 0.0493 },
];
// Smoky Black keeps its name and stores its one Standard shade (all of 0.1713; Q-DESK-808 A).
const smokyShades = [{ shade: 'standard', percent: 0.1713 }];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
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
const doubleCreamDunNames = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const familyShareTargets = [
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'],
    percent: 32.9433,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.8741 },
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
    percent: 24.1647,
  },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 14.7069 },
  {
    // Dun carriers 22.34 less the seal brown ones with two Creams, which are named Seal Perlino:
    // 22.34 x 0.6849 (E_) x 0.0928 (At/At, At/a) x 0.001 = 0.00142.
    label: 'Dun (every coat named for it)',
    names: [
      'Bay Dun',
      'Red Dun',
      'Grulla',
      'Seal Dun',
      'Dunalino',
      'Dunskin',
      'Seal Brown Dunskin',
      'Smoky Grulla',
      ...doubleCreamDunNames,
    ],
    percent: 22.33858,
  },
  { label: 'Palomino (all six shades)', names: palominoNames, percent: 0.2814 },
  { label: 'Buckskin (all four shades)', names: buckskinNames, percent: 0.3805 },
  {
    label: 'Every Cream coat',
    names: [
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
      'Smoky Black',
      'Dunalino',
      'Dunskin',
      'Seal Brown Dunskin',
      'Smoky Grulla',
      ...doubleCreamNames,
    ],
    percent: 1.25,
  },
];
const genotypeShareTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 31.51 },
  { label: 'Chestnut carrier E/e', percent: 30 },
  { label: 'No Chestnut gene E/E', percent: 38.49 },
  { label: 'Dun carriers', percent: 22.34 },
  { label: 'Cream carriers', percent: 1.25 },
  { label: 'Two Creams (Cr/Cr)', percent: 0.1 },
];
// Every seal brown name the real namer can produce besides the plain family (Seal Brown, named by shade): the four the
// breed's Dun and Cream genes roll, and all the rest, which it has no gene for. The namer lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Brown Dunskin', 'Seal Buckskin', 'Seal Dun', 'Seal Perlino'];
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
const knownNames = new Set([...shadeTargets.flatMap(target => target.names), 'Wild Buckskin']);

describe('Belarusian Harness Horse coat colors (Equoria-m0yjs, Equoria-2oe5m)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let doubleCream = 0;
  const flags = new Set();
  const genotypeCounts = { 'e/e': 0, 'E/e': 0, 'E/E': 0, dun: 0, cream: 0 };
  const shadeCounts = new Map();
  const smokyShadeCounts = new Map();
  const forced = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(
      readFileSync(breedFile, 'utf8'),
      'Belarusian Harness Horse.txt',
    ));
    const shadeRng = seededRng(wholeSeed);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      genotypeCounts[genotype.E_Extension]++;
      if (genotype.D_Dun.includes('D')) {
        genotypeCounts.dun++;
      }
      if (genotype.Cr_Cream.includes('Cr')) {
        genotypeCounts.cream++;
      }
      if (genotype.Cr_Cream === 'Cr/Cr') {
        doubleCream++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const flag of [
        'isWhite',
        'isBrindle',
        'isGrey',
        'isRoan',
        'isAppaloosa',
        'hasTobiano',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Smoky Black') {
        smokyShadeCounts.set(phenotype.shade, (smokyShadeCounts.get(phenotype.shade) ?? 0) + 1);
      }
    }
    for (const { family, seed, loci } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds
      // the direct roll. Equal names and shades prove the direct stream is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const direct = familyShadeName(family, selectShade(family, profile.shadeBias, 0, twinRng), 0);
        if (phenotype.shade !== direct.shade || phenotype.colorName !== direct.colorName) {
          mismatches++;
        }
      }
      forced.set(family, { tallies, mismatches });
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Belarusian Harness Horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Belarusian Harness Horse');
    expect(offList).toBe(0);
  });

  it('carries Cream at 1 in 80 founders, 1 in 1,000 with two copies, and keeps every other starting list as it was', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.9875, 'n/Cr': 0.0115, 'Cr/Cr': 0.001 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3151, 'E/e': 0.3, 'E/E': 0.3849 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.2234, 'nd2/nd2': 0.7766 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3168,
      'A/A': 0.2028,
      'A/At': 0.1024,
      'At/At': 0.0128,
      'At/a': 0.08,
      'A+/A': 0.002,
      'A+/a': 0.0032,
    });
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.allowedAlleles.Ch_Champagne).toEqual(['n/n']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });

  it('keeps the white markings and the other modifiers exactly as they were (no research direction yet)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.18, strip: 0.1, blaze: 0.04, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.maxLegsMarked).toBe(4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0.05 });
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
    expect(profile.shadeBias.Black).toEqual({ standard: 0.77, faded: 0.23 });
    expect(profile.shadeBias.Palomino).toEqual({
      standard: 0.35,
      golden: 0.25,
      light: 0.15,
      dark: 0.12,
      chocolate: 0.08,
      isabella: 0.05,
    });
    expect(profile.shadeBias.Buckskin).toEqual({ standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 });
    expect(profile.shadeBias['Smoky Black']).toEqual({ standard: 1 });
    expect(profile.shadeBias['Bay Dun']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Red Dun']).toEqual({ light: 0.4, standard: 0.3, dark: 0.3 });
    expect(profile.shadeBias.Grulla).toEqual({ light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 });
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['chocolate', 'dark', 'light', 'mahogany', 'standard', 'black'].sort(),
    );
    expect(Object.keys(profile.shadeBias).sort()).toEqual(
      [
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
      ].sort(),
    );
  });

  const genotypeShare = label =>
    ({
      'Chestnut carriers (e/e)': genotypeCounts['e/e'],
      'Chestnut carrier E/e': genotypeCounts['E/e'],
      'No Chestnut gene E/E': genotypeCounts['E/E'],
      'Dun carriers': genotypeCounts.dun,
      'Cream carriers': genotypeCounts.cream,
      'Two Creams (Cr/Cr)': doubleCream,
    })[label] / wholeRolls;

  it('rolls the genotype shares at the seed weights: Chestnut pair, Dun carriers and the rare Cream copy', () => {
    for (const { label, percent } of genotypeShareTargets) {
      const limit = shareTolerance(percent, wholeRolls, familyCap);
      expect([label, Math.abs(genotypeShare(label) * 100 - percent) < limit]).toEqual([label, true]);
    }
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats, every named coat appears, and no Grey, Roan, white or pinto gene ever shows', () => {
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

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(shadeCounts.has('Wild Bay')).toBe(true);
  });

  it('rolls every coat name and shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it("rolls Smoky Black's one shade within tolerance of the family's slot split", () => {
    for (const { shade, percent } of smokyShades) {
      const share = ((smokyShadeCounts.get(shade) ?? 0) / wholeRolls) * 100;
      expect([shade, Math.abs(share - percent) < shareTolerance(percent, wholeRolls, shadeCap)]).toEqual([shade, true]);
    }
  });

  it('rolls each family within its tolerance (Bay, Seal Brown, Chestnut, Black, Dun, Palomino, Buckskin, every Cream coat)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('keeps each Bay, Chestnut and Black shade tolerance below the shift a 0.05 change of its own weight causes', () => {
    const familyPercent = { Bay: 32.9433, Chestnut: 24.1647, Black: 14.7069 };
    const pairs = [
      ['Bay', 'standard', 16.1422],
      ['Bay', 'light', 2.9649],
      ['Bay', 'blood', 3.9532],
      ['Bay', 'copper', 2.9649],
      ['Bay', 'dark', 5.2709],
      ['Bay', 'honey', 1.6472],
      ['Chestnut', 'standard', 7.0078],
      ['Chestnut', 'medium', 7.7327],
      ['Chestnut', 'light', 2.6581],
      ['Chestnut', 'golden', 1.6915],
      ['Chestnut', 'dark', 5.0746],
      ['Black', 'standard', 11.3243],
      ['Black', 'faded', 3.3826],
    ];
    for (const [family, key, percent] of pairs) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const weight = weights[key];
      const own = (familyPercent[family] * weight) / total;
      const up = Math.abs((familyPercent[family] * (weight + 0.05)) / (total + 0.05) - own);
      const down = Math.abs((familyPercent[family] * (weight - 0.05)) / (total - 0.05) - own);
      const limit = shareTolerance(percent, wholeRolls, shadeCap);
      expect([family, key, limit < Math.min(up, down)]).toEqual([family, key, true]);
    }
  });

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does, and rolls its shades within 0.15 points on a forced-loci stream',
    (family, stream) => {
      const result = forced.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(stream.shares).sort());
      for (const [key, percent] of Object.entries(stream.shares)) {
        const share = ((result.tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        // a family with one shade (Smoky Black, Q-DESK-808 A) has a zero tolerance: every horse stores that shade
        const within = percent === 100 ? share === 100 : Math.abs(share - percent) < limit;
        expect([key, within]).toEqual([key, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...smokyShades.map(({ shade, percent }) => [shade, deviationsInTolerance(percent, wholeRolls, shadeCap)]),
      ...genotypeShareTargets.map(({ label, percent }) => [
        label,
        deviationsInTolerance(percent, wholeRolls, familyCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('rolls the seal brown modifiers it does have by their own names (Dun, one Cream, both, two Creams)', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Dunskin', 'Seal Buckskin', 'Seal Dun', 'Seal Perlino']);
    near(['Seal Dun'], 1.4022, shadeCap);
    near(['Seal Buckskin'], 0.0568, shadeCap);
    near(['Seal Brown Dunskin'], 0.0163, shadeCap);
    near(['Seal Perlino'], 0.0064, shadeCap);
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
  });
});
// throwaway: run by name for Equoria-lvdh1
