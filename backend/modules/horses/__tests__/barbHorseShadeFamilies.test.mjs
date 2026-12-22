/**
 * Barb horse: shade weights of the smaller colour families (Equoria-1ipcy, fix round 3). Companion to
 * barbHorseCoatColors.test.mjs, which carries the full coverage table for every shadeBias family in the seed and the
 * whole-breed stream; this file runs the forced-loci streams of the Seal Brown, Bay Dun, Red Dun, Grulla, Red Roan and
 * Blue Roan families, split off to keep each file within about 90 s.
 *
 * Each family is under 5 per cent of founders, so its shades are read within the family on a stream that forces the
 * family's loci through the real generator and namer, at 0.15 points of the within-family share. A forced locus is one
 * pair, or a list of pairs that keep the seed's own relative weights. Each stream asserts its exact set of colour names
 * (so a wrong base, a missing shade or an extra shade fails) and is fixed by its seed (20261222 to 20261227); it passes
 * on five other seeds (checked by a scratch script, not committed). Shares are hard-coded percent of the family.
 * Red Roan: the engine rounds the stored 0.25, 0.15, 0.1, 0.2, 0.2, 0.1 to 3, 2, 1, 2, 2, 1 of 11 slots (coatShade.mjs,
 * the same rule for every breed), so the rolled shares are 27.27, 18.18, 9.09, 18.18, 18.18, 9.09 per cent.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
 */
import { describe, it, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Barb horse.txt');

const genotypePool = 5000;
const plainModifiers = { G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2', Cr_Cream: 'n/n' };
const blackBase = ['E/e', 'E/E'];
const dunPairs = ['D/nd1', 'D/nd2'];
const tolerance = 0.15;
const TIMEOUT = 25000;
const even = (names, percent) => Object.fromEntries(names.map(name => [`${name}|standard`, percent]));

// Forced-loci streams (see the coverage table in the header). A forced locus is one pair, or a list of pairs that
// keep the seed's own relative weights. Shares are percent of the family, hard-coded for this bead.
const familyStreams = [
  {
    key: 'seal',
    forced: { E_Extension: blackBase, A_Agouti: ['At/At', 'At/a'], Cr_Cream: 'n/n' },
    seed: 20261222,
    rolls: 1013000,
    shares: even(
      [
        'Standard Seal Brown',
        'Dark Seal Brown',
        'Light Seal Brown',
        'Black Seal Brown',
        'Mahogany Seal Brown',
        'Chocolate Seal Brown',
      ],
      16.6667,
    ),
  },
  {
    key: 'baydun',
    forced: { E_Extension: blackBase, A_Agouti: ['A/A', 'A/a', 'A/At'], D_Dun: dunPairs, Cr_Cream: 'n/n' },
    seed: 20261223,
    rolls: 1720000,
    shares: { 'Bay Dun|light': 30, 'Bay Dun|standard': 40, 'Bay Dun|dark': 30 },
  },
  {
    key: 'reddun',
    forced: { E_Extension: 'e/e', A_Agouti: 'a/a', D_Dun: dunPairs, Cr_Cream: 'n/n' },
    seed: 20261224,
    rolls: 1720000,
    shares: { 'Red Dun|light': 40, 'Red Dun|standard': 30, 'Red Dun|dark': 30 },
  },
  {
    key: 'grulla',
    forced: { E_Extension: blackBase, A_Agouti: 'a/a', D_Dun: dunPairs, Cr_Cream: 'n/n' },
    seed: 20261225,
    rolls: 1720000,
    shares: {
      'Grulla|light': 20,
      'Grulla|standard': 20,
      'Grulla|mouse': 20,
      'Grulla|slate': 20,
      'Grulla|dark': 20,
    },
  },
  {
    key: 'redroan',
    forced: { E_Extension: 'e/e', A_Agouti: 'a/a', Rn_Roan: 'Rn/rn', Cr_Cream: 'n/n' },
    seed: 20261226,
    rolls: 1420000,
    // 10-slot rounding of 0.45 / 0.35 / 0.2 gives 5, 4, 2 of 11 slots (see the header).
    shares: {
      'Red Roan|light': 45.4545,
      'Red Roan|standard': 36.3636,
      'Red Roan|dark': 18.1818,
    },
  },
  {
    key: 'blueroan',
    forced: { E_Extension: blackBase, A_Agouti: 'a/a', Rn_Roan: 'Rn/rn', Cr_Cream: 'n/n' },
    seed: 20261227,
    rolls: 1720000,
    shares: { 'Blue Roan|light': 40, 'Blue Roan|standard': 40, 'Blue Roan|dark': 20 },
  },
];

// Rolls the real generator and namer with the given loci fixed (every other locus rolls as the seed says).
const rollForced = (profile, { forced, seed, rolls: streamRolls }) => {
  const allowedAlleles = { ...profile.allowedAlleles };
  const alleleWeights = { ...profile.alleleWeights };
  for (const [locus, value] of Object.entries({ ...plainModifiers, ...forced })) {
    const pairs = Array.isArray(value) ? value : [value];
    for (const pair of pairs) {
      expect(profile.allowedAlleles[locus]).toContain(pair);
    }
    allowedAlleles[locus] = pairs;
    alleleWeights[locus] = Object.fromEntries(pairs.map(pair => [pair, profile.alleleWeights[locus][pair]]));
  }
  const forcedProfile = { ...profile, allowedAlleles, alleleWeights };
  const rng = seededRng(seed);
  // Real genotypes from the real generator (every other locus rolls as the seed says), then many real namer rolls on
  // them: the namer rolls each shade by the seed's shade weights, and generating a genotype costs ten times more.
  const pool = Array.from({ length: genotypePool }, () => generateGenotype(forcedProfile, rng));
  const forcedNames = new Map();
  for (let i = 0; i < streamRolls; i++) {
    const phenotype = calculateBreedPhenotype(pool[i % genotypePool], forcedProfile, rng);
    const label = `${phenotype.colorName}|${phenotype.shade}`;
    forcedNames.set(label, (forcedNames.get(label) ?? 0) + 1);
  }
  return forcedNames;
};

describe('Barb horse shade families under 5 per cent of founders (Equoria-1ipcy)', () => {
  const { profile, name } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Barb horse.txt');
  const near = (label, observed, expected, limit) =>
    expect([label, Math.abs(observed - expected) < limit]).toEqual([label, true]);

  it('is the Barb horse seed', () => {
    expect(name).toBe('Barb horse');
  });

  it.each(familyStreams.map(spec => [spec.key, spec]))(
    'rolls every %s shade within 0.15 points of its share of the family (forced-loci stream)',
    (key, spec) => {
      const counts = rollForced(profile, spec);
      const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
      expect(total).toBe(spec.rolls);
      expect([...counts.keys()].sort()).toEqual(Object.keys(spec.shares).sort());
      for (const [label, percent] of Object.entries(spec.shares)) {
        near(`${key} ${label}`, ((counts.get(label) ?? 0) / total) * 100, percent, tolerance);
      }
    },
    TIMEOUT,
  );
});
