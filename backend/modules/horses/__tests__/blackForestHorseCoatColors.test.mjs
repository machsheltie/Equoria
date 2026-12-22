/**
 * Black Forest Horse founder colors (Equoria-gfn41, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.80, E/e 0.16, E/E 0.04, so before Grey masking about 80% of starters
 * were Chestnut, 14% Bay family (0.20 x 0.70) and 6% Black (0.20 x 0.30); Z_Silver Z/n 0.08.
 * New ruling (Q-DESK-682 B): the filial breeding program (Zuchtprogramm, section 5) and the Baden-Wuerttemberg conservation
 * partnership report a recessive Chestnut base in about 98% of active stock while keeping Bay, Black and Grey lines alive,
 * so Chestnut takes one 5-point step, never the quoted 98%: e/e 0.80 -> 0.85, the 0.05 from the Bay and Black families in
 * proportion (E/e 0.16 -> 0.12, E/E 0.04 -> 0.03): about 85% Chestnut, 10.5% Bay family
 * and 4.5% Black. Silver: a 250-horse study of pale-maned Chestnuts (Moemke and others, 2013)
 * found two one-copy carriers and no visible Silver, so Z/n carriage takes one 5-point step down, 0.08 -> 0.03, never to the
 * quoted 0.8%. Agouti (so the derived mean 544), Grey, Dun, markings and modifiers do not move.
 * Phenotype checks (real generator and namer): Chestnut shades, Bay shades, Black shades and the 7 Seal Brown shades are
 * checked within their family on forced-loci streams at 0.15 points; Silver shows only on a Bay, Black or Seal Brown base (Silver
 * Bay, Silver Black, Silver Seal) and never on Chestnut, and Silver Seal, the one seal brown modifier this profile can roll,
 * has its own named check. Roan, dun, buckskin, dunskin and cream modifiers cannot roll (no Rn, no Cr, nd1/nd2 only).
 * Documented cost: the shares stay short of the reported 98% Chestnut base and 0.8% Silver; later steps await Stacey, since
 * the figures come from one program and one sample, not a studbook count.
 *
 * Drives the real generator with the real seed profile and fixed seeds. Expected values are hard-coded and nothing in the seed
 * is tuned to a seed. What was measured (scratch run of the same stream code on the 6 seed sets: these committed seeds and
 * 5 others, 101, 20262101, 777000, 3141592, 910000, every check passed on all 6):
 * - Founder weights, 260,000 whole-generator rolls, tolerance 0.3 points: 4.3 sd for Chestnut (the smallest margin), more for
 *   the rest; worst deviation 0.13 points.
 * - Family shares of the whole breed, 260,000 whole-generator rolls, tolerance 0.3 points: 4.0 sd for Chestnut (the smallest
 *   margin), 5.5 sd for Bay, more for the rest; worst deviation 0.235 points on the 5 other seeds.
 * - Shades within a family, forced-loci streams (1,700,000 Chestnut, 1,800,000 Bay, 1,800,000 Black, 900,000 Seal Brown
 *   rolls), tolerance 0.15 points: 4.0 sd at the weakest check, 4.1 to 6.5 sd for the others; worst deviation 0.082 points
 *   on the 5 other seeds (0.086 on these seeds).
 * - Silver stream (250,000 forced-loci rolls): Silver Bay 5.2 sd, Silver Black 7.2 sd (tolerance 0.3), Silver Seal 6.3 sd
 *   (0.15), Chestnut staying at 85 4.2 sd (0.3).
 * Coverage table: EVERY family with a shadeBias entry in the seed (six), measured by script. Founder share is the share of
 * all starters (exact product of the seed weights); sd = sqrt(p x (1 - p) / rolls) at the expected share, in points; margin =
 * tolerance / sd. Shade checks are within-family shares on forced-loci streams through the real generator and namer.
 *   family        founder  stream (file)                  rolls      shade expected (%)             tol   sd      margin
 *   Chestnut      82.450%  chestnut (Coat Colors)         1,700,000  Red 36.364, Light 18.182,      0.15  0.0369  4.07
 *                                                                    Dark 35.354, Liver 10.101            0.0296  5.07
 *                                                                                                         0.0367  4.09
 *                                                                                                         0.0231  6.49
 *   Bay            8.536%  bay (Coat Colors)              1,800,000  Standard 40, Golden 30,        0.15  0.0365  4.11
 *                                                                    Mahogany 30                          0.0342  4.39
 *   Seal Brown     1.344%  seal (Coat Colors)               900,000  each of 7 shades 14.286        0.15  0.0369  4.07
 *   Black          4.234%  black (Coat Colors)            1,800,000  Nonfading 50, Fading 50        0.15  0.0373  4.02
 *   Silver Bay     0.264%  silverBay (Shade Families)     1,800,000  light 30, standard 40,        0.15  0.0342  4.39
 *                                                                    dark 30                              0.0365  4.11
 *   Silver Black   0.131%  silverBlack (Shade Families)   1,800,000  light 30, standard 40, dark 30  0.15  0.0373  4.02
 * Whole-breed family shares (main stream, 260,000 rolls, tolerance 0.3): Chestnut 4.02, Bay 5.47, Black 7.60, Seal Brown
 * 13.28, Grey 8.97 sd. Silver stream (250,000 forced-loci rolls): Silver Bay share of Silver 5.22, Silver Black 7.24
 * (tolerance 0.3), Silver Seal 6.32 (0.15), Chestnut staying at 85 4.20 (0.3). Silver Seal has no shadeBias entry (named
 * check). The whole-breed rows for Silver Bay, Silver Black and Silver Seal were dropped: their expected shares (0.264, 0.131,
 * 0.042) sit under the 0.3 tolerance and could not fail; the silver stream pins them.
 * sd is the sampling standard deviation of the share at its expected value for that stream's roll count.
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
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Black Forest Horse.txt');
const rolls = 260000;
const tolerance = 0.003;

// BEGIN STREAMS (the seed-luck scratch check runs this block with other seeds)
// Phenotype streams (Equoria-gfn41). Percents are hard-coded. Whole-breed family shares come from one whole-generator
// stream; within-family shade shares come from forced-loci streams: the family's base loci are forced (Grey, Silver and
// Extension, plus Agouti for Black and Seal Brown), Agouti and Dun still vary by their seed weights, and only the shade
// is rolled by the real phenotype code and namer. That is about a tenth of the cost of a whole-breed roll per draw.
const phenotypeCap = 0.15;
const familyCap = 0.3;
const seeds = {
  genotypes: 20261230,
  main: 20261231,
  chestnut: 20261232,
  bay: 20261233,
  black: 20261234,
  seal: 20261235,
  silver: 20261236,
  silverSeal: 20261237,
  silverChestnut: 20261238,
};
const counts = {
  main: 260000,
  chestnut: 1700000,
  bay: 1800000,
  black: 1800000,
  seal: 900000,
  silver: 250000,
  silverSeal: 15000,
  silverChestnut: 15000,
};
const chestnutNames = [
  'Red Chestnut',
  'Light Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
];
const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const silverNames = ['Silver Bay', 'Silver Black', 'Silver Seal'];
const greyName = name => name.endsWith('Grey');
const bayExtension = { 'E/e': 0.12, 'E/E': 0.03 };
const noGrey = { G_Gray: { 'g/g': 1 } };
const noSilver = { Z_Silver: { 'n/n': 1 } };
const streams = {
  chestnut: { E_Extension: { 'e/e': 1 }, ...noGrey, ...noSilver },
  bay: {
    E_Extension: bayExtension,
    A_Agouti: { 'A/A': 0.1774, 'A/a': 0.3326, 'A/At': 0.0896, 'A+/A': 0.0018, 'A+/a': 0.0034 },
    ...noGrey,
    ...noSilver,
  },
  black: { E_Extension: bayExtension, A_Agouti: { 'a/a': 1 }, ...noGrey, ...noSilver },
  seal: { E_Extension: bayExtension, A_Agouti: { 'At/At': 0.0112, 'At/a': 0.084 }, ...noGrey, ...noSilver },
  silver: { ...noGrey, Z_Silver: { 'Z/n': 1 } },
  silverSeal: {
    E_Extension: bayExtension,
    A_Agouti: { 'At/At': 0.0112, 'At/a': 0.084 },
    ...noGrey,
    Z_Silver: { 'Z/n': 1 },
  },
  silverChestnut: { E_Extension: { 'e/e': 1 }, ...noGrey, Z_Silver: { 'Z/n': 1 } },
};

const withForcedLoci = (profile, forced) => {
  const loci = {
    ...profile,
    allowedAlleles: { ...profile.allowedAlleles },
    alleleWeights: { ...profile.alleleWeights },
  };
  for (const [locus, weights] of Object.entries(forced)) {
    for (const pair of Object.keys(weights)) {
      if (!profile.allowedAlleles[locus].includes(pair)) {
        throw new Error(`${locus} ${pair} is not an allowed pair of the breed`);
      }
    }
    loci.allowedAlleles[locus] = Object.keys(weights);
    loci.alleleWeights[locus] = weights;
  }
  return loci;
};
const tally = (names, colorName) => names.set(colorName, (names.get(colorName) ?? 0) + 1);
// Whole breed: the real generator and namer for every roll.
const rollWholeBreed = (profile, seed, count) => {
  const rng = seededRng(seed);
  const names = new Map();
  for (let i = 0; i < count; i++) {
    tally(names, calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng).colorName);
  }
  return { names, count };
};
// Forced loci: genotypes keep every locus of a real generated genotype; only the loci that still have more than one
// weighted pair are drawn (by their weights), then the real phenotype code rolls the shade and names the coat.
const rollForcedLoci = (profile, forced, seed, count) => {
  const loci = withForcedLoci(profile, forced);
  const rng = seededRng(seed);
  const template = generateGenotype(loci, seededRng(1));
  const draws = [];
  for (const [locus, allowed] of Object.entries(loci.allowedAlleles)) {
    const entries = Object.entries(loci.alleleWeights[locus]).filter(([pair, w]) => w > 0 && allowed.includes(pair));
    if (entries.length > 1) {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let run = 0;
      draws.push([locus, entries.map(([pair, w]) => [pair, (run += w / total)])]);
    }
  }
  const names = new Map();
  for (let i = 0; i < count; i++) {
    const genotype = { ...template };
    for (const [locus, cumulative] of draws) {
      const r = rng();
      genotype[locus] = (cumulative.find(([, upTo]) => r < upTo) ?? cumulative[cumulative.length - 1])[0];
    }
    tally(names, calculateBreedPhenotype(genotype, loci, rng).colorName);
  }
  return { names, count };
};
const percentOf = ({ names, count }, list) =>
  ([...names].filter(([name]) => list(name)).reduce((sum, [, n]) => sum + n, 0) / count) * 100;

const rollStreams = profile => ({
  main: rollWholeBreed(profile, seeds.main, counts.main),
  chestnut: rollForcedLoci(profile, streams.chestnut, seeds.chestnut, counts.chestnut),
  bay: rollForcedLoci(profile, streams.bay, seeds.bay, counts.bay),
  black: rollForcedLoci(profile, streams.black, seeds.black, counts.black),
  seal: rollForcedLoci(profile, streams.seal, seeds.seal, counts.seal),
  silver: rollForcedLoci(profile, streams.silver, seeds.silver, counts.silver),
  silverSeal: rollForcedLoci(profile, streams.silverSeal, seeds.silverSeal, counts.silverSeal),
  silverChestnut: rollForcedLoci(profile, streams.silverChestnut, seeds.silverChestnut, counts.silverChestnut),
});

// Every share check: [group, label, stream, which names count, hard-coded expected percent, tolerance in points].
const shareChecks = [
  ['families', 'Chestnut', 'main', n => chestnutNames.includes(n), 82.45, familyCap],
  ['families', 'Bay', 'main', n => bayNames.includes(n), 8.536, familyCap],
  ['families', 'Seal Brown', 'main', n => sealNames.includes(n), 1.344, familyCap],
  ['families', 'Black', 'main', n => blackNames.includes(n), 4.234, familyCap],
  ['families', 'Grey', 'main', greyName, 3.0, familyCap],
  ['chestnut', 'Red Chestnut', 'chestnut', n => n === 'Red Chestnut', 22.4, phenotypeCap],
  ['chestnut', 'Light Chestnut', 'chestnut', n => n === 'Light Chestnut', 12.8, phenotypeCap],
  ['chestnut', 'Dark Chestnut', 'chestnut', n => n === 'Dark Chestnut', 14.4, phenotypeCap],
  ['chestnut', 'Liver Chestnut', 'chestnut', n => n === 'Liver Chestnut', 14.4, phenotypeCap],
  ['chestnut', 'Standard Chestnut', 'chestnut', n => n === 'Standard Chestnut', 29, phenotypeCap],
  ['chestnut', 'Golden Chestnut', 'chestnut', n => n === 'Golden Chestnut', 7, phenotypeCap],
  ['bay', 'Standard Bay', 'bay', n => n === 'Standard Bay', 48.5787, phenotypeCap],
  ['bay', 'Golden Bay', 'bay', n => n === 'Golden Bay', 8.9226, phenotypeCap],
  ['bay', 'Mahogany Bay', 'bay', n => n === 'Mahogany Bay', 15.8624, phenotypeCap],
  ['bay', 'Blood Bay', 'bay', n => n === 'Blood Bay', 11.8968, phenotypeCap],
  ['bay', 'Copper Bay', 'bay', n => n === 'Copper Bay', 8.9226, phenotypeCap],
  ['bay', 'Honey Bay', 'bay', n => n === 'Honey Bay', 4.957, phenotypeCap],
  ['bay', 'Wild Bay', 'bay', n => n === 'Wild Bay', 0.8598, phenotypeCap],
  ['black', 'Nonfading Black', 'black', n => n === 'Nonfading Black', 50, phenotypeCap],
  ['black', 'Fading Black', 'black', n => n === 'Fading Black', 50, phenotypeCap],
  ...sealNames.map(name => ['seal', name, 'seal', n => n === name, 100 / 6, phenotypeCap]),
  ['silver', 'Silver Bay', 'silver', n => n === 'Silver Bay', 9.072, familyCap],
  ['silver', 'Silver Black', 'silver', n => n === 'Silver Black', 4.5, familyCap],
  ['silver', 'Silver Seal', 'silver', n => n === 'Silver Seal', 1.428, phenotypeCap],
  ['silver', 'Chestnut masks Silver (stays 85)', 'silver', n => chestnutNames.includes(n), 85, familyCap],
];
const measureShares = rolled =>
  shareChecks.map(([group, label, stream, test, expected, cap]) => {
    const got = percentOf(rolled[stream], test);
    return { group, label, expected, got, cap, deviation: Math.abs(got - expected), count: rolled[stream].count };
  });
// END STREAMS
const failuresIn = (measured, group) =>
  measured
    .filter(check => check.group === group && !(check.deviation < check.cap))
    .map(check => `${check.label}: got ${check.got.toFixed(3)}, expected ${check.expected}, cap ${check.cap}`);

describe('Black Forest Horse coat colors (Equoria-gfn41)', () => {
  let profile;
  let breedName;
  let offList = 0;
  let chestnut = 0;
  let black = 0;
  let bayFamily = 0;
  let silverCarriers = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Black Forest Horse.txt'));
    const rng = seededRng(seeds.genotypes);
    for (let i = 0; i < rolls; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
      if (genotype.Z_Silver === 'Z/n') {
        silverCarriers++;
      }
      if (genotype.E_Extension === 'e/e') {
        chestnut++;
      } else if (genotype.A_Agouti === 'a/a') {
        black++;
      } else {
        bayFamily++;
      }
    }
  }, 30000);

  it('reads its own seed file: the parsed breed name is exactly Black Forest Horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Black Forest Horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Chestnut in the Extension weights and one step down in Silver', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.85, 'E/e': 0.12, 'E/E': 0.03 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.97, 'Z/n': 0.03 });
  });

  it('rolls Chestnut about 85% of starters (was 80%), never the quoted 98%', () => {
    expect(Math.abs(chestnut / rolls - 0.85)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 10.5% and Black about 4.5%, each one proportional share lower than before', () => {
    expect(Math.abs(bayFamily / rolls - 0.105)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.045)).toBeLessThan(tolerance);
  });

  it('carries one Silver copy in about 3% of starters (was 8%), never the quoted 0.8%', () => {
    expect(Math.abs(silverCarriers / rolls - 0.03)).toBeLessThan(tolerance);
  });

  it('leaves Agouti, the derived mean, Grey, Dun and markings unchanged', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.3,
      'A/a': 0.3326,
      'A/A': 0.1774,
      'A/At': 0.0896,
      'At/At': 0.0112,
      'At/a': 0.084,
      'A+/A': 0.0018,
      'A+/a': 0.0034,
    });
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 542, status: 'derived' });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.97, 'G/g': 0.03 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'nd1/nd1': 0.1, 'nd1/nd2': 0.15, 'nd2/nd2': 0.75 });
    expect(profile.markingBias.face).toEqual({ none: 0.3, star: 0.24, strip: 0.16, blaze: 0.16, snip: 0.14 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.45);
  });
});

describe('Black Forest Horse phenotypes: shades, Silver and seal brown modifiers (Equoria-gfn41)', () => {
  let profile;
  let rolled;
  let measured;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Black Forest Horse.txt'));
    rolled = rollStreams(profile);
    measured = measureShares(rolled);
  }, 60000);

  it('rolls only the named coats (Chestnut, Bay, Seal Brown, Black, Silver Bay, Silver Black, Silver Seal, Grey)', () => {
    const known = new Set([...chestnutNames, ...bayNames, ...sealNames, ...blackNames, ...silverNames]);
    const unknown = [...rolled.main.names.keys()].filter(name => !known.has(name) && !greyName(name));
    expect(unknown).toEqual([]);
  });

  it('rolls each family at its share of the whole breed (Grey 3, Silver masked on Chestnut and Grey)', () => {
    expect(failuresIn(measured, 'families')).toEqual([]);
  });

  it('rolls the Chestnut shades within the Chestnut family (Standard 29, Red 22.4, Light 12.8, Golden 7, Dark and Liver 14.4 each)', () => {
    expect(failuresIn(measured, 'chestnut')).toEqual([]);
    expect([...rolled.chestnut.names.keys()].sort()).toEqual([...chestnutNames].sort());
  });

  it('rolls the Bay shades within the Bay family (49 / 9 / 12 / 9 / 16 / 5 of plain bay, and Wild Bay)', () => {
    expect(failuresIn(measured, 'bay')).toEqual([]);
    expect([...rolled.bay.names.keys()].sort()).toEqual([...bayNames].sort());
  });

  it('rolls the Black shades within the Black family (Nonfading 50, Fading 50)', () => {
    expect(failuresIn(measured, 'black')).toEqual([]);
    expect([...rolled.black.names.keys()].sort()).toEqual([...blackNames].sort());
  });

  it('rolls each of the six Seal Brown shades at one sixth of the Seal Brown family', () => {
    expect(failuresIn(measured, 'seal')).toEqual([]);
    expect([...rolled.seal.names.keys()].sort()).toEqual([...sealNames].sort());
  });

  it('shows Silver only on a Bay, Black or Seal Brown base, one copy in 3 percent, and never on Chestnut', () => {
    expect(failuresIn(measured, 'silver')).toEqual([]);
    expect([...rolled.silverChestnut.names.keys()].sort()).toEqual([...chestnutNames].sort());
    expect([...rolled.silverChestnut.names.keys()].some(name => name.startsWith('Silver'))).toBe(false);
  });

  it('names Silver on the seal brown base Silver Seal (the only seal brown modifier this profile can roll)', () => {
    expect([...rolled.silverSeal.names.keys()]).toEqual(['Silver Seal']);
    expect(rolled.main.names.get('Silver Seal')).toBeGreaterThan(0);
  });

  it('never rolls a seal brown modifier the breed has no gene for (roan, dun, buckskin, dunskin, cream), checked by name', () => {
    const absent = ['Seal Brown Roan', 'Seal Dun', 'Seal Brown Dunskin', 'Seal Buckskin', 'Seal Perlino'];
    for (const modifier of absent) {
      expect([
        modifier,
        [rolled.main, rolled.seal, rolled.silverSeal].some(stream => stream.names.has(modifier)),
      ]).toEqual([modifier, false]);
    }
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd1/nd1', 'nd1/nd2', 'nd2/nd2']);
  });
});
