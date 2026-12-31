/**
 * Henson horse founder colors (Equoria-tq7xh, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): D_Dun D/D 0.25, D/nd1 0.20, D/nd2 0.20, nd1/nd1 0.10, nd1/nd2 0.10, nd2/nd2 0.15 (Dun carriers
 * D/D + D/nd1 + D/nd2 = 65%, non-Dun 35%). Founder shares then: Bay Dun 36.7536, Red Dun 12.35, Grulla 7.41, Seal Dun 5.2364,
 * Bay 19.7904, Chestnut 6.65, Black 3.99, Seal Brown 2.8196, Buckskin 1.0416, Palomino 0.35, Smoky Black 0.21, Seal Buckskin
 * 0.1484, Dunskin 1.9344, Dunalino 0.65, Smoky Grulla 0.39, Seal Brown Dunskin 0.2756 (percent of the whole breed).
 * New contract: D/D 0.30 and nd2/nd2 0.10; D/nd1, D/nd2, nd1/nd1 and nd1/nd2 do not move, so Dun carriers are 70% and non-Dun
 * 30% (nd1 and nd2 are not Dun). Every other locus, the markings, patterns, modifiers and shades are unchanged. Founder shares now
 * (hand arithmetic, E_ 0.80, Agouti black 0.15 / Seal Brown 0.106 / Bay 0.744, Cream n/Cr 0.05, Dun 0.70): Bay Dun 39.5808,
 * Red Dun 13.3, Grulla 7.98, Seal Dun 5.6392, Bay 16.9632, Chestnut 5.7, Black 3.42, Seal Brown 2.4168, Buckskin 0.8928,
 * Palomino 0.3, Smoky Black 0.18, Seal Buckskin 0.1272, Dunskin 2.0832, Dunalino 0.7, Smoky Grulla 0.42, Seal Brown Dunskin 0.2968.
 * Evidence: the IFCE selection programme SIRE-2024-HEN records 49-57 Henson births a year in 2017-2022 (p.8) and only 2-3 plain
 * Bay (non-Dun) births a year, about 5% (p.11), with zero as the goal. The game's 35% non-Dun is too common, so Dun takes one 5-point
 * step per Q-DESK-682 B, never to a quoted number.
 *
 * Colors by name: the Dun family (Bay Dun, Red Dun, Grulla, Seal Dun and, with one Cream copy, Dunskin, Dunalino, Smoky Grulla,
 * Seal Brown Dunskin), and the non-Dun Chestnut, Black, Bay shades, Seal Brown shades, Buckskin shades, Palomino shades, Smoky Black
 * and Seal Buckskin. The profile has no gene for Grey, Roan, a second Cream copy, Silver, Champagne, Pearl, a pattern or white, so
 * none of them rolls; every seal brown modifier name the namer has but the profile cannot make has its own never-rolls check, and
 * the three it can make (Seal Dun, Seal Buckskin, Seal Brown Dunskin) have a named share check.
 *
 * Every expected share is a hard-coded percent of its stream, worked by hand from the weights (above; Bay shades 0.3/0.4/0.3,
 * Buckskin 0.3/0.4/0.3, Palomino 0.3/0.4/0.3, Seal Brown 1/6 each) and never read from the seed. A tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a shade or a rare colour and 0.3 for a family or a single-name colour above
 * about 7%. The Dun-carrier, D/D and nd2/nd2 genotype shares use a fixed 0.3 points (5.48, 5.48 and 8.37 deviations).
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; all numbers measured by script):
 *   family (shadeBias) founder share  stream (rolls, seed)                     tolerance (points)             sd multiple
 *   Bay Dun            39.5808%       whole breed (700k, 20267101)             0.2455                         4.20
 *   Red Dun            13.3000%       whole breed                              0.1705                         4.20
 *   Grulla              7.9800%       whole breed                              0.1360                         4.20
 *   Bay                16.9632%       whole breed, 3 shades                    Standard 0.1262, Golden and
 *                                                                              Mahogany 0.1103; family 0.1884 4.20
 *   Seal Brown          2.4168%       forced loci within family (880k,         each of 7 shades 0.1500        4.02
 *                                     20267103): E/e 0.45 and E/E 0.35, At/a 0.09 and At/At 0.016, Cr n/n, nd/nd only
 *   Buckskin            0.8928%       Cream carrier stream (600k, 20267102):   Golden 0.1396, Classic and
 *                                     Cr forced n/Cr, all else as seeded       Buttermilk 0.1221, family 0.2077 4.20
 *   Palomino            0.3000%       Cream carrier stream                     Light and Dark 0.0721,
 *                                                                              Golden 0.0830, family 0.1288   4.20
 *   Smoky Black         0.1800%       Cream carrier stream                     0.1010                         4.20
 *   Not a shadeBias family but checked by name: Seal Dun 5.6392 (whole, 0.1158), Chestnut 5.7 (whole, 0.1164), Black 3.42 (whole,
 *   0.0912), Dun family 70 and non-Dun 30 (whole, 0.2300), Dunskin 2.0832 (Cream stream 41.664%, 0.2673), Dunalino (14%, 0.1881),
 *   Smoky Grulla (8.4%, 0.15), Seal Buckskin (2.544%, 0.0854), Seal Brown Dunskin (5.936%, 0.1281); all 4.20 except Smoky Grulla 4.19.
 *   Worst deviation of any share check: the committed seeds
 *   peak at 1.87 sampling deviations (whole 1.40 Red Dun, Cream stream 1.87 Dark Palomino, Seal Brown stream 1.30 Light Seal Brown). Over five other
 *   seed offsets (11, 22, 33, 44, 55 added to each seed) the worst is 3.16 sampling deviations (Dark Seal Brown, offset 11, against a
 *   limit of 4.02 on that stream); the worst of the whole-breed and Cream streams is 2.24 (Black) and 2.14 (Smoky Grulla). The
 *   largest genotype-share miss over those offsets is 0.096 points (Dun carriers), against 0.3. The seeds are fixed arbitrary
 *   values, never picked until a test passed. Runtime about 85 s the whole file (beforeAll timeout about 2x measured).
 *   A 0.05 move of D/D moves Dun carriers by 5 points, more than 20 deviations of the 0.23 point tolerance.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves 30% non-Dun against about 5% plain Bay births in the IFCE
 * programme; further steps await Stacey's answer. The programme's colour census is not published, so no number is a target.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Henson horse.txt');
const wholeRolls = 700000;
const creamRolls = 600000;
const sealRolls = 1013000;
const wholeSeed = 20267101;
const creamSeed = 20267102;
const sealSeed = 20267103;
const genotypeTolerance = 0.3;
const sigmas = 4.2;
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const bayNames = ['Golden Bay', 'Standard Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const buckskinNames = [
  'Golden Buckskin',
  'Classic Buckskin',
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
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
// Two Creams: rare on the whole breed, so they may appear there and are proven from the genes.
const doubleCreamDunNames = ['Cremello Dun', 'Perlino Dun', 'Smoky Cream Dun'];
const doubleCreamPlainNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const dunNames = [
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Seal Dun',
  'Dunskin',
  'Dunalino',
  'Smoky Grulla',
  'Seal Brown Dunskin',
  ...doubleCreamDunNames,
];
const nonDunNames = [
  ...bayNames,
  ...chestnutNames,
  'Nonfading Black',
  'Fading Black',
  ...sealNames,
  ...buckskinNames,
  ...palominoNames,
  'Smoky Black',
  'Seal Buckskin',
  ...doubleCreamPlainNames,
];
const knownNames = new Set([...dunNames, ...nonDunNames]);
// Seal brown modifier names this breed's own seed genes can roll (D_Dun and Cr_Cream). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin', 'Seal Perlino'];
// Seal brown names the namer has but the Henson profile cannot make (no Roan, Champagne, Silver or Pearl).
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
// Percent of each stream, hard-coded (see the header for the arithmetic); cap in points.
const wholeTargets = [
  { names: ['Bay Dun'], percent: 39.5808, cap: 0.3 },
  { names: ['Red Dun'], percent: 13.3, cap: 0.3 },
  { names: ['Grulla'], percent: 7.98, cap: 0.3 },
  { names: ['Seal Dun'], percent: 5.6392, cap: 0.3 },
  { names: ['Standard Bay'], percent: 8.2427, cap: 0.15 },
  { names: ['Golden Bay'], percent: 1.514, cap: 0.15 },
  { names: ['Mahogany Bay'], percent: 2.6915, cap: 0.15 },
  { names: ['Blood Bay'], percent: 2.0186, cap: 0.15 },
  { names: ['Copper Bay'], percent: 1.514, cap: 0.15 },
  { names: ['Honey Bay'], percent: 0.8411, cap: 0.15 },
  { names: ['Wild Bay'], percent: 0.1414, cap: 0.15 },
  { names: bayNames, percent: 16.9632, cap: 0.3 },
  { names: ['Standard Chestnut'], percent: 1.653, cap: 0.15 },
  { names: ['Red Chestnut'], percent: 1.824, cap: 0.15 },
  { names: ['Light Chestnut'], percent: 0.627, cap: 0.15 },
  { names: ['Golden Chestnut'], percent: 0.399, cap: 0.15 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.197, cap: 0.15 },
  { names: chestnutNames, percent: 5.7, cap: 0.3 },
  { names: ['Nonfading Black'], percent: 1.71, cap: 0.15 },
  { names: ['Fading Black'], percent: 1.71, cap: 0.15 },
  { names: ['Nonfading Black', 'Fading Black'], percent: 3.42, cap: 0.3 },
  // Dun carriers 70, others 30. A seal brown Dun carrier with two Creams is named Seal Perlino, so it counts with the others:
  // 70 x 0.8 (E_) x 0.106 (At/At, At/a) x 0.001 = 0.005936.
  { names: dunNames, percent: 69.994064, cap: 0.3 },
  { names: nonDunNames, percent: 30.005936, cap: 0.3 },
];
const creamTargets = [
  { names: ['Golden Buckskin'], percent: 4.958, cap: 0.15 },
  { names: ['Classic Buckskin'], percent: 7.9682, cap: 0.15 },
  { names: ['Buttermilk Buckskin'], percent: 3.0102, cap: 0.15 },
  { names: ['Copper Buckskin'], percent: 1.7707, cap: 0.15 },
  { names: ['Wild Buckskin'], percent: 0.1488, cap: 0.15 },
  { names: buckskinNames, percent: 17.856, cap: 0.3 },
  { names: ['Light Palomino'], percent: 0.9, cap: 0.15 },
  { names: ['Golden Palomino'], percent: 1.5, cap: 0.15 },
  { names: ['Dark Palomino'], percent: 0.72, cap: 0.15 },
  { names: ['Classic Palomino'], percent: 2.1, cap: 0.15 },
  { names: ['Chocolate Palomino'], percent: 0.48, cap: 0.15 },
  { names: ['Isabella Palomino'], percent: 0.3, cap: 0.15 },
  { names: palominoNames, percent: 6, cap: 0.3 },
  { names: ['Smoky Black'], percent: 3.6, cap: 0.15 },
  { names: ['Dunskin'], percent: 41.664, cap: 0.3 },
  { names: ['Dunalino'], percent: 14, cap: 0.3 },
  { names: ['Smoky Grulla'], percent: 8.4, cap: 0.15 },
  { names: ['Seal Buckskin'], percent: 2.544, cap: 0.15 },
  { names: ['Seal Brown Dunskin'], percent: 5.936, cap: 0.15 },
];
const sealWithin = 100 / 6;
const patternFlags = ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle', 'hasTobiano'];

describe('Henson horse coat colors (Equoria-tq7xh)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = { 'D/D': 0, 'nd2/nd2': 0, dun: 0, twoCreams: 0 };
  const flags = new Set();
  const wholeCounts = new Map();
  const creamCounts = new Map();
  const sealCounts = new Map();

  const roll = (rollProfile, rolls, seed, counts, countGenotypes) => {
    const rng = seededRng(seed);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(rollProfile, rng);
      if (countGenotypes) {
        for (const [locus, pair] of Object.entries(genotype)) {
          if (rollProfile.allowedAlleles[locus] && !rollProfile.allowedAlleles[locus].includes(pair)) {
            offList++;
          }
        }
        if (genotype.D_Dun === 'D/D') {
          genotypeCounts['D/D']++;
        }
        if (genotype.D_Dun === 'nd2/nd2') {
          genotypeCounts['nd2/nd2']++;
        }
        if (genotype.D_Dun.startsWith('D/')) {
          genotypeCounts.dun++;
        }
        if (genotype.Cr_Cream === 'Cr/Cr') {
          genotypeCounts.twoCreams++;
        }
      }
      const phenotype = calculateBreedPhenotype(genotype, rollProfile, rng);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    }
  };

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Henson horse.txt'));
    roll(profile, wholeRolls, wholeSeed, wholeCounts, true);
    // Forced loci: only horses with one Cream copy, everything else as seeded. Buckskin, Palomino and Smoky Black are each
    // under 1% of founders, so they are checked within this stream.
    const cream = JSON.parse(JSON.stringify(profile));
    cream.alleleWeights.Cr_Cream = { 'n/Cr': 1 };
    roll(cream, creamRolls, creamSeed, creamCounts, false);
    // Forced loci: only Seal Brown horses without Dun or Cream (At/a or At/At with an E-positive pair, nd/nd, n/n), at the seed's
    // own relative weights; checked within the family because Seal Brown is 2.4168% of founders.
    const seal = JSON.parse(JSON.stringify(profile));
    seal.alleleWeights.E_Extension = { 'E/e': 0.45, 'E/E': 0.35 };
    seal.alleleWeights.A_Agouti = { 'At/a': 0.09, 'At/At': 0.016 };
    seal.alleleWeights.Cr_Cream = { 'n/n': 1 };
    seal.alleleWeights.D_Dun = { 'nd1/nd1': 0.1, 'nd1/nd2': 0.1, 'nd2/nd2': 0.1 };
    roll(seal, sealRolls, sealSeed, sealCounts, false);
  }, 180000);

  const shareOf = (counts, rolls, names) => names.reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) / rolls;
  const near = (counts, rolls, { names, percent, cap }) =>
    expect([
      names,
      Math.abs(shareOf(counts, rolls, names) * 100 - percent) < shareTolerance(percent, rolls, cap),
    ]).toEqual([names, true]);

  it('reads its own seed file: the parsed breed name is exactly Henson horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Henson horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Dun and leaves every other locus where it was', () => {
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/D': 0.3,
      'D/nd1': 0.2,
      'D/nd2': 0.2,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.1,
      'nd2/nd2': 0.1,
    });
    const sum = Object.values(profile.alleleWeights.D_Dun).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.15,
      'A/a': 0.3564,
      'A/A': 0.2534,
      'A/At': 0.128,
      'At/At': 0.016,
      'At/a': 0.09,
      'A+/A': 0.0026,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.95, 'n/Cr': 0.049, 'Cr/Cr': 0.001 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 536, status: 'derived' });
  });

  it('leaves Grey, Roan, white, patterns, markings and modifiers unchanged', () => {
    for (const [locus, only] of [
      ['G_Gray', 'g/g'],
      ['Rn_Roan', 'rn/rn'],
      ['W_DominantWhite', 'w/w'],
      ['TO_Tobiano', 'to/to'],
      ['LP_LeopardComplex', 'lp/lp'],
      ['PATN1_Pattern1', 'patn1/patn1'],
    ]) {
      expect([locus, profile.alleleWeights[locus]]).toEqual([locus, { [only]: 1 }]);
    }
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.2, strip: 0.1, blaze: 0.04, snip: 0.06 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.42,
      pastern: 0.3,
      sock: 0.16,
      stocking: 0.12,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.05, pangare: 0.2, rabicano: 0.04 });
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
      Bay: { standard: 0.49, light: 0.09, blood: 0.12, copper: 0.09, dark: 0.16, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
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
      Black: { standard: 0.5, faded: 0.5 },
    });
  });

  it('rolls D/D 30%, nd2/nd2 10% (was 15%) and Dun carriers 70% (was 65%) at the genotype level', () => {
    for (const [label, count, percent] of [
      ['D/D', genotypeCounts['D/D'], 30],
      ['nd2/nd2', genotypeCounts['nd2/nd2'], 10],
      ['Dun carriers', genotypeCounts.dun, 70],
    ]) {
      expect([label, Math.abs((count / wholeRolls) * 100 - percent) < genotypeTolerance]).toEqual([label, true]);
    }
  });

  it('rolls two Creams at 0.1% of founders, and sells these colors with them', () => {
    const share = (genotypeCounts.twoCreams / wholeRolls) * 100;
    expect(Math.abs(share - 0.1)).toBeLessThan(shareTolerance(0.1, wholeRolls, genotypeTolerance));
    expect(namesWithTwoCreams(profile)).toEqual([...doubleCreamDunNames, ...doubleCreamPlainNames].sort());
  });

  it('rolls only the named coats on every stream: no Grey, Roan, Silver, Champagne, Pearl, pattern or white', () => {
    for (const counts of [wholeCounts, creamCounts, sealCounts]) {
      expect([...counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    }
    // The two forced streams hold no horse with two Creams.
    for (const counts of [creamCounts, sealCounts]) {
      expect([...doubleCreamDunNames, ...doubleCreamPlainNames].filter(name => counts.has(name))).toEqual([]);
    }
    expect([...flags]).toEqual([]);
  });

  it('rolls every whole-breed color, shade and family within its tolerance of the hard-coded share', () => {
    for (const target of wholeTargets) {
      near(wholeCounts, wholeRolls, target);
    }
  });

  it('rolls Buckskin, Palomino, Smoky Black and the Cream Dun colors within tolerance on the Cream carrier stream', () => {
    for (const target of creamTargets) {
      near(creamCounts, creamRolls, target);
    }
  });

  it('names Seal Dun and Seal Perlino (whole breed) and Seal Buckskin and Seal Brown Dunskin (Cream carrier stream) and rolls each of them', () => {
    expect(wholeCounts.get('Seal Dun')).toBeGreaterThan(0);
    expect(wholeCounts.get('Seal Perlino')).toBeGreaterThan(0);
    expect(creamCounts.get('Seal Buckskin')).toBeGreaterThan(0);
    expect(creamCounts.get('Seal Brown Dunskin')).toBeGreaterThan(0);
  });

  it('rolls each Seal Brown shade at one sixth of the family on a forced-loci stream (family 2.4168% of founders)', () => {
    expect(sealCounts.size).toBe(sealNames.length);
    for (const name of sealNames) {
      const share = ((sealCounts.get(name) ?? 0) / sealRolls) * 100;
      expect([name, Math.abs(share - sealWithin) < shareTolerance(sealWithin, sealRolls, 0.15)]).toEqual([name, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more at its cap', () => {
    const multiples = [
      ...wholeTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        shareTolerance(percent, wholeRolls, cap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...creamTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        shareTolerance(percent, creamRolls, cap) / sampleDeviation(percent, creamRolls),
      ]),
      ['seal shade', shareTolerance(sealWithin, sealRolls, 0.15) / sampleDeviation(sealWithin, sealRolls)],
      ...[30, 10, 70].map(percent => [`genotype ${percent}`, genotypeTolerance / sampleDeviation(percent, wholeRolls)]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, wholeCounts.has(name) || creamCounts.has(name) || sealCounts.has(name)]).toEqual([name, false]);
  });

  it('documents what the one step leaves short of the IFCE counts (constants only, Q-DESK-682 B)', () => {
    const researchPlainBay = 5;
    const fittedNonDun = 30;
    const oldNonDun = 35;
    expect(oldNonDun - fittedNonDun).toBe(5);
    expect(fittedNonDun).toBeGreaterThan(researchPlainBay);
  });
});
