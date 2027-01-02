/**
 * Vyatka horse founder colors (Equoria-dqf5d, Q-DESK-681 A, Q-DESK-682 B, Q-DESK-760). Targets are game estimates, never shown.
 *
 * Old contract (seed on master): Cr_Cream n/n only, W_DominantWhite w/w only, D_Dun with no D/D (D/nd1 0.40, D/nd2 0.22,
 * nd1/nd1 0.10, nd1/nd2 0.13, nd2/nd2 0.15), Rn_Roan rn/rn 0.90 and Rn/rn 0.10 (10% classic Roan).
 * Evidence (pure breed only, Q-DESK-760): Belousova 2023 (2,949 records, 86 DNA-tested horses) reports no Roan in the purebred
 * scope; Belousova 2020 (31 tested, 11 D/D) shows two-copy Dun, one Cr/Cr plus Dun stallion and one W20/n D/nd2 stallion.
 * New ruling: Roan moves one 5-point step in the direction of the research (Rn/rn 0.10 -> 0.05, Q-DESK-682 B), never to a quoted
 * number (the research shows none, so 5% is a step, not a target); single Cream (n/Cr) and W20 (W20/w) are each known from a few
 * tested horses, so each is a one-copy founder roll of about 1 in 200 (0.005, the other copy 0.995; Q-DESK-681 A); two-copy Dun
 * takes one 5-point step (D/D 0.05 from nd2/nd2 0.15 -> 0.10). No double Cream or W20/W20 founder is seeded; breeding keeps any
 * non-lethal genotype whose alleles belong to the breed, so Cr/Cr and W20/W20 foals of two carriers are viable (checked below).
 * Base colors, white markings, modifiers, shade maps and every other weight are unchanged. Existing horses keep their coats.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), enumerated by script over
 * all 864 combinations of the six loci that vary (E, A, Cr, D, Rn, W20) with the real generator weights and the real namer, rolled
 * at 27,720 even steps of the shade draw per combination (the namer draws one number), never read from the seed under test.
 * Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a name or shade and 0.3 for a family;
 * the seed's shade weights are pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the parsed seed, plus the cream and roan names the namer gives the Bay,
 * Seal Brown, Black and Chestnut bases; shares of the whole breed; tolerance in points; "worst" is the largest deviation in
 * sampling deviations over the committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a
 * limit of 4.2; every number measured by script, sd multiple 4.20 everywhere):
 *   family (shadeBias)  founder share  stream (rolls)                               tolerance        worst
 *   Bay Dun             32.9933%       whole-breed name + 3 shades (2.0M)           0.0887-0.1396    1.91
 *   Grulla              16.7196%       whole-breed name + 5 shades (2.0M)           0.0534-0.1108    2.97
 *   Bay                 16.2504%       whole-breed names, 3 (2.0M)                  0.0640-0.0732    1.68
 *   Black                8.2350%       whole-breed names, 2 (2.0M)                  0.0590           1.80
 *   Red Dun              7.5998%       whole-breed name + 3 shades (2.0M)           0.0443-0.0787    2.68
 *   Chestnut             3.7423%       forced family, 3 shades (2.0M)               0.1361-0.1455    1.98
 *                                      whole-breed names, 4 (2.0M)                  0.0220-0.0361    1.99
 *   Seal Brown           2.9645%       forced family, 7 names (2.0M)                0.1039           2.07
 *                                      whole-breed names, 7 (2.0M)                  0.0193           2.06
 *   Blue Roan            0.4400%       forced family, 3 shades (2.0M)               0.1188-0.1455    1.01
 *   Red Roan             0.1990%       forced family, 3 shades (2.0M)               0.1145-0.1479    3.16
 *   Seal Dun, Seal Brown Roan, Bay Roan, Bay Dun Roan, Grulla Roan, Red Dun Roan: whole-breed names (2.0M), 0.0204-0.0706.
 *   Cream names (Classic Buckskin, Classic Palomino, Dunskin, Dunalino, Smoky Black, Smoky Grulla, Seal Buckskin, Seal Brown
 *   Dunskin, Buckskin Roan, Palomino Roan): whole-breed names (2.0M), tolerance 4.2 sd of each own share, 0.0009-0.0121.
 *   Genotype shares on the same 2.0M stream: n/Cr 0.5%, W20/w 0.5% (tolerance 0.0209), D/D 5%, Rn/rn 5% (tolerance 0.0647).
 *   Halving or doubling n/Cr or W20/w moves its share by 0.25 points (12 times the 0.0209 tolerance); halving D/D moves it 2.5 points; a Roan weight moved by 0.05 moves it 5 points.
 * Named checks: Seal Brown Roan, Seal Dun, Seal Buckskin and Seal Brown Dunskin each have their own share check and a forced-loci
 * name check; Seal Perlino (Cr/Cr, a foal-only genotype) has a forced-loci name check. Seeds: whole-breed 20261501, forced 20261502
 * to 20261505. The committed seeds were fixed before any run; the six offset seeds are a scratch sweep, not committed. All checks
 * passed on all seven seeds (largest deviation 3.16 sampling deviations).
 *
 * Grulla note: the parsed seed's Grulla weights are five equal shades (0.2 each; the seed file's legacy "silver grey / standard /
 * burnished" keys are rewritten by the parser), so Grulla is checked as five 3.3439% shares of the breed.
 *
 * Why D/D comes from nd2/nd2: the research shows two-copy Dun is common in the tested purebred group (11 of 31 tested were D/D), so
 * the plain non-dun class (nd2/nd2) is the one that is too common in the old seed. The step comes from there, not from single Dun
 * (D/nd1, D/nd2), so total Dun rises from 62% to 67% (D/D 5% plus the unchanged single and non-dun-carrier Dun weights).
 *
 * Documented cost (Q-DESK-682 B; the weights themselves are asserted from the parsed seed in the one-step test): the research shows no Roan at all, so Roan stays 5% after one 5-point step (5
 * points remain for later steps); the Belousova groups give no Cream or W20 frequency, so 0.5% is the Q-DESK-681 A estimate, not a
 * measurement; D/D 5% is one step toward the tested 11 of 31 (35%), a gap of 30 points left for later steps.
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
 * Equoria-dklvd.1 (owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing this test). Old contract:
 * new horses have one Cream or one W20 copy at most; two are for foals. New contract: a fifth of the carriers of each have two
 * copies, so 0.1 percent of new horses have two Creams and 0.1 percent two W20; no more horses carry either. The one-Cream
 * coats are a fifth rarer and the nine two-Cream coats are sold. Shares worked out from the weights, as above. This replaces
 * any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { inheritColorGenotype } from '../services/breedingColorInheritanceService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Vyatka horse.txt');
const shadeRolls = 2000000;
const forcedRolls = 2000000;
const lockstepRolls = 30000;
const inheritanceRolls = 60000;
const shadeCap = 0.15;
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
const chestnutNameOfShade = {
  standard: ['Standard Chestnut'],
  golden: ['Golden Chestnut'],
  light: ['Light Chestnut'],
  medium: ['Red Chestnut'],
  dark: ['Dark Chestnut', 'Liver Chestnut'],
};

// The loci every forced stream fixes besides its base color: no Cream, no W20, no Grey, no Dun (unless the stream is about it).
const plainLoci = { Cr_Cream: 'n/n', W_DominantWhite: 'w/w', G_Gray: 'g/g', D_Dun: 'nd2/nd2', Rn_Roan: 'rn/rn' };
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261502,
    loci: { ...plainLoci, E_Extension: 'E/e', A_Agouti: 'At/a' },
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
    keyOf: shade => sealNameOfShade[shade],
    matches: (phenotype, shade) => phenotype.colorName === sealNameOfShade[shade] && phenotype.shade === 'standard',
  },
  {
    family: 'Chestnut',
    seed: 20261503,
    loci: { ...plainLoci, E_Extension: 'e/e', A_Agouti: 'A/a' },
    shares: { standard: 29, medium: 32, light: 11, golden: 7, dark: 21 },
    keyOf: shade => shade,
    matches: (phenotype, shade) =>
      chestnutNameOfShade[shade].includes(phenotype.colorName) && phenotype.shade === 'standard',
  },
  {
    family: 'Red Roan',
    seed: 20261504,
    loci: { ...plainLoci, E_Extension: 'e/e', A_Agouti: 'A/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
    keyOf: shade => shade,
    matches: (phenotype, shade) => phenotype.colorName === 'Red Roan' && phenotype.shade === shade,
  },
  {
    family: 'Blue Roan',
    seed: 20261505,
    loci: { ...plainLoci, E_Extension: 'E/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    shares: { light: 40, standard: 40, dark: 20 },
    keyOf: shade => shade,
    matches: (phenotype, shade) => phenotype.colorName === 'Blue Roan' && phenotype.shade === shade,
  },
];

// Percent of the whole breed, hard-coded (enumerated by script, see the header).
const nameTargets = {
  'Bay Dun': 32.99331,
  Grulla: 16.71958,
  'Standard Bay': 7.89143,
  'Red Dun': 7.59981,
  'Seal Dun': 6.01905,
  'Fading Black': 4.11751,
  'Nonfading Black': 4.11751,
  'Mahogany Bay': 2.57679,
  'Blood Bay': 1.93259,
  'Bay Dun Roan': 1.73649,
  'Copper Bay': 1.44945,
  'Golden Bay': 1.44945,
  'Red Chestnut': 1.19782,
  'Standard Chestnut': 1.08553,
  'Grulla Roan': 0.87998,
  'Bay Roan': 0.86227,
  'Honey Bay': 0.80525,
  'Black Seal Brown': 0.4941,
  'Chocolate Seal Brown': 0.4941,
  'Dark Seal Brown': 0.4941,
  'Light Seal Brown': 0.4941,
  'Mahogany Seal Brown': 0.4941,
  'Standard Seal Brown': 0.4941,
  'Seal Brown Roan': 0.47472,
  'Blue Roan': 0.4387,
  'Light Chestnut': 0.41175,
  'Red Dun Roan': 0.39999,
  'Dark Chestnut': 0.39303,
  'Liver Chestnut': 0.39303,
  'Golden Chestnut': 0.26202,
  'Red Roan': 0.19862,
  Dunskin: 0.13264,
  'Wild Bay': 0.14549,
  'Smoky Grulla': 0.06721,
  'Smoky Black': 0.03311,
  Dunalino: 0.03055,
  'Classic Buckskin': 0.02913,
  'Seal Brown Dunskin': 0.0242,
  'Golden Buckskin': 0.01813,
  'Buttermilk Buckskin': 0.01101,
  'Seal Buckskin': 0.01192,
  'Copper Buckskin': 0.00647,
  'Classic Palomino': 0.00527,
  'Golden Palomino': 0.00376,
  'Buckskin Roan': 0.00344,
  'Light Palomino': 0.00226,
  'Dark Palomino': 0.00181,
  'Chocolate Palomino': 0.0012,
  'Palomino Roan': 0.00079,
  'Isabella Palomino': 0.00075,
  'Wild Buckskin': 0.00058,
  'Perlino Dun': 0.0349,
  'Smoky Cream Dun': 0.01769,
  Perlino: 0.01619,
  'Seal Perlino': 0.0095,
  'Smoky Cream': 0.00871,
  'Cremello Dun': 0.00804,
  Cremello: 0.00396,
  'Perlino Roan': 0.00086,
  'Wild Perlino': 0.00015,
};
// About 3 horses of the whole stream: its share is checked, but a stream without one is no fault.
const mayBeMissing = ['Wild Perlino'];
const pairTargets = {
  'Bay Dun|standard': 13.1973,
  'Bay Dun|light': 9.898,
  'Bay Dun|dark': 9.898,
  'Grulla|light': 3.3439,
  'Grulla|standard': 3.3439,
  'Grulla|mouse': 3.3439,
  'Grulla|slate': 3.3439,
  'Grulla|dark': 3.3439,
  'Red Dun|light': 3.0399,
  'Red Dun|standard': 2.2799,
  'Red Dun|dark': 2.2799,
};
const genotypeTargets = [
  { key: 'Cr_Cream:n/Cr', label: 'single Cream n/Cr', percent: 0.4 },
  { key: 'Cr_Cream:Cr/Cr', label: 'double Cream Cr/Cr', percent: 0.1 },
  { key: 'W_DominantWhite:W20/w', label: 'W20/w', percent: 0.4 },
  { key: 'W_DominantWhite:W20/W20', label: 'W20/W20', percent: 0.1 },
  { key: 'D_Dun:D/D', label: 'two-copy Dun D/D', percent: 5 },
  { key: 'Rn_Roan:Rn/rn', label: 'classic Roan carriers', percent: 5 },
];
// Founder names no genotype of this profile can roll (no Silver, Champagne, Pearl, Mushroom, Grey or pattern gene).
const neverRollNames = [
  'Seal Pearl',
  'Mushroom Seal Brown',
  'Sable',
  'Silver Seal',
  'Silver Bay',
  'Silver Grulla',
  'Champagne',
  'Brindle',
  'Dapple Grey',
  'Steel Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Dominant White',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
// Named forced-loci checks: [label, loci, the one name or every shade name the genotype can roll].
const forcedNames = [
  ['Seal Buckskin', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr' }, 'Seal Buckskin'],
  [
    'Seal Brown Dunskin',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' },
    'Seal Brown Dunskin',
  ],
  [
    'Seal Brown Dunskin on D/D',
    { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'n/Cr', D_Dun: 'D/D' },
    'Seal Brown Dunskin',
  ],
  ['Seal Dun', { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/nd1' }, 'Seal Dun'],
  ['Seal Dun on D/D', { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'D/D' }, 'Seal Dun'],
  ['Seal Brown Roan', { E_Extension: 'E/e', A_Agouti: 'At/a', Rn_Roan: 'Rn/rn' }, 'Seal Brown Roan'],
  ['Seal Perlino (two Creams)', { E_Extension: 'E/e', A_Agouti: 'At/a', Cr_Cream: 'Cr/Cr' }, 'Seal Perlino'],
  ['Buckskin', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' }, buckskinNames],
  ['Dunskin', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Dunskin'],
  ['Palomino', { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' }, palominoNames],
  ['Dunalino', { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Dunalino'],
  ['Smoky Black', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' }, 'Smoky Black'],
  ['Smoky Grulla', { E_Extension: 'E/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr', D_Dun: 'D/nd1' }, 'Smoky Grulla'],
  ['Perlino (two Creams)', { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' }, 'Perlino'],
  ['Cremello (two Creams)', { E_Extension: 'e/e', A_Agouti: 'A/a', Cr_Cream: 'Cr/Cr' }, 'Cremello'],
];

describe('Vyatka horse coat colors (Equoria-dqf5d)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const nameCounts = new Map();
  const pairCounts = new Map();
  const forcedCounts = new Map();
  const forcedNameResults = [];

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Vyatka horse.txt'));
    const rng = seededRng(20261501);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const key of ['Cr_Cream', 'W_DominantWhite', 'D_Dun', 'Rn_Roan']) {
        const tag = `${key}:${genotype[key]}`;
        genotypeCounts[tag] = (genotypeCounts[tag] ?? 0) + 1;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      nameCounts.set(phenotype.colorName, (nameCounts.get(phenotype.colorName) ?? 0) + 1);
      const pairKey = `${phenotype.colorName}|${phenotype.shade}`;
      pairCounts.set(pairKey, (pairCounts.get(pairKey) ?? 0) + 1);
    }
    for (const { family, seed, loci, keyOf, matches } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const key = keyOf(selectShade(family, profile.shadeBias, 0, rollRng));
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the
      // direct roll. Equal rolls prove the direct stream above is the namer's own stream.
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        if (!matches(phenotype, selectShade(family, profile.shadeBias, 0, twinRng))) {
          mismatches++;
        }
      }
      forcedCounts.set(family, { tallies, mismatches });
    }
    const nameRng = seededRng(20261506);
    for (const [label, loci, expected] of forcedNames) {
      const names = new Set();
      for (let i = 0; i < 400; i++) {
        const genotype = { ...generateGenotype(profile, nameRng), ...plainLoci, ...loci };
        names.add(calculateBreedPhenotype(genotype, profile, nameRng).colorName);
      }
      forcedNameResults.push([label, [...names].sort(), expected]);
    }
  }, 600000);

  const near = (actual, percent, count, cap) =>
    expect(Math.abs(actual - percent)).toBeLessThan(shareTolerance(percent, count, cap));

  it('reads its own seed file: the parsed breed name is exactly Vyatka horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Vyatka horse');
    expect(offList).toBe(0);
  });

  it('stores the Cream and W20 rolls of one copy and two, the D/D step and the Roan step, and leaves the other weights as they were', () => {
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.995, 'n/Cr': 0.004, 'Cr/Cr': 0.001 });
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w', 'W20/w', 'W20/W20']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 0.995, 'W20/w': 0.004, 'W20/W20': 0.001 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/D', 'D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/D': 0.05,
      'D/nd1': 0.4,
      'D/nd2': 0.22,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.13,
      'nd2/nd2': 0.1,
    });
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.95, 'Rn/rn': 0.05 });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.12, 'E/e': 0.45, 'E/E': 0.43 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.396,
      'A/A': 0.1267,
      'A+/A': 0.0013,
      'A+/a': 0.004,
      'A/At': 0.064,
      'At/At': 0.008,
      'At/a': 0.1,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.Ch_Champagne).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    for (const locus of ['Cr_Cream', 'D_Dun', 'Rn_Roan', 'W_DominantWhite', 'E_Extension', 'A_Agouti']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old contract returns: Roan 10%, no Cream, no W20 and no D/D', () => {
    expect(profile.alleleWeights.Rn_Roan['Rn/rn']).not.toBe(0.1);
    expect(profile.alleleWeights.Cr_Cream['n/Cr']).toBeGreaterThan(0);
    expect(profile.alleleWeights.W_DominantWhite['W20/w']).toBeGreaterThan(0);
    expect(profile.alleleWeights.D_Dun['D/D']).toBeGreaterThan(0);
    expect(Math.abs(((genotypeCounts['Rn_Roan:Rn/rn'] ?? 0) / shadeRolls) * 100 - 10)).toBeGreaterThan(4);
  });

  it('keeps the shade weight maps exactly as the parsed seed states them', () => {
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
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      Palomino: { standard: 0.35, golden: 0.25, light: 0.15, dark: 0.12, chocolate: 0.08, isabella: 0.05 },
      Buckskin: { standard: 0.45, golden: 0.28, cream: 0.17, copper: 0.1 },
      'Seal Buckskin': { light: 0.333, standard: 0.333, dark: 0.333 },
      'Smoky Cream': { standard: 0.5, dark: 0.5 },
      'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunalino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Palomino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Cremello Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Cremello: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Grulla': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Smoky Cream Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      Dunskin: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Buckskin Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      Perlino: { light: 0.3, standard: 0.4, dark: 0.3 },
      'Perlino Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Dunskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Buckskin': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Wild Perlino': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  it.each(genotypeTargets.map(target => [target.label, target]))(
    'rolls %s within its tolerance of the hard-coded founder share',
    (label, { key, percent }) => {
      near(((genotypeCounts[key] ?? 0) / shadeRolls) * 100, percent, shadeRolls, shadeCap);
    },
  );

  it('moved Roan and D/D exactly one 5-point step from the old seed weights, read from the parsed seed', () => {
    const weights = profile.alleleWeights;
    const points = value => Math.round(value * 10000) / 100;
    // old seed (cc72577f7): Rn/rn 0.10, rn/rn 0.90, nd2/nd2 0.15, no D/D
    expect(points(weights.Rn_Roan['Rn/rn'])).toBe(5);
    expect(points(weights.Rn_Roan['rn/rn'])).toBe(95);
    expect(10 - points(weights.Rn_Roan['Rn/rn'])).toBe(5);
    expect(points(weights.D_Dun['D/D'])).toBe(5);
    expect(points(weights.D_Dun['nd2/nd2'])).toBe(10);
    expect(15 - points(weights.D_Dun['nd2/nd2'])).toBe(5);
    expect(points(weights.D_Dun['D/D']) - 0).toBe(5);
  });

  it('rolls only the named coats and every one of them occurs', () => {
    const known = new Set(Object.keys(nameTargets));
    expect([...nameCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    for (const name of [...known].filter(one => !mayBeMissing.includes(one))) {
      expect([name, (nameCounts.get(name) ?? 0) > 0]).toEqual([name, true]);
    }
  });

  it('rolls every coat name within 4.2 sampling deviations of its hard-coded share (cap 0.15 points of the breed)', () => {
    for (const [name, percent] of Object.entries(nameTargets)) {
      const share = ((nameCounts.get(name) ?? 0) / shadeRolls) * 100;
      expect([name, Math.abs(share - percent) < shareTolerance(percent, shadeRolls, shadeCap)]).toEqual([name, true]);
    }
  });

  it('rolls the Bay Dun, Grulla and Red Dun shades within 4.2 sampling deviations of their hard-coded shares', () => {
    for (const [pair, percent] of Object.entries(pairTargets)) {
      const share = ((pairCounts.get(pair) ?? 0) / shadeRolls) * 100;
      expect([pair, Math.abs(share - percent) < shareTolerance(percent, shadeRolls, shadeCap)]).toEqual([pair, true]);
    }
  });

  it.each(['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'])(
    'rolls %s by its own name (a modifier on the seal brown base)',
    name => {
      expect([name, (nameCounts.get(name) ?? 0) > 0]).toEqual([name, true]);
    },
  );

  it.each(forcedNames.map(([label, , expected], index) => [label, index, expected]))(
    'names the forced %s genotype exactly',
    (label, index, expected) => {
      expect(forcedNameResults[index]).toEqual([label, [expected].flat().sort(), expected]);
    },
  );

  for (const { family, shares } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls), and rolls its shares within 0.15 points of the family (${forcedRolls} rolls)`, () => {
      const { tallies, mismatches } = forcedCounts.get(family);
      expect([family, mismatches]).toEqual([family, 0]);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([family, key, Math.abs(share - percent) < limit]).toEqual([family, key, true]);
      }
    });
  }

  it('sizes every check at 4 sampling deviations or more, at the 0.15 point cap', () => {
    const multiples = [
      ...Object.entries(nameTargets).map(([name, percent]) => [
        name,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...Object.entries(pairTargets).map(([pair, percent]) => [
        pair,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...genotypeTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, shadeCap)]),
      ...forcedStreams.flatMap(({ family, shares }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s as a founder (no gene for it in this profile)', name => {
    expect([name, nameCounts.has(name)]).toEqual([name, false]);
  });

  it('keeps two-copy Cream and W20 viable for foals of two carrier parents, and two-copy Dun for D/nd1 parents', () => {
    const rng = seededRng(20261507);
    const parentRng = seededRng(20261508);
    const parent = {
      ...generateGenotype(profile, parentRng),
      Cr_Cream: 'n/Cr',
      W_DominantWhite: 'W20/w',
      D_Dun: 'D/nd1',
    };
    const seen = { Cr_Cream: 0, W_DominantWhite: 0, D_Dun: 0 };
    for (let i = 0; i < inheritanceRolls; i++) {
      const foal = inheritColorGenotype(parent, parent, profile, rng);
      if (foal.Cr_Cream === 'Cr/Cr') {
        seen.Cr_Cream++;
      }
      if (foal.W_DominantWhite === 'W20/W20') {
        seen.W_DominantWhite++;
      }
      if (foal.D_Dun === 'D/D') {
        seen.D_Dun++;
      }
    }
    // Only a fatal combination re-rolls (q422); the Cream and W20 doubles live (owner q399), so a quarter of such foals take two copies.
    for (const [locus, count] of Object.entries(seen)) {
      expect([locus, count > inheritanceRolls * 0.2 && count < inheritanceRolls * 0.3]).toEqual([locus, true]);
    }
  });

  it('leaves white markings and modifiers as they were', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.06, pangare: 0.1, rabicano: 0.1 });
  });
});
