/**
 * Guoxia founder colors (Equoria-imhdj, Q-DESK-681/682). Targets are game estimates, never shown to players.
 *
 * Old contract (Equoria-tgwpb, seed on master): D_Dun D/nd1 0.0205, D/nd2 0.0205, nd1/nd1 0.10, nd1/nd2 0.15, nd2/nd2 0.709,
 * so true Dun carriers were 4.1% of founders and the four dun names (Bay Dun, Red Dun, Grulla, Seal Dun) rolled
 * 3.3386% of the breed (Bay Dun 2.1028%, Red Dun 0.6514%, Grulla 0.2953%, Seal Dun 0.2891%; the three dun roans 0.0937%).
 * New contract: D/nd1 0.0025, D/nd2 0.0025, nd1/nd1 0.10, nd1/nd2 0.15, nd2/nd2 0.745: true Dun carriers 0.5% (1 in 200),
 * the four dun names 0.4071% (Bay Dun 0.2564, Red Dun 0.0794, Grulla 0.0360, Seal Dun 0.0353) and the three dun roans
 * 0.0114% (Bay Dun Roan 0.0079, Red Dun Roan 0.0024, Grulla Roan 0.0011). nd1/nd1 + nd1/nd2 stay 25%, so the horses with
 * primitive marks and no dilution do not change. Nothing else moves: the old contract rolled Bay, Chestnut, Black, Seal
 * Brown, Grey and Roan at the same weights, only the plain coats gain the 3.6 points that left Dun (the founder shares
 * below are the new ones).
 * Evidence: a whole-genome screen of 52 Chinese ponies, 27 of them Debao, found no Dun allele (Current Biology 2022, TBX3
 * body-size study, PMC8796118, Data S2L). The Debao survey's 3.27% "dun" category (n=856, Xinjiang Agricultural University)
 * is a phenotype count of rabbit-brown and sandy coats with no typing, so it cannot set a true Dun rate. Per Q-DESK-682 B
 * the move follows the research direction only, 4.1% -> 0.5% is under one 5-point step, and Dun is lowered, not removed
 * (27 typed ponies cannot exclude a 1-in-200 allele, Q-DESK-681). nd1 and nd2 are not Dun. Roan (Rn/rn 2.98%) and tobiano
 * (TO/to 1.87%) stay as Equoria-tgwpb set them: the survey counts 21 roan-like and 16 pinto ponies of 856, untyped, with no
 * direction shown.
 *
 * Colors by name (the engine names them; grey hides roan and dun): Bay (six shades), Chestnut (Standard, Red, Light, Golden,
 * and Dark or Liver by genotype), Black (two shades), Seal Brown (six shades), Bay Roan, Red Roan, Blue Roan, Seal Brown
 * Roan, Bay Dun, Red Dun, Grulla, Seal Dun, Bay Dun Roan, Red Dun Roan, Grulla Roan and six Grey names that a new horse rolls (the six are the whole of the weighted enumeration of every Grey genotype through the real namer). A dun on the seal
 * brown base is Seal Dun, and a roan dun on it is Seal Brown Roan (the roan hides the dun). Seal Dun and Seal Brown Roan, the
 * two seal brown modifiers the profile can produce, have their own share checks; every other modifier name the namer has
 * (sealBrownModifierNames.mjs), and Seal Brown Dun Roan as a separate name, has its own never-rolls check. Tobiano is a
 * pattern rolled apart from the coat: pinto horses keep their coat name, so every share below is a share of the whole breed.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked by hand from
 * the weights (E_Extension, A_Agouti, D_Dun, G_Gray and Rn_Roan are independent; Bay shades 0.51/0.09/0.13/0.08/0.14/0.05,
 * Chestnut 0.24/0.26/0.19/0.07/0.24, Black 0.7507/0.2493, Seal Brown 1/6 each; the six Grey names are the exact enumeration of every Grey genotype, with and without tobiano, through the real namer)
 * and never read from the seed. A tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade
 * and 0.3 for a family or genotype, so every check measures 4.20 deviations unless a cap binds (then more). The seed's shade
 * weight maps and every changed or kept weight are also pinned exactly.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points, all
 * measured; "worst other" is the largest deviation in sampling deviations over five other seeds, offsets 11, 22, 33, 44 and 55
 * added to every seed, against a limit of 4.20; the committed seeds themselves peak at 2.81):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Bay                 51.0303%       whole-breed shade, 6 (1.6M)           0.0524-0.1457   4.20         2.05
 *                                      whole-breed family, plain (1.6M)      0.1660          4.20
 *   Chestnut            15.8073%       whole-breed shade, 5 (1.6M)           0.0347-0.0659   4.20         2.45
 *                                      whole-breed family, plain (1.6M)      0.1211          4.20
 *   Black                7.1671%       whole-breed shade, 2 (1.6M)           0.0440-0.0749   4.20         1.94
 *                                      whole-breed family, plain (1.6M)      0.0856          4.20
 *   Seal Brown           7.0171%       whole-breed shade, 7 names (1.6M)     0.0331          4.20         2.11
 *                                      whole-breed family, plain (1.6M)      0.0848          4.20
 *                                      forced loci, within family (1.0M)     0.1470          4.20         3.98
 *   Bay Dun              0.2564%       whole-breed name (1.6M)               0.0168          4.20         0.96
 *   Red Dun              0.0794%       whole-breed name (1.6M)               0.0094          4.20         1.98
 *   Grulla               0.0360%       whole-breed name (1.6M)               0.0063          4.20         1.88
 *   (no shadeBias entry) Seal Dun 0.0353%: 0.0062, 4.20, 2.94. Dun family (four names) 0.4071%: 0.0211, 4.20.
 *   Dun roans: Bay Dun Roan 0.0079%, Red Dun Roan 0.0024%, Grulla Roan 0.0011%: 0.0011-0.0030, 4.20, 2.17; the three together 0.0114%: 0.0035, 4.20.
 *   Roan names: Bay Roan 1.5674%, Red Roan 0.4855%, Blue Roan 0.2201%, Seal Brown Roan 0.2166%: 0.0154-0.0412, 4.20, 2.19 (Seal Brown Roan 2.02);
 *   Roan family (four names) 2.4897%: 0.0517, 4.20.
 *   Six Grey names, 16.0700% in all: 0.0359-0.0722, 4.20, 3.25; Grey family 0.1219, 4.20.
 *   Genotype shares (D/nd1, D/nd2, Dun carriers, nd1/nd1, nd1/nd2, nd1, nd2/nd2, Grey, Roan and Tobiano carriers): 0.0166-0.1447, 4.20, 3.25.
 *   (worst other: the largest deviation of any check of that row on offsets 11-55, in sampling deviations; the largest
 *   of all rows on the committed seeds is 2.81, on the forced Seal Brown stream.)
 * Families under 5% of founders: Seal Brown (7.0171% plain, forced loci E/e, At/a, g/g, rn/rn, nd2/nd2, within the family),
 * Bay Dun, Red Dun and Grulla (one shade each, so forced-loci lockstep streams prove each name, not a within-family split).
 * A forced stream rolls the engine's own selectShade on the seed's weights and checks shares within the family at most 0.15
 * points; a lockstep check of 30000 horses per family, each drawn by the real generator with the loci forced and named
 * by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers (zero
 * mismatches). The six Seal Brown names roll 1/6 each.
 * Seeds: whole-breed stream 20261301, forced stream 20261302, lockstep 20261303 (fixed arbitrary values, never picked until a
 * test passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 145-175 s whole file (beforeAll timeout 300 s, about 2x the measured time).
 *
 * Documented cost (constants only, Q-DESK-682 B and Q-DESK-681): the survey's dun category is 3.27% of 856 ponies; the game
 * rolls 0.4071% dun-named coats. The survey's category is phenotype only and the typed Debao ponies carry no Dun allele, so the
 * rabbit-brown and sandy ponies roll as Bay, Chestnut and Black coats; Stacey has not ruled on a typed source for the rest.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Where this header says the genotype or its hash picks a Grey name, or Dark or Liver Chestnut, that is the old
 * contract: a new horse rolls them.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Guoxia.txt');
const wholeRolls = 1600000;
const forcedRolls = 1000000;
const lockstepRolls = 30000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);
const within = (label, actualPercent, percent, count, cap) => {
  const limit = shareTolerance(percent, count, cap);
  expect([label, Math.abs(actualPercent - percent) < limit]).toEqual([label, true]);
};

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
// Seal brown modifier names this breed's own seed genes can roll (D_Dun and Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun', 'Seal Brown Roan'];
// Every name the namer gives a seal brown base with a modifier the Guoxia profile has no gene for.
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Sable',
  'Seal Brown Dun Roan',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
const dunRoanNames = ['Bay Dun Roan', 'Red Dun Roan', 'Grulla Roan'];
const forcedStream = {
  family: 'Seal Brown',
  seed: 20261302,
  loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2' },
  shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
};
// Single-shade families: the loci fix the coat, the namer must give exactly this name (and the direct roll the same shade).
const lockstepFamilies = [
  { name: 'Bay Dun', loci: { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'D/nd1' } },
  { name: 'Bay Dun', loci: { E_Extension: 'E/E', A_Agouti: 'A/At', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'D/nd2' } },
  { name: 'Red Dun', loci: { E_Extension: 'e/e', A_Agouti: 'A/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'D/nd1' } },
  { name: 'Grulla', loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'D/nd2' } },
  { name: 'Seal Dun', loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'D/nd1' } },
  {
    name: 'Bay Dun Roan',
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn', D_Dun: 'D/nd2' },
  },
  {
    name: 'Red Dun Roan',
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn', D_Dun: 'D/nd1' },
  },
  {
    name: 'Grulla Roan',
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn', D_Dun: 'D/nd1' },
  },
  {
    name: 'Seal Brown Roan',
    loci: { E_Extension: 'E/e', A_Agouti: 'At/At', G_Gray: 'g/g', Rn_Roan: 'Rn/rn', D_Dun: 'D/nd1' },
  },
];

// Equoria-imhdj: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 25.8119 },
  { names: ['Golden Bay'], percent: 4.555 },
  { names: ['Blood Bay'], percent: 6.5795 },
  { names: ['Copper Bay'], percent: 4.0489 },
  { names: ['Mahogany Bay'], percent: 7.0856 },
  { names: ['Honey Bay'], percent: 2.5306 },
  { names: ['Wild Bay'], percent: 0.4185 },
  { names: ['Standard Chestnut'], percent: 3.7938 },
  { names: ['Red Chestnut'], percent: 4.1099 },
  { names: ['Light Chestnut'], percent: 3.0034 },
  { names: ['Golden Chestnut'], percent: 1.1065 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.7938 },
  { names: ['Nonfading Black'], percent: 5.3803 },
  { names: ['Fading Black'], percent: 1.7867 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1695 })),
  { names: ['Bay Roan'], percent: 1.5674 },
  { names: ['Red Roan'], percent: 0.4855 },
  { names: ['Blue Roan'], percent: 0.2201 },
  { names: ['Seal Brown Roan'], percent: 0.2166 },
  { names: ['Bay Dun'], percent: 0.2564 },
  { names: ['Red Dun'], percent: 0.0794 },
  { names: ['Grulla'], percent: 0.036 },
  { names: ['Seal Dun'], percent: 0.0353 },
  { names: ['Bay Dun Roan'], percent: 0.0079 },
  { names: ['Red Dun Roan'], percent: 0.0024 },
  { names: ['Grulla Roan'], percent: 0.0011 },
  { names: ['Rose Grey'], percent: 5.3567 },
  { names: ['Dapple Grey'], percent: 3.5711 },
  { names: ['Steel Grey'], percent: 1.7856 },
  { names: ['Fleabitten Grey'], percent: 1.7856 },
  { names: ['Light Dapple Grey'], percent: 1.7856 },
  { names: ['White Grey'], percent: 1.7856 },
];
const familyShareTargets = [
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'],
    percent: 51.0303,
  },
  {
    label: 'Chestnut (plain)',
    names: [
      'Standard Chestnut',
      'Red Chestnut',
      'Light Chestnut',
      'Golden Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
    ],
    percent: 15.8073,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.0171 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 7.1671 },
  { label: 'Grey (all six names)', names: greyNames, percent: 16.07 },
  { label: 'Roan (four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 2.4897 },
  { label: 'Dun (four dun names)', names: ['Bay Dun', 'Red Dun', 'Grulla', 'Seal Dun'], percent: 0.4071 },
  { label: 'Dun roans (three names)', names: dunRoanNames, percent: 0.0114 },
];
// Founder genotype shares (percent of the whole breed), hard-coded from the seed's weights.
const genotypeTargets = [
  { label: 'D/nd1', locus: 'D_Dun', pairs: ['D/nd1'], percent: 0.25 },
  { label: 'D/nd2', locus: 'D_Dun', pairs: ['D/nd2'], percent: 0.25 },
  { label: 'true Dun carriers', locus: 'D_Dun', pairs: ['D/nd1', 'D/nd2'], percent: 0.5 },
  { label: 'nd1/nd1', locus: 'D_Dun', pairs: ['nd1/nd1'], percent: 10 },
  { label: 'nd1/nd2', locus: 'D_Dun', pairs: ['nd1/nd2'], percent: 15 },
  { label: 'nd1 (primitive marks, not dun)', locus: 'D_Dun', pairs: ['nd1/nd1', 'nd1/nd2'], percent: 25 },
  { label: 'nd2/nd2', locus: 'D_Dun', pairs: ['nd2/nd2'], percent: 74.5 },
  { label: 'Grey carriers', locus: 'G_Gray', pairs: ['G/g', 'G/G'], percent: 16.07 },
  { label: 'Roan carriers', locus: 'Rn_Roan', pairs: ['Rn/rn'], percent: 2.98 },
  { label: 'Tobiano carriers', locus: 'TO_Tobiano', pairs: ['TO/to'], percent: 1.87 },
];

describe('Guoxia coat colors (Equoria-imhdj)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let pintoCount = 0;
  const shadeCounts = new Map();
  const genotypeCounts = new Map();
  const flags = new Set();
  let forcedTallies;
  const lockstepResults = [];

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Guoxia.txt'));
    const rng = seededRng(20261301);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const locus of ['D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano']) {
        const key = `${locus}|${genotype[locus]}`;
        genotypeCounts.set(key, (genotypeCounts.get(key) ?? 0) + 1);
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      for (const flag of ['isAppaloosa', 'isWhite', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.hasTobiano) {
        pintoCount++;
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }

    const rollRng = seededRng(forcedStream.seed);
    forcedTallies = new Map();
    for (let i = 0; i < forcedRolls; i++) {
      const name = sealNameOfShade[selectShade(forcedStream.family, profile.shadeBias, 0, rollRng)];
      forcedTallies.set(name, (forcedTallies.get(name) ?? 0) + 1);
    }
    // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed feeds the
    // direct roll. Equal rolls prove the direct stream above is the namer's own stream.
    const sealLockstep = (seed, loci, expectedNameOf) => {
      const namerRng = seededRng(seed);
      const twinRng = seededRng(seed);
      const genotypeRng = seededRng(seed + 1000);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        const shade = selectShade(forcedStream.family, profile.shadeBias, 0, twinRng);
        colorNames.add(phenotype.colorName);
        if (phenotype.shade !== 'standard' || phenotype.colorName !== expectedNameOf(shade)) {
          mismatches++;
        }
      }
      return { colorNames: [...colorNames].sort(), mismatches };
    };
    lockstepResults.push({
      label: 'Seal Brown',
      ...sealLockstep(forcedStream.seed, forcedStream.loci, s => sealNameOfShade[s]),
    });
    for (const { name, loci } of lockstepFamilies) {
      const namerRng = seededRng(20261303);
      const genotypeRng = seededRng(20261304);
      const twinRng = seededRng(20261303);
      const colorNames = new Set();
      let mismatches = 0;
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = { ...generateGenotype(profile, genotypeRng), ...loci };
        const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
        colorNames.add(phenotype.colorName);
        // These coats roll their own shades now, so the horse's shade must equal the twin's direct roll.
        if (phenotype.colorName !== name || phenotype.shade !== selectShade(name, profile.shadeBias, 0, twinRng)) {
          mismatches++;
        }
      }
      lockstepResults.push({ label: name, colorNames: [...colorNames].sort(), mismatches });
    }
  }, 300000);

  const countOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0);
  const shareOf = names => (countOf(names) / wholeRolls) * 100;
  const near = (names, percent, cap) => within(names.join('/'), shareOf(names), percent, wholeRolls, cap);

  it('reads its own seed file: the parsed breed name is exactly Guoxia, and only listed genotypes roll', () => {
    expect(breedName).toBe('Guoxia');
    expect(offList).toBe(0);
  });

  it('lowers true Dun to 1 in 200 and moves nothing else: the weights of every colour locus are exactly as stated', () => {
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd1', 'D/nd2', 'nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun).toEqual({
      'D/nd1': 0.0025,
      'D/nd2': 0.0025,
      'nd1/nd1': 0.1,
      'nd1/nd2': 0.15,
      'nd2/nd2': 0.745,
    });
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1951, 'E/e': 0.5, 'E/E': 0.3049 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1099,
      'A/a': 0.3564,
      'A/A': 0.2789,
      'A/At': 0.1408,
      'At/At': 0.0176,
      'At/a': 0.09,
      'A+/A': 0.0028,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.8393, 'G/g': 0.1557, 'G/G': 0.005 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.9702, 'Rn/rn': 0.0298 });
    expect(profile.alleleWeights.TO_Tobiano).toEqual({ 'to/to': 0.9813, 'TO/to': 0.0187 });
    for (const locus of ['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 });
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Bay: { standard: 0.51, light: 0.09, blood: 0.13, copper: 0.08, dark: 0.14, honey: 0.05 },
      'Seal Brown': {
        standard: 0.167,
        dark: 0.167,
        light: 0.167,
        black: 0.167,
        mahogany: 0.167,
        chocolate: 0.167,
      },
      Chestnut: { standard: 0.24, medium: 0.26, light: 0.19, golden: 0.07, dark: 0.24 },
      Black: { standard: 0.7507, faded: 0.2493 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
    });
  });

  it('keeps the seed file to supported genes: roan and tobiano only beyond base color, dun and gray', () => {
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun', 'G_Gray', 'Rn_Roan', 'TO_Tobiano'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano.sort()).toEqual(['TO/to', 'to/to']);
  });

  it.each(genotypeTargets)(
    'rolls $label at $percent% of founders (D_Dun, G_Gray, Rn_Roan, TO_Tobiano genotype shares)',
    ({ label, locus, pairs, percent }) => {
      const count = pairs.reduce((sum, pair) => sum + (genotypeCounts.get(`${locus}|${pair}`) ?? 0), 0);
      within(label, (count / wholeRolls) * 100, percent, wholeRolls, familyCap);
    },
  );

  it('rolls the tobiano pattern on 1.87% of the breed, apart from the coat name', () => {
    within('pinto', (pintoCount / wholeRolls) * 100, 1.87, wholeRolls, familyCap);
  });

  it('rolls only the named coats: no Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set([...shadeTargets.flatMap(target => target.names), ...greyNames]);
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
    expect([...flags]).toEqual([]);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each family within its tolerance (Bay, Chestnut, Seal Brown, Black, Grey, Roan, Dun, Dun roans; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each of the four dun names and each dun roan at its own share (Dun 4.1% -> 0.5%, Equoria-imhdj)', () => {
    near(['Bay Dun'], 0.2564, shadeCap);
    near(['Red Dun'], 0.0794, shadeCap);
    near(['Grulla'], 0.036, shadeCap);
    near(['Seal Dun'], 0.0353, shadeCap);
    near(dunRoanNames, 0.0114, familyCap);
    // The old seed rolled these four at 2.1028, 0.6514, 0.2953 and 0.2891%: each is far outside the new tolerance.
    for (const [name, oldPercent] of [
      ['Bay Dun', 2.1028],
      ['Red Dun', 0.6514],
      ['Grulla', 0.2953],
      ['Seal Dun', 0.2891],
    ]) {
      expect([name, Math.abs(shareOf([name]) - oldPercent) > shareTolerance(oldPercent, wholeRolls, shadeCap)]).toEqual(
        [name, true],
      );
    }
  });

  it('names a roan on the seal brown base Seal Brown Roan, and a dun on it Seal Dun, apart from Bay Roan and Bay Dun', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Seal Dun')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    expect(shadeCounts.get('Bay Dun')).toBeGreaterThan(shadeCounts.get('Seal Dun'));
    near(['Seal Brown Roan'], 0.2166, shadeCap);
    near(['Seal Dun'], 0.0353, shadeCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it(`names every Seal Brown horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
    const { colorNames, mismatches } = lockstepResults.find(result => result.label === 'Seal Brown');
    expect(colorNames).toEqual([...sealNames].sort());
    expect(mismatches).toBe(0);
  });

  it(`rolls Seal Brown shares within 0.15 points of the family on its own forced-loci stream (${forcedRolls} rolls)`, () => {
    expect([...forcedTallies.keys()].sort()).toEqual(Object.keys(forcedStream.shares).sort());
    for (const [name, percent] of Object.entries(forcedStream.shares)) {
      within(name, ((forcedTallies.get(name) ?? 0) / forcedRolls) * 100, percent, forcedRolls, shadeCap);
    }
  });

  it.each(lockstepFamilies.map(({ name }, index) => [name, index]))(
    'names the forced-loci horses of %s exactly that, on every one of the lockstep rolls',
    (name, index) => {
      const result = lockstepResults[index + 1];
      expect([result.label, result.colorNames]).toEqual([name, [name]]);
      expect(result.mismatches).toBe(0);
    },
  );

  it('sizes every check at 4 sampling deviations or more, at the 0.15 (shade) or 0.3 (family) point cap', () => {
    const multiples = [
      ...shadeTargets.map(({ names, percent }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, shadeCap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...genotypeTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ['pinto', deviationsInTolerance(1.87, wholeRolls, familyCap)],
      ...Object.entries(forcedStream.shares).map(([name, percent]) => [
        `Seal Brown ${name}`,
        deviationsInTolerance(percent, forcedRolls, shadeCap),
      ]),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('documents what the lower Dun leaves short of the Debao survey (constants only, Q-DESK-681, Q-DESK-682 B)', () => {
    const surveyDunCategory = 3.27;
    const typedDunAllelesOfFiftyTwoPonies = 0;
    const fittedDunNamedCoats = 0.4071;
    expect(fittedDunNamedCoats).toBeLessThan(surveyDunCategory);
    expect(typedDunAllelesOfFiftyTwoPonies).toBe(0);
    expect(fittedDunNamedCoats).toBeGreaterThan(0);
  });
});
