/**
 * Heck horse founder colors (Equoria-1k5hh, Q-DESK-682 B). Targets are game estimates, never shown to players.
 *
 * Old contract (seed on master): A_Agouti a/a 0.50, A/a 0.28, A/A 0.096, A/At 0.048, At/At 0.006, At/a 0.07 with E_Extension
 * e/e 0.10, E/e 0.40, E/E 0.50 and every allele a true Dun (D/D, D/nd1, D/nd2). Every starter is a Dun: 45.00% Grulla,
 * 38.16% Bay Dun, 6.84% Seal Dun and 10.00% Red Dun, derived bayBlackDistribution mean 551.
 * New ruling (Q-DESK-682 B): the keeper accounts of the Sababurg and Knuell herds describe a reconstructed line selected toward
 * a mouse-grey (mouse-dun) body with dark points and a dorsal stripe, and Dot's audit (2026-12-12) finds the starters less
 * consistently mouse-dun than that target. So Grulla moves one 5-point step up, never to a quoted number: a/a 0.50 -> 0.5556,
 * the other five Agouti pairs scaled by 0.8888 (A/a 0.2489, A/A 0.0853, A/At 0.0427, At/At 0.0053, At/a 0.0622). The 5 points
 * come from the Bay Dun and Seal Dun families in proportion: 50.004% Grulla, 33.921% Bay Dun, 6.075% Seal Dun, Red Dun 10%
 * unchanged (no evidence it is too common); the derived mean follows the rule, 551 -> 552. Not done: no color is banned, no
 * herd-wide Dun dosage is inferred (the keeper accounts are not molecular counts), mouse-grey is not progressive Grey.
 * Documented cost: Grulla stays at half the starters and Bay Dun and Red Dun stay present, because the sources do not say
 * Bay Dun or Red Dun is absent; later steps and any attributed Bay Dun/Red Dun share await Stacey or Dot's research.
 * Seal Dun, the one seal brown modifier this profile rolls, has its own named check; it has a single shade (standard).
 * Every other seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 * Roan, buckskin, dunskin, silver and cream modifiers cannot roll (no Rn, Cr, Z; every starter is a Dun).
 *
 * Drives the real generator with the real seed profile and fixed seeds. Expected values are hard-coded and nothing in the seed
 * is tuned to a seed. What was measured (scratch run of the same stream code on 6 seed sets: these committed seeds and
 * 5 others, offsets +100, +2000, +30000, +400000, +5000000, every check passed on all 6; worst deviation 0.103 points):
 * Coverage table: EVERY family with a shadeBias entry in the seed (Grulla, Bay Dun, Red Dun, Seal Brown, whose rolled coat is
 * Seal Dun). Founder share is the share of all starters (exact product of the seed weights; none is under 5%, so no family
 * needs a rare-family stream); sd = sqrt(p x (1 - p) / rolls) at the expected share, in points; margin = tolerance / sd.
 *   family     founder  stream            rolls      shade expected (%)                 tol   sd      margin
 *   Grulla     50.004%  grulla (shades)   1,800,000  light, standard, mouse, slate,     0.15  0.0298  5.03
 *                                                    dark 20 each
 *   Bay Dun    33.921%  bayDun (shades)   1,800,000  light 30, standard 40, dark 30    0.15  0.0342  4.39
 *                                                                                              0.0365  4.11
 *   Red Dun    10.000%  redDun (shades)   1,800,000  light 40, standard 30,            0.15  0.0365  4.11
 *                                                    dark 30                                  0.0342  4.39
 *   Seal Dun    6.075%  sealDun (shades)  1,800,000  light 30, standard 40, dark 30    0.15  0.0342  4.39
 *                                                                                              0.0365  4.11
 * Old contract: Seal Dun had only its standard shade. New contract (Equoria-j6cg4, owner ruling 2026-12-22): every
 * shade of each color rolls, so Seal Dun takes the 30 / 40 / 30 of the other combined coats.
 * Whole-breed family shares (main stream, 500,000 whole-generator rolls, tolerance 0.3): Grulla 4.24, Bay Dun 4.48,
 * Red Dun 7.07, Seal Dun 8.88 sd. Whole file runs in about 40 s.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Heck horse.txt');

// BEGIN STREAMS (the seed-luck scratch check runs this block with other seeds)
// Phenotype streams (Equoria-1k5hh). Percents are hard-coded. Whole-breed family shares come from one whole-generator
// stream; within-family shade shares come from forced-loci streams: the family's base loci are forced (Extension, plus
// Agouti for Grulla, Bay Dun and Seal Dun), Dun still varies by its seed weights, and only the shade is rolled by the real
// phenotype code and namer. A shade is the phenotype `shade` field; the key of a count is "colorName|shade".
const phenotypeCap = 0.15;
const familyCap = 0.3;
const seeds = {
  genotypes: 20271301,
  main: 20271302,
  grulla: 20271303,
  bayDun: 20271304,
  redDun: 20271305,
  sealDun: 20271306,
};
const counts = {
  main: 500000,
  grulla: 1800000,
  bayDun: 1800000,
  redDun: 1800000,
  sealDun: 1800000,
};
const familyNames = ['Grulla', 'Bay Dun', 'Red Dun', 'Seal Dun'];
const extensionBay = { 'E/e': 0.4, 'E/E': 0.5 };
const streams = {
  grulla: { E_Extension: extensionBay, A_Agouti: { 'a/a': 1 } },
  bayDun: { E_Extension: extensionBay, A_Agouti: { 'A/a': 0.2489, 'A/A': 0.0853, 'A/At': 0.0427 } },
  redDun: { E_Extension: { 'e/e': 1 } },
  sealDun: { E_Extension: extensionBay, A_Agouti: { 'At/At': 0.0053, 'At/a': 0.0622 } },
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
const tally = (names, phenotype) => {
  const key = `${phenotype.colorName}|${phenotype.shade}`;
  names.set(key, (names.get(key) ?? 0) + 1);
};
// Whole breed: the real generator and namer for every roll.
const rollWholeBreed = (profile, seed, count) => {
  const rng = seededRng(seed);
  const names = new Map();
  for (let i = 0; i < count; i++) {
    tally(names, calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng));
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
    tally(names, calculateBreedPhenotype(genotype, loci, rng));
  }
  return { names, count };
};
const percentOf = ({ names, count }, list) =>
  ([...names].filter(([key]) => list(key)).reduce((sum, [, n]) => sum + n, 0) / count) * 100;
const inFamily = family => key => key.startsWith(`${family}|`);

const rollStreams = profile => ({
  main: rollWholeBreed(profile, seeds.main, counts.main),
  grulla: rollForcedLoci(profile, streams.grulla, seeds.grulla, counts.grulla),
  bayDun: rollForcedLoci(profile, streams.bayDun, seeds.bayDun, counts.bayDun),
  redDun: rollForcedLoci(profile, streams.redDun, seeds.redDun, counts.redDun),
  sealDun: rollForcedLoci(profile, streams.sealDun, seeds.sealDun, counts.sealDun),
});

// Every share check: [group, label, stream, which keys count, hard-coded expected percent, tolerance in points].
const shareChecks = [
  ['families', 'Grulla', 'main', inFamily('Grulla'), 50.004, familyCap],
  ['families', 'Bay Dun', 'main', inFamily('Bay Dun'), 33.921, familyCap],
  ['families', 'Red Dun', 'main', inFamily('Red Dun'), 10, familyCap],
  ['families', 'Seal Dun', 'main', inFamily('Seal Dun'), 6.075, familyCap],
  ['grulla', 'Grulla light', 'grulla', k => k === 'Grulla|light', 20, phenotypeCap],
  ['grulla', 'Grulla standard', 'grulla', k => k === 'Grulla|standard', 20, phenotypeCap],
  ['grulla', 'Grulla mouse', 'grulla', k => k === 'Grulla|mouse', 20, phenotypeCap],
  ['grulla', 'Grulla slate', 'grulla', k => k === 'Grulla|slate', 20, phenotypeCap],
  ['grulla', 'Grulla dark', 'grulla', k => k === 'Grulla|dark', 20, phenotypeCap],
  ['bayDun', 'Bay Dun light', 'bayDun', k => k === 'Bay Dun|light', 30, phenotypeCap],
  ['bayDun', 'Bay Dun standard', 'bayDun', k => k === 'Bay Dun|standard', 40, phenotypeCap],
  ['bayDun', 'Bay Dun dark', 'bayDun', k => k === 'Bay Dun|dark', 30, phenotypeCap],
  ['redDun', 'Red Dun light', 'redDun', k => k === 'Red Dun|light', 40, phenotypeCap],
  ['redDun', 'Red Dun standard', 'redDun', k => k === 'Red Dun|standard', 30, phenotypeCap],
  ['redDun', 'Red Dun dark', 'redDun', k => k === 'Red Dun|dark', 30, phenotypeCap],
  ['sealDun', 'Seal Dun light', 'sealDun', k => k === 'Seal Dun|light', 30, phenotypeCap],
  ['sealDun', 'Seal Dun standard', 'sealDun', k => k === 'Seal Dun|standard', 40, phenotypeCap],
  ['sealDun', 'Seal Dun dark', 'sealDun', k => k === 'Seal Dun|dark', 30, phenotypeCap],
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
const rollingSealModifierNames = ['Seal Dun'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Heck horse seed (Equoria-1k5hh)', () => {
  let profile;
  let breedName;
  let offList = 0;

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Heck horse.txt'));
    const rng = seededRng(seeds.genotypes);
    for (let i = 0; i < 20000; i++) {
      const genotype = generateGenotype(profile, rng);
      for (const [locus, pair] of Object.entries(genotype)) {
        if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
          offList++;
        }
      }
    }
  }, 30000);

  it('reads its own seed file: the parsed breed name is exactly Heck horse, and only listed genotypes roll', () => {
    expect(breedName).toBe('Heck horse');
    expect(offList).toBe(0);
  });

  it('takes one 5-point step toward Grulla in the Agouti weights, and the derived mean follows the rule', () => {
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.5556,
      'A/a': 0.2464,
      'A/A': 0.0844,
      'A/At': 0.0427,
      'At/At': 0.0053,
      'At/a': 0.0622,
      'A+/A': 0.0009,
      'A+/a': 0.0025,
    });
    const sum = Object.values(profile.alleleWeights.A_Agouti).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
    expect(profile.appearanceTendencyMeans.bayBlackDistribution).toEqual({ value: 550, status: 'derived' });
  });

  it('leaves Extension, Dun, Grey, the other genes, shade shares, markings and modifiers unchanged', () => {
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1, 'E/e': 0.4, 'E/E': 0.5 });
    expect(profile.alleleWeights.D_Dun).toEqual({ 'D/D': 0.5, 'D/nd1': 0.25, 'D/nd2': 0.25 });
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.Z_Silver).toEqual(['n/n']);
    expect(profile.shadeBias.Grulla).toEqual({ light: 0.2, standard: 0.2, mouse: 0.2, slate: 0.2, dark: 0.2 });
    expect(profile.shadeBias['Bay Dun']).toEqual({ light: 0.3, standard: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Red Dun']).toEqual({ light: 0.4, standard: 0.3, dark: 0.3 });
    expect(profile.markingBias.face).toEqual({ none: 0.75, star: 0.15, strip: 0.05, blaze: 0, snip: 0.05 });
    expect(profile.markingBias.legsGeneralProbability).toBe(0.1);
    expect(profile.booleanModifiersPrevalence).toEqual({ sooty: 0.2, flaxen: 0, pangare: 0.2, rabicano: 0.03 });
  });
});

describe('Heck horse phenotypes: dun families, shades and seal brown modifiers (Equoria-1k5hh)', () => {
  let profile;
  let rolled;
  let measured;

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Heck horse.txt'));
    rolled = rollStreams(profile);
    measured = measureShares(rolled);
  }, 120000);

  it('rolls only the four dun coats (Grulla, Bay Dun, Red Dun, Seal Dun): every starter is a true dun', () => {
    const unknown = [...rolled.main.names.keys()].filter(key => !familyNames.some(family => inFamily(family)(key)));
    expect(unknown).toEqual([]);
  });

  it('rolls each family at its share of the whole breed (Grulla 50.004, Bay Dun 33.921, Red Dun 10, Seal Dun 6.075)', () => {
    expect(failuresIn(measured, 'families')).toEqual([]);
  });

  it('rolls the Grulla shades within the Grulla family (light, standard, mouse, slate, dark 20 each)', () => {
    expect(failuresIn(measured, 'grulla')).toEqual([]);
    expect([...rolled.grulla.names.keys()].sort()).toEqual([
      'Grulla|dark',
      'Grulla|light',
      'Grulla|mouse',
      'Grulla|slate',
      'Grulla|standard',
    ]);
  });

  it('rolls the Bay Dun shades within the Bay Dun family (light 30, standard 40, dark 30)', () => {
    expect(failuresIn(measured, 'bayDun')).toEqual([]);
    expect([...rolled.bayDun.names.keys()].sort()).toEqual(['Bay Dun|dark', 'Bay Dun|light', 'Bay Dun|standard']);
  });

  it('rolls the Red Dun shades within the Red Dun family (light 40, standard 30, dark 30)', () => {
    expect(failuresIn(measured, 'redDun')).toEqual([]);
    expect([...rolled.redDun.names.keys()].sort()).toEqual(['Red Dun|dark', 'Red Dun|light', 'Red Dun|standard']);
  });

  it('names the seal brown base Seal Dun, the one seal brown modifier this profile rolls, in all three shades', () => {
    expect(failuresIn(measured, 'sealDun')).toEqual([]);
    expect([...rolled.sealDun.names.keys()].sort()).toEqual(['Seal Dun|dark', 'Seal Dun|light', 'Seal Dun|standard']);
    expect(rolled.main.names.get('Seal Dun|standard')).toBeGreaterThan(0);
  });

  it('never rolls a seal brown modifier the breed has no gene for (roan, buckskin, dunskin, silver, cream), checked by name', () => {
    const absent = [
      'Seal Brown Roan',
      'Seal Buckskin',
      'Seal Brown Dunskin',
      'Silver Seal',
      'Seal Perlino',
      'Seal Brown',
    ];
    for (const modifier of absent) {
      expect([
        modifier,
        [rolled.main, rolled.sealDun].some(stream =>
          [...stream.names.keys()].some(key => key.startsWith(`${modifier}|`)),
        ),
      ]).toEqual([modifier, false]);
    }
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([
      name,
      [rolled.main, rolled.sealDun].some(stream => [...stream.names.keys()].some(key => key.startsWith(`${name}|`))),
    ]).toEqual([name, false]);
  });
});
// Named for one wide run, never to land (Equoria-dklvd.2).
