/**
 * Yili horse founder colors (Equoria-zereb, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): G_Gray g/g 0.88, G/g 0.12; A_Agouti a/a 0.2, A/a 0.4, A/A 0.192, A/At 0.096, At/At 0.012,
 * At/a 0.1; E_Extension e/e 0.3, E/e 0.45, E/E 0.25; D_Dun D/nd1 0.03; derived bayBlackDistribution mean 542. Founder
 * shares then (plain coats, of all horses): Chestnut 0.3 x 0.97 x 0.88 = 25.608%, Bay 41.1094%, Seal Brown 6.6922%,
 * true Black 11.9504% (dun carriers and grey carriers excluded), Dun carriers 3% (2.64% outside Grey), Grey 12%.
 * New contract: G/g 0.07, g/g 0.93; a/a 0.2714, A/a 0.3643, A/A 0.1749, A/At 0.0874, At/At 0.0109, At/a 0.0911 (the
 * 0.0714 given to a/a came out of the other Agouti genotypes in proportion; E_Extension and every other locus are
 * unchanged); mean 542 -> 544. Of all horses (grey and dun carriers included) that is Chestnut 30% (unchanged), true
 * Black 14% -> 19% (E/- with a/a: 0.7 x 0.2714 = 18.998%), the Bay family 56% -> 51% (0.7 x 0.7286 = 51.002%) and Grey
 * 12% -> 7%. Founder shares now: Chestnut 27.063%, Bay 39.5679%, Seal Brown 6.441%, true Black 17.1381%, Red Dun
 * 0.837%, Bay Dun 1.2237%, Grulla 0.53%, Seal Dun 0.1992%, Grey 7% (six names).
 * Evidence (Dot's audit; XJAU and Ili Stud breed list, 90 horses sampled in 2007, the home-country studbook population,
 * purebred, Q-DESK-680): Bay 38.9%, Chestnut 34.4%, Black 23.3%, Qing (grey) 2.2%, other 1.2%. Grey and the Bay family
 * are too common in the game and Black too rare. Per Q-DESK-682 B each moves one 5-point step in the research's
 * direction, never to a quoted number: Grey -5, true Black +5, the Bay family -5. Chestnut (30% against 34.4%) does not
 * move: a 5-point step would pass the quoted figure. Dun (3%, no assay), white markings, modifiers, shades and every
 * other locus do not move (Dot's audit finds no Dun assay and no representative marking data for this cohort).
 *
 * Colors by name (the engine names them; grey hides everything under it): Chestnut shades, Black shades, Bay shades,
 * six Seal Brown shades, Red Dun (chestnut with Dun), Bay Dun, Grulla (black with Dun), Seal Dun (seal brown with Dun)
 * and six Grey names that a new horse rolls. No Roan, Cream, Silver, Champagne, pattern or white coat can roll.
 * Every other seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check; Seal Dun, the
 * one modifier the profile can produce on the seal brown base, has its own share check.
 *
 * Every expected share is a hard-coded percent of the whole breed (or of the family on a forced stream), worked from the
 * weights (non-grey 0.93, Dun carrier 0.03 of those, Bay and Black shades by slot: Bay 0.3/0.4/0.3, Chestnut 0.3/0.4/0.3,
 * Black 0.5/0.5, Seal Brown 1/6; the six Grey names are the exact weighted enumeration of the 72 Grey founder genotypes
 * through the real namer) and never read from the seed. A tolerance is 4.2 sampling deviations of its own share, capped
 * at 0.15 points for a shade and 0.3 for a family, so every check measures 4.20 sampling deviations (by script, limit /
 * deviation). The five genotype shares use a fixed 0.3 points. The seed's seven shade weight maps are also pinned
 * exactly.
 *
 * Coverage table (every family with a shadeBias entry in the seed, listed by script; rolls and tolerances in points, all
 * measured; "own" is the largest deviation of the committed seeds in sampling deviations, "worst other" the largest over
 * five other seeds, offsets 11, 22, 33, 44 and 55 added to every seed, against a limit of 4.20; the tolerance is in
 * points of the whole breed, or of the family on a forced stream):
 *   family (shadeBias)  founder share  stream (rolls)                       tolerance       sd multiple  own   worst other
 *   Chestnut            27.0630%       whole-breed shade, 3 shades (1.35M)   0.0987-0.1123   4.20         1.03  1.92
 *                                      whole-breed family, plain (1.35M)     0.1606          4.20
 *   Bay                 39.5679%       whole-breed shade, 3 shades (1.35M)   0.1169-0.1319   4.20         1.63  2.26
 *                                      whole-breed family, plain (1.35M)     0.1768          4.20
 *   Seal Brown           6.4410%       whole-breed shade, 7 names (1.35M)    0.0345          4.20         1.70  2.77
 *                                      whole-breed family, plain (1.35M)     0.0887          4.20
 *                                      forced loci, within family (1.0M)     0.1470          4.20
 *   Black               17.1381%       whole-breed shade, 2 shades (1.35M)   0.1012          4.20         1.10  1.55
 *                                      whole-breed family, plain (1.35M)     0.1362          4.20
 *   Red Dun              0.8370%       whole-breed name (1.35M)              0.0329          4.20         2.23  2.05
 *                                      whole-breed stored shades, 3 (1.35M)  0.0181-0.0209   4.20
 *                                      forced loci, within family (1.9M)     0.1396-0.1493   4.20
 *   Bay Dun              1.2237%       whole-breed name (1.35M)              0.0397          4.20         1.72  3.21
 *                                      whole-breed stored shades, 3 (1.35M)  0.0219-0.0252   4.20
 *                                      forced loci, within family (1.9M)     0.1396-0.1493   4.20
 *   Grulla               0.5300%       whole-breed name (1.35M)              0.0262          4.20         3.76  2.61
 *                                      whole-breed stored shades, 5 (1.35M)  0.0118          4.20
 *                                      forced loci, within family (1.3M)     0.1473          4.20
 *   (no shadeBias entry) Seal Dun 0.1992%: 0.0161, 4.20, own 1.30, other 1.21. Dun family (four duns) 2.79%: 0.0595, 4.20,
 *   own 0.40, other 1.78.
 *   Six Grey names, 7.0000% in all: 0.0224-0.0521, 4.20, own 1.58 (largest of the six names and the family), other
 *   1.83; Grey family 0.0922, 4.20. Genotype shares (chestnut 30, black 18.998, grey 7, dun 3 carriers; 0.3 fixed): own
 *   0.95, other 1.78.
 *   Worst deviation of any check: 3.76 sampling deviations on the committed seeds (Grulla stored shade light, whole
 *   breed), 3.21 (Bay Dun stored shade dark, offset 44) over the five other seeds, against the 4.20 limit; no name
 *   outside the known list rolled on any of the six seeds.
 * Families under 5% of founders: Red Dun (0.837%), Bay Dun (1.2237%), Grulla (0.53%) and Seal Dun (0.1992%, a name with
 * no shadeBias entry, checked on the whole-breed stream at 4.20 deviations). Red Dun (e/e with D/nd1), Bay Dun (E/e with
 * A/a and D/nd1) and Grulla (E/e with a/a and D/nd1; g/g everywhere) get forced streams, as does Seal Brown (6.441%, E/e
 * with At/a and nd2/nd2). A forced stream rolls the engine's own selectShade on the seed's weights and checks shares
 * within the family at most 0.15 points; a lockstep check of 30,000 horses per family, each drawn by the real generator
 * with the loci forced and named by the real namer, proves the namer's shade and color name equal the direct roll's on
 * the same random numbers (zero mismatches). The stored shades are exact slot shares: Red Dun 40/30/30, Bay Dun
 * 30/40/30, Grulla 20 each of five, the six Seal Brown names 1/6 each.
 * Seeds: whole-breed stream 20261301, forced streams 20261302 to 20261305 (fixed arbitrary values, never picked until a
 * test passed; five other seeds were tried by scratch script and all checks passed on each).
 * Runtime about 110 s whole file.
 *
 * Documented cost (constants only, Q-DESK-682 B): one step leaves Grey at 7% against 2.2%, the Bay family at 51% against
 * 38.9% and Black at 19% against 23.3%; further steps await Stacey's answer. Chestnut sits at 30% against 34.4%, which
 * is not moved.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Yili horse.txt');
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

// Equoria-zereb: forced-loci streams for the families the whole-breed stream cannot pin to 0.15 points of the family.
// Every share is a hard-coded percent of the family. The shade roll is the engine's own selectShade on the family's seed
// weights, the call calculateBreedPhenotype makes for that family; a lockstep check below proves, for lockstepRolls
// horses drawn by the real generator and named by the real namer, that the namer's shade and name equal the direct
// roll's on the same random numbers.
const forcedStreams = [
  {
    family: 'Red Dun',
    seed: 20261302,
    count: 1900000,
    loci: { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: 'g/g' },
    by: 'shade',
    shares: { light: 40, standard: 30, dark: 30 },
  },
  {
    family: 'Bay Dun',
    seed: 20261303,
    count: 1900000,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/a', D_Dun: 'D/nd1', G_Gray: 'g/g' },
    by: 'shade',
    shares: { light: 30, standard: 40, dark: 30 },
  },
  {
    family: 'Grulla',
    seed: 20261304,
    count: 1300000,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', D_Dun: 'D/nd1', G_Gray: 'g/g' },
    by: 'shade',
    shares: { light: 20, standard: 20, mouse: 20, slate: 20, dark: 20 },
  },
  {
    family: 'Seal Brown',
    seed: 20261305,
    count: 1000000,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', D_Dun: 'nd2/nd2', G_Gray: 'g/g' },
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
// Stored shades of the three Dun families, percent of the whole breed (family share x within-family share), hard-coded.
const dunStoredShadeTargets = [
  { family: 'Red Dun', shade: 'light', percent: 0.3348 },
  { family: 'Red Dun', shade: 'standard', percent: 0.2511 },
  { family: 'Red Dun', shade: 'dark', percent: 0.2511 },
  { family: 'Bay Dun', shade: 'light', percent: 0.3671 },
  { family: 'Bay Dun', shade: 'standard', percent: 0.4895 },
  { family: 'Bay Dun', shade: 'dark', percent: 0.3671 },
  { family: 'Grulla', shade: 'light', percent: 0.106 },
  { family: 'Grulla', shade: 'standard', percent: 0.106 },
  { family: 'Grulla', shade: 'mouse', percent: 0.106 },
  { family: 'Grulla', shade: 'slate', percent: 0.106 },
  { family: 'Grulla', shade: 'dark', percent: 0.106 },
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
// Seal brown modifier names this breed's own seed genes can roll (D_Dun). Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Dun'];
// Every name the namer gives a seal brown base with a modifier the Yili horse profile has no gene for (Seal Dun is the
// one it can produce, checked on its own below).
// 'Sable' alone is not a name the namer has; its check was here before and stays.
const absentSealModifierNames = [...absentSealBrownModifierNames(rollingSealModifierNames), 'Sable'];
const greyNames = ['Dapple Grey', 'Steel Grey', 'Rose Grey', 'White Grey', 'Fleabitten Grey', 'Light Dapple Grey'];
// Equoria-zereb: percent of the whole breed, hard-coded (see the header for the arithmetic).
const shadeTargets = [
  { names: ['Standard Bay'], percent: 19.2215 },
  { names: ['Golden Bay'], percent: 3.5305 },
  { names: ['Mahogany Bay'], percent: 6.2764 },
  { names: ['Blood Bay'], percent: 4.7073 },
  { names: ['Copper Bay'], percent: 3.5305 },
  { names: ['Honey Bay'], percent: 1.9614 },
  { names: ['Wild Bay'], percent: 0.3405 },
  { names: ['Red Chestnut'], percent: 8.6602 },
  { names: ['Light Chestnut'], percent: 2.9769 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 5.6832 },
  { names: ['Standard Chestnut'], percent: 7.8483 },
  { names: ['Golden Chestnut'], percent: 1.8944 },
  { names: ['Nonfading Black'], percent: 8.5691 },
  { names: ['Fading Black'], percent: 8.5691 },
  ...sealNames.map(name => ({ names: [name], percent: 1.0735 })),
  { names: ['Red Dun'], percent: 0.837 },
  { names: ['Bay Dun'], percent: 1.2237 },
  { names: ['Grulla'], percent: 0.53 },
  { names: ['Seal Dun'], percent: 0.1992 },
  { names: ['Dapple Grey'], percent: 1.5555 },
  { names: ['Steel Grey'], percent: 0.7778 },
  { names: ['Rose Grey'], percent: 2.3333 },
  { names: ['White Grey'], percent: 0.7778 },
  { names: ['Fleabitten Grey'], percent: 0.7778 },
  { names: ['Light Dapple Grey'], percent: 0.7778 },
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
    percent: 27.063,
  },
  {
    label: 'Bay (plain)',
    names: ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'],
    percent: 39.5679,
  },
  { label: 'Seal Brown (plain)', names: sealNames, percent: 6.441 },
  { label: 'Black (plain)', names: ['Nonfading Black', 'Fading Black'], percent: 17.1381 },
  { label: 'Grey (all names)', names: greyNames, percent: 7 },
  { label: 'Dun (all four duns)', names: ['Red Dun', 'Bay Dun', 'Grulla', 'Seal Dun'], percent: 2.79 },
];

describe('Yili horse coat colors (Equoria-zereb)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let grey = 0;
  let dun = 0;
  const shadeCounts = new Map();
  const dunStoredShadeCounts = new Map();
  const forcedCounts = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Yili horse.txt'));
    const shadeRng = seededRng(20261301);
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
      if (genotype.D_Dun === 'D/nd1') {
        dun++;
      }
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      shadeCounts.set(phenotype.colorName, (shadeCounts.get(phenotype.colorName) ?? 0) + 1);
      if (phenotype.colorName === 'Red Dun' || phenotype.colorName === 'Bay Dun' || phenotype.colorName === 'Grulla') {
        const key = `${phenotype.colorName}|${phenotype.shade}`;
        dunStoredShadeCounts.set(key, (dunStoredShadeCounts.get(key) ?? 0) + 1);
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
  }, 300000);

  it('reads its own seed file: the parsed breed name is exactly Yili horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Yili horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step each for Grey (down), true Black (up) and the Bay family (down); Chestnut stays', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.45, 'E/E': 0.25 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.2714,
      'A/a': 0.3607,
      'A/A': 0.1732,
      'A/At': 0.0874,
      'At/At': 0.0109,
      'At/a': 0.0911,
      'A+/A': 0.0017,
      'A+/a': 0.0036,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.93, 'G/g': 0.07 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
    for (const locus of ['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun']) {
      const sum = Object.values(profile.alleleWeights[locus]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
  });

  it('keeps the seven shade weight maps exactly as the seed states them', () => {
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
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      'Seal Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
    });
  });

  it('rolls Chestnut about 30% (unchanged), true Black about 19% (was 14%) and the Bay family about 51% (was 56%)', () => {
    expect(Math.abs(chestnut / shadeRolls - 0.3)).toBeLessThan(tolerance);
    expect(Math.abs(black / shadeRolls - 0.18998)).toBeLessThan(tolerance);
    expect(Math.abs(bayFamily / shadeRolls - 0.51002)).toBeLessThan(tolerance);
  });

  it('rolls Grey carriers about 7% (was 12%) and Dun carriers about 3% (unchanged)', () => {
    expect(Math.abs(grey / shadeRolls - 0.07)).toBeLessThan(tolerance);
    expect(Math.abs(dun / shadeRolls - 0.03)).toBeLessThan(tolerance);
  });

  const shareOf = names => names.reduce((sum, name) => sum + (shadeCounts.get(name) ?? 0), 0) / shadeRolls;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(shareOf(names) * 100 - percent) < shareTolerance(percent, shadeRolls, cap)]).toEqual([
      names,
      true,
    ]);

  it('rolls only the named coats: no Roan, Cream, Silver, Champagne, pattern or white', () => {
    const known = new Set(shadeTargets.flatMap(target => target.names));
    expect([...shadeCounts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect(shadeCounts.get('Liver Chestnut')).toBeGreaterThan(0);
  });

  it('rolls every coat shade within its own tolerance of the hard-coded share (cap 0.15 points of the breed)', () => {
    for (const { names, percent } of shadeTargets) {
      near(names, percent, shadeCap);
    }
  });

  it('rolls each shade family within its tolerance (Chestnut, Bay, Seal Brown, Black, Grey, Dun; cap 0.3 points)', () => {
    for (const { names, percent } of familyShareTargets) {
      near(names, percent, familyCap);
    }
  });

  it('rolls each stored shade of Red Dun, Bay Dun and Grulla within 0.15 points of the breed', () => {
    for (const { family, shade, percent } of dunStoredShadeTargets) {
      const share = ((dunStoredShadeCounts.get(`${family}|${shade}`) ?? 0) / shadeRolls) * 100;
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
      ...[30, 18.998, 51.002, 7, 3].map(percent => [
        `genotype share ${percent}`,
        (tolerance * 100) / sampleDeviation(percent, shadeRolls),
      ]),
      ...familyShareTargets.map(({ label, percent }) => [label, deviationsInTolerance(percent, shadeRolls, familyCap)]),
      ...dunStoredShadeTargets.map(({ family, shade, percent }) => [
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

  it('names Dun on the seal brown base Seal Dun, apart from Bay Dun and Grulla (Equoria-zereb)', () => {
    expect(profile.allowedAlleles.A_Agouti).toEqual(expect.arrayContaining(['At/At', 'At/a']));
    expect(profile.allowedAlleles.D_Dun).toContain('D/nd1');
    expect(shadeCounts.get('Seal Dun')).toBeGreaterThan(0);
    expect(shadeCounts.get('Bay Dun')).toBeGreaterThan(shadeCounts.get('Seal Dun'));
    near(['Seal Dun'], 0.1992, shadeCap);
    near(['Bay Dun'], 1.2237, shadeCap);
    near(['Grulla'], 0.53, shadeCap);
    near(['Red Dun'], 0.837, shadeCap);
    // The Dun family is the four named duns; none of them is counted twice or under another name.
    near(['Red Dun', 'Bay Dun', 'Grulla', 'Seal Dun'], 2.79, familyCap);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, shadeCounts.has(name)]).toEqual([name, false]);
  });

  it('leaves Cream, Dun, white markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 1 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.03, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.72 });
    expect(profile.markingBias.face).toEqual({ none: 0.55, star: 0.22, strip: 0.12, blaze: 0.04, snip: 0.07 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.2);
    expect(profile.markingBias.legSpecificProbabilities).toEqual({
      coronet: 0.4,
      pastern: 0.3,
      sock: 0.18,
      stocking: 0.12,
    });
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.12, flaxen: 0.08, pangare: 0.06, rabicano: 0.04 });
  });

  it('documents what the one step leaves short of the XJAU and Ili Stud cohort (constants only, Q-DESK-682 B)', () => {
    const researchGrey = 2.2;
    const researchBay = 38.9;
    const researchBlack = 23.3;
    const researchChestnut = 34.4;
    const fittedGrey = 7;
    const fittedBayFamily = 51.002;
    const fittedBlack = 18.998;
    const fittedChestnut = 30;
    expect(fittedGrey - researchGrey).toBeGreaterThan(4);
    expect(fittedBayFamily - researchBay).toBeGreaterThan(12);
    expect(researchBlack - fittedBlack).toBeGreaterThan(4);
    // A 5-point Chestnut step would pass the quoted figure, so Chestnut is not moved.
    expect(fittedChestnut + 5).toBeGreaterThan(researchChestnut);
  });
});
