/**
 * Newfoundland pony coat colors (Equoria-ntarr). The bead's targets (game estimates; never shown to
 * players). The old contract rolled them as shares of all horses, with a 1 percent dominant white; the
 * new contract (Q-DESK-720 B, 2026-12-14) removes the white roll and redistributes its 1 percent
 * proportionally, so every share below is multiplied by 100 / 99 and the categories sum to 100:
 *   Bay 41%        Standard 20.09, Golden 3.69, Blood 4.92, Copper 3.69, Mahogany 6.56, Honey 2.05, Wild 0
 *   Black 24%      Nonfading 18.48, Fading 5.52
 *   Chestnut 14%   Standard 4.06, Red 4.48, Light 1.54, Golden 0.98, Dark 2.1 + Liver 0.84
 *   Gray 6%        every gray coat together
 *   Dun 7%         every dun coat together (Bay Dun, Seal Dun, Grulla, Red Dun)
 *   Roan 7%        every roan coat together (Bay Roan, Seal Brown Roan, Blue Roan, Red Roan and the
 *                  dun-and-roan coats Bay Dun Roan, Red Dun Roan, Grulla Roan)
 *   White 1%       REMOVED: no founder rolls white (old W4/w 0.01 founder roll)
 * Rolled shares are Bay 41.41, Black 24.24, Chestnut 14.14, Gray 6.06, Dun 7.07, Roan 7.07. The gray,
 * roan, dun, E and A weights were already conditional on the 99 non-white points, so they are unchanged.
 * Loci are solved in order, each from the horses the earlier ones left: gray (G/g
 * 6 / 99), roan (Rn/rn 7 / 93; gray hides roan), dun (D/nd2 7 / 86 of the horses that are neither gray
 * nor roan) and then on the 79 remaining points e/e 14 / 79 and a/a 24 / 65 of the non-chestnut horses.
 * Dun shows on every base, so the dun horses and the roan horses each split like the base mix: bay
 * (with seal brown) 41 / 79, chestnut 14 / 79, black 24 / 79.
 *
 * Seal brown (Q-DESK-672, Equoria-2raf5): 20 percent of the A copies are At. Seal brown is At/At and
 * At/a: 12 percent of the bay family, counted inside Bay; the named bay shades keep 0.88 of each
 * target. Dun on a seal brown base is Seal Dun (counted in the dun family) and roan on it is Seal Brown
 * Roan (counted in the roan family, with or without dun), each 0.12 of the bay-based horses of its
 * family. A horse that is both dun and roan is counted as roan (Q-DESK-718): its dun is not a separate
 * share. Gray hides the base coat. No cream, tobiano, silver or champagne, so no coat the bead
 * does not list can roll beyond the dun-roan coats. Dark and Liver Chestnut share one shade weight and split it
 * evenly, so the two are tested together. Wild Bay has no shade weight: it comes from the A+ pairs, rarely. The
 * research gives no dun or roan shade split, so each dun and roan coat has one shade.
 *
 * Every expected share below is a constant taken from the bead's targets (Equoria-ntarr) and the ruled
 * 0.88 / 0.12 seal split, never read from the shadeBias or alleleWeights under test, so a wrong weight
 * copied into the seed and migration fails here. Category shares are counted on a stream of their own
 * (one million rolls); dun names and roan names are drawn on streams of their own; shade names are drawn
 * on a stream of their own per family (the plain horses of the family only). The last test proves every
 * shade tolerance is at most 0.15 and smaller than the shift a 0.05 change in that shade's own weight
 * would cause.
 *
 * Coverage (Equoria-ntarr round 1). Every family with a shadeBias entry in the seed, listed by script from the
 * seed: Bay, Black, Chestnut, Bay Dun, Red Dun, Grulla and Seal Brown (the seven keys, nothing else). Founder
 * shares are exact (bead share x 100 / 99 x the ruled seal split). Tolerances are in points (of the whole breed
 * on the whole-breed stream, of the family on the forced stream); sd multiple = tolerance / one sampling
 * deviation (binomial, from the stream's roll count), every number measured by script. "Worst other" is the
 * largest deviation, in sampling deviations, over six other seeds (offsets 11, 22, 33, 44, 55 and 66 added to
 * every seed of this file); the committed seeds' own worst is 2.61. All checks passed on every one of them and
 * the worst anywhere was 2.80 sampling deviations (Black family share), against limits of 4.29 or more.
 *   family (shadeBias)  founder share  stream (rolls)                          tolerance      sd multiple  worst other
 *   Bay                 41.4141%       whole-breed 6 shades (2.0M)              0.10           4.44-10.71   1.88
 *                                      whole-breed family, plain (2.0M)         0.15           4.31         1.32
 *   Black               24.2424%       whole-breed 2 shades (2.0M)              0.10           6.83         0.84
 *                                      whole-breed family, plain (2.0M)         0.15           4.95         2.80
 *   Chestnut            14.1414%       whole-breed 5 shades (2.0M)              0.10           8.06-14.74   2.10
 *                                      whole-breed family, plain (2.0M)         0.15           6.09         1.97
 *   Seal Brown           4.9697%       whole-breed 7 names (2.0M)               0.05           8.46         2.62
 *                                      whole-breed family inside Bay (2.0M)     0.10           6.76         0.93
 *                                      forced loci, within family, 7 (1.0M)     0.15           4.29         2.64
 *   Bay Dun              3.2293%       whole-breed name (2.0M); one shade       0.10           8.00         1.97
 *   Red Dun              1.2530%       whole-breed name (2.0M); one shade       0.10           12.71        1.36
 *   Grulla               2.1481%       whole-breed name (2.0M); one shade       0.10           9.75         1.72
 *   (no shadeBias entry) Seal Dun 0.4404%: 0.05, 10.68, 2.08. Seal Brown Roan 0.4404%: 0.05, 10.68, 0.90. Bay Roan
 *   (with Bay Dun Roan) 3.2293%: 0.10, 8.00, 1.72. Red Roan (with Red Dun Roan) 1.2530%: 0.10, 12.71, 1.21. Blue
 *   Roan (with Grulla Roan) 2.1481%: 0.10, 9.75, 1.31. Dun-and-roan coats 0.5397%: 0.05, 9.65, 2.53.
 *   Gray 6.0606%: 0.10, 5.93, 1.06. Roan 7.0707%: 0.10, 5.52, 1.02. Dun 7.0707%: 0.10, 5.52, 1.45.
 * Families under 5% of founders: Seal Brown (4.97%), Bay Dun, Red Dun and Grulla. Seal Brown, the only one with a
 * shade split, gets a forced-loci stream within the family: E/e or E/E with At/At or At/a, g/g, rn/rn and
 * nd2/nd2, its shade the engine's own selectShade roll on the seed's weights (the call the namer makes for that
 * family), 1.0M rolls, seed 20261214790. A lockstep of 30,000 horses, each drawn by the real generator with those
 * loci forced and named by the real namer, proves the namer's shade and name equal the direct roll's on the same
 * random numbers (zero mismatches; the six seal brown names are the only names it rolls). Bay Dun, Red Dun and
 * Grulla have the single shade standard (weight 1), so they have no shade split to read within the family;
 * their founder shares are the name checks on the whole-breed dun stream, and a profile check pins each map.
 * Streams and seeds: whole breed 20261214782 (genotypes), 20261214783 (dun names), 20261214784 (roan names),
 * 20261214785-87 (Bay, Chestnut, Black shades); the 100,000-roll category sample 20261214780 and 20261214781.
 * The sizing test fails any check under 4 sampling deviations.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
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
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Newfoundland pony.txt');
const rolls = 100000;
const familyRolls = 2000000;
// Equoria-ntarr round 1: Seal Brown is 4.97 percent of founders (under 5), so its six shades also get a
// forced-loci stream (E non-e, At/At or At/a, g/g, rn/rn, nd2/nd2) read within the family.
const forcedRolls = 1000000;
const lockstepRolls = 30000;
const sealForcedSeed = 20261214790;
const forcedTolerance = 0.15;
// A share's sampling deviation (points) from its percent and roll count; every check below is sized from it.
const sampleDeviation = (percent, count) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / count) * 100;
// Tolerances (points) of the whole-breed checks, one named constant each so the sizing test reads the same
// numbers the checks use.
const tolerance = {
  gray: 0.1,
  roan: 0.1,
  dun: 0.1,
  family: 0.15,
  sealFamily: 0.1,
  sealDun: 0.05,
  bayDun: 0.1,
  redDun: 0.1,
  grulla: 0.1,
  sealRoan: 0.05,
  bayRoan: 0.1,
  redRoan: 0.1,
  blueRoan: 0.1,
  dunRoan: 0.05,
};

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const sealNameOfShade = Object.fromEntries(sealKeys.map((key, index) => [key, sealBrownNames[index]]));
// Every shade of the six seal brown shades is one sixth of the family (16.6667 percent), hard-coded.
const sealForcedPercent = 16.6667;
// Loci that make every horse a seal brown plain horse: E non-e, A At/At or At/a, g/g, rn/rn, nd2/nd2.
const sealForcedLoci = index => ({
  E_Extension: index % 2 === 0 ? 'E/e' : 'E/E',
  A_Agouti: index % 3 === 0 ? 'At/At' : 'At/a',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  D_Dun: 'nd2/nd2',
});
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const dunNames = ['Bay Dun', 'Seal Dun', 'Grulla', 'Red Dun'];
const roanNames = [
  'Bay Roan',
  'Bay Dun Roan',
  'Seal Brown Roan',
  'Red Roan',
  'Red Dun Roan',
  'Blue Roan',
  'Grulla Roan',
];

// Whole-breed family percents from the bead (Bay includes its seal brown horses).
// Q-DESK-720 B: the 1 percent white is spread proportionally, so each bead share is multiplied by 100 / 99.
const redistribute = 100 / 99;
const familyPercent = { Bay: 41 * redistribute, Chestnut: 14 * redistribute, Black: 24 * redistribute };
const grayPercent = 6 * redistribute;
const dunPercent = 7 * redistribute;
const roanPercent = 7 * redistribute;
// Base mix of the 79 points left after the overlays: it splits the dun horses and the roan horses.
const baseMix = { Bay: 41 / 79, Chestnut: 14 / 79, Black: 24 / 79 };
// Share of the roan horses that are also dun: 7 / 86 (the dun gene rolls on every horse not gray).
const dunOfRoan = 7 / 86;
// Ruled seal brown split of the bay family (Equoria-2raf5): the named bay shades keep 0.88.
const bayKept = 0.88;
const sealFamilyPercent = familyPercent.Bay * (1 - bayKept);

// Hard-coded shade targets from bead Equoria-ntarr (percentages of all generated horses).
const beadShade = {
  'Standard Bay': 19.9256,
  'Golden Bay': 3.6598,
  'Blood Bay': 4.8797,
  'Copper Bay': 3.6598,
  'Mahogany Bay': 6.5063,
  'Honey Bay': 2.0332,
  'Standard Chestnut': 4.06,
  'Red Chestnut': 4.48,
  'Light Chestnut': 1.54,
  'Golden Chestnut': 0.98,
  'Dark Chestnut': 1.47,
  'Liver Chestnut': 1.47,
  'Nonfading Black': 18.48,
  'Fading Black': 5.52,
};
// Each shade check: the names counted, the family stream, the shadeBias map and key whose weight sets
// it, the expected percent of the whole breed and the tolerance in points (none above 0.15).
const shadeChecks = [
  ...[
    ['Standard Bay', 'standard'],
    ['Golden Bay', 'light'],
    ['Blood Bay', 'blood'],
    ['Copper Bay', 'copper'],
    ['Mahogany Bay', 'dark'],
    ['Honey Bay', 'honey'],
  ].map(([name, key]) => ({
    names: [name],
    family: 'Bay',
    map: 'Bay',
    key,
    percent: beadShade[name] * bayKept * redistribute,
    scale: familyPercent.Bay * bayKept,
    tolerance: 0.1,
  })),
  ...[
    [['Standard Chestnut'], 'standard'],
    [['Red Chestnut'], 'medium'],
    [['Light Chestnut'], 'light'],
    [['Golden Chestnut'], 'golden'],
    [['Dark Chestnut', 'Liver Chestnut'], 'dark'],
  ].map(([names, key]) => ({
    names,
    family: 'Chestnut',
    map: 'Chestnut',
    key,
    percent: names.reduce((sum, name) => sum + beadShade[name], 0) * redistribute,
    scale: familyPercent.Chestnut,
    tolerance: 0.1,
  })),
  ...[
    ['Nonfading Black', 'standard'],
    ['Fading Black', 'faded'],
  ].map(([name, key]) => ({
    names: [name],
    family: 'Black',
    map: 'Black',
    key,
    percent: beadShade[name] * redistribute,
    scale: familyPercent.Black,
    tolerance: 0.1,
  })),
  ...sealBrownNames.map((name, index) => ({
    names: [name],
    family: 'Bay',
    map: 'Seal Brown',
    key: sealKeys[index],
    percent: sealFamilyPercent / 6,
    scale: sealFamilyPercent,
    tolerance: 0.05,
  })),
];

const isWhite = genotype => genotype.W_DominantWhite.includes('W');
const isGray = genotype => genotype.G_Gray.includes('G');
const isRoan = genotype => genotype.Rn_Roan.includes('Rn');
const isDun = genotype => genotype.D_Dun.includes('D');
const isPool = genotype => !isWhite(genotype) && !isGray(genotype) && !isRoan(genotype) && !isDun(genotype);
const chestnutBase = genotype => genotype.E_Extension === 'e/e';
const blackBase = genotype => !chestnutBase(genotype) && genotype.A_Agouti === 'a/a';
const inFamily = {
  Bay: genotype => isPool(genotype) && !chestnutBase(genotype) && !blackBase(genotype),
  Chestnut: genotype => isPool(genotype) && chestnutBase(genotype),
  Black: genotype => isPool(genotype) && blackBase(genotype),
};

describe('Newfoundland pony coat colors (Equoria-ntarr)', () => {
  let profile;
  let breedName;
  const sealForcedCounts = new Map();
  const lockstep = { colorNames: new Set(), mismatches: 0 };
  const counts = new Map();
  const flags = new Set();
  let categoryMismatches = 0;
  let offList = 0;
  let whiteHorses = 0;
  let grayWhole = 0;
  let roanWhole = 0;
  let dunWhole = 0;
  const dunCounts = new Map();
  const roanCounts = new Map();
  const families = Object.fromEntries(Object.keys(inFamily).map(family => [family, { counts: new Map(), horses: 0 }]));

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Newfoundland pony.txt'));
    // Sample: the genotype categories must agree with the colors the engine names.
    const rng = seededRng(20261214780);
    const shadeRng = seededRng(20261214781);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      const phenotype = calculateBreedPhenotype(genotype, profile, shadeRng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      for (const flag of ['isAppaloosa', 'hasSplash', 'isBrindle', 'hasFrameOvero', 'hasSabino', 'hasTobiano']) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
      if (phenotype.isWhite || isWhite(genotype)) {
        whiteHorses++;
      }
      const category = phenotype.isGrey
        ? 'gray'
        : phenotype.isRoan
          ? 'roan'
          : dunNames.includes(phenotype.colorName)
            ? 'dun'
            : 'plain';
      const expected = isGray(genotype) ? 'gray' : isRoan(genotype) ? 'roan' : isDun(genotype) ? 'dun' : 'plain';
      if (category !== expected) {
        categoryMismatches++;
      }
      if (category === 'plain') {
        counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
      }
    }
    // Families, shades, dun names and roan names: genotypes from one stream, the horses of each
    // family named on a stream of their own.
    const familyRng = seededRng(20261214782);
    const dunRng = seededRng(20261214783);
    const roanRng = seededRng(20261214784);
    const familyShadeRng = Object.fromEntries(
      Object.keys(inFamily).map((family, index) => [family, seededRng(20261214785 + index)]),
    );
    for (let i = 0; i < familyRolls; i++) {
      const genotype = generateGenotype(profile, familyRng);
      if (isWhite(genotype)) {
        whiteHorses++;
      }
      if (isGray(genotype)) {
        grayWhole++;
        continue;
      }
      if (isRoan(genotype)) {
        roanWhole++;
        const name = calculateBreedPhenotype(genotype, profile, roanRng).colorName;
        roanCounts.set(name, (roanCounts.get(name) ?? 0) + 1);
        continue;
      }
      if (isDun(genotype)) {
        dunWhole++;
        const name = calculateBreedPhenotype(genotype, profile, dunRng).colorName;
        dunCounts.set(name, (dunCounts.get(name) ?? 0) + 1);
        continue;
      }
      for (const [family, belongs] of Object.entries(inFamily)) {
        if (belongs(genotype)) {
          const name = calculateBreedPhenotype(genotype, profile, familyShadeRng[family]).colorName;
          families[family].horses++;
          families[family].counts.set(name, (families[family].counts.get(name) ?? 0) + 1);
        }
      }
    }
    // Forced-loci stream: the engine's own selectShade roll for the Seal Brown family on the seed's weights (the
    // call the namer makes for that family), read within the family. The lockstep below proves the real generator
    // and namer name each horse as the direct roll does.
    const sealRng = seededRng(sealForcedSeed);
    for (let i = 0; i < forcedRolls; i++) {
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, sealRng);
      sealForcedCounts.set(shade, (sealForcedCounts.get(shade) ?? 0) + 1);
    }
    const namerRng = seededRng(sealForcedSeed);
    const twinRng = seededRng(sealForcedSeed);
    const genotypeRng = seededRng(sealForcedSeed + 1000);
    for (let i = 0; i < lockstepRolls; i++) {
      const genotype = { ...generateGenotype(profile, genotypeRng), ...sealForcedLoci(i) };
      const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
      const shade = selectShade('Seal Brown', profile.shadeBias, 0, twinRng);
      lockstep.colorNames.add(phenotype.colorName);
      if (phenotype.shade !== 'standard' || phenotype.colorName !== sealNameOfShade[shade]) {
        lockstep.mismatches++;
      }
    }
  }, 150000);

  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const wholePercent = family => (families[family].horses / familyRolls) * 100;
  const dunPart = names => (names.reduce((sum, name) => sum + (dunCounts.get(name) ?? 0), 0) / familyRolls) * 100;
  const roanPart = names => (names.reduce((sum, name) => sum + (roanCounts.get(name) ?? 0), 0) / familyRolls) * 100;
  // Whole-breed share of some names: their share of the horses of the family times the family percent.
  const measured = (names, family, scale) =>
    (names.reduce((sum, name) => sum + (families[family].counts.get(name) ?? 0), 0) / families[family].horses) * scale;
  const checkShades = family => {
    for (const check of shadeChecks.filter(c => c.family === family)) {
      expect([
        check.names,
        Math.abs(measured(check.names, family, familyPercent[family]) - check.percent) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  };

  it('rolls only the named coats, with the genotype categories matching the engine and no other pattern', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...chestnutNames, ...blackNames]);
    expect([...counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...flags]).toEqual([]);
    expect(categoryMismatches).toBe(0);
    expect(offList).toBe(0);
    expect([...dunCounts.keys()].sort()).toEqual([...dunNames].sort());
    expect([...roanCounts.keys()].sort()).toEqual([...roanNames].sort());
  });

  it('never rolls W4 or a white horse (Q-DESK-720 B) and the white weights total 1', () => {
    expect(whiteHorses).toBe(0);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.alleleWeights.W_DominantWhite).toEqual({ 'w/w': 1 });
    expect(profile.disallowedCombinations).toEqual({});
    for (const [locus, weights] of Object.entries(profile.alleleWeights)) {
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      expect([locus, Math.abs(total - 1) < 1e-9]).toEqual([locus, true]);
    }
  });

  it('rolls gray 6.06, roan 7.07 and dun 7.07 of all horses', () => {
    expect(Math.abs((grayWhole / familyRolls) * 100 - grayPercent)).toBeLessThan(tolerance.gray);
    expect(Math.abs((roanWhole / familyRolls) * 100 - roanPercent)).toBeLessThan(tolerance.roan);
    expect(Math.abs((dunWhole / familyRolls) * 100 - dunPercent)).toBeLessThan(tolerance.dun);
  });

  it('rolls bay (with seal brown) 41.41, black 24.24 and chestnut 14.14 of all horses', () => {
    expect(Math.abs(wholePercent('Bay') - familyPercent.Bay)).toBeLessThan(tolerance.family);
    expect(Math.abs(wholePercent('Chestnut') - familyPercent.Chestnut)).toBeLessThan(tolerance.family);
    expect(Math.abs(wholePercent('Black') - familyPercent.Black)).toBeLessThan(tolerance.family);
  });

  it('counts seal brown inside bay (12 percent of the family), Seal Dun inside dun and Seal Brown Roan inside roan', () => {
    expect(Math.abs(measured(sealBrownNames, 'Bay', familyPercent.Bay) - sealFamilyPercent)).toBeLessThan(
      tolerance.sealFamily,
    );
    // Dun splits like the base mix; the seal brown bases are 0.12 of the bay part.
    const bayDun = dunPercent * baseMix.Bay;
    expect(Math.abs(dunPart(['Seal Dun']) - bayDun * 0.12)).toBeLessThan(tolerance.sealDun);
    expect(Math.abs(dunPart(['Bay Dun']) - bayDun * 0.88)).toBeLessThan(tolerance.bayDun);
    expect(Math.abs(dunPart(['Red Dun']) - dunPercent * baseMix.Chestnut)).toBeLessThan(tolerance.redDun);
    expect(Math.abs(dunPart(['Grulla']) - dunPercent * baseMix.Black)).toBeLessThan(tolerance.grulla);
    // Roan splits the same way; Seal Brown Roan is every roan horse on a seal brown base, dun or not.
    const bayRoan = roanPercent * baseMix.Bay;
    expect(Math.abs(roanPart(['Seal Brown Roan']) - bayRoan * 0.12)).toBeLessThan(tolerance.sealRoan);
    expect(Math.abs(roanPart(['Bay Roan', 'Bay Dun Roan']) - bayRoan * 0.88)).toBeLessThan(tolerance.bayRoan);
    expect(Math.abs(roanPart(['Red Roan', 'Red Dun Roan']) - roanPercent * baseMix.Chestnut)).toBeLessThan(
      tolerance.redRoan,
    );
    expect(Math.abs(roanPart(['Blue Roan', 'Grulla Roan']) - roanPercent * baseMix.Black)).toBeLessThan(
      tolerance.blueRoan,
    );
  });

  it('counts the dun-and-roan coats inside roan (Q-DESK-718): 7 / 86 of the roan horses', () => {
    const dunRoan = roanPart(['Bay Dun Roan', 'Red Dun Roan', 'Grulla Roan']);
    // Seal Brown Roan hides its dun, so the dun-and-roan coats are the non-seal bases only.
    const expected = roanPercent * dunOfRoan * (1 - baseMix.Bay * 0.12);
    expect(Math.abs(dunRoan - expected)).toBeLessThan(tolerance.dunRoan);
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    expect(families.Bay.horses).toBeGreaterThan(300000);
    checkShades('Bay');
  });

  it('rolls each seal brown shade at one sixth of the seal brown share', () => {
    for (const check of shadeChecks.filter(c => c.map === 'Seal Brown')) {
      expect([
        check.names,
        Math.abs(measured(check.names, 'Bay', familyPercent.Bay) - check.percent) < check.tolerance,
      ]).toEqual([check.names, true]);
    }
  });

  it('rolls each seal brown shade at one sixth of the family on its own forced-loci stream (Equoria-ntarr)', () => {
    expect([...sealForcedCounts.keys()].sort()).toEqual([...sealKeys].sort());
    for (const key of sealKeys) {
      const share = ((sealForcedCounts.get(key) ?? 0) / forcedRolls) * 100;
      expect([key, Math.abs(share - sealForcedPercent) < forcedTolerance]).toEqual([key, true]);
    }
  });

  it('names every forced seal brown horse of the real generator and namer as the direct shade roll does', () => {
    expect([...lockstep.colorNames].sort()).toEqual([...sealBrownNames].sort());
    expect(lockstep.mismatches).toBe(0);
  });

  it('sizes every check at 4 sampling deviations or more at its own stream and roll count', () => {
    const family = name => familyPercent[name];
    const multiples = [
      ['Gray', grayPercent, familyRolls, tolerance.gray],
      ['Roan', roanPercent, familyRolls, tolerance.roan],
      ['Dun', dunPercent, familyRolls, tolerance.dun],
      ['Bay family', familyPercent.Bay, familyRolls, tolerance.family],
      ['Chestnut family', familyPercent.Chestnut, familyRolls, tolerance.family],
      ['Black family', familyPercent.Black, familyRolls, tolerance.family],
      ['Seal Dun', dunPercent * baseMix.Bay * 0.12, familyRolls, tolerance.sealDun],
      ['Bay Dun', dunPercent * baseMix.Bay * 0.88, familyRolls, tolerance.bayDun],
      ['Red Dun', dunPercent * baseMix.Chestnut, familyRolls, tolerance.redDun],
      ['Grulla', dunPercent * baseMix.Black, familyRolls, tolerance.grulla],
      ['Seal Brown Roan', roanPercent * baseMix.Bay * 0.12, familyRolls, tolerance.sealRoan],
      ['Bay Roan', roanPercent * baseMix.Bay * 0.88, familyRolls, tolerance.bayRoan],
      ['Red Roan', roanPercent * baseMix.Chestnut, familyRolls, tolerance.redRoan],
      ['Blue Roan', roanPercent * baseMix.Black, familyRolls, tolerance.blueRoan],
      ['dun-and-roan', roanPercent * dunOfRoan * (1 - baseMix.Bay * 0.12), familyRolls, tolerance.dunRoan],
      ...sealKeys.map(key => [`forced ${key}`, sealForcedPercent, forcedRolls, forcedTolerance]),
    ].map(([label, percent, count, limit]) => [label, limit / sampleDeviation(percent, count)]);
    // A within-family check reads the horses of its family: its share of the family has the deviation of a
    // binomial over the family's own horses, scaled back by the family percent.
    const withinFamily = [
      ['Seal Brown family', sealFamilyPercent, 'Bay', tolerance.sealFamily],
      ...shadeChecks.map(check => [check.names.join('+'), check.percent, check.family, check.tolerance]),
    ].map(([label, percent, familyName, limit]) => {
      const share = percent / family(familyName);
      const horses = (familyRolls * family(familyName)) / 100;
      return [label, limit / (family(familyName) * Math.sqrt((share * (1 - share)) / horses))];
    });
    expect([...multiples, ...withinFamily].filter(([, multiple]) => multiple < 4)).toEqual([]);
  });

  it('names the parsed breed Newfoundland pony and rolls only its listed genotypes', () => {
    expect(breedName).toBe('Newfoundland pony');
    expect(offList).toBe(0);
  });

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.Bay.counts.has('Wild Bay')).toBe(true);
    expect(counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the chestnut shades at their share of the whole breed (Dark and Liver together 2.94 of the bead)', () => {
    expect(families.Chestnut.horses).toBeGreaterThan(100000);
    checkShades('Chestnut');
  });

  it('rolls the black shades at 18.48 nonfading and 5.52 fading of the bead', () => {
    expect(families.Black.horses).toBeGreaterThan(150000);
    checkShades('Black');
  });

  it('keeps every shade tolerance at 0.15 or less and smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, tolerance, map, key, scale } of shadeChecks) {
      expect(tolerance).toBeLessThanOrEqual(0.15);
      const weights = profile.shadeBias[map];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * scale;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * scale - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('keeps the seed file to base color, gray, roan and dun with no white, with At and no cream or pinto', () => {
    const open = ['E_Extension', 'A_Agouti', 'G_Gray', 'D_Dun', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!open.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn', 'Rn/rn']);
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
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['D/nd2', 'nd2/nd2']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Bay Dun',
      'Bay Dun Roan',
      'Bay Roan',
      'Black',
      'Blue Roan',
      'Chestnut',
      'Grulla',
      'Grulla Roan',
      'Red Dun',
      'Red Dun Roan',
      'Red Roan',
      'Seal Brown',
      'Seal Brown Roan',
      'Seal Dun',
    ]);
    // The shades of a dun coat share one name, so its founder share is the whole of what the stream reads.
    const dunShades = {
      'Bay Dun': { light: 0.3, standard: 0.4, dark: 0.3 },
      'Red Dun': { light: 0.4, standard: 0.3, dark: 0.3 },
      Grulla: { light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 },
    };
    for (const [family, shades] of Object.entries(dunShades)) {
      expect([family, profile.shadeBias[family]]).toEqual([family, shades]);
    }
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
  });
});
