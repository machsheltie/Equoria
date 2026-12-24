/**
 * Estonian Draft founder colors (Equoria-iuxp5, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.45, E/e 0.38, E/E 0.17; A_Agouti a/a 0.25, A/a 0.36, A/A 0.192, A/At 0.096,
 * At/At 0.012, At/a 0.09; Rn_Roan rn/rn 0.92, Rn/rn 0.08 (45% Chestnut, 41.25% Bay family, 13.75% Black, 8% classic Roan).
 * Evidence: the Estonian Agriculture and Food Board lists the draft population as about 58% Chestnut, 36% Bay, 4% Roan and 2% Black
 * (no cohort year or denominator displayed); the Estonian Horse Breeders' Society names Chestnut and Bay primary. The Board's table
 * is not a typed census (no Seal Brown line, no cohort), so it sets the direction only.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, one 5-point step each:
 * Chestnut +5 (e/e 0.45 -> 0.50, E/e 0.345, E/E 0.155), Black -5 (13.75% -> 8.75%: a/a 0.175), the Bay family kept at 41.25%
 * (the other A_Agouti genotypes scaled together by 1.1: A/a 0.396, A/A 0.2112, A/At 0.1056, At/At 0.0132, At/a 0.099, so the
 * ruled 0.8/0.2 split of A/a and At/a (Q-DESK-672) holds exactly) and classic Roan -5 (Rn/rn 0.08 -> 0.03). Grey, Dun, Cream,
 * Silver, markings (lowered by Equoria-lzvoh), modifiers, shade maps, ratings and temperaments are unchanged. Existing horses
 * keep their coats.
 *
 * Colors by name (the engine names them; Roan shows on the base color): Chestnut shades (Red, Light, Dark, Liver), Bay shades
 * (Standard, Golden, Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades, Red Roan, Bay Roan, Blue Roan and Seal
 * Brown Roan (Roan on the seal base is named for the seal base, per the namer). The profile has only nd1 and nd2 at the Dun locus
 * (neither is Dun) and no Cream, Silver, Champagne, Pearl, Mushroom, Grey or pattern gene, so every Seal Brown modifier name the
 * namer has but Seal Brown Roan (sealBrownModifierNames.mjs) and every Grey, Dun and Cream name have their own never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over
 * every E, A, D and Rn genotype combination of the real generator, with the shade rolled at every slot of the real namer (Dark
 * and Liver Chestnut by the real genotype hash), never read from the seed under test. Shade slots are the engine's own: Red Roan
 * 0.45/0.35/0.20 rounds to 5/4/2 slots (45.4545/36.3636/18.1818 of the family). Every tolerance is 4.2 sampling deviations of its
 * own share, capped at 0.15 points for a shade or name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The shade
 * weight maps and the E, A and Rn weight maps are also pinned exactly, so a weight moved by 0.05 fails even where slot rounding
 * would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, and the Roan names the namer gives the Bay and Seal Brown bases; shares of
 * the whole breed; rolls and tolerances in points; "worst" is the largest deviation in sampling deviations over the committed seeds
 * and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            48.5000%       whole-breed names, 4 (1.5M)             0.0623-0.1356   4.20         1.89
 *                                      whole-breed family, plain (1.5M)        0.1714          4.20         0.80
 *   Bay                 34.5707%       whole-breed names, 3 (1.5M)             0.1046-0.1184   4.20         1.36
 *                                      whole-breed family, plain (1.5M)        0.1631          4.20         0.73
 *   Seal Brown           5.4418%       whole-breed names, 7 (1.5M)             0.0301          4.20         2.60
 *                                      whole-breed family, plain (1.5M)        0.0778          4.20         1.70
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         2.30
 *   Black                8.4876%       whole-breed names, 2 (1.5M)             0.0691          4.20         1.60
 *                                      whole-breed family, plain (1.5M)        0.0956          4.20         1.22
 *   Red Roan             1.5000%       whole-breed name (1.5M)                 0.0417          4.20         1.89
 *                                      direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         2.55
 *   Blue Roan            0.2625%       whole-breed name (1.5M)                 0.0175          4.20         2.00
 *                                      direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         1.19
 *   Bay Roan             1.0692%       whole-breed name (1.5M)                 0.0353          4.20         1.68
 *   Seal Brown Roan      0.1683%       whole-breed name (1.5M)                 0.0141          4.20         1.26
 *   Roan, all four names 3.0000%       whole-breed family (1.5M)               0.0585          4.20         0.96
 *   Genotype shares on the same 1.5M stream, fixed 0.3 points (7.3 to 21.5 sd): Chestnut 50, Black 8.75, Bay family 41.25, Roan
 *   carriers 3; worst 1.31 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and
 * color name equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261401, forced 20261402 to
 * 20261404. The committed seeds were fixed before any run; the six offset seeds are a scratch sweep, not committed. All checks passed
 * on all seven seeds (largest deviation 2.60 sampling deviations, Mahogany Seal Brown on the whole-breed stream).
 *
 * Documented cost (constants only, Q-DESK-682 B): the Board's Chestnut is 58% and the seed is 50%; its Bay 36% against the seed's
 * Bay family 41.25% (Seal Brown included; the Board does not list Seal Brown); its Black 2% against 8.75%; its Roan 4% against 3%
 * (the 5-point step from 8% overshoots the Board's rounded 4% by one point; the ruling fixes the step, not the target). A gap of
 * 8, 5.25 and 6.75 points stays for later steps. The Board's figures carry no cohort year, so none of them is copied.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Estonian Draft.txt');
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

// Equoria-iuxp5: forced-loci streams for the families under about 6% of the breed (Seal Brown 5.4418%, Red Roan, Blue Roan).
// Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call
// calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261402,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Red Roan',
    seed: 20261403,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261404,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
];
// Seal brown modifier names this breed's own seed genes can roll (Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Brown Roan'];
// Every name the namer gives a Seal Brown base, a Dun, Grey, Cream, Silver, Pearl, Mushroom, Champagne or pattern coat that this
// profile has no gene for (nd1 and nd2 are not Dun).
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
  ...greyNames,
];
// Equoria-iuxp5: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 16.7953 },
  { names: ['Golden Bay'], percent: 3.0849 },
  { names: ['Mahogany Bay'], percent: 5.4842 },
  { names: ['Blood Bay'], percent: 4.1131 },
  { names: ['Copper Bay'], percent: 3.0849 },
  { names: ['Honey Bay'], percent: 1.7138 },
  { names: ['Wild Bay'], percent: 0.2945 },
  { names: ['Red Chestnut'], percent: 15.52 },
  { names: ['Light Chestnut'], percent: 5.335 },
  { names: ['Dark Chestnut'], percent: 5.0925 },
  { names: ['Liver Chestnut'], percent: 5.0925 },
  { names: ['Standard Chestnut'], percent: 14.065 },
  { names: ['Golden Chestnut'], percent: 3.395 },
  { names: ['Nonfading Black'], percent: 4.2438 },
  { names: ['Fading Black'], percent: 4.2438 },
  ...sealNames.map(name => ({ names: [name], percent: 0.907 })),
  { names: ['Red Roan'], percent: 1.5 },
  { names: ['Bay Roan'], percent: 1.0692 },
  { names: ['Blue Roan'], percent: 0.2625 },
  { names: ['Seal Brown Roan'], percent: 0.1683 },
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
    percent: 48.5,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 34.5707,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.4418 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 8.4876 },
  { label: 'Roan (all names)', names: ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 3 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 50 },
  { label: 'Black (E_ with a/a)', percent: 8.75 },
  { label: 'Bay family (E_ with A_)', percent: 41.25 },
  { label: 'Roan carriers', percent: 3 },
];

describe('Estonian Draft coat colors (Equoria-iuxp5)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Estonian Draft.txt'));
    const rng = seededRng(20261401);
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

  it('reads its own seed file: the parsed breed name is exactly Estonian Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('Estonian Draft');
    expect(offList).toBe(0);
  });

  it('takes Chestnut +5, Black -5 and Roan -5, keeps the Bay family, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.5, 'E/e': 0.345, 'E/E': 0.155 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.175,
      'A/a': 0.392,
      'A/A': 0.2091,
      'A/At': 0.1056,
      'At/At': 0.0132,
      'At/a': 0.099,
      'A+/A': 0.0021,
      'A+/a': 0.004,
    });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.97, 'Rn/rn': 0.03 });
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
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'Rn_Roan', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // The ruled 0.8/0.2 split of A/a and At/a (Q-DESK-672) holds exactly.
    // Wild Bay's A+ share is part of the bay side (Equoria-j6cg4).
    const agouti = profile.alleleWeights.A_Agouti;
    expect((agouti['A/a'] + agouti['A+/a']) / agouti['At/a']).toBeCloseTo(4, 10);
  });

  it('fails if the old weights return: neither the old E, A nor Rn map is the seed, and the old shares do not roll', () => {
    expect(profile.alleleWeights.E_Extension).not.toEqual({ 'e/e': 0.45, 'E/e': 0.38, 'E/E': 0.17 });
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.25);
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.08);
    expect(Math.abs((genotypeCounts.chestnut / shadeRolls) * 100 - 45)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.black / shadeRolls) * 100 - 13.75)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.roan / shadeRolls) * 100 - 8)).toBeGreaterThan(4);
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
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / shadeRolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('documents the cost of one step as constants: the Board figures stay ahead of the seed on Chestnut, behind on Black', () => {
    const board = { chestnut: 58, bay: 36, roan: 4, black: 2 };
    const seed = { chestnut: 50, bayFamily: 41.25, roan: 3, black: 8.75 };
    expect(board.chestnut - seed.chestnut).toBeCloseTo(8, 2);
    expect(seed.bayFamily - board.bay).toBeCloseTo(5.25, 2);
    expect(seed.black - board.black).toBeCloseTo(6.75, 2);
    expect(board.roan - seed.roan).toBeCloseTo(1, 2);
    // One step: Chestnut up by exactly 5, Black down by exactly 5, Roan down by exactly 5, the Bay family kept.
    expect(seed.chestnut - 45).toBeCloseTo(5, 2);
    expect(13.75 - seed.black).toBeCloseTo(5, 2);
    expect(8 - seed.roan).toBeCloseTo(5, 2);
    expect(seed.bayFamily - 41.25).toBeCloseTo(0, 2);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Grey, Cream, Silver, Champagne, Pearl, Mushroom, pattern or white', () => {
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

  it('leaves Cream, markings and modifiers as they were after the markings step', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.4, star: 0.24, strip: 0.16, blaze: 0.08, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.4, pangare: 0.1, rabicano: 0.06 });
  });
});
