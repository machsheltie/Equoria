/**
 * Black Forest Horse Silver shade families (Equoria-gfn41, fix round 3). Targets are game estimates, never shown to players.
 *
 * The seed's shadeBias lists seven families: Chestnut, Bay, Seal Brown, Black, Silver Bay, Silver Black and Silver Seal. The first four are
 * pinned in blackForestHorseCoatColors.test.mjs. Silver Bay (light 0.3, standard 0.4, dark 0.3) and Silver Black
 * (light 0.3, standard 0.4, dark 0.3; Equoria-rm07z) roll in the phenotype `shade` field (their colorName stays Silver Bay / Silver Black), and are
 * pinned here. Both are rarer than 0.3% of founders (Silver is Z/n in 3% of starters, only on a Bay or Black base, masked by
 * Chestnut and Grey), so each shade is checked as a share of its own family on a forced-loci stream: Silver and the base are
 * forced, only the shade is rolled by the real generator code and namer, tolerance 0.15 points of the within-family share.
 *
 * Equoria-0x7zy (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: E/e 0.12, E/E 0.03 on the
 * forced streams. New contract: E/e 0.08, E/E 0.02, the seed's weights after a second chestnut step. No expected share moves. The Silver Seal shades, unchecked until now, are
 * checked too (0.3 / 0.4 / 0.3, on their own forced stream).
 *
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

// BEGIN STREAMS (the seed-luck scratch check runs this block with other seeds)
const shadeCap = 0.15;
const seeds = { silverBay: 20261241, silverBlack: 20261242, silverSeal: 20261243 };
const counts = { silverBay: 1800000, silverBlack: 1800000, silverSeal: 1800000 };
const bayExtension = { 'E/e': 0.08, 'E/E': 0.02 };
const noGrey = { G_Gray: { 'g/g': 1 } };
const silverCarrier = { Z_Silver: { 'Z/n': 1 } };
const streams = {
  silverBay: {
    E_Extension: bayExtension,
    A_Agouti: { 'A/A': 0.1792, 'A/a': 0.336, 'A/At': 0.0896 },
    ...noGrey,
    ...silverCarrier,
  },
  silverBlack: { E_Extension: bayExtension, A_Agouti: { 'a/a': 1 }, ...noGrey, ...silverCarrier },
  silverSeal: {
    E_Extension: bayExtension,
    A_Agouti: { 'At/At': 0.0112, 'At/a': 0.084 },
    ...noGrey,
    ...silverCarrier,
  },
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
// Forced loci: the genotype keeps every locus of a real generated genotype; only loci that still have more than one
// weighted pair are drawn (by their weights), then the real phenotype code rolls the shade and names the coat.
const rollForcedShades = (profile, forced, seed, count) => {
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
  const colors = new Map();
  const shades = new Map();
  for (let i = 0; i < count; i++) {
    const genotype = { ...template };
    for (const [locus, cumulative] of draws) {
      const r = rng();
      genotype[locus] = (cumulative.find(([, upTo]) => r < upTo) ?? cumulative[cumulative.length - 1])[0];
    }
    const phenotype = calculateBreedPhenotype(genotype, loci, rng);
    colors.set(phenotype.colorName, (colors.get(phenotype.colorName) ?? 0) + 1);
    shades.set(phenotype.shade, (shades.get(phenotype.shade) ?? 0) + 1);
  }
  return { colors, shades, count };
};
const rollStreams = profile => ({
  silverBay: rollForcedShades(profile, streams.silverBay, seeds.silverBay, counts.silverBay),
  silverBlack: rollForcedShades(profile, streams.silverBlack, seeds.silverBlack, counts.silverBlack),
  silverSeal: rollForcedShades(profile, streams.silverSeal, seeds.silverSeal, counts.silverSeal),
});
// Every shade check: [stream, color, shade, hard-coded expected percent of the family, tolerance in points].
const shadeChecks = [
  ['silverBay', 'Silver Bay', 'light', 30, shadeCap],
  ['silverBay', 'Silver Bay', 'standard', 40, shadeCap],
  ['silverBay', 'Silver Bay', 'dark', 30, shadeCap],
  ['silverBlack', 'Silver Black', 'light', 30, shadeCap],
  ['silverBlack', 'Silver Black', 'standard', 40, shadeCap],
  ['silverBlack', 'Silver Black', 'dark', 30, shadeCap],
  ['silverSeal', 'Silver Seal', 'light', 30, shadeCap],
  ['silverSeal', 'Silver Seal', 'standard', 40, shadeCap],
  ['silverSeal', 'Silver Seal', 'dark', 30, shadeCap],
];
const measureShades = rolled =>
  shadeChecks.map(([stream, color, shade, expected, cap]) => {
    const { shades, count } = rolled[stream];
    const got = ((shades.get(shade) ?? 0) / count) * 100;
    return { stream, color, shade, expected, got, cap, deviation: Math.abs(got - expected) };
  });
// END STREAMS

describe('Black Forest Horse Silver Bay, Silver Black and Silver Seal shades (Equoria-gfn41)', () => {
  let rolled;
  let measured;

  beforeAll(() => {
    const { name, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Black Forest Horse.txt');
    expect(name).toBe('Black Forest Horse');
    rolled = rollStreams(profile);
    measured = measureShades(rolled);
  }, 60000);

  it('names every forced Silver Bay, Silver Black and Silver Seal roll by its own name', () => {
    expect([...rolled.silverBay.colors.keys()]).toEqual(['Silver Bay']);
    expect([...rolled.silverBlack.colors.keys()]).toEqual(['Silver Black']);
    expect([...rolled.silverSeal.colors.keys()]).toEqual(['Silver Seal']);
  });

  it('rolls only the three shades of each silver color', () => {
    expect([...rolled.silverBay.shades.keys()].sort()).toEqual(['dark', 'light', 'standard']);
    expect([...rolled.silverBlack.shades.keys()].sort()).toEqual(['dark', 'light', 'standard']);
    expect([...rolled.silverSeal.shades.keys()].sort()).toEqual(['dark', 'light', 'standard']);
  });

  it('rolls the Silver Bay shades within the family (light 30, standard 40, dark 30)', () => {
    const failures = measured
      .filter(check => check.stream === 'silverBay' && !(check.deviation < check.cap))
      .map(check => `${check.shade}: got ${check.got.toFixed(3)}, expected ${check.expected}, cap ${check.cap}`);
    expect(failures).toEqual([]);
  });

  it('rolls the Silver Seal shades within the family (light 30, standard 40, dark 30)', () => {
    const failures = measured
      .filter(check => check.stream === 'silverSeal' && !(check.deviation < check.cap))
      .map(check => `${check.shade}: got ${check.got.toFixed(3)}, expected ${check.expected}, cap ${check.cap}`);
    expect(failures).toEqual([]);
  });

  it('rolls the Silver Black shades within the family (light 30, standard 40, dark 30)', () => {
    const failures = measured
      .filter(check => check.stream === 'silverBlack' && !(check.deviation < check.cap))
      .map(check => `${check.shade}: got ${check.got.toFixed(3)}, expected ${check.expected}, cap ${check.cap}`);
    expect(failures).toEqual([]);
  });
});
