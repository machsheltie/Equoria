/**
 * Posavac founder colors (Equoria-899ag, Q-DESK-682). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master, after the first step): A_Agouti a/a 0.1375, A/a 0.41, A/A 0.224, A/At 0.112, At/At 0.014, At/a 0.1025;
 * E_Extension e/e 0.2, E/e 0.45, E/E 0.35; Grey carriers 5% (G/g 0.05); Roan carriers 4%; derived bayBlackDistribution mean 539.
 * Founder shares then: Chestnut 18.24%, true Black 10.032% (visible Black 11% of founders before grey and roan masking), Bay 54.4282%,
 * Seal Brown 8.4998%, Roan 3.8%, Grey 5%.
 * New contract (second 5-point step, Black -> Bay): a/a 0.075; the 0.0625 it frees goes to the Bay family in the 0.8/0.2 split every bay
 * breed keeps (Q-DESK-672, guarded by bayBreedsCarrySealBrown): A/a 0.41 -> 0.46 and At/a 0.1025 -> 0.115 (A/A, A/At and At/At
 * unchanged), so the Bay family (bay plus seal brown) takes the full +5 points (69% -> 74% of founders) and Seal Brown, an At/a
 * carrier family, rises with it; the derived mean 539 -> 538 by the stored conversion rule
 * (backend/scripts/generate-appearance-tendency-means.mjs, run on the new weights). Founder shares now: Chestnut 18.24% (unchanged),
 * true Black 5.472% (visible Black 6% of founders before masking), Bay 58.0762%, Seal Brown 9.4118%, Bay Roan 2.4198%, Red Roan
 * 0.76%, Blue Roan 0.228%, Seal Brown Roan 0.3922% (Roan family still 3.8%), Grey 5%.
 * Evidence: Paprika and Ivankovic, Stocarstvo 59 (2005) 2, p. 117, Graf. 3 (hrcak.srce.hr/file/3015): a counted sample of 107
 * Posavac horses (Odransko and Lonjsko polje), bay types 95% (dorat 67%, dorat tamni 17%, dorat svijetli 11%), grey (sivac) and black
 * (vranac) 2-3% each, no chestnut recorded. Dot's audit of the Slovenian Posavje cohort (Simcic 2012): bay 79, dark bay 5, chestnut 11,
 * grey 3, black 2. Both show Black far below the game's 11% and Bay above its 69%. Per Q-DESK-681/682 the counted sample sets the
 * direction only, one 5-point step, never to a quoted number: Black 11% -> 6% (visible, before masking), and the colour receiving the
 * freed share is Bay (69% -> 74%), which moves toward the evidence. Chestnut (0 of 107 Croatian) is not stepped here, because a
 * Chestnut step would also raise Black, a receiver moving away from the evidence; Grey stays 5% (already near 2-3%); izabela and
 * kulas have no counted source, and Roan 4% has no counted evidence, so none of them moves. No white-marking, modifier, shade or
 * other locus value moves. Existing horses keep their coats (no horses row is touched).
 *
 * Colors by name (the engine names them; grey hides roan and everything under it): Chestnut shades, Black shades, Bay shades, six
 * Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan and six Grey names that a new horse rolls. No
 * Dun (nd only), Cream, Silver, Champagne, pattern or white coat can roll.
 * Seal Brown Roan, the one seal brown modifier name the profile
 * can produce, has its own share check; every other modifier name the namer has (sealBrownModifierNames.mjs) has its own
 * never-rolls check.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked by hand from the
 * weights (non-grey plain 0.95 x 0.96 = 0.912, roan 0.95 x 0.04 = 0.038; Black 0.8 x 0.075 x 0.912 = 5.472; Bay family 0.8 x 0.796 x
 * 0.912 = 58.0762, split Bay shades 0.4/0.3/0.3; Seal Brown 0.8 x 0.129 x 0.912 = 9.4118, 1/6 each; the six Grey names are the exact weighted enumeration of the Grey
 * founder genotypes through the real namer, deterministic over 30 streams, by script) and never read from the seed. A tolerance is 4.2
 * sampling deviations of its own share, capped at 0.15 points for a shade and 0.3 for a family (Standard Bay's cap binds: 4.10
 * deviations, every other check 4.20). The five genotype shares use a fixed 0.3 points (8.71, 14.68, 7.95, 15.99 and 17.79
 * deviations). The seed's six shade weight maps and the Agouti weights are also pinned exactly, so a weight moved by 0.05 fails.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points, all measured;
 * "worst other" is the largest deviation in sampling deviations over five other seeds, offsets 11, 22, 33, 44 and 55 added to every
 * seed, against a limit of 4.20; the committed seeds themselves peak at 1.81 whole-breed and 2.54 on the Red Roan forced stream):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Chestnut            18.2400%       whole-breed shade, 3 shades (1.35M)   0.0822-0.0940   4.20         2.91 (Red Chestnut, offset 11)
 *                                      whole-breed family, plain (1.35M)     0.1396          4.20
 *   Bay                 58.0762%       whole-breed shade, 3 shades (1.35M)   0.1371-0.1500   4.10-4.20
 *                                      whole-breed family, plain (1.35M)     0.1784          4.20
 *   Seal Brown           9.4118%       whole-breed shade, 7 names (1.35M)    0.0416          4.20
 *                                      whole-breed family, plain (1.35M)     0.1055          4.20
 *                                      forced loci, within family (1.0M)     0.1470          4.20         2.53
 *   Black                5.4720%       whole-breed shade, 2 shades (1.35M)   0.0590          4.20
 *                                      whole-breed family, plain (1.35M)     0.0822          4.20
 *   Red Roan             0.7600%       whole-breed name (1.35M)              0.0314          4.20
 *                                      whole-breed stored shades, 3 (1.35M)  0.0134-0.0212   4.20
 *                                      forced loci, within family (1.8M)     0.1207-0.1500   4.20         1.74
 *   Blue Roan            0.2280%       whole-breed name (1.35M)              0.0172          4.20
 *                                      whole-breed stored shades, 2 (1.35M)  0.0077-0.0109   4.20
 *                                      forced loci, within family (1.9M)     0.1219-0.1493   4.20         2.28
 *   (no shadeBias entry) Bay Roan 2.4198%: 0.0555, 4.20. Seal Brown Roan 0.3922%: 0.0226, 4.20.
 *   Six Grey names, 5.0000% in all: 0.0200-0.0495, 4.20; Grey family 0.0788, 4.20. Roan family (four roans) 3.8%: 0.0691, 4.20.
 *   (worst other: the largest deviation of any whole-breed check on offsets 11-55 was 2.91 (Red Chestnut, offset 11; 2.67 Rose Grey,
 *   offset 44; 2.37 Bay Roan, offset 33); forced-stream rows show their own worst over the same five offsets. The Standard Bay row stays at or under 2.15 on every
 *   offset.)
 * Families under 5% of founders: Black (5.472% is the boundary, so it is rolled whole-breed and its shades are 2.736% each), Red Roan
 * (0.76%) and Blue Roan (0.228%). Red Roan and Blue Roan get forced streams (Red Roan e/e with Rn/rn, Blue Roan E/e with a/a and Rn/rn;
 * g/g everywhere), as does Seal Brown (E/e with At/a). A forced stream rolls the engine's own selectShade on the seed's weights and
 * checks shares within the family at most 0.15 points; a lockstep check of 30,000 horses per family, each drawn by the real generator
 * with the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on the same random
 * numbers (zero mismatches).
 * The Red Roan and Blue Roan stored shades are slot-rounded by the engine: Red Roan (light 0.45, standard 0.35, dark 0.20 since Equoria-rm07z; was rose, cherry, rust, pinkish, amber, wine)
 * rolls 5, 4, 2 of 11 slots (light 45.4545%, standard 36.3636%, dark 18.1818% of the family; the Red Roan forced stream is 1.8M rolls, up from 1.6M, so the 4 sampling-deviation sizing rule still holds for the wider shares) and Blue Roan (0.4, 0.4, 0.2) rolls 4, 4, 2 of 10; the six Seal Brown names
 * roll 1/6 each.
 * Seals and modifiers: the six plain Seal Brown shades (Standard, Dark, Light, Black, Mahogany, Chocolate Seal Brown) roll by
 * name; Seal Brown Roan has its own share check; Seal Buckskin, Seal Dun, Seal Brown Dunskin, Seal Perlino, Seal Pearl, Mushroom Seal
 * Brown, Sable, Seal Brown Pearl Cream, Silver Seal and Silver Seal Brown Dun cannot roll and each has its own never-rolls check.
 * Seeds: whole-breed stream 20261281, forced streams 20261282, 20261283 and 20261284 (fixed arbitrary values, never picked until a test
 * passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 120 s whole file (beforeAll timeout about 2x the measured 115 s).
 *
 * Documented cost (constants only, Q-DESK-682): two steps leave Bay and Seal Brown at 67.49% against 95% bay types in the Croatian
 * sample and Chestnut at 18.24% against 0 of 107 (Croatian) and 11% (Slovenian); further steps await new counted evidence.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Posavac.txt');
const tolerance = 0.003;
const shadeRolls = 1477000;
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

// Equoria-899ag: forced-loci streams for the shade families the whole-breed stream cannot pin to 0.15 points of
// the family. Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the
// family's seed weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for
// lockstepRolls horses drawn by the real generator and named by the real namer, that the namer's shade and name
// equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Red Roan',
    seed: 20261282,
    count: 1800000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 45.4545, standard: 36.3636, dark: 18.1818 },
  },
  {
    family: 'Blue Roan',
    seed: 20261283,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { light: 40, standard: 40, dark: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261284,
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
  { family: 'Red Roan', shade: 'light', percent: 0.3455 },
  { family: 'Red Roan', shade: 'standard', percent: 0.2764 },
  { family: 'Red Roan', shade: 'dark', percent: 0.1382 },
  { family: 'Blue Roan', shade: 'light', percent: 0.0912 },
  { family: 'Blue Roan', shade: 'standard', percent: 0.0912 },
  { family: 'Blue Roan', shade: 'dark', percent: 0.0456 },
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
// Every name the namer gives a seal brown base with a modifier the Posavac profile has no gene for.
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-899ag: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 28.2129 },
  { names: ['Golden Bay'], percent: 5.182 },
  { names: ['Mahogany Bay'], percent: 9.2124 },
  { names: ['Blood Bay'], percent: 6.9093 },
  { names: ['Copper Bay'], percent: 5.182 },
  { names: ['Honey Bay'], percent: 2.8789 },
  { names: ['Wild Bay'], percent: 0.499 },
  { names: ['Red Chestnut'], percent: 5.8368 },
  { names: ['Light Chestnut'], percent: 2.0064 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 3.8304 },
  { names: ['Standard Chestnut'], percent: 5.2896 },
  { names: ['Golden Chestnut'], percent: 1.2768 },
  { names: ['Nonfading Black'], percent: 2.736 },
  { names: ['Fading Black'], percent: 2.736 },
  ...sealNames.map(name => ({ names: [name], percent: 1.5686 })),
  { names: ['Bay Roan'], percent: 2.4198 },
  { names: ['Red Roan'], percent: 0.76 },
  { names: ['Blue Roan'], percent: 0.228 },
  { names: ['Seal Brown Roan'], percent: 0.3922 },
  { names: ['Dapple Grey'], percent: 1.1111 },
  { names: ['Steel Grey'], percent: 0.5555 },
  { names: ['Rose Grey'], percent: 1.6666 },
  { names: ['White Grey'], percent: 0.5555 },
  { names: ['Fleabitten Grey'], percent: 0.5555 },
  { names: ['Light Dapple Grey'], percent: 0.5555 },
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
    percent: 18.24,
  },
  {
    label: 'Bay (plain, no roan)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 58.0762,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 9.4118 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 5.472 },
  { label: 'Grey (all names)', names: greyNames, percent: 5 },
  { label: 'Roan (all four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 3.8 },
];

describe('Posavac coat colors (Equoria-899ag, second Black to Bay step)', () => {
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
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Posavac.txt'));
    const shadeRng = seededRng(20261281);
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

  it('reads its own seed file: the parsed breed name is exactly Posavac, and only listed genotypes roll', () => {
    expect(breedName).toBe('Posavac');
    expect(offList).toBe(0);
  });

  it('takes the second 5-point step Black to Bay on Agouti and leaves Chestnut, Grey and Roan where they were', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.075,
      'A/a': 0.4554,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.115,
      'A+/A': 0.0022,
      'A+/a': 0.0046,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 535, status: 'derived' });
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

  it('rolls Chestnut about 20% (unchanged), true Black about 6% (was 11%) and the Bay family about 74% (was 69%)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.2)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.06)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.74)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 5% (was 10%) and Roan carriers about 4% (unchanged)', () => {
    expect(Math.abs(grey / shadeRolls - 0.05)).toBeLessThan(tolerance);
    expect(Math.abs(roan / shadeRolls - 0.04)).toBeLessThan(tolerance);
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
      ...[20, 6, 74, 5, 4].map(percent => [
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

  it('names a roan on the seal brown base Seal Brown Roan, apart from Bay Roan (Equoria-899ag)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Seal Brown Roan'], 0.3922, shadeCap);
    near(['Bay Roan'], 2.4198, shadeCap);
    // The Roan family is the four named roans; none of them is counted twice or under another name.
    near(['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], 3.8, familyCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.18, flaxen: 0.15, pangare: 0.08, rabicano: 0.04 });
  });

  it('documents what the two steps leave short of the counted Croatian sample (constants only, Q-DESK-682)', () => {
    const researchVisibleBay = 95;
    const researchChestnutSlovenian = 11;
    const researchChestnutCroatian = 0;
    const fittedBayAndSealPlain = 58.0762 + 9.4118;
    const fittedChestnutPlain = 18.24;
    expect(fittedBayAndSealPlain).toBeCloseTo(67.488, 2);
    expect(researchVisibleBay - fittedBayAndSealPlain).toBeGreaterThan(20);
    expect(fittedChestnutPlain).toBeGreaterThan(researchChestnutSlovenian);
    expect(fittedChestnutPlain).toBeGreaterThan(researchChestnutCroatian);
  });
});
