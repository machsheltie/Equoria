/**
 * Coldblood Trotter founder coat colors (Equoria-4tzfe, redone as one step in Equoria-wumgt).
 *
 * Original contract (seed before 4tzfe): Bay family 45.5, Chestnut 35, Black 19.5. 4tzfe swapped
 * Black and Chestnut (Black 35, Chestnut 19.5), a 15.5-point jump. Owner Q-DESK-682 B withdrew the
 * swap: move only in the direction the research shows, in small fixed steps, never to a quoted number.
 * The cited Norwegian-Swedish trotter breeding plan (p. 4) ranks Bay/Brown, then Black, then Chestnut.
 * Current contract: one 5-point step from the original: Bay family 45.5 (unchanged), Black 24.5
 * (+5), Chestnut 30 (-5).
 *
 * Documented cost (Q-DESK-682 B): Chestnut (30) still sits above Black (24.5), against the plan's
 * order. That is expected after one step and is not a defect; the plan publishes no percentages, so
 * no quoted number is the target. The ranking check below asserts the Bay family leads and that
 * Chestnut stays above Black by the step.
 *
 * Targets are hard-coded percentages of the whole breed. The Bay family splits into Seal Brown
 * (At/At and At/a with E_, 6.503) and Bay (38.997 = 45.5 less that, the Q-DESK-672 At split kept
 * in proportion). The seed has no dun, roan, cream, silver, gray or pinto allele pair, so no
 * seal brown modifier coat may ever roll;
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 *
 * Streams, each on its own fixed arbitrary seed (the bead date and the days after it, not selected
 * from a scan). Each is sized so its tolerance is at least about 4 standard deviations of the
 * sampling error: family 0.3 points on 450,000 rolls of the real seed profile (error 0.074 at
 * 45.5 percent); shade 0.15 points on forced-loci streams that fix the base color and roll only the
 * shade (Bay 260,000, Black 240,000, Chestnut 160,000, Seal Brown 5,000 rolls). Shade shares are
 * reported as points of the whole breed: share within the family times the family percent.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Coldblood Trotter.txt', import.meta.url);
const familyRolls = 450000;
const familySeed = 20261211;
// Forced-loci shade streams: base color fixed, only the shade rolls. Share within family x family percent.
const shadeStreams = [
  // The bay stream forces A/A, so it rolls the plain shades: 38.997 less the 0.336 that is Wild Bay.
  { id: 'Bay', rolls: 275000, seed: 20261212, e: { 'E/E': 1 }, a: { 'A/A': 1 }, familyPercent: 38.661 },
  { id: 'Black', rolls: 240000, seed: 20261213, e: { 'E/E': 1 }, a: { 'a/a': 1 }, familyPercent: 24.5 },
  { id: 'Chestnut', rolls: 160000, seed: 20261214, e: { 'e/e': 1 }, a: { 'a/a': 1 }, familyPercent: 30 },
  { id: 'Seal Brown', rolls: 5000, seed: 20261215, e: { 'E/E': 1 }, a: { 'At/a': 1 }, familyPercent: 6.503 },
];
const familyTolerance = 0.3;
const shadeTolerance = 0.15;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealNames = [
  'Standard Seal Brown',
  'Light Seal Brown',
  'Dark Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Buckskin', 'Seal Brown Dunskin'];

// Family targets, percent of the whole breed.
const familyTargets = [
  { label: 'Bay family', names: [...bayNames, ...sealNames], percent: 45.5 },
  { label: 'Black', names: blackNames, percent: 24.5 },
  { label: 'Chestnut', names: chestnutNames, percent: 30 },
  { label: 'Seal Brown', names: sealNames, percent: 6.503 },
];

// Shade targets, percent of the whole breed, with the family percent and shadeBias key that set them.
const shadeTargets = [
  { names: ['Standard Bay'], percent: 18.9439, family: 'Bay', key: 'standard', familyPercent: 38.661 },
  { names: ['Golden Bay'], percent: 3.4795, family: 'Bay', key: 'light', familyPercent: 38.661 },
  { names: ['Blood Bay'], percent: 4.6393, family: 'Bay', key: 'blood', familyPercent: 38.661 },
  { names: ['Copper Bay'], percent: 3.4795, family: 'Bay', key: 'copper', familyPercent: 38.661 },
  { names: ['Mahogany Bay'], percent: 6.1858, family: 'Bay', key: 'dark', familyPercent: 38.661 },
  { names: ['Honey Bay'], percent: 1.9331, family: 'Bay', key: 'honey', familyPercent: 38.661 },
  { names: ['Standard Chestnut'], percent: 8.7, family: 'Chestnut', key: 'standard', familyPercent: 30 },
  { names: ['Red Chestnut'], percent: 9.6, family: 'Chestnut', key: 'medium', familyPercent: 30 },
  { names: ['Light Chestnut'], percent: 3.3, family: 'Chestnut', key: 'light', familyPercent: 30 },
  { names: ['Golden Chestnut'], percent: 2.1, family: 'Chestnut', key: 'golden', familyPercent: 30 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 6.3, family: 'Chestnut', key: 'dark', familyPercent: 30 },
  { names: ['Nonfading Black'], percent: 12.25, family: 'Black', key: 'standard', familyPercent: 24.5 },
  { names: ['Fading Black'], percent: 12.25, family: 'Black', key: 'faded', familyPercent: 24.5 },
  ...[
    ['Standard Seal Brown', 'standard'],
    ['Light Seal Brown', 'light'],
    ['Dark Seal Brown', 'dark'],
    ['Black Seal Brown', 'black'],
    ['Mahogany Seal Brown', 'mahogany'],
    ['Chocolate Seal Brown', 'chocolate'],
  ].map(([name, key]) => ({
    names: [name],
    percent: 6.503 / 6,
    family: 'Seal Brown',
    key,
    familyPercent: 6.4964,
  })),
];

function roll(profile, seed, rolls) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of [
      'isAppaloosa',
      'isWhite',
      'hasTobiano',
      'hasFrameOvero',
      'hasSabino',
      'hasSplash',
      'isBrindle',
    ]) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, rolls };
}

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Coldblood Trotter coat colors (Equoria-4tzfe, Equoria-wumgt)', () => {
  let name;
  let profile;
  let familyStream;
  const shadeStreamsById = {};
  const allStreams = () => [familyStream, ...Object.values(shadeStreamsById)];

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Coldblood Trotter.txt'));
    familyStream = roll(profile, familySeed, familyRolls);
    for (const { id, rolls, seed, e, a } of shadeStreams) {
      const forced = JSON.parse(JSON.stringify(profile));
      forced.alleleWeights.E_Extension = e;
      forced.alleleWeights.A_Agouti = a;
      shadeStreamsById[id] = roll(forced, seed, rolls);
    }
  }, 80000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance, familyPercent = 100) =>
    expect([names, Math.abs(share(stream, names) * familyPercent - percent) < tolerance]).toEqual([names, true]);

  it('reads the Coldblood Trotter seed and pins the one-step base weights', () => {
    expect(name).toBe('Coldblood Trotter');
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.3, 'E/e': 0.4523, 'E/E': 0.2477 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.35,
      'A/a': 0.3309,
      'A/A': 0.1471,
      'A+/A': 0.0015,
      'A+/a': 0.0033,
      'A/At': 0.0743,
      'At/At': 0.0093,
      'At/a': 0.0836,
    });
  });

  it('rolls only the named bay, seal brown, chestnut and black coats, with no pattern flags', () => {
    for (const stream of allStreams()) {
      const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames]);
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('never rolls a modifier on the seal brown base', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, allStreams().some(stream => stream.counts.has(modifier))]).toEqual([modifier, false]);
    }
  });

  it('rolls Bay family 45.5, Chestnut 30 and Black 24.5, Bay leading and Chestnut still above Black', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyTolerance);
    }
    // The forced bay stream carries no A+ allele, so Wild Bay is checked here and never rolls there.
    near(familyStream, ['Wild Bay'], 0.336, 0.06);
    expect(shadeStreamsById.Bay.counts.has('Wild Bay')).toBe(false);
    const [bay, black, chestnut] = [familyTargets[0], familyTargets[1], familyTargets[2]].map(({ names }) =>
      share(familyStream, names),
    );
    expect(bay).toBeGreaterThan(chestnut);
    expect(chestnut).toBeGreaterThan(black);
  });

  it('rolls each forced base color only as coats of its own family', () => {
    const families = { Bay: bayNames, Black: blackNames, Chestnut: chestnutNames, 'Seal Brown': sealNames };
    for (const [id, names] of Object.entries(families)) {
      expect([id, [...shadeStreamsById[id].counts.keys()].filter(coat => !names.includes(coat))]).toEqual([id, []]);
    }
  });

  it('rolls every shade at its share of the whole breed', () => {
    for (const { names, percent, family, familyPercent } of shadeTargets) {
      near(shadeStreamsById[family], names, percent, shadeTolerance, familyPercent);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeTargets) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * familyPercent - base);
      });
      expect([names, shadeTolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, allStreams().some(stream => stream.counts.has(name))]).toEqual([name, false]);
  });
});
