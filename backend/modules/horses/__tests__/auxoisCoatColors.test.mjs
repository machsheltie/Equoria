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
 * shades, seven Seal Brown shades, Bay Roan, Red Roan (chestnut), Blue Roan (black), Seal Brown Roan (a roan on the seal
 * brown base gets its own name, never counted as Bay Roan) and six Grey names chosen by genotype hash. No Dun (nd only),
 * Cream, Silver, Champagne, pattern or white coat can roll.
 *
 * Shade checks (shade stream, 650,000 rolls of its own): every share below is a hard-coded percent of the whole breed,
 * derived by hand from the Q-DESK-682 B weights (non-grey non-roan 0.70 x 0.95 = 0.6935, roan 0.27 x 0.95 = 0.2565, grey
 * 0.05; shade splits 0.4/0.3/0.3 Bay and Chestnut, 0.5/0.5 Black, 1/7 Seal Brown; the grey split enumerated over the
 * real genotype hash) and never read from the seed. Tolerance per share is 4.2 sampling deviations, capped at 0.15
 * points (family cap 0.3).
 *
 * Roan shades (forced-loci streams, 80,000 rolls each, seeds 20261220 and 20261221): Red Roan (e/e, g/g, Rn/rn) and Blue Roan
 * (E/e, a/a, g/g, Rn/rn) roll a stored shade from the seed's shadeBias on top of the family. Each stream fixes those loci,
 * rolls only the shade and reads the phenotype shade; every share is a hard-coded percent of the family. The engine
 * rounds shade weights to slots (a map of multiples of 0.05 uses 10 slots, each weight rounded half up), so Red Roan
 * (0.25, 0.15, 0.10, 0.20, 0.20, 0.10) rolls 3, 2, 1, 2, 2, 1 of 11 slots (rose 27.2727%, cherry 18.1818%, rust 9.0909%,
 * pinkish 18.1818%, amber 18.1818%, wine 9.0909%) and Blue Roan (0.4, 0.4, 0.2) rolls 4, 4, 2 of 10 (steel 40%, cool grey
 * 40%, charcoal 20%). Tolerance per share is 4.2 sampling deviations of the stream (0.43 to 0.73 points of the family),
 * which is at most 0.05 points of the whole breed (family share 6.4125% and 2.8856%), inside the 0.15-point shade cap.
 * Scratch runs on 6 other seeds (80,000 rolls) and 2 more (120,000 rolls) all passed, worst deviation 0.475 points of the family (2.84 deviations of the sampling error, against the 4.2 limit).
 *
 * Documented cost: the shares stay well short of the recorded tally (about 58% Bay, 30% roan, 6% Chestnut, 0.3% Black);
 * later steps await Stacey, since that tally spans record years and is not a current census.
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream. Tolerance 0.3 points is
 * about 4 standard deviations of the sampling error or more. Expected values are hard-coded.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Auxois.txt');
const rolls = 500000;
const tolerance = 0.003;
const shadeRolls = 650000;
const shadeCap = 0.15;
const roanShadeRolls = 80000;
// Equoria-z57yy: stored shades of the two roans whose family has a shadeBias, percent of the family, hard-coded.
const roanShadeStreams = [
  {
    colorName: 'Red Roan',
    seed: 20261220,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    shades: { rose: 27.2727, cherry: 18.1818, rust: 9.0909, pinkish: 18.1818, amber: 18.1818, wine: 9.0909 },
  },
  {
    colorName: 'Blue Roan',
    seed: 20261221,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Rn_Roan: 'Rn/rn' },
    shades: { steel: 40, 'cool grey': 40, charcoal: 20 },
  },
];
const sigmas = 4.2;
// A shade share tolerance is sigmas sampling deviations of the share, capped at the shade limit (points).
const shareTolerance = (percent, count, cap) => {
  const p = percent / 100;
  return Math.min(cap, Math.ceil(sigmas * Math.sqrt((p * (1 - p)) / count) * 10000) / 100);
};

