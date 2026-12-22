/**
 * Hispano-Arabe founder colors (Equoria-tx3gr, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.32, E/e 0.42, E/E 0.26 (visible Chestnut 20.8% of founders after Grey: 0.32 x 0.65 non-grey).
 * G_Gray g/g 0.65, G/g 0.28, G/G 0.07 (35% Grey), A_Agouti, D_Dun (nd1 and nd2 only) and every other weight map are unchanged.
 * Evidence: UEGHa Catalogo de Reproductores Hispano-Arabes 2025, n=188 registered breeding stallions by capa: Tordo (grey) 71 (37.8%),
 * Alazan (chestnut) 68 (36.2%), Castano (bay) 46 (24.5%), Perla 1, Negro 1, Isabela 1. Stallions only, an elite catalogue, so the count sets
 * the direction only, never a quoted number. Grey (35% against 37.8%) is within 5 points and does not move. Perla and Isabela are one stallion
 * each with no typed gene (Q-DESK-684): no Cream, Pearl or look-alike is added.
 * New ruling (Q-DESK-682 B): ONE 5-point step on E_Extension: e/e 0.32 -> 0.37 (visible Chestnut 20.8% -> 24.05% of founders; 32% -> 37% of
 * the non-grey horses) taken from E/E 0.26 -> 0.21; E/e stays 0.42. Bay and Black stay over-represented against the catalogue (about 25.4% and
 * 11.5% of founders, 44% of the non-grey horses against 24.5%): a later round may lower them. Markings, modifiers, shade maps, ratings and
 * temperaments are unchanged. Existing horses keep their coats (no horses row is touched).
 *
 * Colors by name (the engine names them): four Chestnut names (Light, Red, Dark, Liver), Bay shades (Standard, Golden, Mahogany), Black shades
 * (Nonfading, Fading), six Seal Brown shades and the six Grey names. A new horse rolls its Grey name, whatever its base color. The profile has only nd1 and nd2 at the Dun locus (neither is Dun), rn/rn only at Roan and no Cream, Silver,
 * Champagne, Pearl, Mushroom or pattern gene, so Seal Dun, Seal Buckskin, Seal Brown Dunskin, Seal Perlino, Seal Brown Roan and every other Seal
 * Brown modifier, Dun, Cream, Silver and Roan name have their own never-rolls check.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over every one of the 162
 * genotype combinations of the real generator, with the shade rolled at each of 1400 equal steps through the real namer (1400 is a multiple of every
 * shade slot count), never read from the seed under test. Old shares by the same script: Light Chestnut 6.24, Red Chestnut 8.32, Dark Chestnut
 * 4.8165, Liver Chestnut 1.4235, Standard Bay 10.9475, Golden Bay and Mahogany Bay 8.2106 each, Nonfading and Fading Black 6.188 each, Seal Brown
 * shades 0.6365 each, Dapple Grey 10.2414, White Grey 9.3801, Rose Grey 8.6437, Light Dapple Grey 2.4791, Steel Grey 2.2268, Fleabitten Grey 2.0289.
 * New shares: see the constants below. Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or name
 * and 0.3 for a family; the genotype shares use a fixed 0.3 points. The E weight map and the shade maps are also pinned exactly, so a weight moved
 * by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed, plus Grey, which rolls by genotype; shares of the whole breed; tolerances in
 * points; "worst" is the largest deviation in sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to
 * every seed, against a limit of 4.2; every number measured by script):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance        sd multiple  worst
 *   Chestnut            24.05%         whole-breed names, 4 (1.5M)              0.0436-0.1011    4.20         2.03
 *                                      whole-breed family (1.5M)                0.1466           4.20         1.63
 *                                      E_Extension e/e genotype, 37% (1.5M)     0.3 (fixed)      7.6          1.63
 *   hidden carriers     42%            E/e genotype share (1.5M)                0.3 (fixed)      7.4          1.16
 *   E/E                 21%            E/E genotype share (1.5M)                0.3 (fixed)      9.0          2.13
 *   Bay                 25.3563%       whole-breed names, 3 (1.5M)              0.0909-0.1035    4.20         2.26
 *                                      whole-breed family, plain (1.5M)         0.1492           4.20         1.82
 *   Seal Brown          4.1279%        whole-breed names, 7 (1.5M)              0.0263           4.20         2.27
 *                                      whole-breed family, plain (1.5M)         0.0682           4.20         1.81
 *                                      direct selectShade, within family (2.0M) 0.1039           4.20         1.72
 *   Black               11.466%        whole-breed names, 2 (1.5M)              0.0797           4.20         2.28
 *                                      whole-breed family, plain (1.5M)         0.1093           4.20         1.49
 *   Grey (no shadeBias) 35%            whole-breed names, 6 (1.5M)              0.0480-0.1075    4.20         2.33
 *                                      whole-breed family (1.5M)                0.1636           4.20         1.61
 * Every forced-loci family is rolled by the real selectShade on the seed weights; a lockstep check of 30,000 horses, drawn by the real generator with
 * the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's (zero mismatches). Seeds: whole-breed
 * 20269101, forced Seal Brown 20269102, fixed before any run; the six offset seeds are a scratch sweep, not committed. Largest deviation over all
 * seven seeds and every check: 2.33 sampling deviations (Grey names). Every seal-brown modifier the profile can produce has a named check: the seven
 * plain shades (Standard, Dark, Light, Sealskin, Black, Mahogany, Chocolate Seal Brown) roll by name; Seal Buckskin, Seal Dun, Seal Brown Dunskin,
 * Seal Perlino and Seal Brown Roan cannot roll and each has its own never-rolls check.
 *
 * Documented cost (constants only, Q-DESK-682 B): one 5-point step leaves visible Chestnut at 24.05% of founders against the catalogue's 36.2%, and
 * Bay and Black together at about 36.8% of founders (44% of the non-grey horses) against 24.5% Castano + Negro; later rounds may close the gap.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Hispano-Árabe.txt');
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
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
const greyNames = ['Dapple Grey', 'White Grey', 'Rose Grey', 'Light Dapple Grey', 'Steel Grey', 'Fleabitten Grey'];

// Equoria-tx3gr: Seal Brown is 4.1% of the breed, so it gets a forced-loci within-family stream, rolled by the engine's own selectShade on the
// seed weights; a lockstep check of 30,000 horses, drawn by the real generator with the family's loci forced and named by the real namer, proves
// the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20269102,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
];
// Every name the namer gives a Seal Brown base, a Dun, Cream, Silver, Pearl, Mushroom, Champagne, Roan or pattern coat that this profile has no
// gene for (nd1 and nd2 are not Dun; Rn_Roan is rn/rn only).
const neverRollNames = [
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
// Equoria-tx3gr: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Red Chestnut'], percent: 7.696 },
  { names: ['Light Chestnut'], percent: 2.6455 },
  { names: ['Dark Chestnut'], percent: 2.5252 },
  { names: ['Liver Chestnut'], percent: 2.5252 },
  { names: ['Standard Chestnut'], percent: 6.9745 },
  { names: ['Golden Chestnut'], percent: 1.6835 },
  { names: ['Standard Bay'], percent: 12.3177 },
  { names: ['Golden Bay'], percent: 2.2624 },
  { names: ['Mahogany Bay'], percent: 4.0221 },
  { names: ['Blood Bay'], percent: 3.0166 },
  { names: ['Copper Bay'], percent: 2.2624 },
  { names: ['Honey Bay'], percent: 1.2569 },
  { names: ['Wild Bay'], percent: 0.2182 },
  { names: ['Nonfading Black'], percent: 5.733 },
  { names: ['Fading Black'], percent: 5.733 },
  ...sealNames.map(name => ({ names: [name], percent: 0.688 })),
  { names: ['Dapple Grey'], percent: 7.7777 },
  { names: ['White Grey'], percent: 3.8889 },
  { names: ['Rose Grey'], percent: 11.6666 },
  { names: ['Light Dapple Grey'], percent: 3.8889 },
  { names: ['Steel Grey'], percent: 3.8889 },
  { names: ['Fleabitten Grey'], percent: 3.8889 },
];
const familyShareTargets = [
  { label: 'Chestnut (visible, after Grey)', names: chestnutNames, percent: 24.05 },
  { label: 'Bay (plain)', names: bayNames, percent: 25.3563 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 4.1279 },
  { label: 'Black (plain)', names: blackNames, percent: 11.466 },
  { label: 'Grey (any name)', names: greyNames, percent: 35 },
];
// Genotype shares of the founder draw: the hidden carrier share (E/e looks like E/E) is checked here, the visible Chestnut share above.
const genotypeTargets = [
  { label: 'Chestnut (e/e)', percent: 37 },
  { label: 'Hidden chestnut carriers (E/e)', percent: 42 },
  { label: 'Non-carrier black-based (E/E)', percent: 21 },
];

describe('Hispano-Arabe coat colors (Equoria-tx3gr)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Hispano-Árabe.txt'));
    const rng = seededRng(20269101);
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
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the direct roll.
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
  }, 600000);

  it('reads its own seed file: the parsed breed name is exactly Hispano-Árabe, and only listed genotypes roll', () => {
    expect(breedName).toBe('Hispano-Árabe');
    expect(offList).toBe(0);
  });

  it('takes visible Chestnut +5 and E/E -5 on E_Extension, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.37, 'E/e': 0.42, 'E/E': 0.21 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.28,
      'A/a': 0.3564,
      'A/A': 0.1711,
      'A/At': 0.0864,
      'At/At': 0.0108,
      'At/a': 0.09,
      'A+/A': 0.0017,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.65, 'G/g': 0.28, 'G/G': 0.07 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Prl_Pearl).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: the old Chestnut share (32) and old E/E share (26) do not roll', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.32);
    expect(profile.alleleWeights.E_Extension['E/E']).not.toBe(0.26);
    expect(Math.abs((genotypeCounts['e/e'] / shadeRolls) * 100 - 32)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts['E/E'] / shadeRolls) * 100 - 26)).toBeGreaterThan(4);
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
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

  it('moves the visible Chestnut and E/E shares exactly one 5-point step from the old contract (32 and 26), read from the seed', () => {
    // Q-DESK-682 B: direction only, one small fixed step, never to a quoted number; the five points E/E gave up go to Chestnut and nothing
    // else moves. The old contract is the 32/42/26 the seed held on master.
    const e = profile.alleleWeights.E_Extension;
    expect(e['e/e'] * 100 - 32).toBeCloseTo(5, 10);
    expect(e['E/e'] * 100).toBeCloseTo(42, 10);
    expect(e['E/E'] * 100 - 26).toBeCloseTo(-5, 10);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, Pearl, Mushroom, Roan, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    for (const name of known) {
      expect([name, shadeCounts.get(name) > 0]).toEqual([name, true]);
    }
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each color family within its tolerance (visible Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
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

  it('leaves markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.32, star: 0.26, strip: 0.16, blaze: 0.14, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.28,
      pastern: 0.27,
      sock: 0.25,
      stocking: 0.2,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.1, pangare: 0.08, rabicano: 0.05 });
  });
});
