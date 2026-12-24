/**
 * Budyonny founder coat colors (Equoria-juw85, from the owner-requested breed color audit).
 *
 * Old contract (seed before this bead): Chestnut 50, Bay 35, Black 15 before Grey, Grey 10.
 * First contract (Equoria-juw85): one 5-point step in the direction the All-Russian Horse Breeding Institute selection
 * program (2015-24, section 2.3, Tables 9-10) shows: Chestnut 55, Bay 35, Black 10 before Grey, and
 * Grey 5 (Q-DESK-682: small fixed steps, never to a quoted number).
 *
 * Equoria-70csq (owner ruling Q-DESK-682 B, which authorises changing this test). Old contract: Chestnut 55, Bay 35,
 * Black 10 before Grey. New contract: a second small step the same way, Chestnut 60, Bay 35, Black 5; Grey stays 5.
 * Rabicano is out too (Q-DESK-760; tested in breedBatchSevenMarkingsCoatColors.test.mjs). Gray masks the base color,
 * so the targets below are percent of the whole breed with the 5 percent gray removed (x 0.95).
 *
 * Documented cost: the program's dated core-mare counts (about 75 percent Chestnut, 4 of 208 Black,
 * no Grey) still lie further away, so the mix stays short of them. Palomino (3 of 148
 * private mares in 2004) is not added: it has no usable share and waits on Dot's color research
 * (Q-DESK-752). Chestnut shade weights are unchanged (no published shade figures).
 *
 * Targets are hard-coded constants. Seal Brown (At/At and At/a with E_, 4.522) is part of the Bay
 * family (33.25); plain Bay is 28.728. The seed has no dun, roan, cream, silver or pinto allele
 * pair, so no seal brown modifier coat may roll;
 * every seal brown modifier name the namer has (sealBrownModifierNames.mjs) has its own never-rolls check.
 * Breeding keeps any
 * non-lethal genotype whose alleles belong to the breed, so these are starting rolls only.
 *
 * Streams (Equoria-bllre; the real generator costs about 65 microseconds a horse under jest, the shade roll about 1):
 *   whole breed  one stream through the real generator and namer, sized to the 4 sampling deviation need of its
 *                tightest family check (Chestnut 57 at 0.3 points): every family, the gray share, the name
 *                set, the pattern flags and the seal brown modifiers are read from it.
 *   shades       each color family's shade is rolled by its own shadeBias weights, so the shade shares are read
 *                from one forced-loci stream per family (the family's loci fixed, the engine's own shade roll),
 *                sized to the 4 deviation need of the family's rarest check. A lockstep of real horses per family
 *                (the real generator and namer against a twin of the same seed) proves the direct roll is the
 *                namer's own shade roll and maps every shade to its names. A shade share of the whole breed is
 *                the family share times the shade's share within the family; the family share has its own
 *                check on the whole stream.
 *   allowed genotype space  every genotype the generator can mint (162: E, A, D and G pairs, enumerated through the
 *                generator's own mintable rules) named once by the real namer over 400 shade draws each: the name
 *                set, pattern flags, off-list pairs and seal modifier names of the whole space are asserted, however
 *                rare the genotype. This replaces the old 1.65M-horse scan with an exhaustive one; the whole stream
 *                still scans its own horses and every genotype it rolls must be in the enumerated space.
 * Stream sizes are hard-coded constants; the last test reads those same constants and the tallied sizes and fails
 * below a literal 4 sampling deviations (cutting any stream fails it).
 *
 * Owner rulings 2026-12-17 and 2026-12-22 (Equoria-j6cg4; authorise changing this test). Old contract: only some shades
 * of bay and chestnut rolled, and never Wild Bay. New contract: every shade of each color rolls, and Wild Bay is rare and
 * counted inside bay. Color family totals are unchanged.
 *
 * Coverage table (tolerance in points of the whole breed; sd multiple at the tallied size; measured for Equoria-70csq):
 *   family / check        whole-breed share   stream                      tolerance  sd multiple
 *   Chestnut              57                  whole breed (443,545)       0.30       4.04
 *   Bay family            33.25               whole breed                 0.30       4.24
 *   Black                 4.75                whole breed                 0.30       9.39
 *   Seal Brown            4.522               whole breed                 0.30       9.62
 *   Grey                  5                   whole breed                 0.30       9.17
 *   Chestnut shades (5)   3.99-16.53          forced Chestnut (475,712)   0.15       4.00 or more
 *   Bay shades (6)        1.4242-13.9576      forced Bay (146,000)        0.15       4.03 or more
 *   Black shades (2)      2.375               forced Black (16,045)       0.15       8.00
 *   Seal Brown shades (6) 0.7537              forced Seal Brown (2,020)   0.15       4.00
 * Five other seed sets (every seed + 11000 ... 55000) were run by script and none failed: the largest deviation used 54
 * percent of its tolerance (a shade, 0.081 points).
 */
