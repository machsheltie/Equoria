/**
 * Abaco Barb coat colors (Equoria-oodgh, fix round after a blind review FAIL; earlier correction Equoria-7r4v7). The
 * Abaco Spanish Colonial Horse is an Equoria RECONSTRUCTION: the few photographed survivors cannot establish historic
 * frequencies, so every target is a game estimate, never an observation and never shown to players.
 *
 * Old contract (3329ce247, with 343e75fa5's chestnut and red roan): the bead's "Splash White 32%" group was carried by
 * Sabino 1 (SB1/n 0.32), so as shares of all horses: Bay 53.58, Chestnut 3.42, Roan 11 (Bay Roan and Red Roan) and
 * Pinto 32 (sabino flag on any coat). The audit (Equoria-7r4v7) recorded Sabino 1 as a game stand-in, not the
 * demonstrated Abaco mechanism.
 * New contract (owner rulings Q-DESK-684, no look-alike stand-in pattern; Q-DESK-665 A, splash white only where the
 * breed really carries it; Q-DESK-683, white-marking gene rates wait on Dot's research, Equoria-7r4v7): the Sabino 1
 * stand-in is removed (SB1_Sabino1 is n/n only) and NO splash white is added, because no pure-breed carrier rate is
 * known. THE PINTO SHARE WAITS ON DOT'S RESEARCH. No other weight moves, so the horses the sabino flag used to take
 * are plain bay, chestnut and roan in the shares the E, A and roan loci always gave. Hard-coded percents of ALL horses,
 * from the exact enumeration of the 18 allowed genotypes (E 3 x A 3 x Rn 2) through the real namer:
 *   Bay 75.6392  Chestnut 5.0292  Seal Brown 3.1516  Bay Roan 14.6008  Red Roan 0.9708  Seal Brown Roan 0.6084
 *   (roan 16.18 = Rn/rn 0.1618; the old roan 11 was 11 over the 68 the sabino flag left).
 *
 * KNOWN COSTS (documented, constants-only check below): the bead's pinto 32 is not rolled at all (waits on Dot,
 * Q-DESK-683, Equoria-7r4v7), so bay, chestnut and roan run above the bead's 53.58 / 3.42 / 11 by the factor
 * 100 / 68. The shade table of Red Roan (weights 0.25 / 0.15 / 0.1 / 0.2 / 0.2 / 0.1, all multiples of 0.05) is cut into
 * 11 slots by the engine's own shade picker, so the Red Roan shares are 3 / 2 / 1 / 2 / 2 / 1 elevenths (27.27 / 18.18 /
 * 9.09 / 18.18 / 18.18 / 9.09 within the family); the seed is not changed. Blue Roan has a shade table in the seed but
 * no black base, so it never rolls. Wild Bay has no shade weight (no sourced low black-point evidence).
 *
 * Streams (every size and seed is a hard-coded constant; the sizing test reads those same constants and fails below a
 * literal 4 sampling deviations):
 *   whole breed       one stream through the real generator and namer: 450,000 horses (seeds 20261601 genotype, 20261602
 *                     shade), for the families, roan names, loci and absence scans
 *   forced shades     one forced-loci stream per shade family, the engine's own selectShade roll, plus a lockstep of
 *                     20,000 real horses (real generator and namer) against a twin of the same seed
 *   genotype space    the 18 allowed genotypes enumerated by allowedGenotypeSpace and named through the real namer
 * Coverage table (family, founder share of all horses, stream, rolls, tolerance in points of ALL horses; every check
 * is at 4 sampling deviations or more, tolerance = the smaller of the cap and 4.2 deviations):
 *   family             share    stream                  rolls      tolerance
 *   Bay (plain)        75.6392  whole                   450,000    0.30
 *   Chestnut           5.0292   whole                   450,000    0.30
 *   Seal Brown         3.1516   whole                   450,000    0.30
 *   Roan (all names)   16.18    whole                   450,000    0.30
 *   Bay Roan           14.6008  whole                   450,000    0.30
 *   Red Roan           0.9708   whole                   450,000    0.07
 *   Seal Brown Roan    0.6084   whole                   450,000    0.05
 *   Bay shades (6)     3.78-37.06   forced Bay          1,100,000  0.15
 *   Chestnut shades (3) 1.51-2.01   forced Chestnut     20,000     0.15 (4.2 sd, about 0.07)
 *   Seal Brown (7)     0.4502 each  forced Seal Brown   20,000     4.2 sd, about 0.03
 *   Red Roan shades (6) 0.09-0.27   forced Red Roan     20,000     4.2 sd, about 0.02
 * Seeds (arbitrary, fixed before any run, none chosen to pass): 20261601-20261606.
 * Measured by scratch script on six other seeds (11, 222, 3333, 44444, 555555, 6666666): worst deviation 3.07 sampling
 * deviations (whole stream) and 2.38 (forced streams), inside the 4.2 deviation tolerances.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and seeded RNGs.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { dilutedColorName, getBaseColor } from '../services/coatColorNaming.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Abaco Barb.txt');
const wholeSeed = 20261601;
// Hard-coded stream sizes; the sizing test reads these same constants.
const wholeRolls = 450000;
const lockstepRolls = 20000;
const spaceDraws = 400;
const spaceGenotypes = 18;
const shadeCap = 0.15;
const familyCap = 0.3;
const sigmas = 4.2;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay'];
const chestnutNames = [
  'Light Chestnut',
  'Red Chestnut',
  'Standard Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Sealskin',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const roanNames = ['Bay Roan', 'Red Roan', 'Seal Brown Roan'];
const knownNames = new Set([...bayNames, ...chestnutNames, ...sealBrownNames, ...roanNames]);
const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'isBrindle',
  'isGrey',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
];

// Exact percents of ALL horses (enumeration of the 18 allowed genotypes; hard-coded, never read from the seed).
const exact = {
  bay: 75.6392,
  chestnut: 5.0292,
  sealBrown: 3.1516,
  roan: 16.18,
  bayRoan: 14.6008,
  redRoan: 0.9708,
  sealBrownRoan: 0.6084,
};
// The bead's targets before the pinto group was set aside (Q-DESK-683, Equoria-7r4v7).
const bead = { bay: 53.58, chestnut: 3.42, roan: 11, pinto: 32 };

const familyChecks = [
  { label: 'bay (plain)', names: bayNames, percent: exact.bay, cap: familyCap },
  { label: 'chestnut (plain)', names: chestnutNames, percent: exact.chestnut, cap: familyCap },
  { label: 'seal brown (plain)', names: sealBrownNames, percent: exact.sealBrown, cap: familyCap },
  { label: 'roan (every name)', names: roanNames, percent: exact.roan, cap: familyCap },
  { label: 'Bay Roan', names: ['Bay Roan'], percent: exact.bayRoan, cap: familyCap },
  { label: 'Red Roan', names: ['Red Roan'], percent: exact.redRoan, cap: shadeCap },
  { label: 'Seal Brown Roan', names: ['Seal Brown Roan'], percent: exact.sealBrownRoan, cap: shadeCap },
];
const locusChecks = [
  { label: 'E e/e', test: g => g.E_Extension === 'e/e', percent: 6 },
  { label: 'E E/e', test: g => g.E_Extension === 'E/e', percent: 30 },
  { label: 'E E/E', test: g => g.E_Extension === 'E/E', percent: 64 },
  { label: 'A A/A', test: g => g.A_Agouti === 'A/A', percent: 64 },
  { label: 'A A/At', test: g => g.A_Agouti === 'A/At', percent: 32 },
  { label: 'A At/At', test: g => g.A_Agouti === 'At/At', percent: 4 },
  { label: 'roan Rn/rn', test: g => g.Rn_Roan === 'Rn/rn', percent: 16.18 },
];

// One forced-loci stream per shade family: the loci that make every horse of the family, the family's share of ALL
// horses, the rolls, and each shade key with its whole-breed share and the names the namer gives it (roan shades are
// read from phenotype.shade; every roan is one name).
const forcedStreams = [
  {
    family: 'Bay',
    rolls: 1100000,
    seed: 20261603,
    loci: { E_Extension: 'E/E', A_Agouti: 'A/A', Rn_Roan: 'rn/rn' },
    familyPercent: exact.bay,
    shades: {
      standard: { names: ['Standard Bay'], percent: 37.0632, weight: 0.49 },
      light: { names: ['Golden Bay'], percent: 6.8075, weight: 0.09 },
      blood: { names: ['Blood Bay'], percent: 9.0767, weight: 0.12 },
      copper: { names: ['Copper Bay'], percent: 6.8075, weight: 0.09 },
      dark: { names: ['Mahogany Bay'], percent: 12.1023, weight: 0.16 },
      honey: { names: ['Honey Bay'], percent: 3.782, weight: 0.05 },
    },
  },
  {
    family: 'Chestnut',
    rolls: 20000,
    seed: 20261604,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/A', Rn_Roan: 'rn/rn' },
    familyPercent: exact.chestnut,
    shades: {
      light: { names: ['Light Chestnut'], percent: 1.5088, weight: 0.3 },
      medium: { names: ['Red Chestnut'], percent: 2.0117, weight: 0.4 },
      dark: { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 1.5088, weight: 0.3 },
    },
  },
  {
    family: 'Seal Brown',
    rolls: 20000,
    seed: 20261605,
    loci: { E_Extension: 'E/E', A_Agouti: 'At/At', Rn_Roan: 'rn/rn' },
    familyPercent: exact.sealBrown,
    shades: {
      standard: { names: ['Standard Seal Brown'], percent: 0.4502, weight: 0.143 },
      dark: { names: ['Dark Seal Brown'], percent: 0.4502, weight: 0.143 },
      light: { names: ['Light Seal Brown'], percent: 0.4502, weight: 0.143 },
      sealskin: { names: ['Sealskin'], percent: 0.4502, weight: 0.143 },
      black: { names: ['Black Seal Brown'], percent: 0.4502, weight: 0.143 },
      mahogany: { names: ['Mahogany Seal Brown'], percent: 0.4502, weight: 0.143 },
      chocolate: { names: ['Chocolate Seal Brown'], percent: 0.4502, weight: 0.143 },
    },
  },
  {
    // the engine cuts these multiples of 0.05 into 11 slots: 3 / 2 / 1 / 2 / 2 / 1 elevenths of the family
    family: 'Red Roan',
    rolls: 20000,
    seed: 20261606,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/A', Rn_Roan: 'Rn/rn' },
    familyPercent: exact.redRoan,
    shades: {
      rose: { names: ['Red Roan'], percent: 0.2648, weight: 0.25 },
      cherry: { names: ['Red Roan'], percent: 0.1765, weight: 0.15 },
      rust: { names: ['Red Roan'], percent: 0.0883, weight: 0.1 },
      pinkish: { names: ['Red Roan'], percent: 0.1765, weight: 0.2 },
      amber: { names: ['Red Roan'], percent: 0.1765, weight: 0.2 },
      wine: { names: ['Red Roan'], percent: 0.0883, weight: 0.1 },
    },
  },
];

const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
// whole-stream tolerance: the cap, or 4.2 sampling deviations of the share when that is smaller
const wholeTolerance = (percent, cap) => Math.min(cap, sigmas * sampleDeviation(percent, wholeRolls));
// forced-stream tolerance in points of ALL horses: the shade cap, or 4.2 deviations of its within-family share
const forcedDeviation = (stream, shade) =>
  (sampleDeviation((shade.percent / stream.familyPercent) * 100, stream.rolls) * stream.familyPercent) / 100;
const forcedTolerance = (stream, shade) => Math.min(shadeCap, sigmas * forcedDeviation(stream, shade));

// Seal brown modifier names the namer can produce besides the plain family (Seal Brown, named by shade): the one the
// breed's roan gene rolls, and the 32 it has no gene for. The lockstep test keeps this complete.
const rollingSealModifierNames = ['Seal Brown Roan'];
const absentSealModifierNames = [
  'Seal Dun',
  'Ivory Champagne',
  'Ivory Dun Champagne',
  'Mushroom Seal Brown',
  'Sable Champagne',
  'Sable Champagne Dun',
  'Sable Champagne Pearl',
  'Sable Cream Champagne',
  'Sable Cream Dun Champagne',
  'Sable Cream Pearl Champagne',
  'Seal Brown Dunskin',
  'Seal Brown Pearl Cream',
  'Seal Buckskin',
  'Seal Pearl',
  'Seal Pearl Dun',
  'Seal Perlino',
  'Seal Perlino Pearl',
  'Silver Ivory Champagne',
  'Silver Ivory Dun Champagne',
  'Silver Sable Champagne',
  'Silver Sable Cream Champagne',
  'Silver Sable Cream Dun Champagne',
  'Silver Sable Dun Champagne',
  'Silver Seal',
  'Silver Seal Brown Dun',
  'Snowdrop Seal',
  'Snowdrop Seal Buckskin',
  'Snowdrop Seal Pearl',
  'Snowdrop Sunshine Seal',
  'Sunshine Seal',
  'Sunshine Seal Buckskin',
  'Sunshine Seal Pearl',
];

function rollWhole(profile, space) {
  const genotypeRng = seededRng(wholeSeed);
  const phenotypeRng = seededRng(wholeSeed + 1);
  const counts = new Map();
  const flags = new Set();
  const seen = new Set();
  const locusCounts = locusChecks.map(() => 0);
  let offList = 0;
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, genotypeRng);
    const phenotype = calculateBreedPhenotype(genotype, profile, phenotypeRng);
    seen.add(space.signature(genotype));
    locusChecks.forEach(({ test }, index) => {
      if (test(genotype)) {
        locusCounts[index]++;
      }
    });
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, seen, locusCounts, offList };
}

// Every genotype the generator can mint, named by the real namer over many shade draws.
function nameAllowedSpace(profile, space) {
  const rng = seededRng(wholeSeed + 500);
  const names = new Set();
  const flags = new Set();
  let offList = 0;
  for (const genotype of space.genotypes) {
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (let i = 0; i < spaceDraws; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      names.add(phenotype.colorName);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
  }
  return { names, flags, offList };
}

// The family's shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the family
// (real generator, real namer) against a twin of the same seed: the namer's shade (or shade name) equals the roll.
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
  const isRoan = stream.family === 'Red Roan';
  const colorNames = new Set();
  const namesByShade = new Map();
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...stream.loci };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    const shade = selectShade(stream.family, profile.shadeBias, 0, twinRng);
    colorNames.add(phenotype.colorName);
    const expected = stream.shades[shade]?.names ?? [];
    if (isRoan ? phenotype.shade !== shade : !expected.includes(phenotype.colorName)) {
      mismatches++;
    }
    if (!namesByShade.has(shade)) {
      namesByShade.set(shade, new Set());
    }
    namesByShade.get(shade).add(phenotype.colorName);
  }
  return { tallies, colorNames, namesByShade, mismatches };
}

describe('Abaco Barb coat colors (Equoria-oodgh fix round, Q-DESK-684, Q-DESK-665 A, Q-DESK-683)', () => {
  let breedName;
  let profile;
  let whole;
  let space;
  let named;
  const forced = new Map();

  beforeAll(() => {
    ({ name: breedName, profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Abaco Barb.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = rollWhole(profile, space);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 150000);

  const share = names => (names.reduce((sum, coat) => sum + (whole.counts.get(coat) ?? 0), 0) / wholeRolls) * 100;
  const near = (names, percent, cap) =>
    expect([names, Math.abs(share(names) - percent) < wholeTolerance(percent, cap)]).toEqual([names, true]);

  it('reads its own seed file: the parsed breed name is Abaco Barb and only listed genotypes roll', () => {
    expect(breedName).toBe('Abaco Barb');
    expect(whole.offList).toBe(0);
    expect(named.offList).toBe(0);
    expect(wholeRolls).toBe(450000);
  });

  it('has no Sabino 1 stand-in and no splash white: SB1 is n/n only, SW is n/n only (Q-DESK-684, Q-DESK-665 A, Q-DESK-683)', () => {
    expect(profile.allowedAlleles.SB1_Sabino1).toEqual(['n/n']);
    expect(profile.alleleWeights.SB1_Sabino1).toEqual({ 'n/n': 1 });
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.alleleWeights.SW_SplashWhite).toEqual({ 'n/n': 1 });
    expect([...space.varying].sort()).toEqual(['A_Agouti', 'E_Extension', 'Rn_Roan']);
    for (const genotype of space.genotypes) {
      expect(genotype.SB1_Sabino1).toBe('n/n');
      expect(genotype.SW_SplashWhite).toBe('n/n');
    }
    // no horse of the whole stream and no genotype of the allowed space carries any white pattern flag
    expect([...whole.flags]).toEqual([]);
    expect([...named.flags]).toEqual([]);
  });

  it('rolls each family and roan name at its exact share of all horses', () => {
    for (const { names, percent, cap } of familyChecks) {
      near(names, percent, cap);
    }
  });

  it('rolls each locus pair at the seed weights', () => {
    locusChecks.forEach(({ label, percent }, index) => {
      const measured = (whole.locusCounts[index] / wholeRolls) * 100;
      expect([label, Math.abs(measured - percent) < wholeTolerance(percent, familyCap)]).toEqual([label, true]);
    });
  });

  it('states the documented cost: the pinto 32 waits on Dot, so bay, chestnut and roan run 100/68 above the bead', () => {
    // constants only (Q-DESK-683, Equoria-7r4v7): the shares below are the bead's, scaled by 100 / (100 - pinto)
    const scale = 100 / (100 - bead.pinto);
    // the bead's Bay 53.58 included the 4 percent of bays the At rule turns seal brown, so bay plus seal brown carries it
    expect(Math.abs(exact.bay + exact.sealBrown - bead.bay * scale)).toBeLessThan(0.01);
    expect(Math.abs(exact.chestnut - bead.chestnut * scale)).toBeLessThan(0.01);
    expect(Math.abs(exact.roan - bead.roan * scale)).toBeLessThan(0.01);
    expect(share([...bayNames, ...sealBrownNames])).toBeGreaterThan(bead.bay);
    expect(share(chestnutNames)).toBeGreaterThan(bead.chestnut);
    expect(share(roanNames)).toBeGreaterThan(bead.roan);
    const everyCoat = familyChecks.slice(0, 3).reduce((sum, { percent }) => sum + percent, 0) + exact.roan;
    expect(everyCoat).toBeCloseTo(100, 3);
    expect(exact.bayRoan + exact.redRoan + exact.sealBrownRoan).toBeCloseTo(exact.roan, 3);
  });

  it('rolls both Bay Roan, Red Roan and Seal Brown Roan, each by its own name', () => {
    for (const name of roanNames) {
      expect([name, whole.counts.get(name) > 0]).toEqual([name, true]);
      expect([name, named.names.has(name)]).toEqual([name, true]);
    }
    expect(whole.counts.has('Blue Roan')).toBe(false);
    expect(named.names.has('Blue Roan')).toBe(false);
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, shades } of forcedStreams) {
      const result = forced.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(shades).sort());
      // every rolled name is one the shade table maps (Liver Chestnut shares the dark shade and never named a horse here)
      const mapped = new Set(Object.values(shades).flatMap(shade => shade.names));
      expect([...result.colorNames].filter(coat => !mapped.has(coat))).toEqual([]);
      expect(result.colorNames.size).toBeGreaterThanOrEqual(family === 'Red Roan' ? 1 : Object.keys(shades).length);
      if (family !== 'Red Roan') {
        for (const [key, { names }] of Object.entries(shades)) {
          const rolled = [...result.namesByShade.get(key)].sort();
          // Dark Chestnut and Liver Chestnut are one shade, named by the namer; each shade rolls a subset of its names
          expect([family, key, rolled.every(coat => names.includes(coat)), rolled.length > 0]).toEqual([
            family,
            key,
            true,
            true,
          ]);
        }
      }
    }
  });

  it('rolls every shade at its share of all horses (family share times the shade share within the family)', () => {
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
    }
  });

  it('never rolls Wild Bay (no sourced low black-point evidence)', () => {
    expect(whole.counts.has('Wild Bay')).toBe(false);
    expect(named.names.has('Wild Bay')).toBe(false);
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls only the named coats: no pattern, no gray, white, brindle, leopard, cream, dun, silver or champagne', () => {
    expect([...whole.counts.keys()].filter(name => !knownNames.has(name))).toEqual([]);
    expect([...named.names].filter(name => !knownNames.has(name))).toEqual([]);
    for (const name of ['Light Chestnut', 'Red Chestnut', 'Dark Chestnut', ...bayNames, ...sealBrownNames]) {
      expect([name, whole.counts.has(name) || named.names.has(name)]).toEqual([name, true]);
    }
  });

  it.each(absentSealModifierNames)(
    'never rolls the seal brown modifier %s (the breed has no gene for it)',
    modifier => {
      expect([modifier, whole.counts.has(modifier)]).toEqual([modifier, false]);
      expect([modifier, named.names.has(modifier)]).toEqual([modifier, false]);
    },
  );

  it('rolls the one seal brown modifier it does have by its own name, Seal Brown Roan', () => {
    expect(rollingSealModifierNames).toEqual(['Seal Brown Roan']);
    expect(absentSealModifierNames).toHaveLength(32);
    near(['Seal Brown Roan'], exact.sealBrownRoan, shadeCap);
    expect(whole.counts.get('Seal Brown Roan')).toBeGreaterThan(0);
    expect(named.names.has('Seal Brown Roan')).toBe(true);
  });

  it('checks every seal brown name the real namer can produce: a name added to the namer fails here until it is listed', () => {
    // Every combination of the namer's coat loci on a seal brown base (At/a and At/At with E/e), roan shown or not,
    // named by the real dilutedColorName.
    const producedNames = new Set();
    for (const A_Agouti of ['At/a', 'At/At']) {
      for (const Cr_Cream of ['n/n', 'Cr/n', 'Cr/Cr']) {
        for (const Prl_Pearl of ['n/n', 'n/prl', 'prl/prl']) {
          for (const Sdp_Snowdrop of ['n/n', 'n/sdp', 'sdp/sdp']) {
            for (const Sun_Sunshine of ['n/n', 'n/sun', 'sun/sun']) {
              for (const D_Dun of ['nd2/nd2', 'D/nd2']) {
                for (const Z_Silver of ['n/n', 'Z/n']) {
                  for (const Ch_Champagne of ['n/n', 'Ch/n']) {
                    for (const MFSD12_Mushroom of ['N/N', 'M/N', 'M/M']) {
                      for (const roanShows of [false, true]) {
                        const genotype = {
                          E_Extension: 'E/e',
                          A_Agouti,
                          Cr_Cream,
                          Prl_Pearl,
                          Sdp_Snowdrop,
                          Sun_Sunshine,
                          D_Dun,
                          Z_Silver,
                          Ch_Champagne,
                          MFSD12_Mushroom,
                        };
                        expect(getBaseColor(genotype)).toBe('sealBrown');
                        producedNames.add(dilutedColorName(genotype, roanShows));
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    const checked = new Set(['Seal Brown', ...absentSealModifierNames, ...rollingSealModifierNames]);
    expect([...producedNames].filter(coat => !checked.has(coat)).sort()).toEqual([]);
    expect([...checked].filter(coat => !producedNames.has(coat)).sort()).toEqual([]);
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...whole.seen].filter(signature => !signatures.has(signature))).toEqual([]);
  });

  it('keeps every shade and name tolerance at 0.15 points or less and every family tolerance at 0.3 or less', () => {
    for (const { label, percent, cap } of familyChecks) {
      expect([label, wholeTolerance(percent, cap) <= cap]).toEqual([label, true]);
      expect(cap).toBeLessThanOrEqual(0.3);
    }
    for (const stream of forcedStreams) {
      for (const [key, shade] of Object.entries(stream.shades)) {
        expect([stream.family, key, forcedTolerance(stream, shade) <= 0.15]).toEqual([stream.family, key, true]);
      }
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const stream of forcedStreams) {
      const weights = Object.fromEntries(Object.entries(stream.shades).map(([key, shade]) => [key, shade.weight]));
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      for (const [key, shade] of Object.entries(stream.shades)) {
        const base = (weights[key] / total) * stream.familyPercent;
        const shifts = [0.05, -0.05].map(delta => {
          const changed = Math.max(0, weights[key] + delta);
          const changedTotal = total - weights[key] + changed;
          return Math.abs((changed / changedTotal) * stream.familyPercent - base);
        });
        // the seed's own weights fix the hard-coded share (the Red Roan table is cut into slots, so it is 11ths)
        if (stream.family !== 'Red Roan') {
          expect([stream.family, key, Math.abs(base - shade.percent) < 0.001]).toEqual([stream.family, key, true]);
        }
        expect([stream.family, key, forcedTolerance(stream, shade) < Math.min(...shifts)]).toEqual([
          stream.family,
          key,
          true,
        ]);
      }
    }
  });

  it('keeps every family tolerance below half of its own share, so halving or doubling a rare family fails', () => {
    for (const { label, percent, cap } of familyChecks) {
      expect([label, wholeTolerance(percent, cap) < percent / 2]).toEqual([label, true]);
    }
    // doubling or halving the roan weight, and the E and A weights, moves the share by far more than the tolerance
    expect(wholeTolerance(exact.redRoan, shadeCap)).toBeLessThan(exact.redRoan / 2);
    expect(wholeTolerance(exact.sealBrownRoan, shadeCap)).toBeLessThan(exact.sealBrownRoan / 2);
    expect(wholeTolerance(exact.chestnut, familyCap)).toBeLessThan(0.3);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants the asserts use', () => {
    const multiples = [
      ...familyChecks.map(({ label, percent, cap }) => [
        label,
        wholeTolerance(percent, cap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...locusChecks.map(({ label, percent }) => [
        label,
        wholeTolerance(percent, familyCap) / sampleDeviation(percent, wholeRolls),
      ]),
      ...forcedStreams.flatMap(stream =>
        Object.entries(stream.shades).map(([key, shade]) => [
          `${stream.family} ${key}`,
          forcedTolerance(stream, shade) / forcedDeviation(stream, shade),
        ]),
      ),
    ];
    expect(multiples.length).toBe(7 + 7 + 6 + 3 + 7 + 6);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
    expect(forcedStreams.map(stream => stream.rolls)).toEqual([1100000, 20000, 20000, 20000]);
    // the tallied horses equal the constant the sizes were computed from
    expect([...whole.counts.values()].reduce((sum, value) => sum + value, 0)).toBe(450000);
    for (const stream of forcedStreams) {
      const tallied = [...forced.get(stream.family).tallies.values()].reduce((sum, value) => sum + value, 0);
      expect(tallied).toBe(stream.rolls);
    }
  });

  it('keeps the seed file honest: only E, A and roan vary, with the bead shade weights', () => {
    const varying = ['E_Extension', 'A_Agouti', 'Rn_Roan'];
    for (const [locus, pairs] of Object.entries(profile.allowedAlleles)) {
      if (!varying.includes(locus)) {
        expect([locus, pairs.length]).toEqual([locus, 1]);
      }
    }
    expect(profile.disallowedCombinations).toEqual({});
    expect(profile.allowedAlleles.Rn_Roan.sort()).toEqual(['Rn/rn', 'rn/rn']);
    expect(profile.alleleWeights.Rn_Roan).toEqual({ 'rn/rn': 0.8382, 'Rn/rn': 0.1618 });
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.06, 'E/e': 0.3, 'E/E': 0.64 });
    expect(profile.allowedAlleles.A_Agouti).toEqual(['A/A', 'A/At', 'At/At']);
    expect(profile.alleleWeights.A_Agouti).toEqual({ 'A/A': 0.64, 'A/At': 0.32, 'At/At': 0.04 });
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.O_FrameOvero).toEqual(['n/n']);
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(profile.allowedAlleles.LP_LeopardComplex).toEqual(['lp/lp']);
    expect(profile.ratingProfiles.isGaitedBreed).toBe(false);
    expect(profile.shadeBias.Bay).toEqual({
      standard: 0.49,
      light: 0.09,
      blood: 0.12,
      copper: 0.09,
      dark: 0.16,
      honey: 0.05,
    });
    expect(profile.shadeBias.Chestnut).toEqual({ light: 0.3, medium: 0.4, dark: 0.3 });
    expect(profile.shadeBias['Red Roan']).toEqual({
      rose: 0.25,
      cherry: 0.15,
      rust: 0.1,
      pinkish: 0.2,
      amber: 0.2,
      wine: 0.1,
    });
    expect(profile.shadeBias['Blue Roan']).toEqual({ steel: 0.4, 'cool grey': 0.4, charcoal: 0.2 });
    expect(Object.keys(profile.shadeBias['Seal Brown']).sort()).toEqual(
      ['black', 'chocolate', 'dark', 'light', 'mahogany', 'sealskin', 'standard'].sort(),
    );
    for (const weight of Object.values(profile.shadeBias['Seal Brown'])) {
      expect(weight).toBe(0.143);
    }
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Blue Roan', 'Chestnut', 'Red Roan', 'Seal Brown']);
  });
});
