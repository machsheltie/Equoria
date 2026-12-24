/**
 * Lac La Croix Pony coat colors (Equoria-g1wmd; corrected by Equoria-uxim5: Q-DESK-760 presence check, Q-DESK-682 B 5-point steps).
 * Targets are game estimates, never shown to players.
 *
 * Evidence (Equoria-uxim5, none has colour counts): the Ojibwe Horse Society standard calls the breed predominantly dun (bay, black/grulla
 * and red dun), allows any solid except white, cream and their variations, and excludes patterned colours; it never mentions grey, roan,
 * chestnut, sooty, pangare, flaxen or rabicano. The Canadian Encyclopedia lists black and bay as common (named stallions Keokuk, black,
 * 1980 and Nimkii, black, 1985). No grey Lac La Croix pony is named anywhere, so Grey has no pure-breed evidence.
 *
 * Old contract (seed on master, Equoria-g1wmd): G_Gray g/g 0.98, G/g 0.02 (2% Grey), allowed ["g/g","G/g"]; D_Dun D/nd2 0.7143, nd2/nd2 0.2857;
 * modifiers sooty 0.25, flaxen 0.08, pangare 0.15, rabicano 0.05; derived means sooty 433, pangare 396, flaxen 359.
 * New contract: G_Gray g/g 1.0 (G/g out, allowed ["g/g"] only); D_Dun D/nd2 0.70, nd2/nd2 0.30 (Grey no longer masks Dun, so visible Dun
 * stays 70.00% of founders); rabicano 0 (one 5-point step down). Sooty 0.25, flaxen 0.08 and pangare 0.15 are ordinary shading and stay
 * (Q-DESK-650; silence is no Q-DESK-682 B direction), so the derived means stay sooty 433, pangare 396, flaxen 359, bayBlackDistribution 544.
 * Everything else (E and A loci, markings, shade maps, ratings) is unchanged.
 *
 * Visible colours before and after, percent of founders (exact enumeration of the weights, then checked by the rolls below); no colour moves
 * 5 points, receiver included:
 *   Dun total 70.0013 -> 70.0000 (Bay Dun 33.3446 -> 33.3440, Seal Dun 4.3329 -> 4.3328, Grulla 21.1936 -> 21.1932, Red Dun 11.1302 -> 11.1300)
 *   Bay family 13.3368 -> 14.2901   Seal Brown family 1.7332 -> 1.8571   Black 8.4769 -> 9.0828   Chestnut 4.4560 -> 4.7700   Grey 2.0000 -> 0
 * Colors by name: Bay Dun, Seal Dun (Seal Brown + dun), Grulla, Red Dun; Standard, Golden, Blood, Copper, Mahogany and Honey Bay; six Seal
 * Brown names (1/6 each); Nonfading and Fading Black; Standard, Red, Light, Golden and Dark Chestnut (Dark and Liver split one weight, tested together).
 * No Grey, Roan, Cream, Silver, Champagne, pattern or white coat rolls. nd1 and nd2 are not dun; the dun gene here is D (D/nd2 and nd2/nd2).
 * The Seal Brown base can take only Dun here (no Roan, Cream, Pearl, Silver or Grey gene is allowed): Seal Dun is checked by
 * name, and every other seal brown modifier name the namer has (sealBrownModifierNames.mjs) has a named never-rolls check.
 *
 * Shade families (every shadeBias entry in the seed, listed by script: Bay, Seal Brown, Chestnut, Black, Bay Dun, Red Dun, Grulla). Expected
 * shares are hard-coded percents of the whole breed, never read from the seed under test. Tolerance = 4.2 sampling deviations capped at 0.15
 * points (a shade name) or 0.3 (a family); every check is 4 sampling deviations or more at its cap.
 *
 * Coverage table (measured by script on the real generator and namer; "worst" is the largest deviation in sampling deviations over six
 * seeds: the committed seed plus offsets 11, 22, 33, 44, 55 on each stream; every tolerance is 4.2 sampling deviations, under the point caps):
 *   family (shadeBias)  founder share  stream (rolls)                                  tolerance (points)     sd multiple  worst of 6 seeds (sd)
 *   Bay Dun             33.3440%       whole-breed family (600k)                         0.2556                 4.20         1.49
 *   Grulla              21.1932%       whole-breed family (600k)                         0.2216                 4.20         2.18
 *   Red Dun             11.1300%       whole-breed family (600k)                         0.1705                 4.20         1.92
 *   Seal Dun (<5%)       4.3328%       whole-breed family (600k)                         0.1104                 4.20         1.75
 *                                      forced loci E/E At/a D/nd2: every roll named Seal Dun (30k), likewise Bay Dun, Grulla, Red Dun
 *   Dun (all four)      70.0000%       whole-breed family (600k)                         0.2485                 4.20         2.10
 *   Bay                 14.2901%       whole-breed family (600k)                         0.1898                 4.20         3.05
 *                                      whole-breed, Standard 7.0022 (600k)               0.1384                 4.20         2.32
 *                                      whole-breed, Golden, Copper 1.2861, Blood 1.7148, Mahogany 2.2864, Honey 0.7145   0.046-0.081 4.20   1.94 (Mahogany), 1.71 (Copper)
 *   Black                9.0828%       whole-breed family (600k)                         0.1558                 4.20         0.92
 *                                      whole-breed, Nonfading 6.9938 (600k)              0.1383                 4.20         0.95
 *                                      whole-breed, Fading 2.0890 (600k)                 0.0720                 4.20         0.60
 *   Chestnut (<5%)      4.7700%        whole-breed family (600k)                         0.1156                 4.20         1.70
 *                                      whole-breed, Standard 1.3833 (600k)               0.0633                 4.20         1.94 (Red Chestnut 2.06 worst)
 *                                      forced loci e/e A/a nd2/nd2: Standard 29, Red 32, Light 11, Golden 7, Dark 21 of family (2.0M)
 *                                                                                         0.1348 / 0.1385 / ... 0.1210   4.20   1.63
 *   Seal Brown (<5%)    1.8571%        whole-breed family (600k)                         0.0732                 4.20         1.02
 *                                      whole-breed, six names 0.3095 each (600k)         0.0301 each            4.20
 *                                      forced loci E/e At/a nd2/nd2: 16.6667 of family each (2.0M)   0.1107 each   4.20
 * Largest deviation over the six seeds and every check: 3.05 sampling deviations (Bay family, offset 55); none reaches 4.2.
 * Seeds: whole-breed stream 20262221, forced Seal Brown stream 20262222, forced Chestnut stream 20262223, fixed before any run; none was
 * chosen to pass.
 *
 * Documented cost (constants only, Q-DESK-682 B and Q-DESK-760): the bead's illustrative targets (Bay Dun 38.5, Grulla 21, Red Dun 10.5,
 * plain Bay 13, Black 9, Chestnut 6) were never matched by the independent loci (see the seed header); with Grey gone every non-dun coat
 * grows by 0.30 / 0.28, so the fitted plain Bay (with Seal Brown) is 16.1472 against 13 and Chestnut 4.77 against 6. No quoted number is a
 * target: no source has colour counts.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
import { ruleComputedMeans } from '../../../scripts/generate-appearance-tendency-means.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Lac La Croix Pony.txt');
const wholeRolls = 600000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const forcedRolls = 2000000;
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
const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const blackNames = ['Nonfading Black', 'Fading Black'];
// Dark and Liver Chestnut split one shade weight: both count as the one dark shade.
const darkChestnut = ['Dark Chestnut', 'Liver Chestnut'];
const chestnutNames = ['Standard Chestnut', 'Red Chestnut', 'Light Chestnut', 'Golden Chestnut', ...darkChestnut];
const chestnutNameOfShade = {
  standard: 'Standard Chestnut',
  medium: 'Red Chestnut',
  light: 'Light Chestnut',
  golden: 'Golden Chestnut',
  dark: 'Dark Chestnut',
};
const dunNames = ['Bay Dun', 'Seal Dun', 'Grulla', 'Red Dun'];
// Seal brown modifier names this breed's own seed genes can roll (D_Dun). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun'];
// Every name the namer gives that this profile cannot roll: every Grey (Equoria-uxim5 took Grey out), Roan, Cream, Silver, pattern and
// modifier name on the Seal Brown base, and the plain colour names the profile has no gene for.
const neverRollNames = [
  'Dapple Grey',
  'Steel Grey',
  'Rose Grey',
  'White Grey',
  'Fleabitten Grey',
  'Light Dapple Grey',
  'Red Roan',
  'Blue Roan',
  'Bay Roan',
  ...absentSealBrownModifierNames(rollingSealModifierNames),
  'Sable',
  'Buckskin',
  'Palomino',
  'Perlino',
  'Cremello',
  'Smoky Black',
  'Champagne',
];
// Equoria-uxim5: percent of the whole breed, hard-coded (exact enumeration, see the header).
const nameTargets = [
  { names: ['Standard Bay'], percent: 6.9454, cap: shadeCap },
  { names: ['Golden Bay'], percent: 1.2757, cap: shadeCap },
  { names: ['Blood Bay'], percent: 1.7009, cap: shadeCap },
  { names: ['Copper Bay'], percent: 1.2757, cap: shadeCap },
  { names: ['Mahogany Bay'], percent: 2.2679, cap: shadeCap },
  { names: ['Honey Bay'], percent: 0.7087, cap: shadeCap },
  { names: ['Wild Bay'], percent: 0.1161, cap: shadeCap },
  ...sealNames.map(name => ({ names: [name], percent: 0.3095, cap: shadeCap })),
  { names: ['Nonfading Black'], percent: 6.9938, cap: shadeCap },
  { names: ['Fading Black'], percent: 2.089, cap: shadeCap },
  { names: ['Standard Chestnut'], percent: 1.3833, cap: shadeCap },
  { names: ['Red Chestnut'], percent: 1.5264, cap: shadeCap },
  { names: ['Light Chestnut'], percent: 0.5247, cap: shadeCap },
  { names: ['Golden Chestnut'], percent: 0.3339, cap: shadeCap },
  { names: darkChestnut, percent: 1.0017, cap: shadeCap },
  // The shades of a dun coat share one name, so each dun coat is its own family (cap 0.3).
  { names: ['Bay Dun'], percent: 33.344, cap: familyCap },
  { names: ['Seal Dun'], percent: 4.3328, cap: familyCap },
  { names: ['Grulla'], percent: 21.1932, cap: familyCap },
  { names: ['Red Dun'], percent: 11.13, cap: familyCap },
];
const familyShareTargets = [
  { label: 'Dun (all)', names: dunNames, percent: 70 },
  { label: 'Bay (plain)', names: bayNames, percent: 14.2903 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 1.8569 },
  { label: 'Black (plain)', names: blackNames, percent: 9.0828 },
  { label: 'Chestnut (plain)', names: chestnutNames, percent: 4.77 },
];
// The old Seal Brown had a seventh shade; no plain seal brown has it since 2026-12-22 (Equoria-j6cg4).
const oldSealNames = [...sealNames, 'old seventh shade'];
// Old contract, exact enumeration of the seed on master (percent of the whole breed): the "no colour moves 5 points" check.
const oldShares = {
  'Bay Dun': 33.3446,
  'Seal Dun': 4.3329,
  Grulla: 21.1936,
  'Red Dun': 11.1302,
  'Standard Bay': 6.5351,
  'Golden Bay': 1.2003,
  'Blood Bay': 1.6004,
  'Copper Bay': 1.2003,
  'Mahogany Bay': 2.1339,
  'Honey Bay': 0.6668,
  ...Object.fromEntries(oldSealNames.map(name => [name, 0.2476])),
  'Nonfading Black': 6.5272,
  'Fading Black': 1.9497,
  'Standard Chestnut': 1.291,
  'Red Chestnut': 1.4246,
  'Light Chestnut': 0.4897,
  'Golden Chestnut': 0.3116,
  'Dark Chestnut + Liver Chestnut': 0.9349,
  'Grey (any)': 2,
};
const newShares = {
  'old seventh shade': 0,
  ...Object.fromEntries(nameTargets.filter(t => t.names.length === 1).map(t => [t.names[0], t.percent])),
  'Dark Chestnut + Liver Chestnut': 1.0017,
  'Grey (any)': 0,
};
// Forced-loci streams for the two plain families under 5% of founders: every share is a hard-coded percent of the family.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20262222,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    names: sealNameOfShade,
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
  {
    family: 'Chestnut',
    seed: 20262223,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    names: chestnutNameOfShade,
    shares: {
      'Standard Chestnut': 29,
      'Red Chestnut': 32,
      'Light Chestnut': 11,
      'Golden Chestnut': 7,
      'Dark Chestnut': 21,
    },
  },
];
// Forced dun loci: the namer must give exactly this one name to every roll (single-shade dun coats).
const forcedDunCoats = [
  { name: 'Seal Dun', loci: { E_Extension: 'E/E', A_Agouti: 'At/a' } },
  { name: 'Bay Dun', loci: { E_Extension: 'E/E', A_Agouti: 'A/a' } },
  { name: 'Grulla', loci: { E_Extension: 'E/E', A_Agouti: 'a/a' } },
  { name: 'Red Dun', loci: { E_Extension: 'e/e', A_Agouti: 'A/a' } },
];

describe('Lac La Croix Pony coat colors (Equoria-g1wmd, Equoria-uxim5)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let grayCarriers = 0;
  let dunCarriers = 0;
  let eeCarriers = 0;
  let blackCarriers = 0;
  const flags = new Set();
  const shadeCounts = new Map();
  const forced = {};
  const forcedDun = {};

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Lac La Croix Pony.txt'));
    const wholeRng = seededRng(20262221);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(profile, wholeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.G_Gray !== 'g/g') {
        grayCarriers++;
      }
      if (genotype.D_Dun === 'D/nd2') {
        dunCarriers++;
      }
      if (genotype.E_Extension === 'e/e') {
        eeCarriers++;
      }
      if (genotype.A_Agouti === 'a/a') {
        blackCarriers++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, wholeRng);
      for (const flag of [
        'isAppaloosa',
        'isWhite',
        'hasFrameOvero',
        'hasSabino',
        'hasSplash',
        'isBrindle',
        'hasTobiano',
      ]) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    // Forced streams: the engine's own selectShade on the family's weights, plus a lockstep proof against the real namer.
    for (const { seed, loci, family, names } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < forcedRolls; i++) {
        const name = names[selectShade(family, profile.shadeBias, 0, rollRng)];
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
        const rolled = darkChestnut.includes(phenotype.colorName) ? 'Dark Chestnut' : phenotype.colorName;
        colorNames.add(rolled);
        if (rolled !== names[shade]) {
          mismatches++;
        }
      }
      forced[family] = { tallies, colorNames: [...colorNames].sort(), mismatches };
    }
    // Forced dun coats: every roll of the forced loci takes the one dun name.
    for (const { name, loci } of forcedDunCoats) {
      const rng = seededRng(20262224);
      const found = new Set();
      for (let i = 0; i < lockstepRolls; i++) {
        const genotype = {
          ...generateGenotype(profile, rng),
          ...loci,
          D_Dun: 'D/nd2',
          G_Gray: 'g/g',
          Rn_Roan: 'rn/rn',
        };
        found.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
      }
      forcedDun[name] = [...found].sort();
    }
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Lac La Croix Pony, and only listed genotypes roll', () => {
    expect(breedName).toBe('Lac La Croix Pony');
    expect(offList).toBe(0);
  });

  it('takes Grey out of the founders: g/g 1.0 only, G/g gone from the weights and the allowed list (old: g/g 0.98, G/g 0.02)', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 1 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(grayCarriers).toBe(0);
  });

  it('re-solves Dun so visible Dun stays 70% of founders: D/nd2 0.70, nd2/nd2 0.30 (old 0.7143 / 0.2857 behind 2% Grey)', () => {
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd2': 0.7, 'nd2/nd2': 0.3 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(profile.alleleWeights.D_Dun['D/nd2']).not.toBe(0.7143);
    // Exact enumeration of the founders: dun carriers are the visible Dun share now that nothing masks them.
    expect(Math.abs(dunCarriers / wholeRolls - 0.7)).toBeLessThan(0.003);
  });

  it('keeps the E and A loci as they were (the fit that Grey never touched)', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.159, 'E/e': 0.4, 'E/E': 0.441 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.36,
      'A/a': 0.2376,
      'A/A': 0.2154,
      'A/At': 0.1088,
      'At/At': 0.0136,
      'At/a': 0.06,
      'A+/A': 0.0022,
      'A+/a': 0.0024,
    });
    expect(Math.abs(eeCarriers / wholeRolls - 0.159)).toBeLessThan(0.003);
    expect(Math.abs(blackCarriers / wholeRolls - 0.36)).toBeLessThan(0.003);
  });

  it('takes rabicano to 0 and keeps the ordinary shading (sooty 0.25, flaxen 0.08, pangare 0.15)', () => {
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.25, flaxen: 0.08, pangare: 0.15, rabicano: 0 });
  });

  it('stores the derived appearance means the production rule computes (sooty 433, pangare 396, flaxen 359, bay-black 544)', () => {
    const means = profile.appearanceTendencyMeans;
    expect(means).toEqual({
      modelVersion: 1,
      bayBlackDistribution: { value: 543, status: 'derived' },
      sooty: { value: 433, status: 'derived' },
      pangare: { value: 396, status: 'derived' },
      flaxen: { value: 359, status: 'derived' },
    });
    const computed = ruleComputedMeans(profile);
    for (const trait of ['bayBlackDistribution', 'sooty', 'pangare', 'flaxen']) {
      expect([trait, means[trait].value]).toEqual([trait, computed[trait]]);
    }
  });

  it('keeps the shade weight maps exactly as the seed states them', () => {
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
      Chestnut: { standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 },
      Black: { standard: 0.77, faded: 0.23 },
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / wholeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, wholeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('moves no visible colour 5 points or more from the old contract (rolls against the old exact shares), Grey 2 -> 0', () => {
    for (const [name, before] of Object.entries(oldShares)) {
      expect([name, Math.abs(newShares[name] - before) < 5]).toEqual([name, true]);
    }
    for (const [name, before] of Object.entries(oldShares)) {
      if (name === 'Grey (any)' || name === 'Dark Chestnut + Liver Chestnut') {
        continue;
      }
      expect([name, Math.abs(shareOf([name]) * 100 - before) < 5]).toEqual([name, true]);
    }
    expect([...shadeCounts.keys()].filter(name => name.endsWith('Grey'))).toEqual([]);
  });

  it('rolls only the named coats, with no pattern or overlay flags', () => {
    const known = new Set([...dunNames, ...bayNames, ...sealNames, ...blackNames, ...chestnutNames]);
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
  });

  it('rolls every coat name within its own tolerance of the hard-coded share (cap 0.15 points per shade, 0.3 per single-shade dun coat)', () => {
    for (const { names, percent, cap } of nameTargets) {
      near(names, percent, cap);
    }
  });

  it('rolls each family within its tolerance (Dun, Bay, Seal Brown, Black, Chestnut; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls Seal Dun at 4.3328 (Seal Brown on a dun founder) and Seal Brown plain at 1.8571 as separate named checks', () => {
    near(['Seal Dun'], 4.3328, familyCap);
    near(sealNames, 1.8571, familyCap);
    expect(shareOf(['Seal Dun'])).toBeGreaterThan(shareOf(sealNames));
  });

  it.each(forcedDunCoats.map(coat => [coat.name, coat]))(
    'names every dun roll of the forced loci %s (real generator and namer)',
    (name, coat) => {
      expect(forcedDun[coat.name]).toEqual([name]);
    },
  );

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'names every %s horse of the real generator and namer as the direct shade roll does (lockstep)',
    (family, stream) => {
      expect(forced[family].colorNames).toEqual([...new Set(Object.values(stream.names))].sort());
      expect(forced[family].mismatches).toBe(0);
    },
  );

  it.each(forcedStreams.map(stream => [stream.family, stream]))(
    'rolls %s names within 0.15 points of the family on its own forced-loci stream',
    (family, stream) => {
      expect([...forced[family].tallies.keys()].sort()).toEqual([...new Set(Object.values(stream.names))].sort());
      for (const [name, percent] of Object.entries(stream.shares)) {
        const share = ((forced[family].tallies.get(name) ?? 0) / forcedRolls) * 100;
        const limit = shareTolerance(percent, forcedRolls, shadeCap);
        expect([name, Math.abs(share - percent) < limit]).toEqual([name, true]);
      }
    },
  );

  it('sizes every check at 4 sampling deviations or more at its cap (0.15 shade, 0.3 family or single-shade dun)', () => {
    const multiples = [
      ...nameTargets.map(({ names, percent, cap }) => [
        names.join('/'),
        deviationsInTolerance(percent, wholeRolls, cap),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, wholeRolls, familyCap)]),
      ...[15.9, 36, 70].map(percent => [`genotype share ${percent}`, 0.3 / sampleDeviation(percent, wholeRolls)]),
      ...forcedStreams.flatMap(stream =>
        Object.entries(stream.shares).map(([name, percent]) => [
          `${stream.family} ${name}`,
          deviationsInTolerance(percent, forcedRolls, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no founder carries the gene or the name is out)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('documented cost (constants only, Q-DESK-682 B and Q-DESK-760): fitted shares against the bead illustrative targets', () => {
    const cost = [
      // [coat, bead target, fitted share, gap]
      ['Bay Dun + Seal Dun', 38.5, 37.6768, -0.8232],
      ['Grulla', 21, 21.1932, 0.1932],
      ['Red Dun', 10.5, 11.13, 0.63],
      ['Bay (plain, with Seal Brown)', 13, 16.1472, 3.1472],
      ['Black', 9, 9.0828, 0.0828],
      ['Chestnut', 6, 4.77, -1.23],
    ];
    for (const [coat, target, fitted, gap] of cost) {
      expect([coat, Number((fitted - target).toFixed(4))]).toEqual([coat, gap]);
    }
    expect(14.2901 + 1.8571).toBeCloseTo(16.1472, 4);
    expect(33.344 + 4.3328).toBeCloseTo(37.6768, 4);
  });

  it('leaves Cream, Silver, Champagne, Roan, patterns and markings unchanged', () => {
    for (const locus of ['Cr_Cream', 'Z_Silver', 'Ch_Champagne', 'O_FrameOvero', 'SB1_Sabino1', 'SW_SplashWhite']) {
      expect([locus, profile.allowedAlleles[locus]]).toEqual([locus, ['n/n']]);
    }
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!['E_Extension', 'A_Agouti', 'D_Dun'].includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.2, strip: 0.12, blaze: 0.05, snip: 0.08 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.25);
  });
});
