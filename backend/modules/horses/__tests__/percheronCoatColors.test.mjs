/**
 * Percheron founder colors, rounds 1 and 2 (Equoria-ans1c; Q-DESK-680 A, Q-DESK-760, Q-DESK-682 B). Targets are game estimates, never
 * shown to players.
 *
 * ROUND 2 (owner ruling Q-DESK-682 B, one 5-point step per round; Q-DESK-680 A: the French book admits only Grey and Black): the Bay
 * family moves ONE step toward Black. Old contract (round 1, on master): A_Agouti a/a 0.55, A/a 0.24, A/A 0.096, A/At 0.048, At/At
 * 0.006, At/a 0.06. New: a/a 0.60, A/A 0.064, A/At 0.032, At/At 0.004 (the A_ group 0.15 -> 0.10, still split 0.64/0.32/0.04 as the
 * Q-DESK-672 seal brown ruling in bayBreedsCarrySealBrown requires); A/a 0.24 and At/a 0.06 (the 0.8/0.2 split) stay. Bay is stepped,
 * not removed. Of the whole breed (grey 60% hides the base), exact enumeration of the genotype weights:
 *   Bay family 15.36 -> 13.44 (-1.92: Standard 6.144 -> 5.376, Golden and Mahogany 4.608 -> 4.032)
 *   Black 22 -> 24 (+2.00: Nonfading and Fading 11 -> 12 each)      Seal Brown 2.64 -> 2.56 (-0.08; each name 0.377143 -> 0.365714)
 *   Grey 60 -> 60; the six names re-split by genotype hash: Dapple 9.3111 -> 9.8364 (+0.5253), Steel 2.4216 -> 1.6344 (-0.7872), Rose
 *   17.0343 -> 16.4752 (-0.5591), White 27.9354 -> 29.0756 (+1.1402), Fleabitten 2.1903 -> 1.9662 (-0.2241), Light Dapple 1.1073 -> 1.0122 (-0.0951).
 * No colour moves 5 points, receiver included (Black +2.00 is the largest family move; White Grey +1.14 the largest name move). The
 * round-1 text below still describes the Chestnut and Roan removal; its tables list round-1 values, round 2's are in the hard-coded targets.
 *
 * ROUND 2 coverage table (measured by script on the same whole-breed stream, seed 20262301, 1.7M rolls; "worst" over seven seeds, the
 * committed one plus offsets 11, 22, 33, 44, 55, 66; every tolerance is 4.2 sampling deviations capped at 0.15 (name) / 0.3 (family)):
 *   family               founder share  stream                 tolerance      sd multiple  seed-20262301 deviation (sd)  worst of 7 seeds (sd)
 *   Bay (shadeBias)      13.4400%       Standard 5.376         0.0727         4.20         0.19                          every name within the overall worst 2.20
 *                                       Golden, Mahogany 4.032 0.0634         4.20         0.20, 0.16
 *                                       family (1.7M)          0.1099         4.20         0.08                          1.09
 *   Seal Brown           2.5600%        7 names at 0.3657      0.0194         4.20         0.09-1.89                     2.11 (Sealskin, seed offset 11)
 *   (under 5%)                          family (1.7M)          0.0509         4.20         0.60                          2.48 (seed offset 11)
 *                                       forced loci, within family (1.0M), unchanged by round 2: worst 2.75 (round 1 measurement)
 *   Black                24.0000%       Nonfading, Fading 12   0.1047         4.20         0.23, 0.78                    2.03 (Fading Black, seed offset 66; also Fleabitten Grey 2.03 at 55)
 *                                       family (1.7M)          0.1376         4.20         0.77                          1.16
 *   Chestnut, Red Roan, Blue Roan       0.0000% (out; exact weight maps and never-rolls checks)
 *   Grey names: Dapple 9.8364 (0.0959, 1.74), Steel 1.6344 (0.0408, 0.91), Rose 16.4752 (0.1195, 0.78), White 29.0756 (0.1463, 0.04),
 *   Fleabitten 1.9662 (0.0447, 0.28), Light Dapple 1.0122 (0.0322, 2.20); Grey family 60% (0.1578, 0.92); each 4.20 sd.
 *   Genotype E/e 30% on the same stream: 0.09 sd at the committed seed, worst 0.79 over the seven.
 * Largest deviation over all seven seeds and every round-2 check: 2.48 sampling deviations (Seal Brown family; name worst 2.20); no check is within 4.2.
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
 * Fading Black (0.5/0.5), six Seal Brown names (1/6 each) and six Grey names that a new horse rolls. No Chestnut, Roan, Dun, Cream,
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
 * Documented cost (constants only, Q-DESK-682 B): the French book admits only Grey and Black, so Bay and Seal Brown were still 15.36% and
 * 2.64% of founders after round 1; the Bay-family step toward Black is round 2 (above: Bay 13.44%). Dot has no published colour percentages for the French
 * book, so no target rate is claimed.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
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
// Every name the namer gives that this profile cannot roll: Chestnut and Roan are out (Equoria-ans1c), the rest have no gene.
const neverRollNames = [
  'Red Chestnut',
  'Light Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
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
  { names: ['Standard Bay'], percent: 6.5268 },
  { names: ['Golden Bay'], percent: 1.1988 },
  { names: ['Mahogany Bay'], percent: 2.1312 },
  { names: ['Blood Bay'], percent: 1.5984 },
  { names: ['Copper Bay'], percent: 1.1988 },
  { names: ['Honey Bay'], percent: 0.666 },
  { names: ['Wild Bay'], percent: 0.12 },
  { names: ['Nonfading Black'], percent: 12 },
  { names: ['Fading Black'], percent: 12 },
  ...sealNames.map(name => ({ names: [name], percent: 0.4267 })),
  { names: ['Dapple Grey'], percent: 13.3333 },
  { names: ['Steel Grey'], percent: 6.6667 },
  { names: ['Rose Grey'], percent: 20 },
  { names: ['White Grey'], percent: 6.6667 },
  { names: ['Fleabitten Grey'], percent: 6.6667 },
  { names: ['Light Dapple Grey'], percent: 6.6667 },
];
const familyShareTargets = [
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 13.44,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 2.56 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 24 },
  { label: 'Grey (all names)', names: greyNames, percent: 60 },
];
// The old Seal Brown had a seventh shade; no plain seal brown has it since 2026-12-22 (Equoria-j6cg4).
const oldSealNames = [...sealNames, 'old seventh shade'];
// Old contract, exact enumeration of the seed on master (percent of the whole breed): the "no colour moves 5 points" check.
const oldShares = {
  'Standard Bay': 5.66168,
  'Golden Bay': 4.24626,
  'Mahogany Bay': 4.24626,
  'Nonfading Black': 10.1365,
  'Fading Black': 10.1365,
  ...Object.fromEntries(oldSealNames.map(name => [name, 0.347543])),
  'Dapple Grey': 10.9017,
  'Steel Grey': 3.048,
  'Rose Grey': 16.6598,
  'White Grey': 25.6799,
  'Fleabitten Grey': 2.2205,
  'Light Dapple Grey': 1.4901,
  Chestnut: 1.94,
  Roan: 1.2,
};
// Round-1 contract (master before round 2), exact enumeration (percent of the whole breed): the "one step, receiver included" check.
const round1Shares = {
  'Standard Bay': 6.144,
  'Golden Bay': 4.608,
  'Mahogany Bay': 4.608,
  'Nonfading Black': 11,
  'Fading Black': 11,
  ...Object.fromEntries(oldSealNames.map(name => [name, 0.377143])),
  'Dapple Grey': 9.3111,
  'Steel Grey': 2.4216,
  'Rose Grey': 17.0343,
  'White Grey': 27.9354,
  'Fleabitten Grey': 2.1903,
  'Light Dapple Grey': 1.1073,
};
// The old total of a whole color: its names today plus, for Seal Brown, the old seventh shade.
const oldTotal = (shares, names) =>
  (names === sealNames ? oldSealNames : names).reduce((sum, name) => sum + (shares[name] ?? 0), 0);
// Forced-loci stream for Seal Brown (under 5% of founders): every share is a hard-coded percent of the family.
const forcedStream = {
  family: 'Seal Brown',
  seed: 20262302,
  count: forcedRolls,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
  shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
};

describe('Percheron coat colors (Equoria-ans1c)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let eeCarriers = 0;
  let eCarriers = 0;
  let roanCarriers = 0;
  const agoutiCounts = {};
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
      agoutiCounts[genotype.A_Agouti] = (agoutiCounts[genotype.A_Agouti] ?? 0) + 1;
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

  it('a founder roll of exactly 0 is never e/e, because the sampler skips zero-weight entries (Equoria-ans1c, Codex r52/r57)', () => {
    expect(profile.alleleWeights.E_Extension['e/e']).toBe(0);
    expect(generateGenotype(profile, () => 0).E_Extension).not.toBe('e/e');
    expect(generateGenotype(profile, () => 0.999999999).E_Extension).not.toBe('e/e');
  });

  it('takes Chestnut and classic Roan out of the founders and gives the freed 5 points to E/E, keeping every other weight map', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0, 'E/e': 0.3, 'E/E': 0.7 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
    expect(profile.allowedAlleles.E_Extension).toEqual(['e/e', 'E/e', 'E/E']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    // Round 2 (Q-DESK-682 B, one step): was a/a 0.55, A/A 0.096, A/At 0.048, At/At 0.006 in round 1 (A/a 0.24 and At/a 0.06 stay).
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.6,
      'A/a': 0.2376,
      'A/A': 0.0634,
      'A/At': 0.032,
      'At/At': 0.004,
      'At/a': 0.06,
      'A+/A': 0.0006,
      'A+/a': 0.0024,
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

  it('round 2: moves the Bay family one 5-point step toward Black, keeps Bay allowed and Seal Brown nearly where it was', () => {
    const weights = profile.alleleWeights.A_Agouti;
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
    expect(weights['a/a'] - 0.55).toBeCloseTo(0.05, 10);
    // The A_ group (A/A, A/At, At/At) gives the 5 points, still split 0.64 / 0.32 / 0.04 (Q-DESK-672); A/a and At/a (0.8 / 0.2 of 0.30) stay.
    // A Wild Bay pair (A+) counts with the plain pair it came from.
    const plainAA = weights['A/A'] + weights['A+/A'];
    const plainAa = weights['A/a'] + weights['A+/a'];
    const aGroup = plainAA + weights['A/At'] + weights['At/At'];
    expect(0.15 - aGroup).toBeCloseTo(0.05, 10);
    expect(plainAA / aGroup).toBeCloseTo(0.64, 10);
    expect(weights['A/At'] / aGroup).toBeCloseTo(0.32, 10);
    expect(weights['At/At'] / aGroup).toBeCloseTo(0.04, 10);
    expect(plainAa).toBeCloseTo(0.24, 10);
    expect(weights['At/a']).toBe(0.06);
    expect(plainAa + plainAA + weights['A/At']).toBeCloseTo(0.336, 10);
    // Rolled founders carry the new Agouti shares (a/a 60%, A_ group 10%), not the round-1 55% and 15%.
    const rolled = genotype => (agoutiCounts[genotype] ?? 0) / shadeRolls;
    expect(Math.abs(rolled('a/a') - 0.6)).toBeLessThan(tolerance);
    expect(Math.abs(rolled('A/A') + rolled('A+/A') + rolled('A/At') + rolled('At/At') - 0.1)).toBeLessThan(tolerance);
    expect(Math.abs(rolled('A/a') + rolled('A+/a') - 0.24)).toBeLessThan(tolerance);
  });

  it('round 2: moves no visible colour more than one 5-point step from round 1, receiver included, and Black gains what Bay loses', () => {
    // The rule limits how far a color moves. The owner's shade and Grey rulings re-split the names inside a color, so each
    // color is compared whole.
    for (const { label, names, percent } of familyShareTargets) {
      const before = oldTotal(round1Shares, names);
      expect([label, Math.abs(percent - before) < 5]).toEqual([label, true]);
      expect([label, Math.abs(shareOf(names) * 100 - before) < 5]).toEqual([label, true]);
    }
    expect(shareOf(['Nonfading Black', 'Fading Black']) * 100).toBeGreaterThan(
      shareOf(['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay']) * 100,
    );
  });

  it('keeps the six shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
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
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('moves no visible colour 5 points or more from the old contract (measured on the rolls against the old exact shares)', () => {
    for (const { label, names, percent } of familyShareTargets) {
      const before = oldTotal(oldShares, names);
      // Black, Bay and Seal Brown rose by under 2 points each; the grey names re-split but the family stays 60.
      expect([label, Math.abs(percent - before) < 5]).toEqual([label, true]);
      expect([label, Math.abs(shareOf(names) * 100 - before) < 5]).toEqual([label, true]);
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
