/**
 * Deliboz coat colors (Equoria-rfoye; correction Equoria-l0o4v, owner ruling Q-DESK-942 A, 2026-12-18). Every share is a
 * game estimate, never an observation and never shown to players.
 *
 * Old contract (Equoria-rfoye): E/E only, so no chestnut at all. As shares of ALL horses: Gray 58, Black 16.002, Seal Brown
 * 3.3936, Bay 22.6044 (the bead's Bay 26 and Black 16, the seal brown part being 20% of the A copies, Q-DESK-672).
 * New contract (Q-DESK-942 A, rare-founder rate Q-DESK-681; evidence: the Dilbazi breeders' account and Aliyev's research
 * list chestnut among Deliboz appearances): a Deliboz may be born chestnut as a very rare roll, about 1 in 200 starter
 * horses, so E_Extension is E/E 0.988 and e/e 0.012 (carved proportionally from the rest). Gray (G/g 0.58) hides the base
 * coat, so a chestnut horse shows chestnut only when it is not gray: 0.42 x 0.012 = 0.504 of ALL horses SHOW chestnut,
 * about 1 in 198 (the first draft, e/e 0.005, showed only 0.21, about 1 in 476; review 1 of l0o4v). No chestnut shade weights (no shade evidence), so it
 * rolls the standard shade. Hard-coded percents of ALL horses, from the exact enumeration of the loci through the real namer
 * (gray 0.58, E/E 0.988, a/a 0.381, At/At + At/a 0.0808, the rest of the A weights bay):
 *   Gray 58   Black 15.81   Seal Brown 3.3529   Bay 22.3331   Chestnut 0.504   (the genotype e/e is 1.2 of ALL horses)
 * Gaited since Q-DESK-671 B (2026-12-14); the coat loci are unaffected. Wild Bay has no shade weight (no sourced evidence).
 * Seal brown has no modifier here (no roan, dun, cream or pinto genes), so no Seal Brown Roan, Seal Dun, Seal Buckskin or
 * Seal Brown Dunskin ever names a horse; the whole-stream scan checks every name.
 *
 * Streams (every size and seed is a hard-coded constant; the sizing test fails below a literal 4 sampling deviations):
 *   whole breed   450,000 horses through the real generator and namer (seeds 20261221 genotype, 20261222 shade)
 *   forced shades one forced-loci stream per shade family, the engine's own selectShade roll, plus a lockstep of 20,000
 *                 real horses (real generator, real namer) against a twin of the same seed
 * Coverage table (family, founder share of ALL horses, stream, rolls, tolerance in points of ALL horses, every one at
 * 4.2 sampling deviations or less than the cap):
 *   family                     share     stream             rolls      tolerance
 *   Gray                       58        whole              450,000    0.30
 *   Bay (plain)                22.3331   whole              450,000    0.30
 *   Black                      15.81     whole              450,000    0.30
 *   Seal Brown (plain)         3.3529    whole              450,000    0.30
 *   Chestnut (Standard)        0.504     whole              450,000    4.2 sd, about 0.044
 *   Genotype e/e               1.2       whole              450,000    4.2 sd, about 0.069
 *   Bay shades (6)             1.12-10.94  forced Bay       300,000    0.15 or 4.2 sd
 *   Black shades (2)           3.64-12.17  forced Black     200,000    0.15 or 4.2 sd
 *   Seal Brown shades (7)      0.4790 each forced Seal Brown 40,000    4.2 sd, about 0.03
 *   Chestnut                   standard only (no shadeBias entry): the lockstep names every forced horse
 * Seeds (arbitrary, fixed before any run): 20261221-20261226. Measured by scratch script on five other seeds (11, 222, 3333, 44444, 555555): worst deviation 2.74
 * sampling deviations (whole stream) and 2.30 (forced streams), inside the 4.2 deviation tolerances.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Deliboz.txt');
const wholeSeed = 20261221;
const wholeRolls = 450000;
const lockstepRolls = 20000;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const blackNames = ['Nonfading Black', 'Fading Black'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const knownNames = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'isBrindle',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isRoan',
];

// Exact percents of ALL horses (hard-coded, never read from the seed).
const exact = { gray: 58, bay: 22.3331, black: 15.81, sealBrown: 3.3529, chestnut: 0.504, genotypeChestnut: 1.2 };

const familyChecks = [
  { label: 'bay (plain)', names: bayNames, percent: exact.bay, cap: familyCap },
  { label: 'black', names: blackNames, percent: exact.black, cap: familyCap },
  { label: 'seal brown (plain)', names: sealBrownNames, percent: exact.sealBrown, cap: familyCap },
  { label: 'chestnut (Standard)', names: chestnutNames, percent: exact.chestnut, cap: familyCap },
];

// One forced-loci stream per shade family: the loci that make every horse of the family (gray off), the family's share
// of ALL horses, the rolls, and each shade key with its whole-breed share and the name the namer gives it.
const forcedStreams = [
  {
    family: 'Bay',
    rolls: 300000,
    seed: 20261223,
    loci: { G_Gray: 'g/g', E_Extension: 'E/E', A_Agouti: 'A/A' },
    familyPercent: exact.bay,
    shades: {
      standard: { names: ['Standard Bay'], percent: 10.9432 },
      light: { names: ['Golden Bay'], percent: 2.01 },
      blood: { names: ['Blood Bay'], percent: 2.68 },
      copper: { names: ['Copper Bay'], percent: 2.01 },
      dark: { names: ['Mahogany Bay'], percent: 3.5733 },
      honey: { names: ['Honey Bay'], percent: 1.1167 },
    },
  },
  {
    family: 'Black',
    rolls: 200000,
    seed: 20261224,
    loci: { G_Gray: 'g/g', E_Extension: 'E/E', A_Agouti: 'a/a' },
    familyPercent: exact.black,
    shades: {
      standard: { names: ['Nonfading Black'], percent: 12.1737 },
      faded: { names: ['Fading Black'], percent: 3.6363 },
    },
  },
  {
    family: 'Seal Brown',
    rolls: 40000,
    seed: 20261225,
    loci: { G_Gray: 'g/g', E_Extension: 'E/E', A_Agouti: 'At/At' },
    familyPercent: exact.sealBrown,
    shades: {
      standard: { names: ['Standard Seal Brown'], percent: 0.5588 },
      dark: { names: ['Dark Seal Brown'], percent: 0.5588 },
      light: { names: ['Light Seal Brown'], percent: 0.5588 },
      black: { names: ['Black Seal Brown'], percent: 0.5588 },
      mahogany: { names: ['Mahogany Seal Brown'], percent: 0.5588 },
      chocolate: { names: ['Chocolate Seal Brown'], percent: 0.5588 },
    },
  },
];

const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const wholeTolerance = (percent, cap) => Math.min(cap, sigmas * sampleDeviation(percent, wholeRolls));
const forcedDeviation = (stream, shade) =>
  (sampleDeviation((shade.percent / stream.familyPercent) * 100, stream.rolls) * stream.familyPercent) / 100;
const forcedTolerance = (stream, shade) => Math.min(shadeCap, sigmas * forcedDeviation(stream, shade));

function rollWhole(profile) {
  const genotypeRng = seededRng(wholeSeed);
  const phenotypeRng = seededRng(wholeSeed + 1);
  const counts = new Map();
  const flags = new Set();
  let grays = 0;
  let eeGenotypes = 0;
  let offList = 0;
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    if (genotype.E_Extension === 'e/e') {
      eeGenotypes++;
    }
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isGrey) {
      grays++;
      continue;
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, grays, eeGenotypes, offList };
}

// The family's shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family
// (real generator, real namer) against a twin of the same seed: the namer's colour name is the one the roll names.
function rollForced(profile, stream) {
  const rollRng = seededRng(stream.seed);
  const tallies = new Map();
  for (let i = 0; i < stream.rolls; i++) {
    const shade = selectShade(stream.family, profile.shadeBias, 0, rollRng);
    tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
  }
  const namerRng = seededRng(stream.seed);
  const twinRng = seededRng(stream.seed);
  const genotypeRng = seededRng(stream.seed + 1000);
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...stream.loci };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    const shade = selectShade(stream.family, profile.shadeBias, 0, twinRng);
    if (!(stream.shades[shade]?.names ?? []).includes(phenotype.colorName)) {
      mismatches++;
    }
  }
  return { tallies, mismatches };
}

// Chestnut has no shade table: every forced chestnut horse (gray off, e/e, any A) is Standard Chestnut.
function nameForcedChestnut(profile) {
  const rng = seededRng(wholeSeed + 7);
  const genotypeRng = seededRng(wholeSeed + 8);
  const names = new Set();
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), G_Gray: 'g/g', E_Extension: 'e/e' };
    names.add(calculateBreedPhenotype(genotype, profile, rng).colorName);
  }
  return names;
}

describe('Deliboz coat colors (Equoria-rfoye, Equoria-l0o4v, Q-DESK-942 A)', () => {
  let breedName;
  let profile;
  let whole;
  let chestnutNamed;
  const forced = new Map();

  beforeAll(() => {
    ({ profile, name: breedName } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Deliboz.txt'));
    whole = rollWhole(profile);
    chestnutNamed = nameForcedChestnut(profile);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 600000);

  const wholeShare = names => names.reduce((sum, name) => sum + (whole.counts.get(name) ?? 0), 0) / wholeRolls;

  it('is the Deliboz seed', () => {
    expect(breedName).toBe('Deliboz');
    expect(readFileSync(breedFile, 'utf8')).toContain("('Deliboz', 'Gaited'");
  });

  it('rolls the coat families near their exact shares of ALL horses: gray 58, bay 22.33, black 15.81, seal brown 3.35', () => {
    expect(Math.abs((whole.grays / wholeRolls) * 100 - exact.gray)).toBeLessThan(wholeTolerance(exact.gray, familyCap));
    for (const { label, names, percent, cap } of familyChecks) {
      expect([label, Math.abs(wholeShare(names) * 100 - percent) < wholeTolerance(percent, cap)]).toEqual([
        label,
        true,
      ]);
    }
  });

  it('rolls the rare chestnut: genotype e/e 1.2 of ALL horses, 0.504 shown (not gray); halving or doubling fails', () => {
    const eePercent = (whole.eeGenotypes / wholeRolls) * 100;
    expect(Math.abs(eePercent - exact.genotypeChestnut)).toBeLessThan(
      wholeTolerance(exact.genotypeChestnut, familyCap),
    );
    expect(wholeTolerance(exact.genotypeChestnut, familyCap)).toBeLessThan(0.1);
    expect(wholeTolerance(exact.chestnut, familyCap)).toBeLessThan(0.1);
    // gray hides the base coat: the shown chestnut is the share of e/e horses that are not gray (0.42 x 0.012)
    expect(0.42 * 0.012 * 100).toBeCloseTo(exact.chestnut, 6);
  });

  it('names every forced chestnut horse with one of the six chestnut shades (Equoria-j6cg4; before, Standard only)', () => {
    expect([...chestnutNamed].sort()).toEqual([...chestnutNames].sort());
    expect(profile.shadeBias.Chestnut).toEqual({ standard: 0.29, medium: 0.32, light: 0.11, golden: 0.07, dark: 0.21 });
  });

  it('rolls each shade of each family at its share of the whole breed, on its own forced stream', () => {
    for (const stream of forcedStreams) {
      const result = forced.get(stream.family);
      for (const [key, shade] of Object.entries(stream.shades)) {
        const estimate = ((result.tallies.get(key) ?? 0) / stream.rolls) * stream.familyPercent;
        expect([stream.family, key, Math.abs(estimate - shade.percent) < forcedTolerance(stream, shade)]).toEqual([
          stream.family,
          key,
          true,
        ]);
      }
      expect([...result.tallies.keys()].filter(key => !(key in stream.shades))).toEqual([]);
    }
  });

  it('names every real forced horse the way its twin shade roll says (the namer keeps the roll)', () => {
    for (const stream of forcedStreams) {
      expect([stream.family, forced.get(stream.family).mismatches]).toEqual([stream.family, 0]);
    }
  });

  it('keeps every sample at 4 sampling deviations or more of its tolerance', () => {
    const wholeChecks = [
      ...familyChecks,
      { percent: exact.gray, cap: familyCap },
      { percent: exact.genotypeChestnut, cap: familyCap },
    ];
    expect(wholeChecks.length).toBe(6);
    for (const { percent, cap } of wholeChecks) {
      expect(wholeTolerance(percent, cap)).toBeGreaterThanOrEqual(4 * sampleDeviation(percent, wholeRolls));
    }
    for (const stream of forcedStreams) {
      for (const shade of Object.values(stream.shades)) {
        expect(forcedTolerance(stream, shade)).toBeGreaterThanOrEqual(4 * forcedDeviation(stream, shade));
      }
    }
  });

  it('rolls Wild Bay from the A+ pairs only, and names only the Deliboz coats with no pattern, roan, dun or white', () => {
    expect(whole.counts.has('Wild Bay')).toBe(true);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
    expect([...whole.counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...whole.flags]).toEqual([]);
    expect(whole.offList).toBe(0);
  });

  it('keeps the seed file honest: the starting list holds only the loci the breed rolls', () => {
    expect(profile.allowedAlleles.G_Gray.sort()).toEqual(['G/g', 'g/g']);
    expect(profile.allowedAlleles.E_Extension).toEqual(['E/E', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'E/E': 0.988, 'e/e': 0.012 });
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.ratingProfiles.isGaitedBreed).toBe(true);
  });
});
