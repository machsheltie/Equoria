/**
 * Mecklenburger: shade weights of the one-copy Cream families (Equoria-fa8nm, Q-DESK-681 A). Companion to
 * mecklenburgerCoatColors.test.mjs, which carries the coverage table and the whole-breed stream.
 *
 * Palomino (0.1232 per cent of founders), Buckskin (0.1901) and Smoky Black (0.0950) are far under 5 per cent, so each
 * family's shades are read within the family on a stream that forces the family's loci through the real generator and
 * namer, at 0.15 points of the within-family share. Rolls give 4.0 sampling deviations or more at 0.15 points (1,000,000
 * for a sixth, 1,340,000 for a quarter, 1,780,000 for a half). Each stream asserts its exact set of colour names (so a
 * wrong base, a missing shade or an extra shade fails) and is fixed by its seed (20261945 to 20261947); it passes on five
 * other seeds (checked by a scratch script, not committed). Shares are hard-coded percent of the family.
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
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Mecklenburger.txt');

const genotypePool = 5000;
const plainModifiers = { G_Gray: 'g/g', Rn_Roan: 'rn/rn', D_Dun: 'nd2/nd2', Cr_Cream: 'n/n' };
const tolerance = 0.15;
const TIMEOUT = 60000;
const even = (names, percent) => Object.fromEntries(names.map(name => [`${name}|standard`, percent]));

const familyStreams = [
  {
    key: 'palomino',
    forced: { E_Extension: 'e/e', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    seed: 20261945,
    rolls: 1000000,
    shares: even(
      [
        'Classic Palomino',
        'Golden Palomino',
        'Light Palomino',
        'Dark Palomino',
        'Chocolate Palomino',
        'Isabella Palomino',
      ],
      16.667,
    ),
  },
  {
    key: 'buckskin',
    forced: { E_Extension: 'E/e', A_Agouti: 'A/a', Cr_Cream: 'n/Cr' },
    seed: 20261946,
    rolls: 1340000,
    shares: even(['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'], 25),
  },
  {
    key: 'smoky',
    forced: { E_Extension: 'E/E', A_Agouti: 'a/a', Cr_Cream: 'n/Cr' },
    seed: 20261947,
    rolls: 1780000,
    shares: { 'Smoky Black|faded': 50, 'Smoky Black|rich chocolate': 50 },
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

describe('Mecklenburger one-copy Cream shade families (Equoria-fa8nm)', () => {
  const { profile, name } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Mecklenburger.txt');
  const near = (label, observed, expected, limit) =>
    expect([label, Math.abs(observed - expected) < limit]).toEqual([label, true]);

  it('is the Mecklenburger seed', () => {
    expect(name).toBe('Mecklenburger');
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
