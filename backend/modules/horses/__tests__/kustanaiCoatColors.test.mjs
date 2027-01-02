/**
 * Kustanai founder colors (Equoria-jdfgw, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.32, E/e 0.42, E/E 0.26; A_Agouti a/a 0.30, A/a 0.36, A/A 0.16, A/At
 * 0.08, At/At 0.01, At/a 0.09; Grey carriers 10%, Roan carriers 8%; derived bayBlackDistribution mean 545. Founder shares
 * then: Chestnut 26.496%, Bay 33.7824%, Seal Brown 5.6304%, true Black 16.8912% (plain, grey and roan carriers
 * excluded), Roan 7.2%, Grey 10%.
 * New contract: e/e 0.37, E/e 0.39, E/E 0.24; a/a 0.2444, A/a 0.3886, A/A 0.1727, A/At 0.0864, At/At 0.0108, At/a 0.0971
 * (the 0.0556 freed from a/a goes to the other Agouti genotypes in proportion, so Bay and Seal Brown keep their total
 * and their split); Grey, Roan and every other locus unchanged; mean 545 -> 543. Founder shares now: Chestnut 30.636%,
 * Bay 33.7866%, Seal Brown 5.6285%, true Black 12.7489%, Roan 7.2% (Bay Roan 2.938%, Red Roan 2.664%, Blue Roan 1.1086%,
 * Seal Brown Roan 0.4894%), Grey 10%. Of all horses (plain, grey and roan carriers together) that is Chestnut 32% -> 37%
 * and true Black 20.4% -> 15.4%, Bay and Seal Brown 47.6% unchanged.
 * Evidence (Dot's audit; Amandykova et al. 2022): more than 100 Kustanay breeding animals in three regions, about 60%
 * Chestnut and 40% Bay (the home-country studbook population, purebred, Q-DESK-680). Chestnut is too rare in the game
 * and Black, which that cohort does not list, too common. Per Q-DESK-682 B the move follows the research direction only,
 * one 5-point step, never to a quoted number: Chestnut +5, true Black -5. Grey and Roan do not move (the FAO reddish-grey
 * account is not a Grey or Roan assay), and no white-marking, modifier, shade or other locus value moves.
 *
 * Colors by name (the engine names them; grey hides roan and everything under it): Chestnut shades, Black shades, Bay
 * shades, six Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan and six Grey names
 * that a new horse rolls. No Dun (nd only), Cream, Silver, Champagne, pattern or white coat can roll.
 * Seal Brown Roan, the one seal brown modifier name the profile
 * can produce, has its own share check; every other modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked from the
 * weights (non-grey plain 0.9 x 0.92 = 0.828, roan 0.9 x 0.08 = 0.072; Bay and Chestnut shades split 0.4/0.3/0.3, Black
 * 0.5/0.5, Seal Brown 1/6; the six Grey names are the exact weighted enumeration of the Grey founder genotypes through
 * the real namer) and never read from the seed. A tolerance is 4.2 sampling deviations of its own share, capped at 0.15
 * points for a shade and 0.3 for a family, so every check measures 4.20 sampling deviations (by script, limit /
 * deviation). The five genotype shares use a fixed 0.3 points (7.22, 9.66, 6.98, 11.62 and 12.85 deviations). The seed's
 * six shade weight maps are also pinned exactly.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points, all
 * measured; "own" is the largest deviation of the committed seeds in sampling deviations, "worst other" the largest over
 * five other seeds, offsets 11, 22, 33, 44 and 55 added to every seed, against a limit of 4.20; the tolerance is in
 * points of the whole breed, or of the family on a forced stream):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  own   worst other
 *   Chestnut            30.6360%       whole-breed shade, 3 shades (1.35M)   0.1044-0.1185   4.20         0.61  2.26
 *                                      whole-breed family, plain (1.35M)     0.1666          4.20         0.26  1.60
 *   Bay                 33.7866%       whole-breed shade, 3 shades (1.35M)   0.1091-0.1236   4.20         1.05  2.14
 *                                      whole-breed family, plain (1.35M)     0.1710          4.20         0.48  2.41
 *   Seal Brown           5.6285%       whole-breed shade, 7 names (1.35M)    0.0323          4.20         2.03  2.65
 *                                      whole-breed family, plain (1.35M)     0.0833          4.20         0.76  3.77
 *                                      forced loci, within family (1.0M)     0.1470          4.20         1.27  2.10
 *   Black               12.7489%       whole-breed shade, 2 shades (1.35M)   0.0883          4.20         1.22  1.21
 *                                      whole-breed family, plain (1.35M)     0.1206          4.20         0.46  0.90
 *   Red Roan             2.6640%       whole-breed name (1.35M)              0.0582          4.20         0.01  1.44
 *                                      whole-breed stored shades, 3 (1.35M)  0.0251-0.0395   4.20         1.06  1.99
 *                                      forced loci, within family (1.96M)    0.1157-0.1494   4.20         0.64  1.48
 *   Blue Roan            1.1086%       whole-breed name (1.35M)              0.0378          4.20         0.41  2.52
 *                                      whole-breed stored shades, 3 (1.35M)  0.0170-0.0240   4.20         0.87  2.55
 *                                      forced loci, within family (1.9M)     0.1219-0.1493   4.20         0.59  2.20
 *   (no shadeBias entry) Bay Roan 2.9380%: 0.0610, 4.20, own 0.55, other 1.20. Seal Brown Roan 0.4894%: 0.0252, 4.20, own 0.60, other 0.62.
 *   Six Grey names, 10.0000% in all: 0.0266-0.0601, 4.20, own 1.29, other 2.72; Grey family 0.1084, 4.20. Roan family
 *   (four roans) 7.2%: 0.0934, 4.20.
 *   Worst deviation of any check: 2.03 sampling deviations on the committed seeds, 3.77 (Seal Brown family, offset 11)
 *   over the five other seeds, against the 4.20 limit; no name outside the known list rolled on any of the six seeds.
 * Families under 5% of founders: Red Roan (2.664%), Blue Roan (1.1086%) and Seal Brown Roan (0.4894%, a name with no shadeBias entry,
 * checked on the whole-breed stream at 4.20 deviations). Red Roan (e/e with Rn/rn) and Blue Roan (E/e with a/a and Rn/rn;
 * g/g everywhere) get forced streams, as does Seal Brown (5.6285%, E/e with At/a). A forced stream rolls the
 * engine's own selectShade on the seed's weights and checks shares within the family at most 0.15 points; a lockstep
 * check of 30,000 horses per family, each drawn by the real generator with the loci forced and named by the real
 * namer, proves the namer's shade and color name equal the direct roll's on the same random numbers (zero mismatches).
 * The Red Roan and Blue Roan stored shades are slot-rounded by the engine: Red Roan (light 0.45, standard 0.35, dark 0.20)
 * rolls 5, 4, 2 of 11 slots (light 45.4545%, standard 36.3636%, dark 18.1818% of the family) and Blue Roan (0.4, 0.4, 0.2)
 * rolls 4, 4, 2 of 10; the six Seal Brown names roll 1/6 each.
 * Seeds: whole-breed stream 20261291, forced streams 20261292, 20261293 and 20261294 (fixed arbitrary values, never
 * picked until a test passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 120 s whole file.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves plain Chestnut at 30.636% against about 60%, and the
 * non-chestnut plain coats (Bay, Seal Brown, Black) at 52.164% against about 40%; further steps await Stacey's answer.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Figures above for seven seal browns were measured before these rulings; six roll now, at one sixth each.
 *
 * Splash White 1 (Equoria-4819t, Q-DESK-969 A): 1 founder in 200 carries it. It is a pattern on top of the coat and changes no
 * coat name, so no share here moves. breedWhitePatternsSplashBreeds.test.mjs checks the gene.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Kustanai.txt');
const tolerance = 0.003;
const shadeRolls = 1350000;
const shadeCap = 0.15;
const familyCap = 0.3;
const lockstepRolls = 30000;
const sigmas = 4.2;
// A share tolerance is sigmas sampling deviations of the share, capped at the cap (points).
const sampleDeviation = (percent, count) => {
  const p = percent / 100;
  return Math.sqrt((p * (1 - p)) / count) * 100;
};
const shareTolerance = (percent, count, cap) => Math.min(cap, sigmas * sampleDeviation(percent, count));
const deviationsInTolerance = (percent, count, cap) =>
  shareTolerance(percent, count, cap) / sampleDeviation(percent, count);

// Equoria-jdfgw: forced-loci streams for the shade families the whole-breed stream cannot pin to 0.15 points of
// the family. Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the
// family's seed weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for
// lockstepRolls horses drawn by the real generator and named by the real namer, that the namer's shade and name
// equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Red Roan',
    seed: 20261292,
    count: 1960000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261293,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261294,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: {
      'Standard Seal Brown': 16.6667,
      'Dark Seal Brown': 16.6667,
      'Light Seal Brown': 16.6667,
      'Black Seal Brown': 16.6667,
      'Mahogany Seal Brown': 16.6667,
      'Chocolate Seal Brown': 16.6667,
    },
  },
];
// Stored shades of the two roans, percent of the whole breed (family share x within-family share), hard-coded.
const roanStoredShadeTargets = [
  { family: 'Red Roan', shade: 'light', percent: 1.2109 },
  { family: 'Red Roan', shade: 'standard', percent: 0.9687 },
  { family: 'Red Roan', shade: 'dark', percent: 0.4844 },
  { family: 'Blue Roan', shade: 'light', percent: 0.4434 },
  { family: 'Blue Roan', shade: 'standard', percent: 0.4434 },
  { family: 'Blue Roan', shade: 'dark', percent: 0.2217 },
];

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
// Seal brown modifier names this breed's own seed genes can roll (Rn_Roan). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Brown Roan'];
// Every name the namer gives a seal brown base with a modifier the Kustanai profile has no gene for.
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-jdfgw: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 16.412 },
  { names: ['Golden Bay'], percent: 3.0144 },
  { names: ['Mahogany Bay'], percent: 5.359 },
  { names: ['Blood Bay'], percent: 4.0193 },
  { names: ['Copper Bay'], percent: 3.0144 },
  { names: ['Honey Bay'], percent: 1.6747 },
  { names: ['Wild Bay'], percent: 0.2928 },
  { names: ['Red Chestnut'], percent: 9.8035 },
  { names: ['Light Chestnut'], percent: 3.37 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.4336 },
  { names: ['Standard Chestnut'], percent: 8.8844 },
  { names: ['Golden Chestnut'], percent: 2.1445 },
  { names: ['Nonfading Black'], percent: 6.3744 },
  { names: ['Fading Black'], percent: 6.3744 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9381 })),
  { names: ['Bay Roan'], percent: 2.938 },
  { names: ['Red Roan'], percent: 2.664 },
  { names: ['Blue Roan'], percent: 1.1086 },
  { names: ['Seal Brown Roan'], percent: 0.4894 },
  { names: ['Dapple Grey'], percent: 2.2222 },
  { names: ['Steel Grey'], percent: 1.1111 },
  { names: ['Rose Grey'], percent: 3.3334 },
  { names: ['White Grey'], percent: 1.1111 },
  { names: ['Fleabitten Grey'], percent: 1.1111 },
  { names: ['Light Dapple Grey'], percent: 1.1111 },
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
    percent: 30.636,
  },
  {
    label: 'Bay (plain, no roan)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 33.7866,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.6285 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 12.7489 },
  { label: 'Grey (all names)', names: greyNames, percent: 10 },
  { label: 'Roan (all four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 7.2 },
];

describe('Kustanai coat colors (Equoria-jdfgw)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;
  let roan = 0;
  const shadeCounts = new Map();
  const roanStoredShadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Kustanai.txt'));
    const shadeRng = seededRng(20261291);
    for (let i = 0; i < shadeRolls; i++) {
      const genotype = generateGenotype(profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
      if (genotype.G_Gray.includes('G')) {
        grey++;
      }
      if (genotype.Rn_Roan.includes('Rn')) {
        roan++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Red Roan' || phenotype.colorName === 'Blue Roan') {
        const key = `${phenotype.colorName}|${phenotype.shade}`;
        roanStoredShadeCounts.set(key, (roanStoredShadeCounts.get(key) ?? 0) + 1);
      }
    }
    for (const { family, seed, count, loci, by } of forcedStreams) {
      const rollRng = seededRng(seed);
      const tallies = new Map();
      for (let i = 0; i < count; i++) {
        const shade = selectShade(family, profile.shadeBias, 0, rollRng);
        const key = by === 'name' ? sealNameOfShade[shade] : shade;
        tallies.set(key, (tallies.get(key) ?? 0) + 1);
      }
      // Lockstep: the real generator draws each horse, the real namer names it; a twin generator of the same seed
      // feeds the direct roll. Equal rolls prove the direct stream above is the namer's own stream.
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
  }, 230000);

  it('reads its own seed file: the parsed breed name is exactly Kustanai, and only listed genotypes roll', () => {
    expect(breedName).toBe('Kustanai');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut out of true Black and leaves Grey and Roan where they were', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.37, 'E/e': 0.39, 'E/E': 0.24 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2444,
      'A/a': 0.3847,
      'A/A': 0.171,
      'A/At': 0.0864,
      'At/At': 0.0108,
      'At/a': 0.0971,
      'A+/A': 0.0017,
      'A+/a': 0.0039,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.9, 'G/g': 0.1 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.92, 'Rn/rn': 0.08 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 541, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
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

  it('rolls Chestnut about 37% (was 32%), true Black about 15.4% (was 20.4%) and the Bay family about 47.6% (unchanged)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.37)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.153972)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.476028)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 10% and Roan carriers about 8% (both unchanged)', () => {
    expect(Math.abs(grey / shadeRolls - 0.1)).toBeLessThan(tolerance);
    expect(Math.abs(roan / shadeRolls - 0.08)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Dun, Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Roan; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each stored shade of Red Roan and Blue Roan within 0.15 points of the breed', () => {
    for (const { family, shade, percent } of roanStoredShadeTargets) {
      const share = ((roanStoredShadeCounts.get(`${family}|${shade}`) ?? 0) / shadeRolls) * 100;
      const limit = shareTolerance(percent, shadeRolls, shadeCap);
      expect([family, shade, Math.abs(share - percent) < limit]).toEqual([family, shade, true]);
    }
  });

  for (const { family, by, shares, count } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
      const { colorNames, mismatches } = forcedCounts.get(family);
      // The loci fix the family: every horse of the lockstep stream is that family, nothing else.
      const expectedNames = by === 'name' ? Object.keys(shares).sort() : [family];
      expect([family, colorNames]).toEqual([family, expectedNames]);
      expect([family, mismatches]).toEqual([family, 0]);
    });

    it(`rolls ${family} shares within 0.15 points of the family on its own forced-loci stream (${count} rolls)`, () => {
      const { tallies } = forcedCounts.get(family);
      expect([family, [...tallies.keys()].sort()]).toEqual([family, Object.keys(shares).sort()]);
      for (const [key, percent] of Object.entries(shares)) {
        const share = ((tallies.get(key) ?? 0) / count) * 100;
        const limit = shareTolerance(percent, count, shadeCap);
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
      ...[37, 15.3972, 47.6028, 10, 8].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...roanStoredShadeTargets.map(({ family, shade, percent }) => [
        `${family} ${shade}`,
        deviationsInTolerance(percent, shadeRolls, shadeCap),
      ]),
      ...forcedStreams.flatMap(({ family, shares, count }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, count, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('names a roan on the seal brown base Seal Brown Roan, apart from Bay Roan (Equoria-jdfgw)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Seal Brown Roan'], 0.4894, shadeCap);
    near(['Bay Roan'], 2.938, shadeCap);
    // The Roan family is the four named roans; none of them is counted twice or under another name.
    near(['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], 7.2, familyCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.42, star: 0.24, strip: 0.14, blaze: 0.1, snip: 0.1 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.3);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.08, pangare: 0.08, rabicano: 0.05 });
  });

  it('documents what the one step leaves short of Amandykova et al. 2022 (constants only, Q-DESK-682 B)', () => {
    const researchChestnut = 60;
    const researchBay = 40;
    const fittedChestnutPlain = 30.636;
    const fittedNotChestnutPlain = 33.7866 + 5.6285 + 12.7489;
    expect(fittedNotChestnutPlain).toBeCloseTo(52.164, 2);
    expect(researchChestnut - fittedChestnutPlain).toBeGreaterThan(25);
    expect(fittedNotChestnutPlain - researchBay).toBeGreaterThan(10);
  });
});
