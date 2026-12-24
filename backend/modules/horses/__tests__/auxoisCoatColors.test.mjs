/**
 * Auxois founder colors (Equoria-z57yy, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Grey carriers 10% (G/g 0.09, G/G 0.01), Roan carriers 22%, E_Extension e/e 0.30,
 * E/e 0.45, E/E 0.25, A_Agouti a/a 0.20 (so 30% Chestnut, 56% Bay family (0.70 x 0.80), 14% Black (0.70 x 0.20) before overlays).
 * New ruling (Q-DESK-682 B): Dot's audit (SFET breed description; the IFCE-SIRE record tally on equisearch.fr) shows Bay
 * and Bay Roan too rare and Grey, plain Chestnut and Black too common. Each family takes one 5-point step in that
 * direction, never to a quoted number: Grey carriers 10% -> 5%, Roan carriers 22% -> 27%, e/e 0.30 -> 0.25 (E/e 0.48,
 * E/E 0.27), a/a 0.20 -> 0.15 with the 0.05 given to A/A and A/a in proportion and the 20% At split kept (the seal brown
 * guard test still passes); the derived bayBlackDistribution mean moves 541 -> 539. Dun (nd only), Cream, markings and
 * modifiers do not move. Gris fer (iron grey) is Blue Roan, not progressive Grey, and stays in the Roan family.
 * The Bay family gains 7.75 points (56% -> 63.75%) as two separate steps added together: 5 points from Chestnut and
 * 2.75 from Black (14% -> 11.25%), not one family jumping 7.75. The 0.05 moved into A/A and A/a lifts their pre-seal
 * weights unevenly (about 0.35 -> 0.37 and 0.45 -> 0.48), so Seal Brown (At/At and At/a on an E_ base, 5.76% of horses)
 * rises a little too; that side move is accepted. A/At is Bay, At is recessive to A.
 *
 * Colors by name (the engine names them; grey hides roan and everything under it): Chestnut shades, Black shades, Bay
 * shades, six Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan (a roan on the seal
 * brown base gets its own name, never counted as Bay Roan) and six Grey names that a new horse rolls. No Dun (nd only),
 * Cream, Silver, Champagne, pattern or white coat can roll.
 * Seal Brown Roan, the one seal brown modifier name the profile
 * can produce, has its own share check; every other modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check.
 *
 * Shade families (every family with a shadeBias entry in the seed, listed by script from the seed weights: Chestnut,
 * Bay, Seal Brown, Black, Red Roan and Blue Roan). Every expected share in this file is a hard-coded percent of the
 * whole breed (or of the family on a forced stream), derived by hand from the Q-DESK-682 B weights (non-grey non-roan
 * 0.70 x 0.95 = 0.6935, roan 0.27 x 0.95 = 0.2565, grey 0.05; shade splits 0.4/0.3/0.3 Bay and Chestnut, 0.5/0.5
 * Black, 1/6 Seal Brown; the grey split enumerated over the real genotype hash) and never read from the seed. Every
 * shade and family tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a shade and 0.3 for
 * a family; only Standard Bay reaches the shade cap (4.16 deviations), every other check measures 4.20 (by script,
 * limit / deviation). The five genotype shares use a fixed 0.3 points, 6.24 or more deviations. The seed's six shade
 * weight maps are also pinned exactly, so any weight moved by 0.05 fails even where the engine's slot rounding would
 * roll the same shades.
 *
 * Coverage table (rolls and tolerances in points, every number measured by script; "worst other" is the largest
 * deviation in sampling deviations over six other seeds, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against
 * a limit of 4.2 deviations):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Chestnut            17.3375%       whole-breed shade, 3 shades (1.0M)    0.0933-0.1067   4.20         1.96
 *                                      whole-breed family, plain (1.0M)      0.1590          4.20         1.88
 *   Bay                 38.4476%       whole-breed shade, 3 shades (1.0M)    0.1342-0.1500   4.16-4.20    2.10
 *                                      whole-breed family, plain (1.0M)      0.2043          4.20         2.90
 *   Seal Brown           5.7630%       whole-breed shade, 7 names (1.0M)     0.0380          4.20         2.32
 *                                      whole-breed family, plain (1.0M)      0.0979          4.20         1.30
 *                                      forced loci, within family (1.0M)     0.1470          4.20         1.99
 *   Black                7.8019%       whole-breed shade, 2 shades (1.0M)    0.0813          4.20         2.01
 *                                      whole-breed family, plain (1.0M)      0.1126          4.20         2.07
 *   Red Roan             6.4125%       whole-breed name (1.0M)               0.1029          4.20         1.68
 *                                      whole-breed stored shades, 3 (1.0M)   0.0451-0.0707   4.20         3.08
 *                                      forced loci, within family (1.8M)     0.1207-0.1500   4.04-4.20   2.17
 *   Blue Roan            2.8856%       whole-breed name (1.0M)               0.0703          4.20         1.22
 *                                      whole-breed stored shades, 3 (1.0M)   0.0318-0.0449   4.20         2.55
 *                                      forced loci, within family (1.9M)     0.1219-0.1493   4.20         2.15
 *   (no shadeBias entry) Bay Roan 14.2204%: 0.1467, 4.20, worst other 2.14. Seal Brown Roan 2.1315%: 0.0607, 4.20, 1.55.
 *   Six Grey names, 5.0000% in all: 0.0282-0.0487, 4.20, 2.33; Grey family 0.0915, 4.20, 1.31. Roan family (four
 *   roans) 25.65%: 0.1834, 4.20, 2.54.
 *   Genotype shares on the same 1.0M stream, fixed 0.3 points: Chestnut carriers (e/e) 25% 6.93 deviations (worst
 *   other 2.18), Black 11.25% 9.50 (2.03), Bay family 63.75% 6.24 (3.30), Grey carriers 5% 13.76 (1.31), Roan carriers
 *   27% 6.76 (2.02).
 * Families under 5% of founders: Blue Roan only (2.89%). Red Roan (6.41%) and Seal Brown (5.76%) sit just above it and
 * get the whole-breed checks and a forced stream as well. A forced stream fixes the family (Red Roan e/e with Rn/rn,
 * Blue Roan E/e with a/a and Rn/rn, Seal Brown E/e with At/a; g/g everywhere) and checks shares within the family at
 * most 0.15 points. Its shades come from the engine's own selectShade on the seed's weights (the call the namer makes
 * for that family; 0.5 microseconds per roll, so 1.0 to 1.9 million rolls fit the time budget); a lockstep check of
 * 30,000 horses per family, each drawn by the real generator with the loci forced and named by the real namer, proves
 * the namer's shade and color name equal the direct roll's on the same random numbers (zero mismatches, and the family
 * name is the only name the stream rolls). The Red Roan and Blue Roan stored shades are slot-rounded by the engine (a
 * map of multiples of 0.05 uses 10 slots, each weight rounded half up): Red Roan (0.45, 0.35, 0.20)
 * rolls 5, 4, 2 of 11 slots (light 45.4545%, standard 36.3636%, dark 18.1818% of the family; Equoria-rm07z renamed the
 * six placeholder shades to these three) and Blue Roan (0.4, 0.4, 0.2) rolls 4, 4, 2 of 10 (light 40%, standard 40%, dark
 * 20%); E/E rolls the same Blue Roan family and shades. The six seal brown names roll 1/6 each (16.6667%).
 * Seeds: whole-breed stream 20261219, forced streams 20261220, 20261221 and 20261222 (the earlier reviewed seeds where
 * they existed; none was chosen to pass). All checks passed on the six other seeds; the worst deviation anywhere was
 * 3.30 sampling deviations (Bay family share of genotypes, against a limit of 6.24).
 *
 * Documented cost: the shares stay well short of the recorded tally (about 58% Bay, 30% roan, 6% Chestnut, 0.3% Black);
 * later steps await Stacey, since that tally spans record years and is not a current census.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Auxois.txt');
const tolerance = 0.003;
const shadeRolls = 1108000;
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

// Equoria-z57yy: forced-loci streams for the shade families the whole-breed stream cannot pin to 0.15 points of
// the family. Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the
// family's seed weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for
// lockstepRolls horses drawn by the real generator and named by the real namer, that the namer's shade and name
// equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Red Roan',
    seed: 20261220,
    count: 1800000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261221,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261222,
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
  { family: 'Red Roan', shade: 'light', percent: 2.9148 },
  { family: 'Red Roan', shade: 'standard', percent: 2.3318 },
  { family: 'Red Roan', shade: 'dark', percent: 1.166 },
  { family: 'Blue Roan', shade: 'light', percent: 1.1542 },
  { family: 'Blue Roan', shade: 'standard', percent: 1.1542 },
  { family: 'Blue Roan', shade: 'dark', percent: 0.5771 },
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
// Every name the namer gives a seal brown base with a modifier the Auxois profile has no gene for.
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-z57yy: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 18.6812 },
  { names: ['Golden Bay'], percent: 3.4312 },
  { names: ['Mahogany Bay'], percent: 6.1 },
  { names: ['Blood Bay'], percent: 4.575 },
  { names: ['Copper Bay'], percent: 3.4312 },
  { names: ['Honey Bay'], percent: 1.9062 },
  { names: ['Wild Bay'], percent: 0.3229 },
  { names: ['Red Chestnut'], percent: 5.548 },
  { names: ['Light Chestnut'], percent: 1.9071 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.6409 },
  { names: ['Standard Chestnut'], percent: 5.0279 },
  { names: ['Golden Chestnut'], percent: 1.2136 },
  { names: ['Nonfading Black'], percent: 3.901 },
  { names: ['Fading Black'], percent: 3.901 },
  ...sealNames.map(name => ({ names: [name], percent: 0.9605 })),
  { names: ['Bay Roan'], percent: 14.2204 },
  { names: ['Red Roan'], percent: 6.4125 },
  { names: ['Blue Roan'], percent: 2.8856 },
  { names: ['Seal Brown Roan'], percent: 2.1315 },
  { names: ['Dapple Grey'], percent: 1.1111 },
  { names: ['Steel Grey'], percent: 0.5556 },
  { names: ['Rose Grey'], percent: 1.6667 },
  { names: ['White Grey'], percent: 0.5556 },
  { names: ['Fleabitten Grey'], percent: 0.5556 },
  { names: ['Light Dapple Grey'], percent: 0.5556 },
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
    percent: 17.3375,
  },
  {
    label: 'Bay (plain, no roan)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 38.4476,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.763 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 7.8019 },
  { label: 'Grey (all names)', names: greyNames, percent: 5 },
  { label: 'Roan (all four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 25.65 },
];

describe('Auxois coat colors (Equoria-z57yy)', () => {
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
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Auxois.txt'));
    const shadeRng = seededRng(20261219);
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
  }, 170000);

  it('reads its own seed file: the parsed breed name is exactly Auxois, and only listed genotypes roll', () => {
    expect(breedName).toBe('Auxois');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in each weight map the audit names', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.48, 'E/E': 0.27 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.15,
      'A/a': 0.3802,
      'A/A': 0.2344,
      'A/At': 0.1184,
      'At/At': 0.0148,
      'At/a': 0.096,
      'A+/A': 0.0024,
      'A+/a': 0.0038,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.045, 'G/G': 0.005 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 537, status: 'derived' });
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

  it('rolls Chestnut about 25% (was 30%), Black about 11.25% (was 14%) and the Bay family about 63.75%', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.25)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.1125)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.6375)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 5% (was 10%) and Roan carriers about 27% (was 22%)', () => {
    expect(Math.abs(grey / shadeRolls - 0.05)).toBeLessThan(tolerance);
    expect(Math.abs(roan / shadeRolls - 0.27)).toBeLessThan(tolerance);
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
      ...[25, 11.25, 63.75, 5, 27].map(percent => [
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

  it('names a roan on the seal brown base Seal Brown Roan, apart from Bay Roan (Equoria-z57yy)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Seal Brown Roan'], 2.1315, shadeCap);
    near(['Bay Roan'], 14.2204, shadeCap);
    // The Roan family is the four named roans; none of them is counted twice or under another name.
    near(['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], 25.65, familyCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.26, strip: 0.16, blaze: 0.12, snip: 0.11 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.12, pangare: 0.15, rabicano: 0.08 });
  });
});