import { describe, it, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { selectShade } from '../services/coatShade.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { allowedGenotypeSpace } from '../../../__tests__/helpers/allowedGenotypeSpace.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Budyonny.txt', import.meta.url);
const familyTolerance = 0.3;
const shadeTolerance = 0.15;
const lockstepRolls = 20000;
const wholeSeed = 20261217;
// Hard-coded stream sizes, each the 4 sampling deviation need of its rarest check at its tolerance (the sizing
// test reads these same constants and fails below a literal 4 deviations, so cutting one fails it).
const wholeRolls = 443545;
const spaceDraws = 400;
const spaceGenotypes = 216;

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
const grey = 'GREY';

const familyTargets = [
  { label: 'Chestnut', names: chestnutNames, percent: 57 },
  { label: 'Bay family', names: [...bayNames, ...sealNames], percent: 33.25 },
  { label: 'Black', names: blackNames, percent: 4.75 },
  { label: 'Seal Brown', names: sealNames, percent: 4.522 },
  { label: 'Grey', names: [grey], percent: 5 },
];

const shadeTargets = [
  // Standard joins at 29 and Golden at 7 in a hundred; the researched 25 / 40 / 35 keep their proportions in the rest.
  { names: ['Standard Chestnut'], percent: 16.53 },
  { names: ['Golden Chestnut'], percent: 3.99 },
  { names: ['Light Chestnut'], percent: 9.12 },
  { names: ['Red Chestnut'], percent: 14.592 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], percent: 12.768 },
  // Plain bay is 28.728 less the 0.2432 that is Wild Bay.
  { names: ['Standard Bay'], percent: 13.9576 },
  { names: ['Golden Bay'], percent: 2.5636 },
  { names: ['Blood Bay'], percent: 3.4182 },
  { names: ['Copper Bay'], percent: 2.5636 },
  { names: ['Mahogany Bay'], percent: 4.5576 },
  { names: ['Honey Bay'], percent: 1.4242 },
  { names: ['Nonfading Black'], percent: 2.375 },
  { names: ['Fading Black'], percent: 2.375 },
  ...sealNames.map(name => ({ names: [name], percent: 4.522 / 6 })),
];

// One forced-loci stream per color family: the loci that make every horse of the family, the family's share of
// the whole breed (percent), and each shadeBias key with the shade targets (above) it rolls.
const forcedStreams = [
  {
    family: 'Chestnut',
    rolls: 475712,
    seed: 20261218,
    loci: { E_Extension: 'e/e', A_Agouti: 'A/A', G_Gray: 'g/g' },
    familyPercent: 57,
    shades: {
      standard: ['Standard Chestnut'],
      golden: ['Golden Chestnut'],
      light: ['Light Chestnut'],
      medium: ['Red Chestnut'],
      dark: ['Dark Chestnut', 'Liver Chestnut'],
    },
  },
  {
    family: 'Bay',
    rolls: 146000,
    seed: 20261219,
    loci: { E_Extension: 'E/e', A_Agouti: 'A/A', G_Gray: 'g/g' },
    familyPercent: 28.4848,
    shades: {
      standard: ['Standard Bay'],
      light: ['Golden Bay'],
      blood: ['Blood Bay'],
      copper: ['Copper Bay'],
      dark: ['Mahogany Bay'],
      honey: ['Honey Bay'],
    },
  },
  {
    family: 'Black',
    rolls: 16045,
    seed: 20261220,
    loci: { E_Extension: 'E/e', A_Agouti: 'a/a', G_Gray: 'g/g' },
    familyPercent: 4.75,
    shades: { standard: ['Nonfading Black'], faded: ['Fading Black'] },
  },
  {
    family: 'Seal Brown',
    rolls: 2020,
    seed: 20261221,
    loci: { E_Extension: 'E/e', A_Agouti: 'At/a', G_Gray: 'g/g' },
    familyPercent: 4.522,
    shades: {
      standard: ['Standard Seal Brown'],
      light: ['Light Seal Brown'],
      dark: ['Dark Seal Brown'],
      black: ['Black Seal Brown'],
      mahogany: ['Mahogany Seal Brown'],
      chocolate: ['Chocolate Seal Brown'],
    },
  },
];

