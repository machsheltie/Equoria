/**
 * Percheron founder colors, round 1 (Equoria-ans1c; Q-DESK-680 A, Q-DESK-760, Q-DESK-682 B). Targets are game estimates, never shown
 * to players.
 *
 * Evidence: the Percheron is the French SHPF / IFCE main studbook as it is today (Q-DESK-680 A). The stud-book rules 2024, art. 5-1-d,
 * enter French-born foals by ancestry only in "une robe grise ou noire", and Annexe 1 (standard) accepts "seul le noir et le gris";
 * chestnut and roan are not accepted. No purebred French-book chestnut or roan was found, so neither is a colour actively in the pure
 * breed (Q-DESK-760). US Percherons are out of scope.
 *
 * Old contract (seed on master): E_Extension e/e 0.05, E/e 0.30, E/E 0.65 and Rn_Roan Rn/rn 0.03, rn/rn 0.97, so 1.94% of founders were
 * visible Chestnut and 1.2% classic Roan (Bay Roan 0.4378, Blue Roan 0.627, Red Roan 0.06, Seal Brown Roan 0.0752).
 * New ruling, round 1 only: Chestnut out (e/e 0.05 -> 0, the freed 5 points to E/E 0.65 -> 0.70; E/e carriers stay 0.30, so two carriers
 * can still breed a Chestnut foal) and classic Roan out (Rn/rn 0.03 -> 0, rn/rn -> 1; Rn/rn stays an allowed pair for existing horses).
 * No Bay -> Black step this round (a later round, one 5-point step). Grey (0.60), Agouti, Dun (nd only), markings, modifiers, shade maps,
 * ratings and temperaments do not move. Existing horses keep their genes.
 *
 * Visible colours before and after, percent of founders (exact enumeration of the genotype weights, then checked by the rolls below);
 * every colour moves less than 5 points:
 *   Black 20.273 -> 22.000 (+1.727)   Bay family 14.1542 -> 15.360 (+1.2058)   Seal Brown 2.4328 -> 2.640 (+0.2072)
 *   Chestnut 1.94 -> 0 (-1.94)        Roan (4 names) 1.2 -> 0 (-1.2)           Grey (6 names) 60 -> 60 (the names re-split by genotype hash:
 *   Dapple 10.9017 -> 9.3111, Steel 3.048 -> 2.4216, Rose 16.6598 -> 17.0343, White 25.6799 -> 27.9354, Fleabitten 2.2205 -> 2.1903,
 *   Light Dapple 1.4901 -> 1.1073; the largest move is White Grey +2.2555).
 *
 * Colors by name (the engine names them; grey hides everything under it): Standard, Golden and Mahogany Bay (0.4/0.3/0.3), Nonfading and
 * Fading Black (0.5/0.5), seven Seal Brown names (1/7 each) and six Grey names chosen by the genotype hash. No Chestnut, Roan, Dun, Cream,
 * Silver, Champagne, pattern or white coat rolls. The one seal brown modifier name the namer could give this profile (Seal Brown Roan)
 * never rolls now; every other seal brown modifier name (Seal Dun, Seal Buckskin, Seal Brown Dunskin, Seal Perlino, Seal Pearl, Mushroom
 * Seal Brown, Sable, Seal Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun) has its own never-rolls check.
 *
 * Shade families (every shadeBias entry in the seed, listed by script: Bay, Seal Brown, Black, Chestnut, Red Roan, Blue Roan; the last
 * three cannot roll now and are pinned by the exact weight maps and the never-rolls checks). Expected shares are hard-coded percents of
 * the whole breed (non-grey 0.40 x E dominant 1.0: Black a/a 0.55, Bay family 0.384, Seal Brown 0.066; the grey split enumerated over
 * the real genotype hash), never read from the seed under test. Tolerances are 4.2 sampling deviations capped at 0.15 points for a name
 * and 0.3 for a family.
 *
 * Coverage table (measured by script; "worst" is the largest deviation in sampling deviations over seven seeds, the committed seeds plus
 * offsets 11, 22, 33, 44, 55 and 66, against a limit of 4.2):
 *   family (shadeBias)   founder share  stream                                  tolerance      sd multiple   worst
 *   Bay (shadeBias)      15.3600%       whole-breed name, 3 (1.7M)              0.0675-0.0774  4.20         1.39-1.91
 *                                       whole-breed family (1.7M)               0.1161         4.20         1.95
 *   Seal Brown           2.6400%        whole-breed name, 7 at 0.3771 (1.7M)    0.0197         4.20         1.04-2.10
 *   (under 5%)                          whole-breed family (1.7M)               0.0516         4.20         2.61
 *                                       forced loci, within family (1.0M)       0.1470         4.20         2.75
 *   Black                22.0000%       whole-breed name, 2 (1.7M)              0.1008         4.20         1.12-1.29
 *                                       whole-breed family (1.7M)               0.1334         4.20         1.03
 *   Chestnut, Red Roan, Blue Roan       0.0000% (out; exact weight maps and never-rolls checks)
 *   (no shadeBias entry) six Grey names: Dapple 9.3111 (0.0936), Steel 2.4216 (0.0495), Rose 17.0343 (0.1211), White 27.9354 (0.1445),
 *   Fleabitten 2.1903 (0.0471), Light Dapple 1.1073 (0.0337), each 4.20 deviations, worst 0.87-1.92; Grey family 60% (0.1578, 4.20, 1.36).
 *   Genotype E/e 30% / E/E 70% on the same stream: fixed 0.3 points, 8.54 deviations, worst 0.79.
 * Largest deviation over all seven seeds and every check: 2.75 sampling deviations (Seal Brown forced stream; whole-breed 2.61).
 * Seeds: whole-breed stream 20262301 and forced stream 20262302, fixed before any run; none was chosen to pass.
 *
 * Documented cost (constants only, Q-DESK-682 B): the French book admits only Grey and Black, so Bay and Seal Brown are still 15.36% and
 * 2.64% of founders; the Bay-family step toward Black is round 2 (a later bead). Dot has no published colour percentages for the French
 * book, so no target rate is claimed.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Percheron.txt');
const tolerance = 0.003;
const shadeRolls = 1700000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const forcedRolls = 1000000;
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
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealNameOfShade = {
  standard: 'Standard Seal Brown',
  dark: 'Dark Seal Brown',
  light: 'Light Seal Brown',
  sealskin: 'Sealskin',
  black: 'Black Seal Brown',
  mahogany: 'Mahogany Seal Brown',
  chocolate: 'Chocolate Seal Brown',
};
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Every name the namer gives that this profile cannot roll: Chestnut and Roan are out (Equoria-ans1c), the rest have no gene.
const neverRollNames = [
  'Red Chestnut',
  'Light Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Red Roan',
  'Blue Roan',
  'Bay Roan',
  'Seal Brown Roan',
  'Seal Dun',
  'Seal Buckskin',
  'Seal Brown Dunskin',
  'Seal Perlino',
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Seal Brown Pearl Cream',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Bay Dun',
  'Grulla',
];
// Equoria-ans1c: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 6.144 },
  { names: ['Golden Bay'], percent: 4.608 },
  { names: ['Mahogany Bay'], percent: 4.608 },
  { names: ['Nonfading Black'], percent: 11 },
  { names: ['Fading Black'], percent: 11 },
  ...sealNames.map(name => ({ names: [name], percent: 0.377143 })),
  { names: ['Dapple Grey'], percent: 9.3111 },
  { names: ['Steel Grey'], percent: 2.4216 },
  { names: ['Rose Grey'], percent: 17.0343 },
  { names: ['White Grey'], percent: 27.9354 },
  { names: ['Fleabitten Grey'], percent: 2.1903 },
  { names: ['Light Dapple Grey'], percent: 1.1073 },
];
const familyShareTargets = [
  { label: 'Bay (plain)', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 15.36 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.64 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 22 },
  { label: 'Grey (all names)', names: greyNames, percent: 60 },
];
// Old contract, exact enumeration of the seed on master (percent of the whole breed): the "no colour moves 5 points" check.
const oldShares = {
  'Standard Bay': 5.66168,
  'Golden Bay': 4.24626,
  'Mahogany Bay': 4.24626,
  'Nonfading Black': 10.1365,
  'Fading Black': 10.1365,
  ...Object.fromEntries(sealNames.map(name => [name, 0.347543])),
  'Dapple Grey': 10.9017,
  'Steel Grey': 3.048,
  'Rose Grey': 16.6598,
  'White Grey': 25.6799,
  'Fleabitten Grey': 2.2205,
  'Light Dapple Grey': 1.4901,
  Chestnut: 1.94,
  Roan: 1.2,
};
// Forced-loci stream for Seal Brown (under 5% of founders): every share is a hard-coded percent of the family.
const forcedStream = {
  family: 'Seal Brown',
  seed: 20262302,
  count: forcedRolls,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
  shares: Object.fromEntries(sealNames.map(name => [name, 14.2857])),
};

describe('Percheron coat colors (Equoria-ans1c)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let eeCarriers = 0;
  let eCarriers = 0;
  let roanCarriers = 0;
  const shadeCounts = new Map();
  let forced;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Percheron.txt'));
    const shadeRng = seededRng(20262301);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        eeCarriers++;
      } else if (genotype.E_Extension === 'E/e') {
        eCarriers++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        roanCarriers++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced stream: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    const { seed, count, loci, family } = forcedStream;
    const rollRng = seededRng(seed);
    const tallies = new Map();
    for (let i = 0; i < count; i++) {
      const name = sealNameOfShade[selectShade(family, profile.shadeBias, 0, rollRng)];
      tallies.set(name, (tallies.get(name) ?? 0) + 1);
    }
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
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[shade]) {
        mismatches++;
      }
    }
    forced = { tallies, colorNames: [...colorNames].sort(), mismatches };
  }, 200000);

  it('reads its own seed file: the parsed breed name is exactly Percheron, and only listed genotypes roll', () => {
    expect(breedName).toBe('Percheron');
    expect(offList).toBe(0);
  });

  it('takes Chestnut and classic Roan out of the founders and gives the freed 5 points to E/E, keeping every other weight map', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0, 'E/e': 0.3, 'E/E': 0.7 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.55,
      'A/a': 0.24,
      'A/A': 0.096,
      'A/At': 0.048,
      'At/At': 0.006,
      'At/a': 0.06,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.4, 'G/g': 0.5, 'G/G': 0.1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: no founder is e/e or carries classic Roan, and neither old share rolls', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).not.toBe(0.05);
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.03);
    expect(eeCarriers).toBe(0);
    expect(roanCarriers).toBe(0);
    expect(shadeCounts.size).toBeGreaterThan(0);
  });

  it('keeps the six shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Bay: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown': {
        standard: 0.143,
        dark: 0.143,
        light: 0.143,
        sealskin: 0.143,
        black: 0.143,
        mahogany: 0.143,
        chocolate: 0.143,
      },
      Black: { standard: 0.5, faded: 0.5 },
      Chestnut: { light: 0.3, medium: 0.4, dark: 0.3 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
    });
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('moves no visible colour 5 points or more from the old contract (measured on the rolls against the old exact shares)', () => {
    for (const [name, before] of Object.entries(oldShares)) {
      if (name === 'Chestnut' || name === 'Roan') {
        continue;
      }
      expect([name, Math.abs(shareOf([name]) * 100 - before) < 5]).toEqual([name, true]);
    }
    for (const { label, names, percent } of familyShareTargets) {
      const before = names.reduce((sum, name) => sum + (oldShares[name] ?? 0), 0);
      // Black, Bay and Seal Brown rose by under 2 points each; the grey names re-split but the family stays 60.
      expect([label, Math.abs(percent - before) < 5]).toEqual([label, true]);
    }
    expect(Math.abs(0 - oldShares.Chestnut)).toBeLessThan(5);
    expect(Math.abs(0 - oldShares.Roan)).toBeLessThan(5);
  });

  it('rolls only the named coats: Bay, Black, Seal Brown and Grey', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls the hidden e allele in carriers at 30% and E/E at 70% (fixed 0.3 points), so a Chestnut foal stays possible from two carriers', () => {
    expect(Math.abs(eCarriers / shadeRolls - 0.3)).toBeLessThan(tolerance);
    expect(Math.abs(1 - eCarriers / shadeRolls - 0.7)).toBeLessThan(tolerance);
    expect(profile.disallowedCombinations).toEqual({});
  });

  it(`names every Seal Brown horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
    expect(forced.colorNames).toEqual([...sealNames].sort());
    expect(forced.mismatches).toBe(0);
  });

  it(`rolls Seal Brown names within 0.15 points of the family on its own forced-loci stream (${forcedRolls} rolls)`, () => {
    expect([...forced.tallies.keys()].sort()).toEqual([...sealNames].sort());
    for (const [name, percent] of Object.entries(forcedStream.shares)) {
      const share = ((forced.tallies.get(name) ?? 0) / forcedRolls) * 100;
      const limit = shareTolerance(percent, forcedRolls, shadeCap);
      expect([name, Math.abs(share - percent) < limit]).toEqual([name, true]);
    }
  });

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...[30, 70].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...Object.entries(forcedStream.shares).map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no founder carries the gene or the name is out)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.06, pangare: 0.05, rabicano: 0.04 });
  });
});
