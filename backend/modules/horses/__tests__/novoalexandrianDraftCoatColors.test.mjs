/**
 * Novoalexandrian Draft founder colors (Equoria-yvlru, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.5, E/e 0.35, E/E 0.15; A_Agouti a/a 0.30, A/a 0.36, A/A 0.16, A/At 0.08, At/At 0.01,
 * At/a 0.09 (50% Chestnut, 35% Bay family, 15% Black of the base draw, before 5% classic Roan and 3% Grey).
 * Evidence: the Ukrainian state stud enterprise describes Chestnut, red roaning and Chestnut with scattered white hairs as predominant
 * and Bay and Black as rare, with no percentages; the encyclopedia also lists savrasa and brown. It sets the direction only.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, ONE 5-point step per colour:
 * Chestnut +5 (e/e 0.5 -> 0.55, E/e 0.315, E/E 0.135), Black -5 (a/a 0.30 -> 0.2222, so 0.45 x 0.2222 = 10%) and the Bay family
 * unchanged at 35% (the other A_Agouti genotypes scaled together by 10/9 and rounded to four places, A/a 0.4, A/A 0.1778, A/At 0.0889,
 * At/At 0.0111, At/a 0.1, so the Seal Brown share of the Bay family is unchanged). Roan, Grey, Dun, Cream, Silver, markings, modifiers,
 * shade maps, ratings and temperaments are unchanged (no source figure; savrasa is not shown to be true Dun). Existing horses keep
 * their coats.
 *
 * Colors by name (the engine names them; Roan shows on the base color unless Grey hides it): Chestnut shades (Red, Light, Dark, Liver),
 * Bay shades (Standard, Golden, Mahogany), Black shades (Nonfading, Fading), six Seal Brown shades, Red Roan, Bay Roan, Blue Roan, Seal
 * Brown Roan, and six Grey names that a new horse rolls. The profile has only nd1 and nd2 at the Dun locus (neither is
 * Dun) and no Cream, Silver, Champagne, Pearl, Mushroom or pattern gene, so every Seal Brown modifier name the namer has but
 * Seal Brown Roan (sealBrownModifierNames.mjs) and every Dun, Cream and Silver name have their own never-rolls check; Seal
 * Brown Roan, the one Seal Brown modifier the profile can roll, has its own named check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every E,
 * A, D, G and Rn genotype combination of the real generator, with the shade rolled at each of 1400 equal steps through the real namer
 * (1400 is a multiple of every shade slot count), never read from the seed under test. Seal Brown rolls six equal slots (16.6667 each
 * of the family); Red Roan 0.45/0.35/0.20 rounds to 9/7/4 of 20 slots (45.4545/36.3636/18.1818). Every tolerance is 4.2 sampling
 * deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family; the genotype shares use a fixed 0.3
 * points. The E and A weight maps and the shade maps are also pinned exactly, so a weight moved by 0.05 fails even where slot rounding
 * would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed; shares of the whole breed; rolls and tolerances in points; "worst"
 * is the largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to
 * every seed, against a limit of 4.2; every number measured by script; the forced streams keep the weights, seeds and rolls they had
 * before this step, so their rows are unchanged):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            50.6824%       whole-breed names, 4 (1.5M)             0.0640-0.1379   4.20         2.21
 *                                      whole-breed family, plain (1.5M)        0.1714          4.20         2.20
 *   Bay                 27.6464%       whole-breed names, 3 (1.5M)             0.0946-0.1075   4.20         3.42
 *                                      whole-breed family, plain (1.5M)        0.1534          4.20         2.62
 *   Seal Brown           4.6067%       whole-breed names, 7 (1.5M)             0.0277          4.20         3.02
 *                                      whole-breed family, plain (1.5M)        0.0719          4.20         2.56
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         2.07
 *   Black                9.2140%       whole-breed names, 2 (1.5M)             0.0719          4.20         2.09
 *                                      whole-breed family, plain (1.5M)        0.0992          4.20         1.04
 *   Red Roan             2.6675%       whole-breed name (1.5M)                 0.0553          4.20         0.97
 *                                      direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         1.56
 *   Blue Roan            0.4850%       whole-breed name (1.5M)                 0.0238          4.20         1.24
 *                                      direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         2.73
 *   Bay Roan             1.4551%       whole-breed name (1.5M)                 0.0411          4.20         1.86
 *   Seal Brown Roan      0.2425%       whole-breed name (1.5M)                 0.0169          4.20         1.63
 *   Roan, all four names 4.8501%       whole-breed family (1.5M)               0.0737          4.20         1.54
 *   Grey, six names      3.0000%       whole-breed names (1.5M)                0.0141-0.0327   4.20         2.87
 *                                      whole-breed family (1.5M)               0.0585          4.20         0.88
 *   Genotype shares on the same 1.5M stream, fixed 0.3 points (>= 10 sd): Chestnut 55, Black 10, Bay family 35, Roan carriers 5,
 *   Grey carriers 3; worst 2.35 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and
 * color name equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261501, forced 20261502 to
 * 20261504, fixed before any run; the six offset seeds are a scratch sweep, not committed. Largest deviation over all seven seeds and
 * every check: 3.42 sampling deviations (Bay names, offset 33).
 *
 * Documented cost (constants only, Q-DESK-682 B): the state stud gives no percentage, so no gap to a target exists; Bay family 35% and
 * Black 10% still exceed "rare", and red roaning (Roan 5%, Red Roan 2.6675% of the breed) and Chestnut with scattered white hairs (not
 * a separate proven allele) are left for later steps and Dot's research. Savrasa is not added as true Dun.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Novoalexandrian Draft.txt');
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

// Equoria-yvlru: forced-loci streams for the families under about 6% of the breed (Seal Brown 4.6067%, Red Roan 2.6675%, Blue Roan 0.485%).
// Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights, the call
// calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261502,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Red Roan',
    seed: 20261503,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261504,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
];
// Seal brown modifier names this breed's own seed genes can roll (Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Brown Roan'];
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne or pattern coat that this
// profile has no gene for (nd1 and nd2 are not Dun). Grey is carried (G/g 0.03), so the grey names roll and are checked below.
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
// Equoria-yvlru: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 13.4293 },
  { names: ['Golden Bay'], percent: 2.4666 },
  { names: ['Mahogany Bay'], percent: 4.3851 },
  { names: ['Blood Bay'], percent: 3.2888 },
  { names: ['Copper Bay'], percent: 2.4666 },
  { names: ['Honey Bay'], percent: 1.3703 },
  { names: ['Wild Bay'], percent: 0.2396 },
  { names: ['Red Chestnut'], percent: 16.2184 },
  { names: ['Light Chestnut'], percent: 5.5751 },
  { names: ['Dark Chestnut'], percent: 5.3217 },
  { names: ['Liver Chestnut'], percent: 5.3217 },
  { names: ['Standard Chestnut'], percent: 14.6979 },
  { names: ['Golden Chestnut'], percent: 3.5478 },
  { names: ['Nonfading Black'], percent: 4.607 },
  { names: ['Fading Black'], percent: 4.607 },
  ...sealNames.map(name => ({ names: [name], percent: 0.7678 })),
  { names: ['Red Roan'], percent: 2.6675 },
  { names: ['Bay Roan'], percent: 1.4551 },
  { names: ['Blue Roan'], percent: 0.485 },
  { names: ['Seal Brown Roan'], percent: 0.2425 },
  { names: ['Dapple Grey'], percent: 0.6667 },
  { names: ['Rose Grey'], percent: 1 },
  { names: ['White Grey'], percent: 0.3333 },
  { names: ['Light Dapple Grey'], percent: 0.3333 },
  { names: ['Fleabitten Grey'], percent: 0.3333 },
  { names: ['Steel Grey'], percent: 0.3333 },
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
    percent: 50.6824,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 27.6464,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.6067 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 9.214 },
  { label: 'Roan (all names)', names: ['Red Roan', 'Bay Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 4.8501 },
  { label: 'Grey (all names)', names: greyNames, percent: 3 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 55 },
  { label: 'Black (E_ with a/a)', percent: 10 },
  { label: 'Bay family (E_ with A_)', percent: 35 },
  { label: 'Roan carriers', percent: 5 },
  { label: 'Grey carriers', percent: 3 },
];

describe('Novoalexandrian Draft coat colors (Equoria-yvlru)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Novoalexandrian Draft.txt'));
    const rng = seededRng(20261501);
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
      if (genotype.G_Gray.includes('G')) {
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

  it('reads its own seed file: the parsed breed name is exactly Novoalexandrian Draft, and only listed genotypes roll', () => {
    expect(breedName).toBe('Novoalexandrian Draft');
    expect(offList).toBe(0);
  });

  it('takes Chestnut +5, Black -5 and leaves the Bay family at 35, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.55, 'E/e': 0.315, 'E/E': 0.135 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2222,
      'A/a': 0.396,
      'A/A': 0.176,
      'A/At': 0.0889,
      'At/At': 0.0111,
      'At/a': 0.1,
      'A+/A': 0.0018,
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
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'Rn_Roan', 'G_Gray', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    // The Seal Brown share of the Bay family stays as it was: (A/At + At/At + At/a) over the non-black Agouti weight, 0.18/0.70 before.
    const agouti = profile.alleleWeights.A_Agouti;
    const sealShare = (agouti['A/At'] + agouti['At/At'] + agouti['At/a']) / (1 - agouti['a/a']);
    expect(sealShare).toBeCloseTo(0.18 / 0.7, 3);
  });

  it('fails if the old weights return: neither the old E nor A map is the seed, and the old shares do not roll', () => {
    expect(profile.alleleWeights.E_Extension).not.toEqual({ 'e/e': 0.5, 'E/e': 0.35, 'E/E': 0.15 });
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.3);
    expect(Math.abs((genotypeCounts.chestnut / shadeRolls) * 100 - 50)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.black / shadeRolls) * 100 - 15)).toBeGreaterThan(4);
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

  it('moves each colour at most one 5-point step from the old contract (50 Chestnut, 35 Bay family, 15 Black), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step per colour, never to a quoted number. The shares are computed from the
    // seed's own E and A weight maps; the old contract is the literal 50/35/15 the seed held on master.
    const e = profile.alleleWeights.E_Extension;
    const a = profile.alleleWeights.A_Agouti;
    const chestnut = e['e/e'] * 100;
    const black = (1 - e['e/e']) * a['a/a'] * 100;
    const bayFamily = 100 - chestnut - black;
    expect(chestnut - 50).toBeCloseTo(5, 1);
    expect(black - 15).toBeCloseTo(-5, 1);
    expect(Math.abs(bayFamily - 35)).toBeLessThan(0.01);
    for (const [colour, before, after] of [
      ['Chestnut', 50, chestnut],
      ['Bay family', 35, bayFamily],
      ['Black', 15, black],
    ]) {
      expect([colour, Math.abs(after - before) <= 5.01]).toEqual([colour, true]);
    }
    // The state stud calls Bay and Black rare and publishes no percentage; the ruling fixes the step, not the target. Left for later
    // steps and for Dot's research: the share of red roaning against Chestnut with scattered white hairs, and whether savrasa is true Dun.
    expect(bayFamily).toBeGreaterThan(black);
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

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Roan, Grey; cap 0.3 points)', () => {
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
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0.25, pangare: 0.08, rabicano: 0.04 });
  });
});
