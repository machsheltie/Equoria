/**
 * Russian Heavy Draft founder colors (Equoria-kiugl, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.50, E/e 0.38, E/E 0.12; A_Agouti a/a 0.25, A/a 0.40, A/A 0.16, A/At 0.08,
 * At/At 0.01, At/a 0.10; Rn_Roan rn/rn 0.65, Rn/rn 0.35 (50% Chestnut, 37.5% Bay family, 12.5% Black, 35% classic Roan).
 * Evidence: the Russian breeding institute's breed page (ruhorses.ru) calls Chestnut prevalent, Bay, Bay Roan, Red Roan and Brown less
 * often, and Black occasional; it gives no counts, so it sets the direction only. A 35% Roan share does not fit "less often", and a
 * Black share of one in eight does not fit "occasional".
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, one 5-point step each:
 * Chestnut +5 (e/e 0.50 -> 0.55, E/e 0.342, E/E 0.108), Black -5 (12.5% -> 7.5%: a/a 0.16667), the Bay family kept at 37.5% (the other
 * A_Agouti genotypes scaled together by 1.11111: A/a 0.44444, A/A 0.17778, A/At 0.08889, At/At 0.01111, At/a 0.11111, so the ruled 0.8/0.2
 * split of A/a and At/a (Q-DESK-672) holds to five decimals) and classic Roan -5 (Rn/rn 0.35 -> 0.30). Grey, Dun, Cream, Silver,
 * markings, modifiers, shade maps, ratings and temperaments are unchanged. Existing horses keep their coats.
 *
 * Colors by name (the engine names them; Roan shows on the base color): Chestnut shades (Red, Light, Dark, Liver), Bay shades
 * (Standard, Golden, Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades, Red Roan, Bay Roan, Blue Roan and Seal
 * Brown Roan (Roan on the seal base is named for the seal base, per the namer). The profile has only nd1 and nd2 at the Dun locus
 * (neither is Dun) and no Cream, Silver, Champagne, Pearl, Mushroom, Grey or pattern gene, so every Seal Brown modifier name the
 * namer has but Seal Brown Roan (sealBrownModifierNames.mjs) and every Grey, Dun and Cream name have their own never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over
 * every E, A, D and Rn genotype combination of the real generator and the real namer at every shade slot (Dark and Liver Chestnut by
 * the real genotype hash), never read from the seed under test; the same script reproduces the Estonian Draft figures exactly. Shade
 * slots are the engine's own: Red Roan 0.45/0.35/0.20 rounds to 5/4/2 slots (45.4545/36.3636/18.1818 of the family). Every tolerance
 * is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family; the genotype shares use
 * a fixed 0.3 points. The E, A and Rn weight maps and the shade weight maps are also pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, and the Roan names the namer gives the Bay and Seal Brown bases; shares of
 * the whole breed; rolls and tolerances in points; "worst" is the largest deviation in sampling deviations over the committed seeds
 * and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            38.5000%       whole-breed names, 4 (1.5M)             0.0573-0.1238   4.20         1.83
 *                                      whole-breed family, plain (1.5M)        0.1669          4.20         1.35
 *   Bay                 22.4000%       whole-breed names, 3 (1.5M)             0.0859-0.0979   4.20         2.21
 *                                      whole-breed family, plain (1.5M)        0.1430          4.20         1.31
 *   Seal Brown           3.8500%       whole-breed names, 7 (1.5M)             0.0254          4.20         2.03
 *                                      whole-breed family, plain (1.5M)        0.0660          4.20         1.09
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         3.29
 *   Black                5.2502%       whole-breed names, 2 (1.5M)             0.0548          4.20         1.41
 *                                      whole-breed family, plain (1.5M)        0.0765          4.20         1.08
 *   Red Roan            16.5000%       whole-breed name (1.5M)                 0.1273          4.20         1.26
 *                                      direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         1.77
 *   Blue Roan            2.2500%       whole-breed name (1.5M)                 0.0509          4.20         2.46
 *                                      direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         3.02
 *   Bay Roan             9.6000%       whole-breed name (1.5M)                 0.1010          4.20         0.98
 *   Seal Brown Roan      1.6500%       whole-breed name (1.5M)                 0.0437          4.20         2.00
 *   Roan, all four names 30.0000%      whole-breed family (1.5M)               0.1571          4.20         0.61
 *   Genotype shares on the same 1.5M stream, fixed 0.3 points (7.4 to 14.0 sd): Chestnut 55, Black 7.5, Bay family 37.5, Roan
 *   carriers 30; worst 2.15 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and
 * color name equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261851, forced 20261852 to
 * 20261854. The committed seeds were fixed before any run; the six offset seeds are a scratch sweep, not committed. All checks passed
 * on all seven seeds (largest deviation 3.29 sampling deviations, the Seal Brown within-family stream).
 *
 * Documented cost (constants only, Q-DESK-682 B): the institute publishes no figures, so no number is a target. After one step the
 * order the institute states (Chestnut mostly, Bay family less, Black occasional) holds, but classic Roan at 30% is still large for
 * "less often" and Black at 7.5% is still one in thirteen; those gaps are left for later steps, not closed by this one.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Russian Heavy Draft.txt');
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

// Equoria-kiugl: forced-loci streams for the families under about 6% of the breed (Seal Brown 3.85% plain, Blue Roan, and Red Roan for its shade split).
// Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call
// calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261852,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Red Roan',
    seed: 20261853,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261854,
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
// Equoria-kiugl: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 10.88 },
  { names: ['Golden Bay'], percent: 1.9984 },
  { names: ['Mahogany Bay'], percent: 3.5526 },
  { names: ['Blood Bay'], percent: 2.6645 },
  { names: ['Copper Bay'], percent: 1.9984 },
  { names: ['Honey Bay'], percent: 1.1102 },
  { names: ['Wild Bay'], percent: 0.196 },
  { names: ['Red Chestnut'], percent: 12.32 },
  { names: ['Light Chestnut'], percent: 4.235 },
  { names: ['Dark Chestnut'], percent: 4.0425 },
  { names: ['Liver Chestnut'], percent: 4.0425 },
  { names: ['Standard Chestnut'], percent: 11.165 },
  { names: ['Golden Chestnut'], percent: 2.695 },
  { names: ['Nonfading Black'], percent: 2.6251 },
  { names: ['Fading Black'], percent: 2.6251 },
  ...sealNames.map(name => ({ names: [name], percent: 0.6417 })),
  { names: ['Red Roan'], percent: 16.5 },
  { names: ['Bay Roan'], percent: 9.6 },
  { names: ['Blue Roan'], percent: 2.25 },
  { names: ['Seal Brown Roan'], percent: 1.65 },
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
    percent: 38.5,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 22.4,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 3.85 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 5.2502 },
  { label: 'Roan (all names)', names: ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 30 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 55 },
  { label: 'Black (E_ with a/a)', percent: 7.5 },
  { label: 'Bay family (E_ with A_)', percent: 37.5 },
  { label: 'Roan carriers', percent: 30 },
];

describe('Russian Heavy Draft coat colors (Equoria-kiugl)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Russian Heavy Draft.txt'));
    const rng = seededRng(20261851);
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

  it('reads its own seed file: the parsed breed name is exactly Russian Heavy Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('Russian Heavy Draft');
    expect(offList).toBe(0);
  });

  it('takes Chestnut +5, Black -5 and Roan -5, keeps the Bay family, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.342, 'E/E': 0.108 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.16667,
      'A/a': 0.44004,
      'A/A': 0.17598,
      'A/At': 0.08889,
      'At/At': 0.01111,
      'At/a': 0.11111,
      'A+/A': 0.0018,
      'A+/a': 0.0044,
    });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.7, 'Rn/rn': 0.3 });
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
    // The ruled 0.8/0.2 split of A/a and At/a (Q-DESK-672) holds exactly; a Wild Bay pair (A+) counts with its plain pair.
    const agouti = profile.alleleWeights.A_Agouti;
    expect((agouti['A/a'] + agouti['A+/a']) / agouti['At/a']).toBeCloseTo(4, 3);
  });

  it('fails if the old weights return: neither the old E, A nor Rn map is the seed, and the old shares do not roll', () => {
    expect(profile.alleleWeights.E_Extension).not.toEqual({ 'e/e': 0.5, 'E/e': 0.38, 'E/E': 0.12 });
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.25);
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.35);
    expect(Math.abs((genotypeCounts.chestnut / shadeRolls) * 100 - 50)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.black / shadeRolls) * 100 - 12.5)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.roan / shadeRolls) * 100 - 35)).toBeGreaterThan(4);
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

  it('documents the one step as constants: each family moves by exactly 5 points and the cited order stays', () => {
    const before = { chestnut: 50, bayFamily: 37.5, black: 12.5, roan: 35 };
    const after = { chestnut: 55, bayFamily: 37.5, black: 7.5, roan: 30 };
    // Q-DESK-682 B: Chestnut up by exactly 5, Black down by exactly 5, Roan down by exactly 5, the Bay family kept.
    expect(after.chestnut - before.chestnut).toBeCloseTo(5, 2);
    expect(before.black - after.black).toBeCloseTo(5, 2);
    expect(before.roan - after.roan).toBeCloseTo(5, 2);
    expect(after.bayFamily - before.bayFamily).toBeCloseTo(0, 2);
    // The institute's order (Chestnut mostly, Bay and Brown less, Black occasionally) holds before and after the step.
    expect(after.chestnut).toBeGreaterThan(after.bayFamily);
    expect(after.bayFamily).toBeGreaterThan(after.black);
    // The institute gives no figures, so none is a target: classic Roan at 30% stays above "less often", and
    // that gap is left for a later step.
    expect(after.roan).toBe(30);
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

  it('leaves Cream, markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0.25, pangare: 0.08, rabicano: 0.06 });
  });
});
