/**
 * Cavallo Romano della Maremma Laziale coat colors (Equoria-wusnv). The bead's targets are game
 * estimates (never observations, never shown to players), as shares of the whole generated breed
 * in exclusive categories:
 *   Bay 52%        Standard 25.48, Golden 4.68, Blood 6.24, Copper 4.68, Mahogany 8.32, Honey 2.6, Wild 0
 *   Black 21%      Nonfading 16.17, Fading 4.83
 *   Chestnut 15%   Standard 4.35, Red 4.8, Light 1.65, Golden 1.05, Dark 2.25 + Liver 0.9
 *   Grey 12%       every gray coat together
 * Loci are solved in order: gray G/g 0.12 (hides every base coat), then the E and A loci on the
 * other 88 percent (e/e 0.1705, a/a 0.2877), so every family is exact. No cream, dun, roan, pinto,
 * white, splash or leopard: those loci have one allowed pair.
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE Bay (At/a 0.06 and At/At 0.0165 over the non-a/a 0.7123 = 10.74% of bay, 5.585 of
 * the whole breed). The seven Seal Brown shades are each 1/7 of the seal coats. The bead's Bay
 * shade shares apply to the A/A, A/At and A/a rest (46.415 of the whole breed, so Standard Bay is
 * 25.48 x 0.8926 = 22.74). No roan, dun, cream or other modifier is allowed on At, so there is no
 * Seal Brown Roan, Seal Dun or Seal Buckskin; no coat outside the bead's list is produced.
 *
 * Expected shares are hard-coded constants from the bead's targets, never computed from the seed's
 * weights. Every shade
 * tolerance is at most 0.15 points, and the last tests prove each one is smaller than the shift a
 * 0.05 change in that shade's own weight would cause (so a wrong weight cannot pass).
 *
 * Streams (Equoria-bllre; the real generator costs about 65 microseconds a horse under jest, the shade roll about 1):
 *   whole breed  one stream through the real generator and namer, sized to the 4 sampling deviation need of its
 *                tightest check (bay with seal brown 52 at 0.15 points): the gray and family shares, the name set, pattern flags and
 *                off-list genotypes are read from it.
 *   shades       each color family rolls its shade by its own shadeBias weights, so the shade shares are read
 *                from one forced-loci stream per family (the family's loci fixed, the engine's own selectShade),
 *                sized to the 4 deviation need of the family's rarest check at its tolerance. A lockstep of
 *                20,000 real horses per family (real generator and namer against a twin of the same seed) proves
 *                every rolled shade names the horse with that shade's names. A shade's share of the whole breed is
 *                its family's fitted percent times its share within the family; the family percent has its own
 *                check on the whole stream.
 *   allowed genotype space  every genotype the generator can mint (36: E, A and G pairs, enumerated through the
 *                generator's own mintable rules) named once by the real namer over 400 shade draws each: the name
 *                set, pattern flags and off-list pairs of the whole space are asserted, however rare the genotype.
 *                This replaces the old 2M-horse scan with an exhaustive one; the whole stream still scans its own
 *                horses and every genotype it rolls must be in the enumerated space.
 * Stream sizes are hard-coded constants; the sizing test reads those same constants and the tallied sizes and fails
 * below a literal 4 sampling deviations (cutting any stream fails it).
 * Coverage (tolerance in points of the whole breed; sd multiple at the tallied size):
 *   whole breed (1,774,934 horses)  gray 12, bay 52, seal brown 5.585, black 21, chestnut 15, all at 0.15
 *                                   points: lowest 4.00 (bay), then 4.5 (black)
 *   forced shade streams            Bay, Seal Brown, Black, Chestnut at 0.15; each family's rarest shade 4.00
 *   Before (Equoria-bllre): 2 x 1,000,000 horses, bay 52 at 3.00 deviations, 132 s. The 4 deviation need of the
 *   bay check alone is 1,774,934 horses at 0.15 points, which bounds this file near 115 s.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: seven even
 * plain seal browns with Sealskin. New contract: six even plain seal browns, because Sealskin needs cream.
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
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedName = 'Cavallo Romano della Maremma Laziale';
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', `${breedName}.txt`);
const tolerance = 0.15;
const lockstepRolls = 20000;
const wholeSeed = 20261214;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance (the sizing
// test reads these same constants and fails below a literal 4 deviations, so cutting one fails it).
const wholeRolls = 2064000;
const forcedRolls = { Bay: 382841, 'Seal Brown': 3110, Black: 55539, Chestnut: 34816 };
const spaceDraws = 400;
const spaceGenotypes = 48;

const bayNames = ['Standard Bay', 'Golden Bay', 'Mahogany Bay', 'Blood Bay', 'Copper Bay', 'Honey Bay', 'Wild Bay'];
const sealBrownNames = [
  'Standard Seal Brown',
  'Dark Seal Brown',
  'Light Seal Brown',
  'Black Seal Brown',
  'Mahogany Seal Brown',
  'Chocolate Seal Brown',
];
const sealBrownKeys = ['standard', 'dark', 'light', 'black', 'mahogany', 'chocolate'];
const chestnutNames = [
  'Standard Chestnut',
  'Red Chestnut',
  'Light Chestnut',
  'Golden Chestnut',
  'Dark Chestnut',
  'Liver Chestnut',
];
const blackNames = ['Nonfading Black', 'Fading Black'];

// Bead targets (percent of the whole breed).
const grayTarget = 12;
const bayTarget = 52;
const blackTarget = 21;
const chestnutTarget = 15;
// Seal brown inside bay: 0.0765 / 0.7123 of the bay horses; the rest keep the bead's bay shades.
const sealBrownTarget = 5.585;
const bayKept = 46.415;
// Wild Bay (Equoria-j6cg4) takes one in a hundred of A/A and A/a: 0.005 of the 0.6332 that shows bay.
const wildBayTarget = 0.3665;
const plainBay = bayKept - wildBayTarget;

// Each shade check: the names counted, the percent of the whole breed, the family and shadeBias
// key whose weight sets it, and the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 22.5638, family: 'Bay', key: 'standard', familyPercent: plainBay },
  { names: ['Golden Bay'], percent: 4.1444, family: 'Bay', key: 'light', familyPercent: plainBay },
  { names: ['Blood Bay'], percent: 5.5258, family: 'Bay', key: 'blood', familyPercent: plainBay },
  { names: ['Copper Bay'], percent: 4.1444, family: 'Bay', key: 'copper', familyPercent: plainBay },
  { names: ['Mahogany Bay'], percent: 7.3678, family: 'Bay', key: 'dark', familyPercent: plainBay },
  { names: ['Honey Bay'], percent: 2.3024, family: 'Bay', key: 'honey', familyPercent: plainBay },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: sealBrownTarget / 6,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealBrownTarget,
  })),
  { names: ['Nonfading Black'], percent: 16.17, family: 'Black', key: 'standard', familyPercent: blackTarget },
  { names: ['Fading Black'], percent: 4.83, family: 'Black', key: 'faded', familyPercent: blackTarget },
  { names: ['Standard Chestnut'], percent: 4.35, family: 'Chestnut', key: 'standard', familyPercent: chestnutTarget },
  { names: ['Red Chestnut'], percent: 4.8, family: 'Chestnut', key: 'medium', familyPercent: chestnutTarget },
  { names: ['Light Chestnut'], percent: 1.65, family: 'Chestnut', key: 'light', familyPercent: chestnutTarget },
  { names: ['Golden Chestnut'], percent: 1.05, family: 'Chestnut', key: 'golden', familyPercent: chestnutTarget },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 3.15,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutTarget,
  },
];

// Family checks on the whole-breed stream, each at the tolerance (bead targets above).
const familyChecks = [
  { label: 'gray', percent: grayTarget },
  { label: 'bay with seal brown', percent: bayTarget },
  { label: 'seal brown', percent: sealBrownTarget },
  { label: 'black', percent: blackTarget },
  { label: 'chestnut', percent: chestnutTarget },
];

// One forced-loci stream per shade family: the loci that make every horse of the family (the rest come from the
// real generator), so the shade shares are read from the engine's own shade roll (see the header).
const forcedLoci = {
  Bay: { E_Extension: 'E/e', A_Agouti: 'A/A', G_Gray: 'g/g' },
  'Seal Brown': { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g' },
  Black: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g' },
  Chestnut: { E_Extension: 'e/e', G_Gray: 'g/g' },
};
const forcedStreams = Object.keys(forcedLoci).map((family, index) => {
  const checks = shadeChecks.filter(check => check.family === family);
  return {
    family,
    seed: wholeSeed + 1 + index,
    rolls: forcedRolls[family],
    loci: forcedLoci[family],
    familyPercent: checks[0].familyPercent,
    checks,
    expected: Object.fromEntries(checks.map(({ key, names }) => [key, names])),
  };
});

// Sampling deviation (points) of a share of percent over n rolls. A shade's whole-breed share is its family's
// percent times its within-family share.
const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const withinPercent = ({ percent, familyPercent }) => (percent / familyPercent) * 100;
const withinTolerance = ({ familyPercent }) => (tolerance / familyPercent) * 100;

// The whole-breed stream: tally every phenotype colour name; gray is counted apart, with the count of
// anything outside the named coats and of genotypes outside the starting list.
function tally(profile, seed, space) {
  const counts = new Map();
  const unexpected = new Set();
  let offList = 0;
  let grays = 0;
  const seen = new Set();
  const rng = seededRng(seed);
  for (let i = 0; i < wholeRolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    if (phenotype.isGrey) {
      grays++;
      continue;
    }
    if (
      phenotype.isWhite ||
      phenotype.isBrindle ||
      phenotype.isRoan ||
      phenotype.isAppaloosa ||
      phenotype.hasTobiano ||
      phenotype.hasFrameOvero ||
      phenotype.hasSabino ||
      phenotype.hasSplash
    ) {
      unexpected.add(phenotype.colorName);
    }
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
  }
  return { counts, unexpected, offList, grays, seen, rolls: wholeRolls };
}

const patternFlags = [
  'isWhite',
  'isBrindle',
  'isRoan',
  'isAppaloosa',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
];

// Every genotype the generator can mint (enumerated once), named by the real namer over many shade draws: the
// complete name set, pattern flags and off-list pairs of the allowed genotype space, however rare a genotype rolls.
function nameAllowedSpace(profile, space) {
  const rng = seededRng(wholeSeed + 500);
  const names = new Set();
  const flagged = new Set();
  let offList = 0;
  for (const genotype of space.genotypes) {
    for (const [locus, pair] of Object.entries(genotype)) {
      if (profile.allowedAlleles[locus] && !profile.allowedAlleles[locus].includes(pair)) {
        offList++;
      }
    }
    for (let i = 0; i < spaceDraws; i++) {
      const phenotype = calculateBreedPhenotype(genotype, profile, rng);
      if (phenotype.isGrey) {
        continue;
      }
      if (patternFlags.some(flag => phenotype[flag])) {
        flagged.add(phenotype.colorName);
      }
      names.add(phenotype.colorName);
    }
  }
  return { names, flagged, offList };
}

// The family's shade rolled directly by the engine's own selectShade, and a lockstep of real horses of the
// family (real generator, real namer) against a twin of the same seed: every rolled shade names the horse with that shade's names.
function rollForced(profile, stream) {
  const { rolls } = stream;
  const rollRng = seededRng(stream.seed);
  const tallies = new Map();
  for (let i = 0; i < rolls; i++) {
    const shade = selectShade(stream.family, profile.shadeBias, 0, rollRng);
    tallies.set(shade, (tallies.get(shade) ?? 0) + 1);
  }
  const namerRng = seededRng(stream.seed);
  const twinRng = seededRng(stream.seed);
  const genotypeRng = seededRng(stream.seed + 1000);
  const namesByShade = new Map();
  let mismatches = 0;
  for (let i = 0; i < lockstepRolls; i++) {
    const genotype = { ...generateGenotype(profile, genotypeRng), ...stream.loci };
    const phenotype = calculateBreedPhenotype(genotype, profile, namerRng);
    // The namer turns the rolled shade into the owner's name (the engine's shade field then reads standard), so the
    // twin's rolled shade must name the horse with one of that shade's names.
    const shade = selectShade(stream.family, profile.shadeBias, 0, twinRng);
    if (!stream.expected[shade]?.includes(phenotype.colorName)) {
      mismatches++;
    }
    if (!namesByShade.has(shade)) {
      namesByShade.set(shade, new Set());
    }
    namesByShade.get(shade).add(phenotype.colorName);
  }
  return { rolls, tallies, namesByShade, mismatches };
}

describe('Cavallo Romano della Maremma Laziale coat colors (Equoria-wusnv)', () => {
  let profile;
  let space;
  let named; // the allowed genotype space, named once through the real namer
  let families; // the whole-breed stream: family shares, gray, name set, off-list genotypes
  const forced = new Map(); // one forced-loci shade stream per color family

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), `${breedName}.txt`));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    families = tally(profile, wholeSeed, space);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 300000);

  const share = (stream, names) => names.reduce((sum, name) => sum + (stream.counts.get(name) ?? 0), 0) / stream.rolls;
  // The sample is fixed by the seed, so a tolerance is a statement about the fit, not about luck.
  const near = (stream, names, percent, allowed = tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < allowed]).toEqual([names, true]);
  // A shade's share of the whole breed: its family's fitted percent times its share within the forced family stream.
  const nearShade = ({ family, key, names, percent, familyPercent }) => {
    const result = forced.get(family);
    const estimate = ((result.tallies.get(key) ?? 0) / result.rolls) * familyPercent;
    expect([names, Math.abs(estimate - percent) < tolerance]).toEqual([names, true]);
  };
  const shadeFamily = family => shadeChecks.filter(check => check.family === family);

  it('rolls gray at the bead target 12 of the whole breed', () => {
    expect(Math.abs((families.grays / families.rolls) * 100 - grayTarget)).toBeLessThan(tolerance);
  });

  it('rolls bay (seal brown inside it) at 52, black at 21 and chestnut at 15', () => {
    near(families, [...bayNames, ...sealBrownNames], bayTarget);
    near(families, sealBrownNames, sealBrownTarget);
    near(families, ['Wild Bay'], wildBayTarget, 0.05);
    near(families, blackNames, blackTarget);
    near(families, chestnutNames, chestnutTarget);
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, checks } of forcedStreams) {
      const result = forced.get(family);
      const keys = checks.map(check => check.key).sort();
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(keys);
      expect([...result.namesByShade.keys()].sort()).toEqual(keys);
      for (const { key, names } of checks) {
        // The Dark and Liver Chestnut pair is one shade; every other shade names one coat.
        expect([family, key, [...result.namesByShade.get(key)].sort()]).toEqual([family, key, [...names].sort()]);
      }
    }
  });

  it('rolls each bay shade at its share of the whole breed', () => {
    for (const check of shadeFamily('Bay')) {
      nearShade(check);
    }
  });

  it('rolls each of the six seal brown shades at one sixth of the seal brown coats', () => {
    for (const check of shadeFamily('Seal Brown')) {
      nearShade(check);
    }
  });

  it('rolls Wild Bay from the A+ allele only (owner rulings 2026-12-17 and 2026-12-22; the bead gave it 0)', () => {
    expect(families.counts.has('Wild Bay')).toBe(true);
    // The forced streams carry no A+ allele.
    for (const result of forced.values()) {
      expect([...result.namesByShade.values()].some(names => names.has('Wild Bay'))).toBe(false);
    }
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the black shades 16.17 : 4.83', () => {
    for (const check of shadeFamily('Black')) {
      nearShade(check);
    }
  });

  it('rolls each chestnut shade at its bead share (Dark and Liver together 3.15)', () => {
    for (const check of shadeFamily('Chestnut')) {
      nearShade(check);
    }
  });

  it('rolls only the named coats, never dun, cream, white, roan, pinto or a seal modifier, and no genotype outside the list', () => {
    const known = new Set([...bayNames, ...sealBrownNames, ...blackNames, ...chestnutNames]);
    expect([...families.counts.keys()].filter(name => !known.has(name))).toEqual([]);
    expect([...families.unexpected]).toEqual([]);
    expect(families.offList).toBe(0);
    expect([...named.names].filter(name => !known.has(name))).toEqual([]);
    expect([...named.flagged]).toEqual([]);
    expect(named.offList).toBe(0);
    for (const result of forced.values()) {
      for (const names of result.namesByShade.values()) {
        expect([...names].filter(name => !known.has(name))).toEqual([]);
      }
    }
  });

  it('keeps every shade tolerance at 0.15 or less', () => {
    expect(tolerance).toBeLessThanOrEqual(0.15);
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key, familyPercent } of shadeChecks) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercent;
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        const changedTotal = total - weights[key] + changed;
        return Math.abs((changed / changedTotal) * familyPercent - base);
      });
      expect([names, tolerance < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...families.seen].filter(signature => !signatures.has(signature))).toEqual([]);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(families.rolls).toBe(wholeRolls);
    const multiples = [
      ...familyChecks.map(({ label, percent }) => [label, tolerance / sampleDeviation(percent, families.rolls)]),
      ...forcedStreams.flatMap(({ family, checks }) =>
        checks.map(check => [
          `${family} ${check.key}`,
          withinTolerance(check) / sampleDeviation(withinPercent(check), forced.get(family).rolls),
        ]),
      ),
    ];
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it('keeps the seed file honest: gray and the base loci only', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n']);
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual(['Bay', 'Black', 'Chestnut', 'Seal Brown']);
    expect(profile.disallowedCombinations).toEqual({});
  });
});
