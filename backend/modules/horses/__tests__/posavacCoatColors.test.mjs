/**
 * Posavac founder colors (Equoria-899ag, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Grey carriers 10% (G/g 0.10), A_Agouti a/a 0.2, A/a 0.36, A/A 0.224, A/At 0.112, At/At
 * 0.014, At/a 0.09; E_Extension e/e 0.2, E/e 0.45, E/E 0.35; Roan carriers 4%; derived bayBlackDistribution mean 541.
 * Founder shares then: Chestnut 17.28%, Bay 48.10752%, Seal Brown 7.18848%, true Black 13.824% (plain, grey and roan
 * carriers excluded), Grey 10%.
 * New contract: Grey carriers 5% (g/g 0.95, G/g 0.05); a/a 0.1375, A/a 0.41, At/a 0.1025 (A/A, A/At, At/At unchanged; A/a
 * and At/a keep the 0.8/0.2 split every bay breed holds, Q-DESK-672), mean 541 -> 539. Founder shares now: Chestnut
 * 18.24%, Bay 54.42816%, Seal Brown 8.49984%, true Black 10.032%, Roan 3.8% (Bay Roan 2.26784%, Red Roan 0.76%, Blue
 * Roan 0.418%, Seal Brown Roan 0.35416%), Grey 5%.
 * Evidence (Dot's audit; Simcic et al. 2020, Fig. 2 and discussion): the Slovenian cohort is 79% Bay, 5% Dark Bay, 11%
 * Chestnut, 3% Grey and 2% Black; the Croatian comparison is 67/17/2/3/11. Both cohorts add up to 84% visible Bay
 * against the game's 64%, and 3% Grey against 10%; both also show Black below the game's 16% (2% and 11%) and Chestnut
 * below 20% (11% and 2%). Per Q-DESK-682 B each move follows the research direction only, one
 * 5-point step per family, never to a quoted number: Grey 10% -> 5%, true Black 16% -> 11% (the 5 points go to Bay;
 * Seal Brown rises with Bay on the 0.8/0.2 split). Chestnut is not stepped: a second step out of Chestnut would give
 * Bay 10 points. Roan stays 4% (the audit found no evidence for the exact route, not evidence against it), and no
 * white-marking, modifier, shade or other locus value moves. izabela and kulas appearances need a gene mapping first
 * and are left for Dot's research (Q-DESK-684).
 *
 * Colors by name (the engine names them; grey hides roan and everything under it): Chestnut shades, Black shades, Bay
 * shades, seven Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan and six Grey names
 * chosen by genotype hash. No Dun (nd only), Cream, Silver, Champagne, pattern or white coat can roll. Every Seal Brown
 * modifier name the namer has (Seal Dun, Seal Buckskin, Seal Brown Dunskin, Seal Perlino, Seal Pearl, Mushroom Seal
 * Brown, Sable, Seal Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun) has its own never-rolls check; Seal Brown
 * Roan, the one modifier the profile can produce, has its own share check.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked by hand
 * from the weights (non-grey plain 0.95 x 0.96 = 0.912, roan 0.95 x 0.04 = 0.038; Bay and Chestnut shades split
 * 0.4/0.3/0.3, Black 0.5/0.5, Seal Brown 1/7; the six Grey names are the exact weighted enumeration of the Grey founder
 * genotypes through the real namer, deterministic over 30 streams) and never read from the seed. A tolerance is 4.2
 * sampling deviations of its own share, capped at 0.15 points for a shade and 0.3 for a family, so every check
 * measures 4.20 sampling deviations (by script, limit / deviation). The five genotype shares use a fixed 0.3 points
 * (8.71, 11.14, 7.54, 15.99 and 17.79 deviations). The seed's six shade weight maps are also pinned exactly.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points,
 * all measured; "worst other" is the largest deviation in sampling deviations over five other seeds, offsets 11, 22,
 * 33, 44 and 55 added to every seed, against a limit of 4.20; the committed seeds themselves peak at 1.82):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  worst other
 *   Chestnut            18.2400%       whole-breed shade, 3 shades (1.35M)   0.0822-0.0940   4.20         2.64
 *                                      whole-breed family, plain (1.35M)     0.1396          4.20
 *   Bay                 54.4282%       whole-breed shade, 3 shades (1.35M)   0.1336-0.1492   4.20
 *                                      whole-breed family, plain (1.35M)     0.1800          4.20
 *   Seal Brown           8.4998%       whole-breed shade, 7 names (1.35M)    0.0396          4.20
 *                                      whole-breed family, plain (1.35M)     0.1008          4.20
 *                                      forced loci, within family (1.0M)     0.1470          4.20         2.53
 *   Black               10.0320%       whole-breed shade, 2 shades (1.35M)   0.0789          4.20
 *                                      whole-breed family, plain (1.35M)     0.1086          4.20
 *   Red Roan             0.7600%       whole-breed name (1.35M)              0.0314          4.20
 *                                      whole-breed stored shades, 6 (1.35M)  0.0095-0.0164   4.20
 *                                      forced loci, within family (1.6M)     0.0955-0.1479   4.20         1.78
 *   Blue Roan            0.4180%       whole-breed name (1.35M)              0.0233          4.20
 *                                      whole-breed stored shades, 3 (1.35M)  0.0104-0.0148   4.20
 *                                      forced loci, within family (1.9M)     0.1219-0.1493   4.20         2.28
 *   (no shadeBias entry) Bay Roan 2.2678%: 0.0538, 4.20. Seal Brown Roan 0.3542%: 0.0215, 4.20.
 *   Six Grey names, 5.0000% in all: 0.0198-0.0482, 4.20; Grey family 0.0788, 4.20. Roan family (four roans) 3.8%: 0.0691, 4.20.
 *   (worst other: the largest deviation of any whole-breed check on offsets 11-55 was 2.64, shown once for the stream;
 *   forced-stream rows show their own worst over the same five offsets.)
 * Families under 5% of founders: Red Roan (0.76%) and Blue Roan (0.418%). Both get forced streams (Red Roan e/e with Rn/rn,
 * Blue Roan E/e with a/a and Rn/rn; g/g everywhere), as does Seal Brown (E/e with At/a). A forced stream rolls the
 * engine's own selectShade on the seed's weights and checks shares within the family at most 0.15 points; a lockstep
 * check of 30,000 horses per family, each drawn by the real generator with the loci forced and named by the real
 * namer, proves the namer's shade and color name equal the direct roll's on the same random numbers (zero mismatches).
 * The Red Roan and Blue Roan stored shades are slot-rounded by the engine: Red Roan (0.25, 0.15, 0.10, 0.20, 0.20, 0.10)
 * rolls 3, 2, 1, 2, 2, 1 of 11 slots (rose 27.2727%, cherry 18.1818%, rust 9.0909%, pinkish 18.1818%, amber
 * 18.1818%, wine 9.0909% of the family) and Blue Roan (0.4, 0.4, 0.2) rolls 4, 4, 2 of 10; the seven Seal Brown names
 * roll 1/7 each.
 * Seeds: whole-breed stream 20261281, forced streams 20261282, 20261283 and 20261284 (fixed arbitrary values, never
 * picked until a test passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 120 s whole file (beforeAll timeout about 2x the measured 115 s).
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Bay and Seal Brown at 62.93% against 84% visible Bay
 * in both studied cohorts and Chestnut at 18.24% against 11% and 2%; further steps await Stacey's answer.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Posavac.txt');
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

// Equoria-899ag: forced-loci streams for the shade families the whole-breed stream cannot pin to 0.15 points of
// the family. Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the
// family's seed weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for
// lockstepRolls horses drawn by the real generator and named by the real namer, that the namer's shade and name
// equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Red Roan',
    seed: 20261282,
    count: 1600000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { rose: 27.2727, cherry: 18.1818, rust: 9.0909, pinkish: 18.1818, amber: 18.1818, wine: 9.0909 },
  },
  {
    family: 'Blue Roan',
    seed: 20261283,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    by: 'shade',
    shares: { steel: 40, 'cool grey': 40, charcoal: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261284,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: {
      'Standard Seal Brown': 14.2857,
      'Dark Seal Brown': 14.2857,
      'Light Seal Brown': 14.2857,
      Sealskin: 14.2857,
      'Black Seal Brown': 14.2857,
      'Mahogany Seal Brown': 14.2857,
      'Chocolate Seal Brown': 14.2857,
    },
  },
];
// Stored shades of the two roans, percent of the whole breed (family share x within-family share), hard-coded.
const roanStoredShadeTargets = [
  { family: 'Red Roan', shade: 'rose', percent: 0.2073 },
  { family: 'Red Roan', shade: 'cherry', percent: 0.1382 },
  { family: 'Red Roan', shade: 'rust', percent: 0.0691 },
  { family: 'Red Roan', shade: 'pinkish', percent: 0.1382 },
  { family: 'Red Roan', shade: 'amber', percent: 0.1382 },
  { family: 'Red Roan', shade: 'wine', percent: 0.0691 },
  { family: 'Blue Roan', shade: 'steel', percent: 0.1672 },
  { family: 'Blue Roan', shade: 'cool grey', percent: 0.1672 },
  { family: 'Blue Roan', shade: 'charcoal', percent: 0.0836 },
];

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
// Every name the namer gives a seal brown base with a modifier the Posavac profile has no gene for.
const absentSealModifierNames = [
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
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-899ag: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 21.7713 },
  { names: ['Golden Bay'], percent: 16.3284 },
  { names: ['Mahogany Bay'], percent: 16.3284 },
  { names: ['Red Chestnut'], percent: 7.296 },
  { names: ['Light Chestnut'], percent: 5.472 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.472 },
  { names: ['Nonfading Black'], percent: 5.016 },
  { names: ['Fading Black'], percent: 5.016 },
  ...sealNames.map(name => ({ names: [name], percent: 1.2143 })),
  { names: ['Bay Roan'], percent: 2.2678 },
  { names: ['Red Roan'], percent: 0.76 },
  { names: ['Blue Roan'], percent: 0.418 },
  { names: ['Seal Brown Roan'], percent: 0.3542 },
  { names: ['Dapple Grey'], percent: 0.6831 },
  { names: ['Steel Grey'], percent: 0.548 },
  { names: ['Rose Grey'], percent: 1.2686 },
  { names: ['White Grey'], percent: 1.8095 },
  { names: ['Fleabitten Grey'], percent: 0.3023 },
  { names: ['Light Dapple Grey'], percent: 0.3886 },
];
const familyShareTargets = [
  {
    label: 'Chestnut (plain)',
    names: ['Red Chestnut', 'Light Chestnut', 'Dark Chestnut', 'Liver Chestnut'],
    percent: 18.24,
  },
  { label: 'Bay (plain, no roan)', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 54.4282 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 8.4998 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 10.032 },
  { label: 'Grey (all names)', names: greyNames, percent: 5 },
  { label: 'Roan (all four roans)', names: ['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan'], percent: 3.8 },
];

describe('Posavac coat colors (Equoria-899ag)', () => {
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

  it('takes one 5-point step in Grey and in Black (Agouti) and leaves Chestnut and Roan where they were', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.2, 'E/e': 0.45, 'E/E': 0.35 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.1375,
      'A/a': 0.41,
      'A/A': 0.224,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.1025,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.05 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 539, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('keeps the six shade weight maps exactly as the seed states them', () => {
    expect(profile.shadeBias).toEqual({
      Chestnut: { light: 0.3, medium: 0.4, dark: 0.3 },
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
      'Red Roan': { rose: 0.25, cherry: 0.15, rust: 0.1, pinkish: 0.2, amber: 0.2, wine: 0.1 },
      'Blue Roan': { steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 },
    });
  });

  it('rolls Chestnut about 20% (unchanged), true Black about 11% (was 16%) and the Bay family about 69% (was 64%)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.2)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.11)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.69)).toBeLessThan(tolerance);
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
      ...[20, 11, 69, 5, 4].map(percent => [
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
    near(['Seal Brown Roan'], 0.3542, shadeCap);
    near(['Bay Roan'], 2.2678, shadeCap);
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

  it('documents what the one step leaves short of the Simcic et al. 2020 cohorts (constants only, Q-DESK-682 B)', () => {
    const researchVisibleBay = 84;
    const researchChestnutSlovenian = 11;
    const researchChestnutCroatian = 2;
    const fittedBayAndSealPlain = 54.4282 + 8.4998;
    const fittedChestnutPlain = 18.24;
    expect(fittedBayAndSealPlain).toBeCloseTo(62.928, 2);
    expect(researchVisibleBay - fittedBayAndSealPlain).toBeGreaterThan(20);
    expect(fittedChestnutPlain).toBeGreaterThan(researchChestnutSlovenian);
    expect(fittedChestnutPlain).toBeGreaterThan(researchChestnutCroatian);
  });
});
