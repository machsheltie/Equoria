/**
 * Black Forest Horse founder colors (Equoria-gfn41, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): E_Extension e/e 0.80, E/e 0.16, E/E 0.04, so before Grey masking about 80% of starters
 * were Chestnut, 14% Bay family (0.20 x 0.70) and 6% Black (0.20 x 0.30); Z_Silver Z/n 0.08.
 * First ruling (Equoria-gfn41, Q-DESK-682 B): the filial breeding program (Zuchtprogramm, section 5) and the Baden-Wuerttemberg conservation
 * partnership report a recessive Chestnut base in about 98% of active stock while keeping Bay, Black and Grey lines alive,
 * so Chestnut takes one 5-point step, never the quoted 98%: e/e 0.80 -> 0.85, the 0.05 from the Bay and Black families in
 * proportion (E/e 0.16 -> 0.12, E/E 0.04 -> 0.03): about 85% Chestnut, 10.5% Bay family
 * and 4.5% Black. Silver: a 250-horse study of pale-maned Chestnuts (Moemke and others, 2013)
 * found two one-copy carriers and no visible Silver, so Z/n carriage takes one 5-point step down, 0.08 -> 0.03, never to the
 * quoted 0.8%. Agouti (so the derived mean 544), Grey, Dun, markings and modifiers do not move.
 *
 * Equoria-0x7zy (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: E_Extension e/e 0.85,
 * E/e 0.12, E/E 0.03. New contract: a second small step the same way, e/e 0.9, E/e 0.08, E/E 0.02, so about 90% Chestnut,
 * 7% Bay family and 3% Black before Grey. Silver, Agouti and Grey stay. Rabicano is out (Q-DESK-760; tested in
 * breedBatchSevenMarkingsCoatColors.test.mjs).
 *
 * Phenotype checks (real generator and namer): Chestnut shades, Bay shades, Black shades and the 6 Seal Brown shades are
 * checked within their family on forced-loci streams at 0.15 points; Silver shows only on a Bay, Black or Seal Brown base (Silver
 * Bay, Silver Black, Silver Seal) and never on Chestnut, and Silver Seal, the one seal brown modifier this profile can roll,
 * has its own named check. Every other seal brown modifier name the namer has (sealBrownModifierNames.mjs)
 * has its own never-rolls check. Roan, dun, buckskin, dunskin and cream modifiers cannot roll (no Rn, no Cr, nd1/nd2 only).
 * Documented cost: the shares still stay short of the reported 98% Chestnut base and 0.8% Silver; later steps await Stacey, since
 * the figures come from one program and one sample, not a studbook count.
 *
 * Drives the real generator with the real seed profile and fixed seeds. Expected values are hard-coded and nothing in the seed
 * is tuned to a seed.
 * Coverage table: EVERY family with a shadeBias entry in the seed (seven), measured by script for Equoria-0x7zy. Founder share
 * is the share of all starters (exact product of the seed weights); margin = tolerance / sampling deviation (sd) at the
 * expected share; worst is the largest deviation over five other seed sets (every seed + 11000 ... 55000; none failed).
 *   family        founder  stream (file)                 rolls      shade expected (%)                     tol   margin  worst
 *   Chestnut      87.300%  chestnut (Coat Colors)        1,700,000  29 / 22.4 / 12.8 / 7 / 14.4 / 14.4     0.15  4.31    0.072
 *   Bay            5.691%  bay (Coat Colors)             1,800,000  49 / 9 / 12 / 9 / 16 / 5 and Wild Bay  0.15  4.03    0.053
 *   Seal Brown     0.896%  seal (Coat Colors)              990,000  each of 6 shades 16.667                0.15  4.00    0.073
 *   Black          2.823%  black (Coat Colors)           1,800,000  50 / 50                                0.15  4.02    0.058
 *   Silver Bay     0.176%  silverBay (Shade Families)    1,800,000  light 30, standard 40, dark 30         0.15  4.11    0.055
 *   Silver Black   0.087%  silverBlack (Shade Families)  1,800,000  light 30, standard 40, dark 30         0.15  4.11    0.058
 *   Silver Seal    0.028%  silverSeal (Shade Families)   1,800,000  light 30, standard 40, dark 30         0.15  4.11    0.089
 * Whole-breed family shares (main stream, 260,000 rolls, tolerance 0.3): Chestnut 4.59, Bay 6.60, Black 9.24, Seal Brown
 * 16.24, Grey 8.97 sd; worst 0.077. Silver stream (250,000 forced-loci rolls, tolerance 0.3): Silver Bay 6.29,
 * Silver Black 8.79, Silver Seal 7.72 (0.15), Chestnut staying at 90 5.00 sd; worst 0.128. The whole-breed shares of the silver coats sit under the
 * 0.3 tolerance and could not fail, so the silver stream pins them.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 * Equoria-0x7zy: six even seal browns need 990,000 rolls (was 900,000) to keep the 0.15 tolerance at 4 sd.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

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
  seal: 990000,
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
const bayExtension = { 'E/e': 0.08, 'E/E': 0.02 };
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
  ['families', 'Chestnut', 'main', n => chestnutNames.includes(n), 87.3, familyCap],
  ['families', 'Bay', 'main', n => bayNames.includes(n), 5.6905, familyCap],
  ['families', 'Seal Brown', 'main', n => sealNames.includes(n), 0.8957, familyCap],
  ['families', 'Black', 'main', n => blackNames.includes(n), 2.8227, familyCap],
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
  ['silver', 'Silver Bay', 'silver', n => n === 'Silver Bay', 6.048, familyCap],
  ['silver', 'Silver Black', 'silver', n => n === 'Silver Black', 3, familyCap],
  ['silver', 'Silver Seal', 'silver', n => n === 'Silver Seal', 0.952, phenotypeCap],
  ['silver', 'Chestnut masks Silver (stays 90)', 'silver', n => chestnutNames.includes(n), 90, familyCap],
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

// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Silver Seal'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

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

  it('takes a second 5-point step toward Chestnut in the Extension weights and keeps Silver at its one step down', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.9, 'E/e': 0.08, 'E/E': 0.02 });
    const sum = Object.values(profile.alleleWeights.E_Extension).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(profile.alleleWeights.Z_Silver).toEqual({ 'n/n': 0.97, 'Z/n': 0.03 });
  });

  it('rolls Chestnut about 90% of starters (was 85%), never the quoted 98%', () => {
    expect(Math.abs(chestnut / rolls - 0.9)).toBeLessThan(tolerance);
  });

  it('rolls the Bay family about 7% and Black about 3%, each one proportional share lower than before', () => {
    expect(Math.abs(bayFamily / rolls - 0.07)).toBeLessThan(tolerance);
    expect(Math.abs(black / rolls - 0.03)).toBeLessThan(tolerance);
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

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, [rolled.main, rolled.seal, rolled.silverSeal].some(stream => stream.names.has(name))]).toEqual([
      name,
      false,
    ]);
  });
});