// Sampling deviation (points) of a share of percent over n rolls. A shade's whole-breed share is its family's
// percent times its within-family share.
const sampleDeviation = (percent, n) => Math.sqrt(((percent / 100) * (1 - percent / 100)) / n) * 100;
const forcedChecks = ({ family, familyPercent, shades }) =>
  Object.values(shades).map(names => {
    const { percent } = shadeTargets.find(target => target.names.join() === names.join());
    return { family, names, percent, withinPercent: (percent / familyPercent) * 100, familyPercent };
  });

function roll(profile, seed, rolls, space) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  const seen = new Set();
  for (let i = 0; i < rolls; i++) {
    const genotype = generateGenotype(profile, rng);
    seen.add(space.signature(genotype));
    const phenotype = calculateBreedPhenotype(genotype, profile, rng);
    const key = phenotype.isGrey ? grey : phenotype.colorName;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    for (const flag of patternFlags) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, seen, rolls };
}

const patternFlags = [
  'isAppaloosa',
  'isWhite',
  'isRoan',
  'hasTobiano',
  'hasFrameOvero',
  'hasSabino',
  'hasSplash',
  'isBrindle',
];

// Every genotype the generator can mint (enumerated once), named by the real namer over many shade draws: the
// complete name set, pattern flags and off-list pairs of the allowed genotype space, however rare a genotype rolls.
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
      names.add(phenotype.isGrey ? grey : phenotype.colorName);
      for (const flag of patternFlags) {
        if (phenotype[flag]) {
          flags.add(flag);
        }
      }
    }
  }
  return { names, flags, offList };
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
    if (!stream.shades[shade]?.includes(phenotype.colorName)) {
      mismatches++;
    }
    if (!namesByShade.has(shade)) {
      namesByShade.set(shade, new Set());
    }
    namesByShade.get(shade).add(phenotype.colorName);
  }
  return { rolls, tallies, namesByShade, mismatches };
}

