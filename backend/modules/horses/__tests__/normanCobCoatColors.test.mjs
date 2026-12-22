/**
 * Norman Cob founder colors (Equoria-cfm2s, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): Grey carriers 7% (g/g 0.93, G/g 0.07), classic Roan carriers 3% (rn/rn 0.97, Rn/rn 0.03),
 * E_Extension e/e 0.30, E/e 0.45, E/E 0.25, A_Agouti a/a 0.20 (30% Chestnut, 56% Bay family, 14% Black before overlays).
 * New ruling (Q-DESK-682 B): the IFCE Cob Normand breeding program (section 4) and ancestry registration (Art. 4) admit
 * Bay and Chestnut shades and the noir pangare coat, with head and leg white, and no Grey or Roan (Dot's audit; the
 * IFCE PDF itself could not be fetched here, a secondary read of the standard agrees). Move only in that direction, never
 * to a quoted number, within the 5-point cap: Grey 7% -> 2% (G/g 0.07 -> 0.02, g/g 0.93 -> 0.98, one 5-point step) and
 * Roan 3% -> 0% (Rn/rn 0.03 -> 0, rn/rn 0.97 -> 1; only 3 points exist). Both genotypes stay in allowedAlleles so a
 * carrier already in the game can still pass the gene on. Black, the generic pangare modifier (8%), Bay and Chestnut
 * shares, markings, modifiers and every shade map do not move. Whether a near-Black coat should be the dark warm-mealy
 * noir pangare (Q-DESK-684, look-alike pattern, gene unknown) is left to Dot's research; shade sets stay for the
 * separate all-shades bead (Equoria-j6cg4).
 *
 * The parser maps the seed's roan shade words (rose, cherry, ...; steel, cool grey, charcoal) onto light, standard and dark
 * (Equoria-rm07z), so the pinned maps below are the parsed ones; neither roan can roll here anyway.
 *
 * Colors by name (the engine names them; grey hides everything under it): Chestnut shades, Black shades, Bay shades,
 * six Seal Brown shades and six Grey names that a new horse rolls. No Roan (Bay Roan, Red Roan, Blue Roan, Seal Brown
 * Roan never roll; each has its own never-rolls check), no Dun (nd only), Cream, Silver, Champagne, pattern or white
 * coat can roll. Every seal brown modifier name the namer has (Seal Dun, Seal Buckskin, Seal Brown Dunskin, Seal
 * Perlino, Seal Pearl, Mushroom Seal Brown, Sable, Seal Brown Pearl Cream, Silver Seal, Silver Seal Brown Dun) has its
 * own never-rolls check as well.
 *
 * Shade families (every family with a shadeBias entry in the seed, listed by script: Chestnut, Bay, Seal Brown, Black,
 * Red Roan, Blue Roan). Every expected share is a hard-coded percent of the whole breed (or of the family on the forced
 * stream), enumerated by script over every genotype combination of the real generator and namer (shade by slot, Grey
 * names by the real genotype hash), never read from the seed. Shade splits are 0.3/0.4/0.3 Bay and Chestnut, 0.5/0.5
 * Black and 1/6 Seal Brown. Every tolerance is 4.2 sampling deviations of its own share, capped at 0.15 points for a
 * shade and 0.3 for a family; the genotype shares use a fixed 0.3 points. The six shade weight maps are also pinned
 * exactly, so any weight moved by 0.05 fails even where the engine's slot rounding would roll the same shades.
 *
 * Coverage table (rolls and tolerances in points; "worst" is the largest deviation in sampling deviations over the
 * committed seeds and six more, offsets 11, 22, 33, 44, 55 and 66 added to every seed, against a limit of 4.2):
 *   family (shadeBias)  founder share  stream (rolls)                      tolerance       sd multiple  worst
 *   Chestnut            29.4000%       whole-breed shade, 3 shades (1.2M)   0.1087-0.1235   4.20         1.70
 *                                      whole-breed family, plain (1.2M)     0.1747          4.20         1.51
 *   Bay                 47.7456%       whole-breed shade, 3 shades (1.2M)   0.1343-0.1500   4.18-4.20    1.80
 *                                      whole-breed family, plain (1.2M)     0.1915          4.20         1.37
 *   Seal Brown           7.1344%       whole-breed shade, 7 names (1.2M)    0.0385          4.20         2.35
 *                                      whole-breed family, plain (1.2M)     0.0987          4.20         1.31
 *                                      forced loci, within family (1.0M)    0.1470          4.20         2.30
 *   Black               13.7200%       whole-breed shade, 2 shades (1.2M)   0.0969          4.20         1.88
 *                                      whole-breed family, plain (1.2M)     0.1319          4.20         1.20
 *   Red Roan             0.0000%       never rolls (Rn/rn weight 0)         exactly 0       -            0
 *   Blue Roan            0.0000%       never rolls (Rn/rn weight 0)         exactly 0       -            0
 *   Six Grey names, 2.0000% in all: 0.0136-0.0299, 4.20, worst 2.38; Grey family 2%: 0.0537, 4.20, 0.89.
 *   Genotype shares on the same 1.2M stream, fixed 0.3 points: Chestnut carriers (e/e) 30%, Black 14%, Bay family 56%,
 *   Grey carriers 2% (worst 1.58 over all); Roan carriers exactly 0.
 * Families under 5% of founders: none that rolls (Red Roan and Blue Roan are 0%). Seal Brown (7.13%) sits just above and
 * still gets a forced stream: E/e with At/a, g/g, rn/rn, within-family shares at most 0.15 points. Its shades come from
 * the engine's own selectShade on the seed's weights (the call the namer makes for that family); a lockstep check of
 * 30,000 horses, each drawn by the real generator with the loci forced and named by the real namer, proves the namer's
 * shade and color name equal the direct roll's on the same random numbers (zero mismatches). The six seal brown names
 * roll 1/6 each (16.6667%) on that stream. Standard Bay (19.10%) is capped by the 0.15 point limit at 4.18 deviations.
 * Seeds: whole-breed stream 20261240 and forced stream 20261241, fixed before any run and not chosen to pass. Every
 * check passed on all seven seeds; the worst deviation anywhere was 2.38 sampling deviations (Fleabitten Grey).
 *
 * Documented cost: Grey stays at 2% and the generic pangare modifier is not the dark noir pangare phenotype; both await
 * Dot's research and Stacey (Q-DESK-684), since no published figure sets a share.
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

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Norman Cob.txt');
const tolerance = 0.003;
const shadeRolls = 1299000;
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
// Equoria-cfm2s: the one forced-loci stream (Seal Brown, a family over the 5% line but whose six shades at 1.19% of the
// breed cannot be pinned to 0.15 points of the family on the whole-breed stream). Every share is a hard-coded percent of
// the family. The shade roll is the engine's own selectShade on the seed weights, the call calculateBreedPhenotype makes;
// the lockstep check proves the namer's shade and name equal the direct roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Seal Brown',
    seed: 20261241,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Rn_Roan: 'rn/rn' },
    by: 'name',
    shares: Object.fromEntries(sealNames.map(name => [name, 16.6667])),
  },
];
// Every name the namer gives a seal brown base with a modifier or roan the Norman Cob profile has no weight for.
const neverRollNames = [
  'Seal Brown Roan',
  'Bay Roan',
  'Red Roan',
  'Blue Roan',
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
// Equoria-cfm2s: percent of the whole breed, hard-coded (enumerated by script, see the header).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 23.199 },
  { names: ['Golden Bay'], percent: 4.261 },
  { names: ['Mahogany Bay'], percent: 7.5752 },
  { names: ['Blood Bay'], percent: 5.6814 },
  { names: ['Copper Bay'], percent: 4.261 },
  { names: ['Honey Bay'], percent: 2.3672 },
  { names: ['Wild Bay'], percent: 0.4006 },
  { names: ['Red Chestnut'], percent: 9.408 },
  { names: ['Light Chestnut'], percent: 3.234 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.174 },
  { names: ['Standard Chestnut'], percent: 8.526 },
  { names: ['Golden Chestnut'], percent: 2.058 },
  { names: ['Nonfading Black'], percent: 6.86 },
  { names: ['Fading Black'], percent: 6.86 },
  ...sealNames.map(name => ({ names: [name], percent: 1.1891 })),
  { names: ['White Grey'], percent: 0.2222 },
  { names: ['Rose Grey'], percent: 0.6667 },
  { names: ['Dapple Grey'], percent: 0.4444 },
  { names: ['Steel Grey'], percent: 0.2222 },
  { names: ['Light Dapple Grey'], percent: 0.2222 },
  { names: ['Fleabitten Grey'], percent: 0.2222 },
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
    percent: 29.4,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 47.7456,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 7.1344 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 13.72 },
  { label: 'Grey (all names)', names: greyNames, percent: 2 },
];

describe('Norman Cob coat colors (Equoria-cfm2s)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;
  let roan = 0;
  const shadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Norman Cob.txt'));
    const shadeRng = seededRng(20261240);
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

  it('reads its own seed file: the parsed breed name is exactly Norman Cob, and only listed genotypes roll', () => {
    expect(breedName).toBe('Norman Cob');
    expect(offList).toBe(0);
  });

  it('takes Grey 7% -> 2% and Roan 3% -> 0% and leaves every other weight map as it was', () => {
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.98, 'G/g': 0.02 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 1, 'Rn/rn': 0 });
    // Both genotypes stay allowed, so a carrier already in the game can still pass the gene on.
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2,
      'A/a': 0.3564,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.09,
      'A+/A': 0.0022,
      'A+/a': 0.0036,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 539, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'Rn_Roan']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((x, y) => x + y, 0);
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

  it('rolls Chestnut about 30%, Black about 14% and the Bay family about 56% (all unchanged)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.3)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.14)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.56)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 2% (was 7%) and no Roan carrier at all (was 3%)', () => {
    expect(Math.abs(grey / shadeRolls - 0.02)).toBeLessThan(tolerance);
    expect(roan).toBe(0);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Roan, Dun, Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  for (const { family, by, shares, count } of forcedStreams) {
    it(`names every ${family} horse of the real generator and namer as the direct shade roll does (${lockstepRolls} rolls)`, () => {
      const { colorNames, mismatches } = forcedCounts.get(family);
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
      ...[30, 14, 56, 2].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...forcedStreams.flatMap(({ family, shares, count }) =>
        Object.entries(shares).map(([key, percent]) => [
          `${family} ${key}`,
          deviationsInTolerance(percent, count, shadeCap),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it.each(neverRollNames)('never rolls %s (no Roan weight, no gene for the modifier)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.15, flaxen: 0.12, pangare: 0.08, rabicano: 0.04 });
  });
});
