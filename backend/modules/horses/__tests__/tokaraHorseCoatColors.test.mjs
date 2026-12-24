/**
 * Tokara horse founder colors (Equoria-f2gm0, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.15, E/e 0.45, E/E 0.40; A_Agouti a/a 0.45, A/a 0.36, A/A 0.064, A/At 0.032, At/At 0.004,
 * At/a 0.09 (15% Chestnut, 38.25% Black, 46.75% Bay family of the base draw, before 3% classic Roan; no Grey).
 * Evidence: Hayashida and Yamauchi 1955 describe 43 Tokara horses of 1953 as almost all dark (dark brown with dark points); the Japanese
 * native horse report lists black-bay and some dark chestnut. No percentages, and no classic Roan found: it sets the direction only.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, ONE 5-point step per colour and the
 * cap includes the colour that receives the freed share: Black -5 (a/a 0.45 -> 0.3912, so 0.85 x 0.3912 = 33.252%), Bay family +5 (to 51.748%,
 * the other A_Agouti genotypes scaled together by 0.6088/0.55 and rounded to four places, A/a 0.3986, A/A 0.0708, A/At 0.0354, At/At 0.0044,
 * At/a 0.0996, so the Seal Brown share of the Bay family is unchanged), Chestnut unchanged at 15%. Roan 3% is UNDECIDED (no source reports
 * classic Roan and none gives a figure) and stays; left for Dot's research. Dun, Cream, Silver, markings (Equoria-maaln), modifiers, shade
 * maps, ratings and temperaments are unchanged. Existing horses keep their coats.
 *
 * Colors by name (the engine names them; Roan shows on the base color): Chestnut shades (Red, Light, Dark, Liver), Bay shades (Standard,
 * Golden, Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades, Red Roan, Bay Roan, Blue Roan, Seal Brown Roan. The profile
 * has only nd1 and nd2 at the Dun locus (neither is Dun), g/g only at Grey and no Cream, Silver, Champagne, Pearl, Mushroom or pattern gene,
 * so every Seal Brown modifier name the namer has but Seal Brown Roan (sealBrownModifierNames.mjs) and every Dun, Cream, Silver
 * and Grey name have their own never-rolls check; Seal Brown Roan, the one Seal Brown modifier the profile can roll, has its own
 * named check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every E, A, D
 * and Rn genotype combination of the real generator, with the shade rolled at each of 1400 equal steps through the real namer (1400 is a
 * multiple of every shade slot count), never read from the seed under test. Old shares by the same script: Standard Bay 15.0389, Golden and
 * Mahogany Bay 11.2792 each, Nonfading and Fading Black 18.5512 each, Seal Brown shades 1.1072 each, Bay Roan 1.1628, Blue Roan 1.1475, Seal
 * Brown Roan 0.2397, Chestnut names unchanged in total (14.55). Seal Brown rolls six equal slots (16.6667 each of the family); Red Roan
 * 0.45/0.35/0.20 rounds to 9/7/4 of 20 slots (45.4545/36.3636/18.1818). Every tolerance is 4.2 sampling deviations of its own share, capped at
 * 0.15 points for a shade or name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The E and A weight maps and the shade maps
 * are also pinned exactly, so a weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed; shares of the whole breed; rolls and tolerances in points; "worst" is the
 * largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed,
 * against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            14.55%         whole-breed names, 4 (1.5M)             0.0353-0.0803   4.20         2.59
 *                                      whole-breed family, plain (1.5M)        0.1209          4.20         1.57
 *   Bay                 41.6207%       whole-breed names, 3 (1.5M)             0.1134-0.1277   4.20         1.50
 *                                      whole-breed family, plain (1.5M)        0.1690          4.20         1.41
 *   Seal Brown          8.575%         whole-breed names, 7 (1.5M)             0.0377          4.20         2.23
 *                                      whole-breed family, plain (1.5M)        0.0960          4.20         1.25
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         2.23
 *   Black               32.2544%       whole-breed names, 2 (1.5M)             0.1261          4.20         1.80
 *                                      whole-breed family, plain (1.5M)        0.1603          4.20         1.17
 *   Red Roan            0.45%          whole-breed name (1.5M)                 0.0230          4.20         1.93 (all roan names)
 *                                      direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         1.79
 *   Blue Roan           0.9976%        whole-breed name (1.5M)                 0.0341          4.20         1.93 (all roan names)
 *                                      direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         2.11
 *   Bay Roan            1.2872%        whole-breed name (1.5M)                 0.0387          4.20         1.93 (all roan names)
 *   Seal Brown Roan     0.2652%        whole-breed name (1.5M)                 0.0176          4.20         2.23 (with the Seal Brown names)
 *   Roan, all four names 3%            whole-breed family (1.5M)               0.0585          4.20         1.52
 *   Genotype shares on the same 1.5M stream, fixed 0.3 points (>= 7.35 sd): Chestnut 15, Black 33.252, Bay family 51.748, Roan carriers 3;
 *   worst 1.73 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of 30,000
 * horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and color name
 * equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261601, forced 20261602 to 20261604, fixed before
 * any run; the six offset seeds are a scratch sweep, not committed. Largest deviation over all seven seeds and every check: 2.59 sampling
 * deviations (Chestnut names, offset 44).
 *
 * Documented cost (constants only, Q-DESK-682 B): the sources give no percentage, so no gap to a target exists; Black (33.252%) is still the
 * second most common colour although the 1953 horses were almost all dark, and Roan 3% is left for Dot's research (undecided).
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Tokara horse.txt');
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

// Equoria-f2gm0: forced-loci streams for Seal Brown (8.575% of the breed) and the two small Roan families (Red Roan 0.45%, Blue Roan 0.9976%).
// Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call
// calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261602,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Red Roan',
    seed: 20261603,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261604,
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
  ...greyNames,
];
// Equoria-f2gm0: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 20.2045 },
  { names: ['Golden Bay'], percent: 3.711 },
  { names: ['Mahogany Bay'], percent: 6.5974 },
  { names: ['Blood Bay'], percent: 4.948 },
  { names: ['Copper Bay'], percent: 3.711 },
  { names: ['Honey Bay'], percent: 2.0617 },
  { names: ['Wild Bay'], percent: 0.387 },
  { names: ['Red Chestnut'], percent: 4.656 },
  { names: ['Light Chestnut'], percent: 1.6005 },
  { names: ['Dark Chestnut'], percent: 1.5277 },
  { names: ['Liver Chestnut'], percent: 1.5277 },
  { names: ['Standard Chestnut'], percent: 4.2195 },
  { names: ['Golden Chestnut'], percent: 1.0185 },
  { names: ['Nonfading Black'], percent: 16.1272 },
  { names: ['Fading Black'], percent: 16.1272 },
  ...sealNames.map(name => ({ names: [name], percent: 1.4292 })),
  { names: ['Red Roan'], percent: 0.45 },
  { names: ['Bay Roan'], percent: 1.2872 },
  { names: ['Blue Roan'], percent: 0.9976 },
  { names: ['Seal Brown Roan'], percent: 0.2652 },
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
    percent: 14.55,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 41.6207,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 8.575 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 32.2544 },
  { label: 'Roan (all names)', names: ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 3 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 15 },
  { label: 'Black (E_ with a/a)', percent: 33.252 },
  { label: 'Bay family (E_ with A_)', percent: 51.748 },
  { label: 'Roan carriers', percent: 3 },
];

describe('Tokara horse coat colors (Equoria-f2gm0)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Tokara horse.txt'));
    const rng = seededRng(20261601);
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

  it('reads its own seed file: the parsed breed name is exactly Tokara horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Tokara horse');
    expect(offList).toBe(0);
  });

  it('takes Black -5 and Bay +5, leaves Chestnut at 15, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.15, 'E/e': 0.45, 'E/E': 0.4 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3912,
      'A/a': 0.3946,
      'A/A': 0.0701,
      'A/At': 0.0354,
      'At/At': 0.0044,
      'At/a': 0.0996,
      'A+/A': 0.0007,
      'A+/a': 0.004,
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
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.97, 'Rn/rn': 0.03 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'Rn_Roan', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // The Seal Brown share of the Bay family stays as it was: (A/At + At/At + At/a) over the non-black Agouti weight, 0.126/0.55 before.
    const agouti = profile.alleleWeights.A_Agouti;
    const sealShare = (agouti['A/At'] + agouti['At/At'] + agouti['At/a']) / (1 - agouti['a/a']);
    expect(sealShare).toBeCloseTo(0.126 / 0.55, 3);
  });

  it('fails if the old weights return: the old A map is not the seed, and the old Black and Bay shares do not roll', () => {
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.45);
    expect(profile.alleleWeights.A_Agouti['A/a']).not.toBe(0.36);
    expect(Math.abs((genotypeCounts.black / shadeRolls) * 100 - 38.25)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.bayFamily / shadeRolls) * 100 - 46.75)).toBeGreaterThan(4);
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

  it('moves each colour at most one 5-point step from the old contract (15 Chestnut, 38.25 Black, 46.75 Bay family), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step per colour, never to a quoted number, and the cap includes the colour that
    // receives the freed share: Bay gets exactly the five points Black gave up (to rounding of the four-place weights), nothing else rises.
    // The shares are computed from the seed's own E and A weight maps; the old contract is the 15/38.25/46.75 the seed held on master.
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const chestnut = e['e/e'] * 100;
    const black = (1 - e['e/e']) * a['a/a'] * 100;
    const bayFamily = 100 - chestnut - black;
    expect(Math.abs(chestnut - 15)).toBeLessThan(0.0001);
    expect(black - 38.25).toBeCloseTo(-5, 1);
    expect(bayFamily - 46.75).toBeCloseTo(5, 1);
    for (const [colour, before, after] of [
      ['Chestnut', 15, chestnut],
      ['Bay family', 46.75, bayFamily],
      ['Black', 38.25, black],
    ]) {
      expect([colour, Math.abs(after - before) <= 5.01]).toEqual([colour, true]);
    }
    // Roan 3% is undecided (no source reports classic roan, none gives a figure) and is not moved by this step.
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).toBe(0.03);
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
    // Markings are the Equoria-maaln values (face white 40%, per-leg 0.15); this step does not touch them.
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.2, strip: 0.11, blaze: 0.03, snip: 0.06 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.15);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.06, pangare: 0.08, rabicano: 0.05 });
  });
});
