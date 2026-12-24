/**
 * Flemish founder colors (Equoria-go6fy, Q-DESK-682 B, Q-DESK-680). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.45, E/E 0.25; Rn_Roan rn/rn 0.30, Rn/rn 0.55, Rn/Rn 0.15; A_Agouti a/a 0.30,
 * A/a 0.336, A/A 0.1792, A/At 0.0896, At/At 0.0112, At/a 0.084; G_Gray g/g 0.95, G/g 0.05 (30% Chestnut, 21% Black, 49% Bay family of the
 * base draw; 70% Roan carriers; 5% Grey).
 * Evidence: Q-DESK-680 fixes the breed's scope as the modern Vlaams Paard mother book; its breeding programme (paragraphs 3.1-3.2) describes
 * a light-maned Chestnut majority, while our seed was Roan-dominant. No counted source (the registry size of 330 is the only number found), so
 * it sets the direction only; Dot's audit warns that schimmel must not be read as a precise Roan locus and pale socks are not four sharply white
 * stockings, so white markings are NOT touched here.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, ONE 5-point step per colour:
 * Chestnut +5 (e/e 0.30 -> 0.35, taken from E/e 0.45 -> 0.40; E/E 0.25 stays, so the Black and Bay family shares shrink with it, 21 -> 19.5
 * and 49 -> 45.5, as the non-chestnut base is smaller) and Roan carriers -5 (rn/rn 0.30 -> 0.35, Rn/rn 0.55 -> 0.50; Rn/Rn 0.15 stays,
 * 70 -> 65). Grey (5%), Agouti, Dun, Cream, Silver, markings, modifiers, shade maps, ratings and temperaments are unchanged. Existing horses
 * keep their coats.
 *
 * Colors by name (the engine names them; Roan shows on the base color, Grey covers the base): Chestnut shades (Red, Light, Dark, Liver), Bay
 * shades (Standard, Golden, Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades, Red Roan, Bay Roan, Blue Roan, Seal Brown
 * Roan, and six Grey names. The profile has only nd1 and nd2 at the Dun locus (neither is Dun) and no Cream, Silver, Champagne, Pearl, Mushroom
 * or pattern gene, so every Seal Brown modifier name the namer has but Seal Brown Roan (sealBrownModifierNames.mjs), plus every
 * Dun, Cream, Silver, Smoky, Champagne and Brindle name, has its own never-rolls check; Seal Brown Roan, the one Seal Brown
 * modifier the profile can roll, has its own named check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every E, A, D,
 * G and Rn genotype combination of the real generator, with the shade rolled at each of 1400 equal steps through the real namer (1400 is a
 * multiple of every shade slot count), never read from the seed under test. Old shares by the same script: Standard Bay 4.8263, Golden and
 * Mahogany Bay 3.6197 each, Red Chestnut 3.42, Light Chestnut 2.565, Dark Chestnut 1.9964, Liver Chestnut 0.5686, Nonfading and Fading Black
 * 2.9925 each, Seal Brown shades 0.2713 each, Red Roan 19.95, Bay Roan 28.1534, Blue Roan 13.965, Seal Brown Roan 4.4316, Grey names 5.0 in
 * all. Seal Brown rolls six equal slots (16.6667 each of the family); Red Roan 0.45/0.35/0.20 rounds to 5/4/2 of 11 slots (45.4545/36.3636/
 * 18.1818). Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family; the
 * genotype shares use a fixed 0.3 points. The E and Rn weight maps (and every other map) and the shade maps are also pinned exactly, so a
 * weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed; shares of the whole breed; rolls and tolerances in points; "worst" is the
 * largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed,
 * against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            11.6375%       whole-breed names, 4 (1.5M)             0.0301-0.0722   4.20         2.14
 *                                      whole-breed family, plain (1.5M)        0.1100          4.20         1.97
 *   Bay                 13.0713%       whole-breed names, 3 (1.5M)             0.0666-0.0763   4.20         1.96
 *                                      whole-breed family, plain (1.5M)        0.1156          4.20         2.08
 *   Seal Brown          2.0573%        whole-breed names, 7 (1.5M)             0.0186          4.20         2.27
 *                                      whole-breed family, plain (1.5M)        0.0487          4.20         0.80
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         2.88
 *   Black               6.4838%        whole-breed names, 2 (1.5M)             0.0607          4.20         3.16
 *                                      whole-breed family, plain (1.5M)        0.0844          4.20         1.08
 *   Red Roan            21.6125%       whole-breed name (1.5M)                 0.1411          4.20         1.86
 *                                      direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         2.30
 *   Blue Roan           12.0412%       whole-breed name (1.5M)                 0.1116          4.20         1.21
 *                                      direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         1.84
 *   Bay Roan            24.2752%       whole-breed name (1.5M)                 0.1470          4.20         1.59
 *   Seal Brown Roan     3.8211%        whole-breed name (1.5M)                 0.0657          4.20         1.15
 *   Roan, all four names 61.75%        whole-breed family (1.5M)               0.1667          4.20         2.20
 *   Grey, six names     5% (no shadeBias entry; named by the engine)
 *                                      whole-breed names, 6 (1.5M)             0.0228-0.0408   4.20         2.27
 *                                      whole-breed family (1.5M)               0.0747          4.20         1.59
 *   Genotype shares on the same 1.5M stream, fixed 0.3 points (>= 7.38 sd): Chestnut 35, Black 19.5, Bay family 45.5, Roan carriers 65, Grey
 *   carriers 5; worst 1.94 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of 30,000
 * horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and color name
 * equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261701, forced 20261702 to 20261704, fixed before
 * any run; the six offset seeds are a scratch sweep, not committed. Largest deviation over all seven seeds and every check: 3.16 sampling
 * deviations (Nonfading Black name).
 *
 * Documented cost (constants only, Q-DESK-682 B): the source gives no percentage, so no gap to a target exists; Roan carriers (65%) are still
 * the majority although the mother book describes a Chestnut majority, because Q-DESK-682 B allows one 5-point step per correction.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Flemish.txt');
const tolerance = 0.003;
const shadeRolls = 1500000;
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
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const greyShares = {
  'Dapple Grey': 1.1111,
  'Steel Grey': 0.5556,
  'Rose Grey': 1.6667,
  'White Grey': 0.5556,
  'Fleabitten Grey': 0.5556,
  'Light Dapple Grey': 0.5556,
};

// Equoria-go6fy: forced-loci streams for Seal Brown (2.0573% of the breed) and the two Roan colour families (Red Roan 21.6125%, Blue Roan 12.0412%), each shade checked within its family.
// Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call
// calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261702,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Red Roan',
    seed: 20261703,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261704,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
];
// Seal brown modifier names this breed's own seed genes can roll (Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Brown Roan'];
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne or pattern coat that this
// profile has no gene for (nd1 and nd2 are not Dun; G_Gray is g/g only, so no Grey name rolls either).
const neverRollNames = [
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Sable',
  'Seal Dun Roan',
  'Bay Dun',
  'Red Dun',
  'Grulla',
  'Bay Dun Roan',
  'Red Dun Roan',
  'Grulla Roan',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Silver Bay',
  'Brindle',
];
// Equoria-go6fy: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 6.3504 },
  { names: ['Golden Bay'], percent: 1.1664 },
  { names: ['Mahogany Bay'], percent: 2.0736 },
  { names: ['Blood Bay'], percent: 1.5552 },
  { names: ['Copper Bay'], percent: 1.1664 },
  { names: ['Honey Bay'], percent: 0.648 },
  { names: ['Wild Bay'], percent: 0.1113 },
  { names: ['Red Chestnut'], percent: 3.724 },
  { names: ['Light Chestnut'], percent: 1.2801 },
  { names: ['Dark Chestnut'], percent: 1.2219 },
  { names: ['Liver Chestnut'], percent: 1.2219 },
  { names: ['Standard Chestnut'], percent: 3.3749 },
  { names: ['Golden Chestnut'], percent: 0.8146 },
  { names: ['Nonfading Black'], percent: 3.2419 },
  { names: ['Fading Black'], percent: 3.2419 },
  ...sealNames.map(name => ({ names: [name], percent: 0.3429 })),
  { names: ['Red Roan'], percent: 21.6125 },
  { names: ['Bay Roan'], percent: 24.2752 },
  { names: ['Blue Roan'], percent: 12.0412 },
  { names: ['Seal Brown Roan'], percent: 3.8211 },
  ...greyNames.map(name => ({ names: [name], percent: greyShares[name] })),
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
    percent: 11.6375,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 13.0713,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.0573 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 6.4838 },
  { label: 'Roan (all names)', names: ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 61.75 },
  { label: 'Grey (all names)', names: greyNames, percent: 5 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 35 },
  { label: 'Black (E_ with a/a)', percent: 19.5 },
  { label: 'Bay family (E_ with A_)', percent: 45.5 },
  { label: 'Roan carriers', percent: 65 },
  { label: 'Grey carriers', percent: 5 },
];

describe('Flemish coat colors (Equoria-go6fy)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Flemish.txt'));
    const rng = seededRng(20261701);
    const bump = key => {
      genotypeCounts[key] = (genotypeCounts[key] ?? 0) + 1;
    };
    for (let i = 0; i < shadeRolls; i++) {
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
      if (genotype.Rn_Roan.includes('Rn')) {
        bump('roan');
      }
      if (genotype.G_Gray === 'G/g') {
        bump('grey');
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { family, seed, loci, by } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = by === 'name' ? sealNameOfShade[shade] : shade;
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
        const expectedName = by === 'name' ? sealNameOfShade[shade] : family;
        if (phenotype.shade !== (by === 'name' ? 'standard' : shade) || phenotype.colorName !== expectedName) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { colorNames: [...colorNames].sort(), tallies, mismatches });
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Flemish, and only listed genotypes roll', () => {
    expect(breedName).toBe('Flemish');
    expect(offList).toBe(0);
  });

  it('takes Chestnut +5 and Roan -5, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.4, 'E/E': 0.25 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.35, 'Rn/rn': 0.5, 'Rn/Rn': 0.15 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3326,
      'A/A': 0.1774,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
      'A+/A': 0.0018,
      'A+/a': 0.0034,
    });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.A_Agouti).toEqual([
      'a/a',
      'A/a',
      'A/A',
      'A/At',
      'At/At',
      'At/a',
      'A+/A+',
      'A+/a',
      'A+/A',
      'A+/At',
    ]);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn', 'Rn/Rn']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'Rn_Roan', 'D_Dun', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: the old Chestnut and Roan shares do not roll', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.3);
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.55);
    expect(Math.abs((genotypeCounts.chestnut / shadeRolls) * 100 - 30)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.roan / shadeRolls) * 100 - 70)).toBeGreaterThan(4);
  });

  it('keeps the six shade weight maps exactly as the seed states them', () => {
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
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  it('rolls the genotype families within 0.3 points of the hard-coded shares', () => {
    const counts = {
      'Chestnut carriers (e/e)': genotypeCounts.chestnut,
      'Black (E_ with a/a)': genotypeCounts.black,
      'Bay family (E_ with A_)': genotypeCounts.bayFamily,
      'Roan carriers': genotypeCounts.roan,
      'Grey carriers': genotypeCounts.grey,
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / shadeRolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('moves Chestnut up and Roan down by exactly one 5-point step from the old contract (30 Chestnut, 70 Roan carriers), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step per colour, never to a quoted number. Chestnut gains the five points from
    // E/e (the Black and Bay family shares shrink with it, 21 -> 19.5 and 49 -> 45.5, because the chestnut mother-book majority comes
    // out of the non-chestnut base). Roan carriers lose the five points to rn/rn; Rn/Rn and Grey do not move.
    const e = profile.alleleWeights.E_Extension;
    const rn = profile.alleleWeights.Rn_Roan;
    const chestnut = e['e/e'] * 100;
    const roanCarriers = (rn['Rn/rn'] + rn['Rn/Rn']) * 100;
    expect(chestnut - 30).toBeCloseTo(5, 6);
    expect(roanCarriers - 70).toBeCloseTo(-5, 6);
    expect(rn['Rn/Rn']).toBe(0.15);
    expect(e['E/E']).toBe(0.25);
    expect(profile.alleleWeights.G_Gray['G/g']).toBe(0.05);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, Pearl, Mushroom, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Roan; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(['Seal Brown Roan'])('rolls %s by its own name (the modifier on the seal brown base)', name => {
    expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
  });

  for (const { family, by, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { colorNames, tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      const expectedNames = by === 'name' ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, (tolerance * 100) / sampleDeviation(percent, shadeRolls)]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no gene for it in this profile)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, markings and modifiers as they were', () => {
    // White markings are not part of this bead (no per-breed owner answer, no research on them); this step does not touch them.
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.22, strip: 0.18, blaze: 0.18, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.26,
      pastern: 0.28,
      sock: 0.26,
      stocking: 0.2,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.15, pangare: 0.1, rabicano: 0.08 });
  });
});
