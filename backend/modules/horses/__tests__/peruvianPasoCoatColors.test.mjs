/**
 * Peruvian Paso founder colors (Equoria-ybnd1, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.30, E/e 0.42, E/E 0.28, so before Grey, Cream and Dun masking about
 * 30% of starters were Chestnut, 52.5% Bay family and 17.5% Black.
 * New ruling (Q-DESK-682 B): the home studbook (ANCPCPP, 39,354 coat-recorded entries, MDPI Animals 2025, Fig. 2B)
 * shows visible Chestnut rising from about 25-30% of 1970s registrations to nearly 75% by 2020. The research shows
 * Chestnut too rare, so it takes one 5-point step, never the quoted 75%: e/e 0.30 -> 0.35. The 0.05 comes from the
 * Bay and Black families in proportion (E/e 0.42 -> 0.39, E/E 0.28 -> 0.26): about 35% Chestnut, 48.75% Bay family,
 * 16.25% Black. Agouti (so the derived mean 543), Cream, Dun, Grey, Roan, markings and modifiers do not move.
 * Documented cost: the shares stay well short of the recent recorded Chestnut majority; later steps await Stacey
 * (the 75% figure is one country and era, so no universal number is set).
 *
 * Drives the real generator with the real seed profile and fixed seeds, 500,000 rolls per stream. Tolerance 0.3
 * points is about 4.4 standard deviations of the sampling error; the same checks passed on 6 different seeds, worst
 * deviation 0.07 points. Expected values are hard-coded.
 *
 * Coverage table (fix round, Codex round-1214d). Every family with a shadeBias entry in the seed, with its founder share
 * (per cent of all starters, all coats of that family before masking, measured on an 850,000-roll whole-breed stream of
 * the real generator and namer; the plain coats are non-Grey, non-Cream, non-Roan, non-Dun). Percentages. "sd x" is the
 * tolerance divided by the sampling sd of the check, the smallest in the group. "Worst" is the largest deviation as a
 * fraction of the tolerance across this file's seeds and five other seed sets (six runs of the final streams, none failed): 0.692 on
 * this file's seeds (Standard Bay plain, 0.1038 of 0.15), 0.778 at worst on another set. The Chestnut, Bay, Black and Seal Brown
 * shades are over 5 per cent of founders, so they sit on the whole-breed stream only.
 *
 *   family (stream)                         founder share   stored shades checked                      rolls  tol   sd x
 *   Chestnut plain 26.968                   whole breed    Light 8.10, Red 10.80, Dark+Liver 8.10       850k   0.15  4.46
 *   Bay plain 32.411                        whole breed    Golden 9.75, Standard 13.00, Mahogany 9.75   850k   0.15  4.11
 *   Black plain 12.585                      whole breed    Fading 6.27, Nonfading 6.27                  850k   0.15  5.70
 *   Seal Brown plain 5.146 (family 6.63)    whole breed    each of 7 shades 0.7309 (14.2857 in family)  850k   0.15  16.2
 *   Palomino 2.700   (under 5 per cent)     selectShade     Light 30, Golden 40, Dark 30                 1.8M   0.15  4.11
 *   Buckskin 3.223   (under 5 per cent)     selectShade     Buttermilk 30, Golden 40, Classic 30         1.8M   0.15  4.11
 *   Smoky Black 1.251 (under 5 per cent)    selectShade     faded 50, rich chocolate 50                  1.8M   0.15  4.02
 *   Red Dun 1.118    (under 5 per cent)     selectShade     strawberry 40, medium 30, dark red 30        1.8M   0.15  4.11
 *   Bay Dun 1.344    (under 5 per cent)     selectShade     light 30, standard 40, dark 30               1.8M   0.15  4.11
 *   Grulla 0.517     (under 5 per cent)     selectShade     silver grey 30, standard 40, burnished 30    1.8M   0.15  4.11
 *   Red Roan 1.157   (under 5 per cent)     selectShade     27.273 / 18.182 / 9.091 / 18.182 x2 / 9.091  1.8M   0.15  4.52
 *   Blue Roan 0.588  (under 5 per cent)     selectShade     steel 40, cool grey 40, charcoal 20          1.8M   0.15  4.11
 *   Seal Brown modifiers (family stream)    forced Seal Brown base, Grey Cream Dun Roan at own weights, 520k rolls:
 *     Seal Brown Roan 3.68 (tol 0.15, 5.75 sd), Seal Dun 3.2148 (0.15, 6.13), Seal Buckskin 7.6308 (0.15, 4.07), Seal Brown
 *     Dunskin 0.318 (tol 0.05, 6.40), all as per cent of Seal Brown founders; their founder shares measured 0.239, 0.213,
 *     0.514, 0.019. Grey 8, Cream 9, Roan 4, Dun 4 per cent of founders at 0.3 (at least 9.7 sd).
 *
 * Fail-before: the old seed (e/e 0.30, E/e 0.42, E/E 0.28) fails 5 of 19 tests: the 3 old Chestnut-step tests and, in the new
 * block, the base-family share check and the plain Chestnut, Bay and Black shade check. The
 * eight small families roll the engine's own selectShade 1.8M times on their coat name (Palomino and Buckskin on their
 * shade names pale/golden/copper and cream/golden/burnished), and 20,000 real phenotype rolls of the same genotype prove the
 * engine reaches those coats and stores only those shades. Runtime: about 125 s measured in jest on a loaded machine (the
 * lock queue and low free memory); the same work took about 65 s alone. The old 500k stream above is unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Peruvian Paso.txt');
const rolls = 500000;
const tolerance = 0.003;

describe('Peruvian Paso coat colors (Equoria-ybnd1)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peruvian Paso.txt'));
    const rng = seededRng(20261217);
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
    }
  }, 120000);

  it('reads its own seed file: the parsed breed name is exactly Peruvian Paso, and only listed genotypes roll', () => {
    expect(breedName).toBe('Peruvian Paso');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut in the Extension weights', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.35, 'E/e': 0.39, 'E/E': 0.26 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it('rolls Chestnut about 35% of starters (was 30%), never the quoted 75%', () => {
    expect(Math.abs(chestnut / rolls - 0.35)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 48.75% and Black about 16.25%, each one proportional share lower', () => {
    expect(Math.abs(bayFamily / rolls - 0.4875)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.1625)).toBeLessThan(tolerance);
  });

  it('leaves Agouti, the derived mean, Cream, Dun, Grey, Roan and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.25,
      'A/a': 0.36,
      'A/A': 0.192,
      'A/At': 0.096,
      'At/At': 0.012,
      'At/a': 0.09,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 543, status: 'derived' });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.91, 'n/Cr': 0.09 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/nd1': 0.04, 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.71 });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.92, 'G/g': 0.08 });
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.96, 'Rn/rn': 0.04 });
    expect(profile.markingBias.face).toEqual({ none: 0.35, star: 0.24, strip: 0.16, blaze: 0.13, snip: 0.12 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.35);
  });
});

// Stored-shade and masked-coat checks (Equoria-ybnd1, Codex round-1214d). Every expected value below is a hard-coded
// constant worked out from the seed weights by hand, never read from the seed under test. Percentages are per cent.
const wholeRolls = 850000;
const sealNaturalRolls = 520000;
const familyRolls = 1800000;
const linkRolls = 20000;
const nameLoci = ['G_Gray', 'Cr_Cream', 'E_Extension', 'A_Agouti', 'D_Dun', 'Rn_Roan'];
const onlyLoci = (source, loci) => ({
  ...source,
  allowedAlleles: Object.fromEntries(loci.map(locus => [locus, source.allowedAlleles[locus]])),
  alleleWeights: Object.fromEntries(loci.map(locus => [locus, source.alleleWeights[locus]])),
});
const sealShades = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
// A plain coat rolls only on a non-Grey, non-Cream, non-Roan, non-Dun horse: 0.92 x 0.91 x 0.96 x 0.96 = 0.771566 of
// the family. Seal Brown Roan, Seal Dun, Seal Buckskin and Seal Brown Dunskin are the seal-base modifiers.
const baseGenotype = {
  E_Extension: 'E/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  D_Dun: 'nd2/nd2',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
};
// One fixed genotype per shadeBias family. A family named by its shade (Palomino, Buckskin) is rolled through the real
// phenotype engine. A family that stores its shade (Smoky Black, the Duns, Grulla, the Roans) rolls the engine's own
// selectShade on its coat name, 1.8M times, and 20,000 engine rolls of the same genotype prove the engine reaches that
// coat and stores only those shades. The shares are within the family. Red Roan is 3:2:1:2:2:1 of 11 because the engine rounds a map of multiples of 0.05 to
// 10 slots (coatShade.mjs shadeSlots); the seed weights 0.25/0.15/0.10/0.20/0.20/0.10 therefore roll rose 27.273,
// cherry 18.182, rust 9.091, pinkish 18.182, amber 18.182, wine 9.091. Documented cost: not changed here, a four-decimal
// Red Roan weight set would be a data edit for the owner.
const shadeFamilies = [
  {
    key: 'palomino',
    coat: 'Palomino',
    names: ['Light Palomino', 'Golden Palomino', 'Dark Palomino'],
    genotype: { E_Extension: 'e/e', Cr_Cream: 'n/Cr' },
    expected: { pale: 30, golden: 40, copper: 30 },
  },
  {
    key: 'buckskin',
    coat: 'Buckskin',
    names: ['Buttermilk Buckskin', 'Golden Buckskin', 'Classic Buckskin'],
    genotype: { Cr_Cream: 'n/Cr' },
    expected: { cream: 30, golden: 40, burnished: 30 },
  },
  {
    key: 'smokyBlack',
    coat: 'Smoky Black',
    names: ['Smoky Black'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    expected: { faded: 50, 'rich chocolate': 50 },
  },
  {
    key: 'redDun',
    coat: 'Red Dun',
    names: ['Red Dun'],
    storesShade: true,
    genotype: { E_Extension: 'e/e', D_Dun: 'D/nd1' },
    expected: { strawberry: 40, medium: 30, 'dark red': 30 },
  },
  {
    key: 'bayDun',
    coat: 'Bay Dun',
    names: ['Bay Dun'],
    storesShade: true,
    genotype: { D_Dun: 'D/nd1' },
    expected: { light: 30, standard: 40, dark: 30 },
  },
  {
    key: 'grulla',
    coat: 'Grulla',
    names: ['Grulla'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', D_Dun: 'D/nd1' },
    expected: { 'silver grey': 30, standard: 40, burnished: 30 },
  },
  {
    key: 'redRoan',
    coat: 'Red Roan',
    names: ['Red Roan'],
    storesShade: true,
    genotype: { E_Extension: 'e/e', Rn_Roan: 'Rn/rn' },
    expected: { rose: 300 / 11, cherry: 200 / 11, rust: 100 / 11, pinkish: 200 / 11, amber: 200 / 11, wine: 100 / 11 },
  },
  {
    key: 'blueRoan',
    coat: 'Blue Roan',
    names: ['Blue Roan'],
    storesShade: true,
    genotype: { A_Agouti: 'a/a', Rn_Roan: 'Rn/rn' },
    expected: { steel: 40, 'cool grey': 40, charcoal: 20 },
  },
];

describe('Peruvian Paso stored shades and masked coats (Equoria-ybnd1)', () => {
  let profile;
  const whole = { grey: 0, plain: new Map(), genotype: new Map(), unexpected: new Set() };
  const sealNatural = { names: new Map(), grey: 0 };
  const familyShares = new Map();
  const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Peruvian Paso.txt'));
    const plainNames = new Set([
      'Light Chestnut',
      'Red Chestnut',
      'Dark Chestnut',
      'Liver Chestnut',
      'Golden Bay',
      'Standard Bay',
      'Mahogany Bay',
      'Fading Black',
      'Nonfading Black',
      ...sealShades,
    ]);

    // Whole-breed stream: the real generator and namer, Grey, Cream, Roan, Dun, Extension and Agouti together.
    const wholeProfile = onlyLoci(profile, nameLoci);
    let rng = seededRng(20261931);
    for (let i = 0; i < wholeRolls; i++) {
      const genotype = generateGenotype(wholeProfile, rng);
      bump(whole.genotype, `G ${genotype.G_Gray}`);
      bump(whole.genotype, `Cr ${genotype.Cr_Cream}`);
      bump(whole.genotype, `Rn ${genotype.Rn_Roan}`);
      bump(whole.genotype, `D ${genotype.D_Dun}`);
      const agouti = genotype.A_Agouti;
      let family = 'bay';
      if (genotype.E_Extension === 'e/e') {
        family = 'chestnut';
      } else if (agouti === 'a/a') {
        family = 'black';
      } else if (['At/At', 'At/a'].includes(agouti)) {
        family = 'seal';
      }
      bump(whole.genotype, `family ${family}`);
      const phenotype = calculateBreedPhenotype(genotype, wholeProfile, rng);
      if (phenotype.isGrey) {
        whole.grey++;
      } else if (plainNames.has(phenotype.colorName)) {
        bump(whole.plain, phenotype.colorName);
      }
    }

    // Seal Brown is a small family: its modifiers come from a stream whose Extension and Agouti are forced to the
    // Seal Brown base; Grey, Cream, Dun and Roan roll at their own weights.
    const sealProfile = onlyLoci(profile, nameLoci);
    sealProfile.allowedAlleles.E_Extension = ['E/e', 'E/E'];
    sealProfile.alleleWeights.E_Extension = { 'E/e': 0.5, 'E/E': 0.5 };
    sealProfile.allowedAlleles.A_Agouti = ['At/At', 'At/a'];
    sealProfile.alleleWeights.A_Agouti = { 'At/At': 0.5, 'At/a': 0.5 };
    rng = seededRng(20261932);
    for (let i = 0; i < sealNaturalRolls; i++) {
      const phenotype = calculateBreedPhenotype(generateGenotype(sealProfile, rng), sealProfile, rng);
      if (phenotype.isGrey) {
        sealNatural.grey++;
      }
      bump(sealNatural.names, phenotype.colorName);
    }

    // One stream per shadeBias family, each on its own seed.
    shadeFamilies.forEach((family, index) => {
      const genotype = { ...baseGenotype, ...family.genotype };
      const familyRng = seededRng(20261941 + index);
      const rolls = family.rolls ?? familyRolls;
      const counts = new Map();
      const linkedNames = new Map();
      const linkedShades = new Map();
      for (let i = 0; i < rolls; i++) {
        bump(counts, selectShade(family.coat, profile.shadeBias, 0, familyRng));
      }
      for (let i = 0; i < linkRolls; i++) {
        const phenotype = calculateBreedPhenotype(genotype, profile, familyRng);
        bump(linkedNames, phenotype.colorName);
        bump(linkedShades, phenotype.shade);
      }
      familyShares.set(family.key, { counts, rolls, linkedNames, linkedShades });
    });
  }, 150000);

  const pct = (count, total) => (count / total) * 100;
  const within = (actual, expected, tolerance) => expect(Math.abs(actual - expected)).toBeLessThan(tolerance);
  const wholeGenotype = key => pct(whole.genotype.get(key) ?? 0, wholeRolls);
  const wholePlain = names =>
    pct(
      names.reduce((sum, name) => sum + (whole.plain.get(name) ?? 0), 0),
      wholeRolls,
    );

  it('rolls Grey, Cream, Roan and Dun at their own weights: 8, 9, 4 and 4 per cent', () => {
    within(wholeGenotype('G G/g'), 8, 0.3);
    within(pct(whole.grey, wholeRolls), 8, 0.3);
    within(wholeGenotype('Cr n/Cr'), 9, 0.3);
    within(wholeGenotype('Rn Rn/rn'), 4, 0.3);
    within(wholeGenotype('D D/nd1'), 4, 0.3);
    expect(whole.genotype.has('G G/G')).toBe(false);
  });

  it('rolls the base families at 35 Chestnut, 42.12 Bay, 16.25 Black and 6.63 Seal Brown per cent of founders', () => {
    within(wholeGenotype('family chestnut'), 35, 0.3);
    within(wholeGenotype('family bay'), 42.12, 0.3);
    within(wholeGenotype('family black'), 16.25, 0.3);
    within(wholeGenotype('family seal'), 6.63, 0.15);
  });

  it('plain Chestnut, Bay and Black shades of the whole breed at 0.15 points (non-Grey, non-Cream, non-Roan, non-Dun)', () => {
    within(wholePlain(['Light Chestnut']), 8.1016, 0.15);
    within(wholePlain(['Red Chestnut']), 10.802, 0.15);
    within(wholePlain(['Dark Chestnut', 'Liver Chestnut']), 8.1016, 0.15);
    within(wholePlain(['Golden Bay']), 9.7497, 0.15);
    within(wholePlain(['Standard Bay']), 12.9996, 0.15);
    within(wholePlain(['Mahogany Bay']), 9.7497, 0.15);
    within(wholePlain(['Fading Black']), 6.2692, 0.15);
    within(wholePlain(['Nonfading Black']), 6.2692, 0.15);
  });

  it('each of the seven plain Seal Brown shades is one seventh of the plain family, 0.7309 per cent of founders', () => {
    for (const shade of sealShades) {
      expect(whole.plain.has(shade)).toBe(true);
      within(wholePlain([shade]), 0.7309, 0.15);
    }
  });

  it('names each seal-brown modifier: Seal Brown Roan 3.68, Seal Dun 3.2148, Seal Buckskin 7.6308, Dunskin 0.318 of the family', () => {
    const share = name => pct(sealNatural.names.get(name) ?? 0, sealNaturalRolls);
    within(share('Seal Brown Roan'), 3.68, 0.15);
    within(share('Seal Dun'), 3.2148, 0.15);
    within(share('Seal Buckskin'), 7.6308, 0.15);
    within(share('Seal Brown Dunskin'), 0.318, 0.05);
    within(pct(sealNatural.grey, sealNaturalRolls), 8, 0.3);
  });

  for (const family of shadeFamilies) {
    it(`${family.key} stored shades at 0.15 points inside the family: ${Object.keys(family.expected).join(', ')}`, () => {
      const { counts, rolls, linkedNames, linkedShades } = familyShares.get(family.key);
      expect([...linkedNames.keys()].sort()).toEqual([...family.names].sort());
      if (family.storesShade) {
        expect([...linkedShades.keys()].sort()).toEqual(Object.keys(family.expected).sort());
      }
      expect([...counts.keys()].sort()).toEqual(Object.keys(family.expected).sort());
      for (const [name, expected] of Object.entries(family.expected)) {
        within(pct(counts.get(name) ?? 0, rolls), expected, 0.15);
      }
    });
  }

  it('documented cost: the seed shade weights stay as approved, only the engine rounding shows in Red Roan', () => {
    expect(profile.shadeBias['Red Roan']).toEqual({
      rose: 0.25,
      cherry: 0.15,
      rust: 0.1,
      pinkish: 0.2,
      amber: 0.2,
      wine: 0.1,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ light: 0.3, medium: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Blue Roan']).toEqual({ steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 });
    expect(profile.shadeBias['Smoky Black']).toEqual({ faded: 0.5, 'rich chocolate': 0.5 });
  });
});
