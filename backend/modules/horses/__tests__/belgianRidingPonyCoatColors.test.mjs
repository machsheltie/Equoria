/**
 * Belgian Riding Pony coat colors (Equoria-vxs6e). The bead's targets are game estimates (never
 * observations, never shown to players), as shares of the whole generated breed in exclusive
 * categories:
 *   Bay 38%        Standard 18.62, Golden 3.42, Blood 4.56, Copper 3.42, Mahogany 6.08, Honey 1.9, Wild 0
 *   Chestnut 24%   Standard 6.96, Red 7.68, Light 2.64, Golden 1.68, Dark 3.6 + Liver 1.44
 *   Black 16%      Nonfading 12.32, Fading 3.68
 *   Grey 14%       every gray coat together
 *   Buckskin 3%    Classic 1.35, Golden 0.84, Buttermilk 0.51, Copper 0.3
 *   Palomino 3%    Classic 1.05, Golden 0.75, Light 0.45, Dark 0.36, Chocolate 0.24, Isabella 0.15
 *   Unknown 2%     a documented game default: spread in proportion over the other families, so
 *                  every target above is divided by 0.98 (gray 14.29)
 * Loci are solved in order: gray G/g 0.1429 (hides every base coat and cream), then the E, A and
 * cream loci on the other 85.71 percent by least squares (e/e 0.314, a/a 0.2785, n/Cr 0.086). No
 * pinto, white, dun, roan, splash or leopard: those loci have one allowed pair.
 *
 * KNOWN COST (queued as an owner question): the loci roll independently, so cream lands on every
 * base colour at the same rate and palomino : buckskin follows chestnut : bay (about 1 : 1.6), not
 * the bead's 1 : 1. The shipped fit is: Bay 38.78 (of the 38.78 target), Chestnut 24.60 (24.49),
 * Black 16.38 (16.33) of which Smoky Black 1.41 (an unlisted name, counted in the black family),
 * Buckskin 3.65 (3.06) and Palomino 2.31 (3.06).
 *
 * Seal brown (owner ruling 2026-12-11, Q-DESK-672): 20% of the A copies are At, so seal brown is
 * counted INSIDE Bay (At/a 0.06 and At/At 0.0169 over the non-a/a 0.7215 = 10.66%). Cream on that
 * base is named Seal Buckskin and counted with Buckskin; the six Seal Brown shades are each 1/6
 * of the seal coats. The bead's Bay and Buckskin shade shares apply to the A/A, A/At and A/a rest
 * (bayKept 89.34%). No roan, dun or other modifier is allowed on At, so there is no Seal Brown
 * Roan or Seal Dun; cream on seal (Seal Buckskin) is the only modifier and it is named and
 * counted here.
 *
 * Expected shares are hard-coded constants from the bead's targets and the fit above, never
 * computed from the seed's weights. Every shade tolerance is at most 0.15 points, and the last tests prove each one is
 * smaller than the shift a 0.05 change in that shade's own weight would cause (so a wrong weight
 * cannot pass).
 *
 * Streams (Equoria-bllre; the real generator costs about 65 microseconds a horse under jest, the shade roll about 1):
 *   whole breed  one stream through the real generator and namer, sized to the 4 sampling deviation need of its
 *                tightest check (bay with seal brown 38.78 at 0.15 points): the gray and family shares, the name set, pattern flags and
 *                off-list genotypes are read from it.
 *   shades       each color family rolls its shade by its own shadeBias weights, so the shade shares are read
 *                from one forced-loci stream per family (the family's loci fixed, the engine's own selectShade),
 *                sized to the 4 deviation need of the family's rarest check at its tolerance. A lockstep of
 *                20,000 real horses per family (real generator and namer against a twin of the same seed) proves
 *                every rolled shade names the horse with that shade's names. A shade's share of the whole breed is
 *                its family's fitted percent times its share within the family; the family percent has its own
 *                check on the whole stream.
 *   allowed genotype space  every genotype the generator can mint (72: E, A, Cream and G pairs, enumerated through the
 *                generator's own mintable rules) named once by the real namer over 400 shade draws each: the name
 *                set, pattern flags and off-list pairs of the whole space are asserted, however rare the genotype.
 *                This replaces the old 2M-horse scan with an exhaustive one; the whole stream still scans its own
 *                horses and every genotype it rolls must be in the enumerated space.
 * Stream sizes are hard-coded constants; the sizing test reads those same constants and the tallied sizes and fails
 * below a literal 4 sampling deviations (cutting any stream fails it).
 * Coverage (tolerance in points of the whole breed; sd multiple at the tallied size):
 *   whole breed (1,688,258 horses)  gray 14.29, bay 38.78, seal brown 4.13, black 16.38, plain black 14.97,
 *                                   Smoky Black 1.41, chestnut 24.6, palomino 2.31, buckskin 3.65, Seal Buckskin
 *                                   0.39, all at 0.15 points: lowest 4.00 (bay), then 4.5 (chestnut)
 *   forced shade streams            Bay, Seal Brown, Black, Chestnut at 0.15; Buckskin 0.08; Palomino 0.06;
 *                                   each family's rarest shade 4.00
 *   Before (Equoria-bllre): 2 x 1,000,000 horses, bay 38.78 at 3.08 deviations, 129 s. The 4 deviation need of the
 *   bay check alone is 1,688,258 horses at 0.15 points, which bounds this file near 110 s.
 *
 * Drives the real generator and color engine with the breed's real seed file profile and a
 * seeded RNG, so every run checks the same reproducible sample.
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: some
 * shades and Wild Bay never rolled, and Sealskin was a plain seal brown. New contract: every shade of each color
 * rolls, Wild Bay is rare and counted inside bay, and Sealskin needs cream. Color family totals are unchanged.
 *
 * Sealskin is gone (Equoria-jrqpy; owner rulings 2026-12-23, chat-1223-no-sealskin and Q-DESK-1084: "sealskin goes away.
 * All are seal buckskin"; they authorise changing this test). Old contract: one quarter of seal horses with one cream were
 * Sealskin. New contract: all are Seal Buckskin, in three even shades, as common as the two names were together.
 * This replaces any line above that says otherwise.
 *
 * Two Creams are sold (Equoria-dklvd.1; owner ruling 2026-12-30, chat-1230-no-foal-only-colors; it authorizes changing
 * this test). Old contract: a new horse has at most one Cream, two are for foals. New contract: a new horse can have two,
 * taken from the share of one copy, so the total of Cream carriers stays. This replaces any line above that says otherwise.
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';
import { namedBreedPhenotype, namesWithTwoCreams } from './doubleCreamsSold.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const breedFile = join(here, '..', '..', '..', 'data', 'breeds', 'Belgian Riding Pony.txt');
const tolerance = 0.15;
const lockstepRolls = 20000;
const wholeSeed = 20261214;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance (the sizing
// test reads these same constants and fails below a literal 4 deviations, so cutting one fails it).
const wholeRolls = 1963000;
const forcedRolls = { Bay: 213239, 'Seal Brown': 1700, Black: 28263, Chestnut: 93629, Buckskin: 6579, Palomino: 5450 };
const spaceDraws = 400;
const spaceGenotypes = 144;
// Small families: a 0.05 weight change moves their shades only a little, so their tolerance is
// smaller than the 0.15 default (the last tests prove each is below that shift).
const palominoTolerance = 0.06;
const buckskinTolerance = 0.08;

const bayNames = ['Standard Bay', 'Golden Bay', 'Blood Bay', 'Copper Bay', 'Mahogany Bay', 'Honey Bay', 'Wild Bay'];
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
const plainBlackNames = ['Nonfading Black', 'Fading Black'];
const blackNames = [...plainBlackNames, 'Smoky Black'];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const buckskinNames = ['Classic Buckskin', 'Golden Buckskin', 'Buttermilk Buckskin', 'Copper Buckskin'];

// Fitted family shares of the whole breed (see the header); the bead's targets are in brackets.
const grayTarget = 14.29; // 14 / 0.98
const bayFit = 38.78; // 38 / 0.98
const sealBrownFit = 4.13;
const bayKeptFit = 34.64;
const chestnutFit = 24.6; // 24 / 0.98 = 24.49
const blackFit = 16.35; // 16 / 0.98 = 16.33
const smokyBlackFit = 1.38;
const plainBlackFit = 14.97;
const buckskinFit = 3.54; // 3 / 0.98 = 3.06
const sealBuckskinFit = 0.38;
const buckskinKeptFit = 3.16;
const palominoFit = 2.26; // 3 / 0.98 = 3.06

// Each shade check: the names counted, the percent of the whole breed (bead shade share scaled to
// the fitted family), the family and shadeBias key whose weight sets it, and the family percent.
const shadeChecks = [
  { names: ['Standard Bay'], percent: 16.8442, family: 'Bay', key: 'standard', familyPercent: bayKeptFit },
  { names: ['Golden Bay'], percent: 3.0938, family: 'Bay', key: 'light', familyPercent: bayKeptFit },
  { names: ['Blood Bay'], percent: 4.1251, family: 'Bay', key: 'blood', familyPercent: bayKeptFit },
  { names: ['Copper Bay'], percent: 3.0938, family: 'Bay', key: 'copper', familyPercent: bayKeptFit },
  { names: ['Mahogany Bay'], percent: 5.5002, family: 'Bay', key: 'dark', familyPercent: bayKeptFit },
  { names: ['Honey Bay'], percent: 1.7188, family: 'Bay', key: 'honey', familyPercent: bayKeptFit },
  ...sealBrownNames.map((name, i) => ({
    names: [name],
    percent: sealBrownFit / 6,
    family: 'Seal Brown',
    key: sealBrownKeys[i],
    familyPercent: sealBrownFit,
  })),
  { names: ['Nonfading Black'], percent: 11.52, family: 'Black', key: 'standard', familyPercent: plainBlackFit },
  { names: ['Fading Black'], percent: 3.44, family: 'Black', key: 'faded', familyPercent: plainBlackFit },
  { names: ['Standard Chestnut'], percent: 7.13, family: 'Chestnut', key: 'standard', familyPercent: chestnutFit },
  { names: ['Red Chestnut'], percent: 7.87, family: 'Chestnut', key: 'medium', familyPercent: chestnutFit },
  { names: ['Light Chestnut'], percent: 2.71, family: 'Chestnut', key: 'light', familyPercent: chestnutFit },
  { names: ['Golden Chestnut'], percent: 1.72, family: 'Chestnut', key: 'golden', familyPercent: chestnutFit },
  {
    names: ['Dark Chestnut', 'Liver Chestnut'],
    percent: 5.17,
    family: 'Chestnut',
    key: 'dark',
    familyPercent: chestnutFit,
  },
  { names: ['Classic Buckskin'], percent: 1.422, family: 'Buckskin', key: 'standard', familyPercent: buckskinKeptFit },
  { names: ['Golden Buckskin'], percent: 0.8848, family: 'Buckskin', key: 'golden', familyPercent: buckskinKeptFit },
  { names: ['Buttermilk Buckskin'], percent: 0.5372, family: 'Buckskin', key: 'cream', familyPercent: buckskinKeptFit },
  { names: ['Copper Buckskin'], percent: 0.316, family: 'Buckskin', key: 'copper', familyPercent: buckskinKeptFit },
  { names: ['Classic Palomino'], percent: 0.791, family: 'Palomino', key: 'standard', familyPercent: palominoFit },
  { names: ['Golden Palomino'], percent: 0.565, family: 'Palomino', key: 'golden', familyPercent: palominoFit },
  { names: ['Light Palomino'], percent: 0.339, family: 'Palomino', key: 'light', familyPercent: palominoFit },
  { names: ['Dark Palomino'], percent: 0.2712, family: 'Palomino', key: 'dark', familyPercent: palominoFit },
  { names: ['Chocolate Palomino'], percent: 0.1808, family: 'Palomino', key: 'chocolate', familyPercent: palominoFit },
  { names: ['Isabella Palomino'], percent: 0.113, family: 'Palomino', key: 'isabella', familyPercent: palominoFit },
];

const allowedFor = family => ({ Palomino: palominoTolerance, Buckskin: buckskinTolerance })[family] ?? tolerance;

// Family checks on the whole-breed stream, each at the default tolerance (the family names and fitted percents above).
const familyChecks = [
  { label: 'gray', percent: grayTarget },
  { label: 'bay with seal brown', percent: bayFit },
  { label: 'seal brown', percent: sealBrownFit },
  { label: 'black', percent: blackFit },
  { label: 'plain black', percent: plainBlackFit },
  { label: 'Smoky Black', percent: smokyBlackFit },
  { label: 'chestnut', percent: chestnutFit },
  { label: 'palomino', percent: palominoFit },
  { label: 'buckskin with Seal Buckskin', percent: buckskinFit },
  { label: 'Seal Buckskin', percent: sealBuckskinFit },
];

// One forced-loci stream per shade family: the loci that make every horse of the family (the rest come from the
// real generator), so the shade shares are read from the engine's own shade roll (see the header).
const forcedLoci = {
  Bay: { E_Extension: 'E/e', A_Agouti: 'A/A', G_Gray: 'g/g', Cr_Cream: 'n/n' },
  'Seal Brown': { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g', Cr_Cream: 'n/n' },
  Black: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g', Cr_Cream: 'n/n' },
  Chestnut: { E_Extension: 'e/e', G_Gray: 'g/g', Cr_Cream: 'n/n' },
  Buckskin: { E_Extension: 'E/e', A_Agouti: 'A/A', G_Gray: 'g/g', Cr_Cream: 'n/Cr' },
  Palomino: { E_Extension: 'e/e', A_Agouti: 'A/A', G_Gray: 'g/g', Cr_Cream: 'n/Cr' },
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
const withinTolerance = ({ family, familyPercent }) => (allowedFor(family) / familyPercent) * 100;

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
    const phenotype = namedBreedPhenotype(genotype, profile, rng);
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
      const phenotype = namedBreedPhenotype(genotype, profile, rng);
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
    const phenotype = namedBreedPhenotype(genotype, profile, namerRng);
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
// Every name of a new horse with two Creams, plain or with another gene. The rarest may be missing from the stream.
const twoCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];

describe('Belgian Riding Pony coat colors (Equoria-vxs6e)', () => {
  let profile;
  let space;
  let named; // the allowed genotype space, named once through the real namer
  let families; // the whole-breed stream: family shares, gray, name set, off-list genotypes
  const forced = new Map(); // one forced-loci shade stream per color family

  beforeAll(() => {
    ({ profile } = parseBreedSourceFile(readFileSync(breedFile, 'utf8'), 'Belgian Riding Pony.txt'));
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
    expect([names, Math.abs(estimate - percent) < allowedFor(family)]).toEqual([names, true]);
  };
  const shadeFamily = family => shadeChecks.filter(check => check.family === family);

  it('rolls gray at the target 14.29 of the whole breed (14 spread over the 2 percent Unknown)', () => {
    expect(Math.abs((families.grays / families.rolls) * 100 - grayTarget)).toBeLessThan(tolerance);
  });

  it('rolls bay (seal brown inside it) at 38.78 and black at 16.35, with Smoky Black 1.38 inside it', () => {
    near(families, [...bayNames, ...sealBrownNames], bayFit);
    near(families, sealBrownNames, sealBrownFit);
    near(families, blackNames, blackFit);
    near(families, plainBlackNames, plainBlackFit);
    near(families, ['Smoky Black'], smokyBlackFit);
  });

  it('rolls chestnut 24.6, palomino 2.26 (bead 3.06) and buckskin 3.54 with Seal Buckskin 0.38 (bead 3.06)', () => {
    near(families, chestnutNames, chestnutFit);
    near(families, palominoNames, palominoFit);
    near(families, [...buckskinNames, 'Seal Buckskin'], buckskinFit);
    near(families, ['Seal Buckskin'], sealBuckskinFit);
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

  it('rolls Wild Bay from the A+ allele, not from a shade weight', () => {
    expect(families.counts.has('Wild Bay')).toBe(true);
    for (const result of forced.values()) {
      expect([...result.namesByShade.values()].some(names => names.has('Wild Bay'))).toBe(false);
    }
    expect(profile.shadeBias.Bay.wild).toBeUndefined();
  });

  it('rolls the plain black shades 11.52 : 3.44 (0.77 : 0.23 of the plain black the cream leaves)', () => {
    for (const check of shadeFamily('Black')) {
      nearShade(check);
    }
  });

  it('rolls each chestnut shade at its share of the fitted chestnut (Dark and Liver together 5.17)', () => {
    for (const check of shadeFamily('Chestnut')) {
      nearShade(check);
    }
  });

  it('rolls each buckskin shade at the bead share of the fitted buckskin (Seal Buckskin counted apart)', () => {
    for (const check of shadeFamily('Buckskin')) {
      nearShade(check);
    }
  });

  it('rolls each palomino shade at the bead share of the fitted palomino', () => {
    for (const check of shadeFamily('Palomino')) {
      nearShade(check);
    }
  });

  it('rolls only the named coats, never dun, white, roan or pinto, and no genotype outside the list', () => {
    const known = new Set([
      'Wild Buckskin',
      ...twoCreamNames,
      ...bayNames,
      ...sealBrownNames,
      ...blackNames,
      ...chestnutNames,
      ...palominoNames,
      ...buckskinNames,
      'Seal Buckskin',
    ]);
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
    for (const { family } of shadeChecks) {
      expect(allowedFor(family)).toBeLessThanOrEqual(0.15);
    }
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
      expect([names, allowedFor(family) < Math.min(...shifts)]).toEqual([names, true]);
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

  it('keeps the seed file honest: gray, cream and the base loci only', () => {
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.E_Extension.sort()).toEqual(['E/E', 'E/e', 'e/e']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.914, 'n/Cr': 0.0841, 'Cr/Cr': 0.0019 });
    expect(profile.allowedAlleles.D_Dun).toEqual(['nd2/nd2']);
    expect(profile.allowedAlleles.Rn_Roan).toEqual(['rn/rn']);
    expect(profile.allowedAlleles.TO_Tobiano).toEqual(['to/to']);
    expect(profile.allowedAlleles.SW_SplashWhite).toEqual(['n/n']);
    expect(profile.allowedAlleles.W_DominantWhite).toEqual(['w/w']);
    expect(Object.keys(profile.shadeBias).sort()).toEqual([
      'Bay',
      'Black',
      'Buckskin',
      'Chestnut',
      'Cremello',
      'Palomino',
      'Perlino',
      'Seal Brown',
      'Seal Buckskin',
      'Seal Perlino',
      'Smoky Cream',
      'Wild Buckskin',
      'Wild Perlino',
    ]);
    expect(profile.disallowedCombinations).toEqual({});
  });

  it('sells these colors with two Creams, together at their share', () => {
    expect(namesWithTwoCreams(profile)).toEqual(twoCreamNames);
    // 0.19 percent, less the 14.29 percent of it that gray covers
    near(families, twoCreamNames, 0.1628, 0.02);
  });
});