// Seal brown modifier names this breed's own seed genes can roll (its genes make none). Every other name of the namer is absent.
const rollingSealModifierNames = [];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Budyonny coat colors (Equoria-juw85)', () => {
  let name;
  let profile;
  let whole;
  let space;
  let named;
  const forced = new Map();

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Budyonny.txt'));
    space = allowedGenotypeSpace(profile);
    named = nameAllowedSpace(profile, space);
    whole = roll(profile, wholeSeed, wholeRolls, space);
    for (const stream of forcedStreams) {
      forced.set(stream.family, rollForced(profile, stream));
    }
  }, 90000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance) =>
    expect([names, Math.abs(share(stream, names) * 100 - percent) < tolerance]).toEqual([names, true]);

  it('reads the Budyonny seed and pins the stepped base and gray weights', () => {
    expect(name).toBe('Budyonny');
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.6, 'E/e': 0.28, 'E/E': 0.12 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.125,
      'A/a': 0.4158,
      'A/A': 0.2218,
      'A/At': 0.112,
      'At/At': 0.014,
      'At/a': 0.105,
      'A+/A': 0.0022,
      'A+/a': 0.0042,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.95, 'G/g': 0.0425, 'G/G': 0.0075 });
  });

  it('rolls only the named bay, seal brown, chestnut and black coats, with no pattern flags', () => {
    const known = new Set([...bayNames, ...sealNames, ...chestnutNames, ...blackNames, grey]);
    expect([...whole.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
    expect([...whole.flags]).toEqual([]);
    // The whole allowed genotype space, named once through the real namer.
    expect([...named.names].filter(coat => !known.has(coat))).toEqual([]);
    expect([...named.flags]).toEqual([]);
    expect(named.offList).toBe(0);
    for (const { family, shades } of forcedStreams) {
      const named = new Set(Object.values(shades).flat());
      for (const names of forced.get(family).namesByShade.values()) {
        expect([...names].filter(coat => !named.has(coat))).toEqual([]);
      }
    }
  });

  it('never rolls a modifier on the seal brown base', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, whole.counts.has(modifier)]).toEqual([modifier, false]);
      expect([modifier, named.names.has(modifier)]).toEqual([modifier, false]);
    }
    for (const { family } of forcedStreams) {
      for (const names of forced.get(family).namesByShade.values()) {
        expect(sealModifierNames.filter(modifier => names.has(modifier))).toEqual([]);
      }
    }
  });

  it('rolls each family at its share of the whole breed: Chestnut 57, Bay family 33.25, Black 4.75, Grey 5', () => {
    for (const { names, percent } of familyTargets) {
      near(whole, names, percent, familyTolerance);
    }
    near(whole, ['Wild Bay'], 0.243, 0.05);
  });

  it('names every horse of each forced family as the direct shade roll does, and maps every shade to its names', () => {
    for (const { family, shades } of forcedStreams) {
      const result = forced.get(family);
      expect(result.mismatches).toBe(0);
      expect([...result.tallies.keys()].sort()).toEqual(Object.keys(shades).sort());
      expect([...result.namesByShade.keys()].sort()).toEqual(Object.keys(shades).sort());
      for (const [key, names] of Object.entries(shades)) {
        expect([family, key, [...result.namesByShade.get(key)].sort()]).toEqual([family, key, [...names].sort()]);
      }
    }
  });

  it('rolls every shade at its share of the whole breed (family share times the shade share within the family)', () => {
    for (const stream of forcedStreams) {
      const result = forced.get(stream.family);
      for (const { names, percent, familyPercent } of forcedChecks(stream)) {
        const key = Object.keys(stream.shades).find(shade => stream.shades[shade].join() === names.join());
        const estimate = ((result.tallies.get(key) ?? 0) / result.rolls) * familyPercent;
        expect([names, Math.abs(estimate - percent) < shadeTolerance]).toEqual([names, true]);
      }
    }
  });

  it('enumerates the allowed genotype space, and every genotype the whole stream rolled is in it', () => {
    expect(space.genotypes).toHaveLength(spaceGenotypes);
    const signatures = new Set(space.genotypes.map(space.signature));
    expect(signatures.size).toBe(spaceGenotypes);
    expect([...whole.seen].filter(signature => !signatures.has(signature))).toEqual([]);
  });

  it('sizes every check at 4 sampling deviations or more, from the same constants and the tallied sizes', () => {
    expect(whole.rolls).toBe(wholeRolls);
    const multiples = [
      ...familyTargets.map(({ label, percent }) => [label, familyTolerance / sampleDeviation(percent, whole.rolls)]),
      ...forcedStreams.flatMap(stream =>
        forcedChecks(stream).map(({ names, withinPercent, familyPercent }) => [
          names.join('/'),
          ((shadeTolerance / familyPercent) * 100) / sampleDeviation(withinPercent, forced.get(stream.family).rolls),
        ]),
      ),
    ];
    expect(familyTolerance).toBeLessThanOrEqual(0.3);
    expect(shadeTolerance).toBeLessThanOrEqual(0.15);
    expect(multiples.filter(([, multiple]) => multiple < 4 - 1e-9)).toEqual([]);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([
      name,
      whole.counts.has(name) ||
        named.names.has(name) ||
        [...forced.values()].some(({ namesByShade }) => [...namesByShade.values()].some(names => names.has(name))),
    ]).toEqual([name, false]);
  });
});
