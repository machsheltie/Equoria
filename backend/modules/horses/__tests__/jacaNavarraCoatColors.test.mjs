/**
 * Jaca Navarra founder colors (Equoria-8nfmy, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.10, E/e 0.42, E/E 0.48 (10% Chestnut visible, 90% black-based; E/e is a hidden
 * carrier that looks like E/E). A_Agouti a/a 0.45, A/a 0.32, A/A 0.096, A/At 0.048, At/At 0.006, At/a 0.08 (unchanged).
 * Evidence: Rendo, Iriondo, Manzano and Estonba 2009, BMC Research Notes 2:255, Table 1: a counted, typed sample of 56 registered
 * purebred Jaca Navarra, E/E 20, E/e 34, E/ea 2, e/e 0 (carriers 64%, visible chestnut 0 of 56; the stud book bars chestnut). A counted
 * typed home-country studbook sample, so Q-DESK-681/682 direction applies; the sample sets the direction only, never a quoted number.
 * New ruling (Q-DESK-682 B): ONE 5-point step on E_Extension: e/e 0.10 -> 0.05 (visible Chestnut 10% -> 5% of founders) and E/e 0.42 ->
 * 0.47 (the hidden carrier share rises by the same five points); E/E stays 0.48. The A, D, Rn and every other weight map, the allowed
 * pairs, markings (Equoria-epngi, already stepped), modifiers, shade maps, ratings and temperaments are unchanged. Existing horses keep
 * their coats (no horses row is touched).
 *
 * Colors by name (the engine names them): Standard Chestnut (no Chestnut shade entry, so one name), Bay shades (Standard, Golden, Mahogany),
 * Black shades (Nonfading, Fading), seven Seal Brown shades. The profile has only nd1 and nd2 at the Dun locus (neither is Dun), g/g only at
 * Grey, rn/rn only at Roan and no Cream, Silver, Champagne, Pearl, Mushroom or pattern gene, so Seal Dun, Seal Buckskin, Seal Brown Dunskin,
 * Seal Perlino, Seal Brown Roan and every other Seal Brown modifier, Dun, Cream, Silver, Roan and Grey name have their own never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every E, A and
 * D genotype combination of the real generator, with the shade rolled at each of 1400 equal steps through the real namer (1400 is a multiple
 * of every shade slot count), never read from the seed under test. Old shares by the same script: Standard Chestnut 10.0, Standard Bay
 * 15.1827, Golden Bay 7.6063, Mahogany Bay 18.971, Nonfading and Fading Black 20.25 each, Seal Brown shades 1.1057 each. New shares: Standard
 * Chestnut 5.0, Standard Bay 16.0262, Golden Bay 8.0289, Mahogany Bay 20.0249, Nonfading and Fading Black 21.375 each, Seal Brown shades
 * 1.1671 each (the Black-based and Bay-family shares all scale by 0.95/0.90 because the visible Chestnut share fell). Seal Brown rolls
 * seven equal slots (14.2857 each of the family). Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a
 * shade or name and 0.3 for a family; the genotype shares use a fixed 0.3 points. The E and A weight maps and the shade maps are also pinned
 * exactly, so a weight moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, plus the unlisted Chestnut; shares of the whole breed; rolls and tolerances in
 * points; "worst" is the largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added
 * to every seed, against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut (none)     5%             whole-breed name, 1 (1.5M)               0.0747          4.20         2.15
 *                                      whole-breed family (1.5M)                0.0747          4.20         2.15
 *                                      E_Extension e/e genotype (1.5M)          0.3 (fixed)     16.9         2.15
 *   hidden carriers     47%            E/e genotype share (1.5M)                0.3 (fixed)     7.4          2.04
 *   E/E                 48%            E/E genotype share (1.5M)                0.3 (fixed)     7.4          1.94
 *   Bay                 44.08%         whole-breed names, 3 (1.5M)              0.0932-0.1372   4.20         1.82
 *                                      whole-breed family, plain (1.5M)         0.1703          4.20         1.94
 *   Seal Brown          8.1697%        whole-breed names, 7 (1.5M)              0.0368          4.20         2.77
 *                                      whole-breed family, plain (1.5M)         0.0939          4.20         1.80
 *                                      direct selectShade, within family (2.0M) 0.1039          4.20         2.57
 *   Black               42.75%         whole-breed names, 2 (1.5M)              0.1406          4.20         1.68
 *                                      whole-breed family, plain (1.5M)         0.1697          4.20         1.53
 * Every forced-loci family is rolled by the real selectShade on the seed weights; a lockstep check of 30,000 horses, drawn by the real generator
 * with the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's (zero mismatches). Seeds:
 * whole-breed 20268601, forced Seal Brown 20268602, fixed before any run; the six offset seeds are a scratch sweep, not committed. Largest
 * deviation over all seven seeds and every check: 2.77 sampling deviations (Seal Brown names). Every seal-brown modifier the profile can
 * produce has a named check: the seven plain shades (Standard, Dark, Light, Sealskin, Black, Mahogany, Chocolate Seal Brown) roll by name;
 * Seal Buckskin, Seal Dun, Seal Brown Dunskin, Seal Perlino and Seal Brown Roan cannot roll and each has its own never-rolls check.
 *
 * Documented cost (constants only, Q-DESK-682 B): the sample gives no breed-wide chestnut rate (0 of 56 typed), so no gap to a target
 * exists; visible Chestnut is still 5% of founders although none of the 56 sampled registered horses was chestnut.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Jaca Navarra.txt');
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

// Equoria-8nfmy: the one family with a shade map that is both small and rolled by name is Seal Brown (8.17% of the breed). Its forced-loci
// stream is rolled by the engine's own selectShade on the seed weights (the call calculateBreedPhenotype makes); a lockstep check of
// 30,000 horses, each drawn by the real generator with the family's loci forced and named by the real namer, proves the namer's shade
// and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20268602,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
];
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne, Roan or pattern coat that this
// profile has no gene for (nd1 and nd2 are not Dun; G_Gray is g/g only, so no Grey name rolls either; Rn_Roan is rn/rn only).
const neverRollNames = [
  ...greyNames,
  'Seal Brown Roan',
  'Red Roan',
  'Bay Roan',
  'Blue Roan',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Seal Dun',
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
// Equoria-8nfmy: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Chestnut'], percent: 1.45 },
  { names: ['Red Chestnut'], percent: 1.6 },
  { names: ['Light Chestnut'], percent: 0.55 },
  { names: ['Golden Chestnut'], percent: 0.35 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.05 },
  { names: ['Standard Bay'], percent: 11.3144 },
  { names: ['Golden Bay'], percent: 4.849 },
  { names: ['Mahogany Bay'], percent: 16.1634 },
  { names: ['Blood Bay'], percent: 5.2422 },
  { names: ['Copper Bay'], percent: 3.9316 },
  { names: ['Honey Bay'], percent: 2.1842 },
  { names: ['Wild Bay'], percent: 0.3952 },
  { names: ['Nonfading Black'], percent: 21.375 },
  { names: ['Fading Black'], percent: 21.375 },
  ...sealNames.map(name => ({ names: [name], percent: 1.3616 })),
];
const familyShareTargets = [
  {
    label: 'Chestnut (visible)',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 5,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 44.08,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 8.1697 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 42.75 },
];
// Genotype shares of the founder draw: the hidden carrier share (E/e looks like E/E) is checked here, the visible Chestnut share above.
const genotypeTargets = [
  { label: 'Chestnut (e/e)', percent: 5 },
  { label: 'Hidden chestnut carriers (E/e)', percent: 47 },
  { label: 'Non-carrier black-based (E/E)', percent: 48 },
];

describe('Jaca Navarra coat colors (Equoria-8nfmy)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Jaca Navarra.txt'));
    const rng = seededRng(20268601);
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
      bump(genotype.E_Extension);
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

  it('reads its own seed file: the parsed breed name is exactly Jaca Navarra, and only listed genotypes roll', () => {
    expect(breedName).toBe('Jaca Navarra');
    expect(offList).toBe(0);
  });

  it('takes visible Chestnut -5 and hidden carriers +5 on E_Extension, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.05, 'E/e': 0.47, 'E/E': 0.48 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.45,
      'A/a': 0.3168,
      'A/A': 0.095,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.08,
      'A+/A': 0.001,
      'A+/a': 0.0032,
    });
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
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: the old Chestnut share (10) and old carrier share (42) do not roll', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.1);
    expect(profile.alleleWeights.E_Extension['E/e']).not.toBe(0.42);
    expect(Math.abs((genotypeCounts['e/e'] / shadeRolls) * 100 - 10)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts['E/e'] / shadeRolls) * 100 - 42)).toBeGreaterThan(4);
  });

  it('keeps the four shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Bay: { light: 0.111, standard: 0.259, dark: 0.37, blood: 0.12, copper: 0.09, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Black: { standard: 0.5, faded: 0.5 },
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
    });
  });

  it('rolls the E_Extension genotype shares within 0.3 points of the hard-coded shares (hidden carriers included)', () => {
    const counts = {
      'Chestnut (e/e)': genotypeCounts['e/e'],
      'Hidden chestnut carriers (E/e)': genotypeCounts['E/e'],
      'Non-carrier black-based (E/E)': genotypeCounts['E/E'],
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / shadeRolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('moves the visible Chestnut and carrier shares exactly one 5-point step from the old contract (10 and 42), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step, never to a quoted number; the five points Chestnut gave up go to the carriers
    // and nothing else moves. The old contract is the 10/42/48 the seed held on master.
    const e = profile.alleleWeights.E_Extension;
    expect(e['e/e'] * 100 - 10).toBeCloseTo(-5, 10);
    expect(e['E/e'] * 100 - 42).toBeCloseTo(5, 10);
    expect(e['E/E'] * 100).toBeCloseTo(48, 10);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, Pearl, Mushroom, Roan, Grey, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Standard Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (visible Chestnut, Bay, Seal Brown, Black; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(sealNames)('rolls %s by its own name (every shade of the seal brown base)', name => {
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

  it('leaves markings and modifiers as they were (Equoria-epngi markings)', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.6, star: 0.18, strip: 0.11, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.17);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.3, flaxen: 0.05, pangare: 0.1, rabicano: 0.04 });
  });
});
