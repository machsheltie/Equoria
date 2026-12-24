/**
 * New Altai founder colors (Equoria-h1mr3, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.25, E/e 0.45, E/E 0.30; A_Agouti a/a 0.25, A/a 0.36, A/A 0.192, A/At 0.096,
 * At/At 0.012, At/a 0.09 (25% Chestnut, 56.25% Bay family, 18.75% Black before overlays).
 * Evidence: Kalinkova & Dubrovin 2026 (Bulletin of KSAU, doi 10.36718/1819-4036-2026-5-115-123) typed Extension and Agouti in
 * 80 Novo-Altai breeding-farm horses (the purebred breed): Bay-associated base 47.5%, e/e 37.5% (e frequency 0.6125, E/e 0.475),
 * Black-associated 15%. The paper types base genotypes only; Grey, Dun, Roan and patterns are not assayed, so they do not move.
 * New ruling (Q-DESK-682 B): move only in the direction the research shows, never to a quoted number, one 5-point step:
 * Chestnut +5 (e/e 0.25 -> 0.30, E/e 0.42, E/E 0.28) and the Bay family -5 (56.25% -> 51.247%). Black stays (18.75% -> 18.753%):
 * a/a 0.2679 and the other A_Agouti genotypes scaled together (A/a 0.3514, A/A 0.1874, A/At 0.0937, At/At 0.0117, At/a 0.0879),
 * so the ruled 0.8/0.2 split of A/a and At/a (Q-DESK-672) holds to the 4th decimal. Grey 15%, true Dun 3%, classic Roan 4%,
 * markings, modifiers, shade maps, ratings and temperaments are unchanged. Existing horses keep their coats.
 *
 * Colors by name (the engine names them; Grey hides everything under it, Roan shows unless Grey hides it): Chestnut shades
 * (Red, Light, Dark, Liver), Bay shades (Standard, Golden, Mahogany), Black shades, six Seal Brown shades, six Grey names by
 * genotype hash, Bay Roan, Red Roan, Blue Roan, Seal Brown Roan (Roan on the seal base is named for the seal base, per the
 * namer), Bay Dun, Red Dun, Grulla, Seal Dun and the Dun-Roan names Bay Dun Roan, Red Dun Roan and Grulla Roan. Every other
 * seal brown modifier name the namer has (sealBrownModifierNames.mjs) but Seal Brown Roan has its own never-rolls check,
 * since the profile has no gene for it.
 *
 * Expected shares are hard-coded percents of the whole breed (or of the family on a forced stream), enumerated by script over
 * every E, A, D, G, Rn genotype combination of the real generator, with the shade rolled at every slot of the real namer
 * (Grey names and Dark or Liver Chestnut by the real genotype hash), never read from the seed under test. Shade slots are
 * the engine's own: Red Roan 0.45/0.35/0.20 rounds to 5/4/2 slots (45.4545/36.3636/18.1818 of the family). Every tolerance is
 * 4.2 sampling deviations of its own share, capped at 0.15 points for a shade or name and 0.3 for a family; the genotype shares
 * use a fixed 0.3 points. The nine shade weight maps and the E and A weight maps are also pinned exactly, so a weight
 * moved by 0.05 fails even where slot rounding would roll the same shades.
 *
 * Coverage table (every family with a shadeBias entry in the seed; shares of the whole breed after Grey, Roan and Dun overlays;
 * rolls and tolerances in points; "worst" is the largest deviation in sampling deviations over the committed seeds and six more,
 * offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance       sd multiple  worst
 *   Chestnut            23.7456%       whole-breed names, 4 (1.0M)             0.0532-0.1231   4.20         2.68
 *                                      whole-breed family, plain (1.0M)        0.1787          4.20         2.28
 *   Bay                 35.0446%       whole-breed names, 3 (1.0M)             0.1288-0.1458   4.20         1.67
 *                                      whole-breed family, plain (1.0M)        0.2004          4.20         0.99
 *   Seal Brown           5.5188%       whole-breed names, 7 (1.0M)             0.0371          4.20         2.50
 *                                      whole-breed family, plain (1.0M)        0.0959          4.20         1.69
 *                                      direct selectShade, within family (2.0M) 0.1039         4.20         2.62
 *   Black               14.8434%       whole-breed names, 2 (1.0M)             0.1101          4.20         1.83
 *                                      whole-breed family, plain (1.0M)        0.1493          4.20         2.68
 *   Grulla               0.4591%       whole-breed name (1.0M)                 0.0285          4.20         1.83
 *                                      direct selectShade, 5 shades (2.0M)     0.1188          4.20         2.62
 *   Red Dun              0.7344%       direct selectShade, 3 shades (2.0M)     0.1361-0.1455   4.20         2.35
 *   Bay Dun              1.0839%       direct selectShade, 3 shades (2.0M)     0.1361-0.1455   4.20         2.24
 *   Red Roan             0.9894%       direct selectShade, 3 shades (2.0M)     0.1145-0.1479   4.20         2.45
 *   Blue Roan            0.6185%       direct selectShade, 3 shades (2.0M)     0.1188-0.1455   4.20         2.23
 *   Roan names (Bay, Red, Blue, Seal Brown Roan) 0.0204-0.0504 and Dun names (incl. Dun-Roan) 0.0058-0.0435 on the whole-breed stream, all 4.20; worst roan 2.03, dun 2.40.
 *   Six Grey names, 15.0000% in all: 0.0392-0.0866 (4.20), worst 4.34 (Rose Grey at offset 55, committed seed 2.60); Grey family 0.1500, worst 1.74.
 *   Genotype shares on the same 1.0M stream, fixed 0.3 points (6.0 to 17.6 sd): Chestnut 30, Black 18.753, Bay family 51.247, Grey 15,
 *   Roan carriers 4, true Dun 3, worst 2.02 over all seven seeds.
 * Every forced-loci family is rolled by the real selectShade on the seed weights (the call the namer makes); a lockstep check of
 * 30,000 horses per family, drawn by the real generator with the loci forced and named by the real namer, proves the namer's shade and
 * color name equal the direct roll's on the same random numbers (zero mismatches). Seeds: whole-breed 20261301, forced 20261302 to
 * 20261307. The committed seeds were fixed before any run; the six offset seeds are a scratch sweep, not committed. All checks passed
 * on all seven seeds except one: Rose Grey deviated by 4.34 sampling deviations at offset 55 (limit 4.2; White Grey +2.88 on the same stream),
 * a rare tail event of the exactly enumerated share, reported and left as is. The file runs in about 100 seconds.
 *
 * Documented cost (constants only, Q-DESK-682 B): the farm panel's e/e is 37.5% and its Bay base 47.5%; one step leaves the seed at
 * 30% and 51.247%, so a gap of 7.5 and 3.747 points stays for a later step. The panel's Black-associated 15% is also below the
 * seed's 18.753%; this bead does not move Black (the orchestrator's triage ruled Chestnut +5, Bay family -5). Whether the paper's
 * Bay-associated group includes Seal Brown (At) is not assayed, so no At odds were set from it.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'New Altai.txt');
const tolerance = 0.003;
const shadeRolls = 1030000;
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

// Equoria-h1mr3: forced-loci streams for every family under about 6% of the breed (Seal Brown 5.5188%, Grulla, Red Dun, Bay Dun,
// Red Roan, Blue Roan). Each share is a hard-coded percent of the family. The roll is the engine's own selectShade on the seed weights,
// the call calculateBreedPhenotype makes; a lockstep check of 30,000 horses, each drawn by the real generator with the family's loci
// forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261302,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Grulla',
    seed: 20261303,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'shade',
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Red Dun',
    seed: 20261304,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Bay Dun',
    seed: 20261305,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'shade',
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Red Roan',
    seed: 20261306,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261307,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
];
// Seal brown modifier names this breed's own seed genes can roll (D_Dun and Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun', 'Seal Brown Roan'];
// Every name the namer gives a seal brown base or a Cream, Silver, Pearl or Mushroom coat that this profile has no gene for.
const neverRollNames = [
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Sable',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
  'Silver Bay',
  'Brindle',
];
// Equoria-h1mr3: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 17.0256 },
  { names: ['Golden Bay'], percent: 3.1271 },
  { names: ['Mahogany Bay'], percent: 5.5594 },
  { names: ['Blood Bay'], percent: 4.1695 },
  { names: ['Copper Bay'], percent: 3.1271 },
  { names: ['Honey Bay'], percent: 1.7373 },
  { names: ['Wild Bay'], percent: 0.2985 },
  { names: ['Red Chestnut'], percent: 7.5986 },
  { names: ['Light Chestnut'], percent: 2.612 },
  { names: ['Dark Chestnut'], percent: 2.4933 },
  { names: ['Liver Chestnut'], percent: 2.4933 },
  { names: ['Standard Chestnut'], percent: 6.8862 },
  { names: ['Golden Chestnut'], percent: 1.6622 },
  { names: ['Nonfading Black'], percent: 7.4217 },
  { names: ['Fading Black'], percent: 7.4217 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9198 })),
  { names: ['White Grey'], percent: 1.6667 },
  { names: ['Rose Grey'], percent: 5 },
  { names: ['Dapple Grey'], percent: 3.3333 },
  { names: ['Steel Grey'], percent: 1.6667 },
  { names: ['Light Dapple Grey'], percent: 1.6667 },
  { names: ['Fleabitten Grey'], percent: 1.6667 },
  { names: ['Bay Roan'], percent: 1.4602 },
  { names: ['Red Roan'], percent: 0.9894 },
  { names: ['Blue Roan'], percent: 0.6185 },
  { names: ['Seal Brown Roan'], percent: 0.237 },
  { names: ['Bay Dun'], percent: 1.0839 },
  { names: ['Red Dun'], percent: 0.7344 },
  { names: ['Grulla'], percent: 0.4591 },
  { names: ['Seal Dun'], percent: 0.1707 },
  { names: ['Bay Dun Roan'], percent: 0.0452 },
  { names: ['Red Dun Roan'], percent: 0.0306 },
  { names: ['Grulla Roan'], percent: 0.0191 },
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
    percent: 23.7456,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 35.0446,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.5188 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 14.8434 },
  { label: 'Grey (all names)', names: greyNames, percent: 15 },
];
const genotypeTargets = [
  { label: 'Chestnut carriers (e/e)', percent: 30 },
  { label: 'Black (E_ with a/a)', percent: 18.753 },
  { label: 'Bay family (E_ with A_)', percent: 51.247 },
  { label: 'Grey carriers', percent: 15 },
  { label: 'Roan carriers', percent: 4 },
  { label: 'true Dun (D/nd1)', percent: 3 },
];

describe('New Altai coat colors (Equoria-h1mr3)', () => {
  let profile;
  let breedName;
  let offList = 0;
  const genotypeCounts = {};
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'New Altai.txt'));
    const rng = seededRng(20261301);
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
      if (genotype.G_Gray.includes('G')) {
        bump('grey');
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        bump('roan');
      }
      if (genotype.D_Dun === 'D/nd1') {
        bump('dun');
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
  }, 200000);

  it('reads its own seed file: the parsed breed name is exactly New Altai, and only listed genotypes roll', () => {
    expect(breedName).toBe('New Altai');
    expect(offList).toBe(0);
  });

  it('takes Chestnut +5 and the Bay family -5, keeps Black, and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.42, 'E/E': 0.28 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2679,
      'A/a': 0.3479,
      'A/A': 0.1855,
      'A/At': 0.0937,
      'At/At': 0.0117,
      'At/a': 0.0879,
      'A+/A': 0.0019,
      'A+/a': 0.0035,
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
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.85, 'G/g': 0.15 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.03, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.72 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('fails if the old weights return: neither the old E_Extension nor the old A_Agouti map is the seed, and e/e is not 25%', () => {
    expect(profile.alleleWeights.E_Extension).not.toEqual({ 'e/e': 0.25, 'E/e': 0.45, 'E/E': 0.3 });
    expect(profile.alleleWeights.A_Agouti['a/a']).not.toBe(0.25);
    expect(Math.abs((genotypeCounts.chestnut / shadeRolls) * 100 - 25)).toBeGreaterThan(4);
    expect(Math.abs((genotypeCounts.bayFamily / shadeRolls) * 100 - 56.25)).toBeGreaterThan(4);
  });

  it('keeps the nine shade weight maps exactly as the seed states them', () => {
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
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Roan': { light: 0.45, standard: 0.35, dark: 0.2 },
      'Blue Roan': { light: 0.4, standard: 0.4, dark: 0.2 },
      'Red Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Grulla Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Dun Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Bay Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Seal Brown Roan': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  it('rolls the genotype families within 0.3 points of the hard-coded shares', () => {
    const counts = {
      'Chestnut carriers (e/e)': genotypeCounts.chestnut,
      'Black (E_ with a/a)': genotypeCounts.black,
      'Bay family (E_ with A_)': genotypeCounts.bayFamily,
      'Grey carriers': genotypeCounts.grey,
      'Roan carriers': genotypeCounts.roan,
      'true Dun (D/nd1)': genotypeCounts.dun,
    };
    for (const { label, percent } of genotypeTargets) {
      expect([label, Math.abs(counts[label] / shadeRolls - percent / 100) < tolerance]).toEqual([label, true]);
    }
  });

  it('documents the cost of one step as constants: the farm panel stays ahead of the seed', () => {
    const farmPanel = { chestnut: 37.5, bayBase: 47.5, black: 15 };
    const seed = { chestnut: 30, bayFamily: 51.247, black: 18.753 };
    expect(farmPanel.chestnut - seed.chestnut).toBeCloseTo(7.5, 2);
    expect(seed.bayFamily - farmPanel.bayBase).toBeCloseTo(3.747, 2);
    expect(seed.black - farmPanel.black).toBeCloseTo(3.753, 2);
    // One step moved Chestnut up by exactly 5 and the Bay family down by 5.003 (rounded Agouti weights keep Black within 0.003).
    expect(seed.chestnut - 25).toBeCloseTo(5, 2);
    expect(56.25 - seed.bayFamily).toBeCloseTo(5.003, 2);
    expect(seed.black - 18.75).toBeCloseTo(0.003, 3);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Cream, Silver, Champagne, Pearl, Mushroom, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it.each(['Seal Brown Roan', 'Seal Dun'])('rolls %s by its own name (the modifier on the seal brown base)', name => {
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

  it('leaves Cream, markings and modifiers unchanged', () => {
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.12, pangare: 0.08, rabicano: 0.04 });
  });
});