const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-z57yy: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 15.3791 },
  { names: ['Golden Bay'], percent: 11.5343 },
  { names: ['Mahogany Bay'], percent: 11.5343 },
  { names: ['Red Chestnut'], percent: 6.935 },
  { names: ['Light Chestnut'], percent: 5.2013 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.2013 },
  { names: ['Nonfading Black'], percent: 3.9009 },
  { names: ['Fading Black'], percent: 3.9009 },
  ...sealNames.map(name => ({ names: [name], percent: 0.8233 })),
  { names: ['Bay Roan'], percent: 14.2204 },
  { names: ['Red Roan'], percent: 6.4125 },
  { names: ['Blue Roan'], percent: 2.8856 },
  { names: ['Seal Brown Roan'], percent: 2.1315 },
  { names: ['Dapple Grey'], percent: 0.8727 },
  { names: ['Steel Grey'], percent: 0.6449 },
  { names: ['Rose Grey'], percent: 1.3641 },
  { names: ['White Grey'], percent: 1.2029 },
  { names: ['Fleabitten Grey'], percent: 0.4521 },
  { names: ['Light Dapple Grey'], percent: 0.4633 },
];
const familyShareTargets = [
  { label: 'Bay (plain, no roan)', names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay'], percent: 38.4476 },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 5.7633 },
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
  const roanShadeCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Auxois.txt'));
    const rng = seededRng(20261218);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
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
    }
    const shadeRng = seededRng(20261219);
    for (let i = 0; i < shadeRolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(profile, shadeRng), profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
    }
    for (const { colorName, seed, loci } of roanShadeStreams) {
      const forcedRng = seededRng(seed);
      const counts = { colorNames: new Map(), shades: new Map() };
      for (let i = 0; i < roanShadeRolls; i++) {
        const phenotype = calculateBreedPhenotype(
          { ...generateGenotype(profile, forcedRng), ...loci },
          profile,
          forcedRng,
        );
        counts.colorNames.set(phenotype.colorName, (counts.colorNames.get(phenotype.colorName) ?? 0) + 1);
        counts.shades.set(phenotype.shade, (counts.shades.get(phenotype.shade) ?? 0) + 1);
      }
      roanShadeCounts.set(colorName, counts);
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Auxois, and only listed genotypes roll', () => {
    expect(breedName).toBe('Auxois');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step in each weight map the audit names', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.25, 'E/e': 0.48, 'E/E': 0.27 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.15,
      'A/a': 0.384,
      'A/A': 0.2368,
      'A/At': 0.1184,
      'At/At': 0.0148,
      'At/a': 0.096,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.045, 'G/G': 0.005 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.73, 'Rn/rn': 0.27 });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 539, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('rolls Chestnut about 25% (was 30%), Black about 11.25% (was 14%) and the Bay family about 63.75%', () => {
    expect(Math.abs(chestnut / rolls - 0.25)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.1125)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / rolls - 0.6375)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 5% (was 10%) and Roan carriers about 27% (was 22%)', () => {
    expect(Math.abs(grey / rolls - 0.05)).toBeLessThan(tolerance);
    expect(Math.abs(roan / rolls - 0.27)).toBeLessThan(tolerance);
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

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Bay, Seal Brown, Grey, Roan)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each stored shade of Red Roan and Blue Roan within its tolerance of the hard-coded share of the family', () => {
    for (const { colorName, shades } of roanShadeStreams) {
      const { colorNames, shades: counts } = roanShadeCounts.get(colorName);
      expect([colorName, [...colorNames.keys()]]).toEqual([colorName, [colorName]]);
      expect([colorName, Object.keys(shades).sort()]).toEqual([colorName, [...counts.keys()].sort()]);
      for (const [shade, percent] of Object.entries(shades)) {
        const share = ((counts.get(shade) ?? 0) / roanShadeRolls) * 100;
        const limit = shareTolerance(percent, roanShadeRolls, shadeCap * 100);
        expect([colorName, shade, Math.abs(share - percent) < limit]).toEqual([colorName, shade, true]);
      }
    }
  });

  it('names a roan on the seal brown base Seal Brown Roan, apart from Bay Roan (Equoria-z57yy)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(shadeCounts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Roan')).toBeGreaterThan(shadeCounts.get('Seal Brown Roan'));
    near(['Seal Brown Roan'], 2.1315, shadeCap);
    near(['Bay Roan'], 14.2204, shadeCap);
    // The Roan family is the four named roans; none of them is counted twice or under another name.
    expect(shareOf(['Bay Roan', 'Red Roan', 'Blue Roan', 'Seal Brown Roan']) * 100).toBeCloseTo(25.65, 0);
  });

  it('never rolls a seal brown modifier the breed has no gene for (Dun, Cream)', () => {
    for (const name of ['Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin', 'Seal Perlino']) {
      expect([name, shadeCounts.has(name)]).toEqual([name, false]);
    }
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.26, strip: 0.16, blaze: 0.12, snip: 0.11 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.4);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0.12, pangare: 0.15, rabicano: 0.08 });
  });
});
