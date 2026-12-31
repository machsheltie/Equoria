/**
 * Canadian horse founder coat colors (Equoria-jpvze, Dot's color audit).
 *
 * Old contract (seed before this bead): Black 44, Bay family 36, Chestnut 20 percent of genotype
 * draws (E/e weights 0.20 / 0.42 / 0.38; a/a 0.55). New contract (owner ruling Q-DESK-682 B: move
 * only in the direction the research shows, one fixed 5-point step, never to a quoted number): the
 * breed association describes the stock as mostly black (about 70 percent). That figure is
 * direction evidence only. Black rises 5 points to 49; the research names no over-represented
 * family, so the 5 points come in proportion from the non-black families: Bay family 36 -> 32.79 and
 * Chestnut 20 -> 18.21. The Seal Brown share of the Bay family, the shade splits, Grey 1.5 percent,
 * single Cream 1 percent and every marking rate are unchanged.
 *
 * Documented cost (constants only, below): Black is still far below the association description
 * after this one step. The 70 percent figure is not copied (Q-DESK-682). Large white markings stay
 * as they are (white-marking gene rates, Q-DESK-683).
 *
 * Targets are percentages of the whole breed, hard-coded. Grey (G/g 1.5) shows as a grey coat over
 * any base; the remaining 98.5 percent is split by genotype, and one-copy Cream (1 percent) turns
 * Black into Smoky Black, Bay into Buckskin, Chestnut into Palomino and Seal Brown into Seal
 * Buckskin. Plain (no Cream, no Grey) shares: Black 47.7827, Bay 27.285, Seal Brown 4.6897,
 * Chestnut 17.7575. The seed has no dun, roan, pinto or silver allele pair, so the only seal brown modifier coat
 * that may roll is Seal Buckskin, a Cream coat that rolls only with Cream; every other seal brown modifier name the namer
 * has (sealBrownModifierNames.mjs) has its own never-rolls check.
 *
 * Streams, each on its own fixed arbitrary seed, sized so each tolerance is at least about 4
 * standard deviations of sampling error (checked on five other seeds in a scratch run): family 0.3
 * points on 480,000 rolls; Grey 0.1 points on the same stream; shade streams force the base color,
 * Grey off and Cream off and roll only the shade, as breed points (share within the stream times
 * the plain family percent), tolerance 0.15 or less (the Black shades, which need a stream of 420,000 rolls,
 * are in canadianHorseBlackShadeColors.test.mjs); the small Cream coats are checked on a stream
 * with Cream forced on and Grey off, in breed points (share within the stream times 0.985).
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
import { parseBreedSourceFile } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { generateGenotype } from '../services/genotypeGenerationService.mjs';
import { calculateBreedPhenotype } from '../services/phenotypeCalculationService.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { namesWithTwoCreams } from './doubleCreamsSold.mjs';
import { absentSealBrownModifierNames } from './sealBrownModifierNames.mjs';

const file = new URL('../../../data/breeds/Canadian horse.txt', import.meta.url);
const familyRolls = 480000;
const familySeed = 20261411;
const creamRolls = 6000;
const creamSeed = 20261412;
const sealCreamRolls = 1500;
const sealCreamSeed = 20261413;
const noGrey = { 'g/g': 1 };
const noCream = { 'n/n': 1 };
const shadeStreams = [
  {
    id: 'Bay',
    rolls: 130000,
    seed: 20261414,
    e: { 'E/E': 1 },
    a: { 'A/A': 1 },
    familyPercent: 27.0457,
    tolerance: 0.15,
  },
  {
    id: 'Chestnut',
    rolls: 65000,
    seed: 20261416,
    e: { 'e/e': 1 },
    a: { 'a/a': 1 },
    familyPercent: 17.7575,
    tolerance: 0.15,
  },
  {
    id: 'Seal Brown',
    rolls: 3500,
    seed: 20261417,
    e: { 'E/E': 1 },
    a: { 'At/a': 1 },
    familyPercent: 4.6897,
    tolerance: 0.12,
  },
];
const familyTolerance = 0.3;
const greyTolerance = 0.1;
const creamTolerances = { smoky: 0.03, buckskin: 0.025, palomino: 0.025, sealBuckskin: 0.006 };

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
const greyNames = ['White Grey', 'Rose Grey', 'Steel Grey', 'Dapple Grey', 'Light Dapple Grey', 'Fleabitten Grey'];
const smokyNames = ['Smoky Black'];
const buckskinNames = [
  'Classic Buckskin',
  'Golden Buckskin',
  'Buttermilk Buckskin',
  'Copper Buckskin',
  'Wild Buckskin',
];
const palominoNames = [
  'Classic Palomino',
  'Golden Palomino',
  'Light Palomino',
  'Dark Palomino',
  'Chocolate Palomino',
  'Isabella Palomino',
];
const sealBuckskinNames = ['Seal Buckskin'];
// Two Creams: rare, so they may appear in a stream and are proven from the genes.
const doubleCreamNames = ['Cremello', 'Perlino', 'Seal Perlino', 'Smoky Cream', 'Wild Perlino'];
const sealModifierNames = ['Seal Brown Roan', 'Seal Dun', 'Seal Brown Dunskin'];

// Family targets, percent of the whole breed.
const familyTargets = [
  { label: 'Plain Black', names: blackNames, percent: 47.7827 },
  { label: 'Plain Bay', names: bayNames, percent: 27.285 },
  { label: 'Plain Seal Brown', names: sealNames, percent: 4.6897 },
  { label: 'Plain Chestnut', names: chestnutNames, percent: 17.7575 },
];

// One-copy Cream coats, percent of the whole breed, on the stream with Cream forced on and Grey off.
const creamTargets = [
  { label: 'Smoky Black', names: smokyNames, percent: 0.4344, tolerance: creamTolerances.smoky },
  { label: 'Buckskin', names: buckskinNames, percent: 0.248, tolerance: creamTolerances.buckskin },
  { label: 'Palomino', names: palominoNames, percent: 0.1615, tolerance: creamTolerances.palomino },
  { label: 'Seal Buckskin', names: sealBuckskinNames, percent: 0.0427, tolerance: creamTolerances.sealBuckskin },
];
const creamStreamPercent = 0.8865;

// Shade targets, percent of the whole breed, with the stream and shadeBias key that set them.
const shadeTargets = [
  { names: ['Standard Bay'], family: 'Bay', key: 'standard', percent: 13.2524 },
  { names: ['Golden Bay'], family: 'Bay', key: 'light', percent: 2.4341 },
  { names: ['Blood Bay'], family: 'Bay', key: 'blood', percent: 3.2455 },
  { names: ['Copper Bay'], family: 'Bay', key: 'copper', percent: 2.4341 },
  { names: ['Mahogany Bay'], family: 'Bay', key: 'dark', percent: 4.3273 },
  { names: ['Honey Bay'], family: 'Bay', key: 'honey', percent: 1.3523 },
  { names: ['Standard Chestnut'], family: 'Chestnut', key: 'standard', percent: 5.1497 },
  { names: ['Red Chestnut'], family: 'Chestnut', key: 'medium', percent: 5.6824 },
  { names: ['Light Chestnut'], family: 'Chestnut', key: 'light', percent: 1.9533 },
  { names: ['Golden Chestnut'], family: 'Chestnut', key: 'golden', percent: 1.243 },
  { names: ['Dark Chestnut', 'Liver Chestnut'], family: 'Chestnut', key: 'dark', percent: 3.7291 },
  ...[
    ['Standard Seal Brown', 'standard'],
    ['Light Seal Brown', 'light'],
    ['Dark Seal Brown', 'dark'],
    ['Black Seal Brown', 'black'],
    ['Mahogany Seal Brown', 'mahogany'],
    ['Chocolate Seal Brown', 'chocolate'],
  ].map(([coat, key]) => ({ names: [coat], family: 'Seal Brown', key, percent: 4.6897 / 6 })),
];
// The bay stream forces A/A, so it rolls the plain shades: 27.285 less the 0.2393 that is Wild Bay.
const familyPercents = { Bay: 27.0457, Chestnut: 17.7575, 'Seal Brown': 4.6897 };
const shadeTolerances = { Bay: 0.15, Chestnut: 0.15, 'Seal Brown': 0.12 };

// Gaps to the association description after one step, constants only (no roll).
const documentedCosts = {
  question: 'Q-DESK-682',
  blackDescriptionPercent: 70,
  blackGameGenotypePercent: 49,
};

const flagNames = ['isAppaloosa', 'isWhite', 'hasTobiano', 'hasFrameOvero', 'hasSabino', 'hasSplash', 'isBrindle'];

function roll(profile, seed, rolls) {
  const rng = seededRng(seed);
  const counts = new Map();
  const flags = new Set();
  for (let i = 0; i < rolls; i++) {
    const phenotype = calculateBreedPhenotype(generateGenotype(profile, rng), profile, rng);
    counts.set(phenotype.colorName, (counts.get(phenotype.colorName) ?? 0) + 1);
    for (const flag of flagNames) {
      if (phenotype[flag]) {
        flags.add(flag);
      }
    }
  }
  return { counts, flags, rolls };
}

const forcedProfile = (profile, loci) => {
  const forced = JSON.parse(JSON.stringify(profile));
  Object.assign(forced.alleleWeights, loci);
  return forced;
};

// Seal brown modifier names this breed's own seed genes can roll. Every other name of the namer is absent.
const rollingSealModifierNames = ['Seal Buckskin', 'Seal Perlino'];
const absentSealModifierNames = absentSealBrownModifierNames(rollingSealModifierNames);

describe('Canadian horse coat colors (Equoria-jpvze)', () => {
  let name;
  let profile;
  let familyStream;
  let creamStream;
  let sealCreamStream;
  const shadeStreamsById = {};
  const allStreams = () => [familyStream, creamStream, sealCreamStream, ...Object.values(shadeStreamsById)];

  beforeAll(() => {
    ({ name, profile } = parseBreedSourceFile(readFileSync(file, 'utf8'), 'Canadian horse.txt'));
    familyStream = roll(profile, familySeed, familyRolls);
    creamStream = roll(forcedProfile(profile, { G_Gray: noGrey, Cr_Cream: { 'n/Cr': 1 } }), creamSeed, creamRolls);
    sealCreamStream = roll(
      forcedProfile(profile, {
        E_Extension: { 'E/E': 1 },
        A_Agouti: { 'At/a': 1 },
        G_Gray: noGrey,
        Cr_Cream: { 'n/Cr': 1 },
      }),
      sealCreamSeed,
      sealCreamRolls,
    );
    for (const { id, rolls, seed, e, a } of shadeStreams) {
      shadeStreamsById[id] = roll(
        forcedProfile(profile, { E_Extension: e, A_Agouti: a, G_Gray: noGrey, Cr_Cream: noCream }),
        seed,
        rolls,
      );
    }
  }, 150000);

  const share = (stream, names) => names.reduce((sum, coat) => sum + (stream.counts.get(coat) ?? 0), 0) / stream.rolls;
  const near = (stream, names, percent, tolerance, familyPercent = 100) =>
    expect([names, Math.abs(share(stream, names) * familyPercent - percent) < tolerance]).toEqual([names, true]);

  it('reads the Canadian horse seed and pins its founder weights', () => {
    expect(name).toBe('Canadian horse');
    expect(profile.allowedAlleles.G_Gray).toEqual(['g/g', 'G/g']);
    expect(profile.allowedAlleles.Cr_Cream).toEqual(['n/n', 'n/Cr', 'Cr/Cr']);
    expect(profile.alleleWeights.E_Extension).toEqual({ 'e/e': 0.1821, 'E/e': 0.4294, 'E/E': 0.3885 });
    expect(profile.alleleWeights.A_Agouti).toEqual({
      'a/a': 0.5991,
      'A/a': 0.2117,
      'A/A': 0.0846,
      'A+/A': 0.0009,
      'A+/a': 0.0021,
      'A/At': 0.0428,
      'At/At': 0.0053,
      'At/a': 0.0535,
    });
    expect(profile.alleleWeights.G_Gray).toEqual({ 'g/g': 0.985, 'G/g': 0.015 });
    expect(profile.alleleWeights.Cr_Cream).toEqual({ 'n/n': 0.99, 'n/Cr': 0.009, 'Cr/Cr': 0.001 });
  });

  it('rolls only the named base, grey and cream coats, with no pattern flags', () => {
    const known = new Set([
      ...bayNames,
      ...sealNames,
      ...chestnutNames,
      ...blackNames,
      ...greyNames,
      ...smokyNames,
      ...buckskinNames,
      ...palominoNames,
      ...sealBuckskinNames,
      ...doubleCreamNames,
    ]);
    for (const stream of allStreams()) {
      expect([...stream.counts.keys()].filter(coat => !known.has(coat))).toEqual([]);
      expect([...stream.flags]).toEqual([]);
    }
  });

  it('sells these colors with two Creams', () => {
    expect(namesWithTwoCreams(profile)).toEqual(doubleCreamNames);
  });

  it('never rolls a modifier on the seal brown base, each checked by name', () => {
    for (const modifier of sealModifierNames) {
      expect([modifier, allStreams().some(stream => stream.counts.has(modifier))]).toEqual([modifier, false]);
    }
    // Seal Buckskin is the coat of one Cream on the seal brown base: only with Cream, never without it.
    expect(shadeStreamsById['Seal Brown'].counts.has('Seal Buckskin')).toBe(false);
    expect(sealCreamStream.counts.has('Seal Buckskin')).toBe(true);
  });

  it('rolls each color family at its share of the whole breed', () => {
    for (const { names, percent } of familyTargets) {
      near(familyStream, names, percent, familyTolerance);
    }
    // The forced bay stream carries no A+ allele, so Wild Bay is checked here and never rolls there.
    near(familyStream, ['Wild Bay'], 0.2393, 0.06);
    expect(shadeStreamsById.Bay.counts.has('Wild Bay')).toBe(false);
    near(familyStream, greyNames, 1.5, greyTolerance);
  });

  it('rolls the Cream coats at their shares of the whole breed', () => {
    for (const { names, percent, tolerance } of creamTargets) {
      near(creamStream, names, percent, tolerance, creamStreamPercent);
    }
  });

  it('rolls only Seal Buckskin on a forced seal brown base with Cream', () => {
    expect([...sealCreamStream.counts.keys()].sort()).toEqual(sealBuckskinNames);
  });

  it('rolls every forced base color only as coats of its own family', () => {
    const families = { Bay: bayNames, Chestnut: chestnutNames, 'Seal Brown': sealNames };
    for (const [id, names] of Object.entries(families)) {
      expect([id, [...shadeStreamsById[id].counts.keys()].filter(coat => !names.includes(coat))]).toEqual([id, []]);
    }
  });

  it('rolls every shade at its share of the whole breed', () => {
    for (const { names, percent, family } of shadeTargets) {
      near(shadeStreamsById[family], names, percent, shadeTolerances[family], familyPercents[family]);
    }
  });

  it('keeps every shade tolerance smaller than the shift a 0.05 change in its own weight causes', () => {
    for (const { names, family, key } of shadeTargets) {
      const weights = profile.shadeBias[family];
      const total = Object.values(weights).reduce((sum, value) => sum + value, 0);
      const base = (weights[key] / total) * familyPercents[family];
      const shifts = [0.05, -0.05].map(delta => {
        const changed = Math.max(0, weights[key] + delta);
        return Math.abs((changed / (total - weights[key] + changed)) * familyPercents[family] - base);
      });
      expect([names, shadeTolerances[family] < Math.min(...shifts)]).toEqual([names, true]);
    }
  });

  it('records the documented cost to the association description, naming the owner question', () => {
    expect(documentedCosts.question).toBe('Q-DESK-682');
    expect(documentedCosts.blackGameGenotypePercent).toBeLessThan(documentedCosts.blackDescriptionPercent);
  });

  it.each(absentSealModifierNames)('never rolls the seal brown modifier %s (the breed has no gene for it)', name => {
    expect([name, allStreams().some(stream => stream.counts.has(name))]).toEqual([name, false]);
  });
});
