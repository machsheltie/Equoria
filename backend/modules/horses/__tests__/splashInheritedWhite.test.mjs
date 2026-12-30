/**
 * Equoria-nh9na: a horse's splash genes never change the hidden white it passes on. A horse
 * fitted to marks that were rolled without its splash passes on what a twin without splash
 * passes on; a foal whose own marks were cut back to its breed's limits keeps the inherited
 * part of its first, free draw. Whatever the genes, the whole record can be saved and read.
 *
 * Every block that is compared goes through `usable`: two failed blocks are equal too.
 * Real code, a real strict breed, seeded random sources, no database.
 */

import { describe, it, expect, beforeAll } from '@jest/globals';
import { foalBirthMarkings } from '../services/birthMarkings.mjs';
import { developOrdinaryWhiteMasks, newDevelopmentSeed } from '../services/appearanceMarkingGeometry.mjs';
import { realizedOrdinaryWhiteLiabilities } from '../services/appearanceMarkingModel.mjs';
import {
  buildInheritedOrdinaryWhite,
  developmentBlockProblems,
  readOrdinaryWhiteBlock,
} from '../services/appearanceMarkingRecord.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import { loadBreedSourceProfiles } from '../../../seed/syncBreedGeneticProfiles.mjs';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import {
  builders,
  freeBuilders,
  listedSeeds,
  plainMarks,
  regions,
  usable,
  whiteMarks,
  withSplash,
  wordsOf,
} from './splashWhiteTestUtils.mjs';

const splashTwins = ['SW/n', 'SW1/n', 'SW1/SW3', 'SW2/SW2'];
const bothMarks = [
  ['plain', plainMarks],
  ['white', whiteMarks],
];
const inheritedPart = built => usable(built).ordinaryWhite.breedingValues;

describe('twins with and without splash pass on the same', () => {
  describe.each(Object.keys(builders))('%s', builder => {
    it.each(bothMarks)('fitted to %s marks: the same inherited part, seed and masks', (_, marks) => {
      for (const others of [{}, { W_DominantWhite: 'W20/w', TO_Tobiano: 'TO/to' }]) {
        for (const seed of listedSeeds(30)) {
          const twin = usable(builders[builder]({ seed, colorGenotype: others, marks }));
          expect(wordsOf(twin.development)).toEqual(marks);
          for (const pair of splashTwins) {
            const built = usable(builders[builder]({ seed, colorGenotype: withSplash(pair, others), marks }));
            expect(built.ordinaryWhite.breedingValues).toEqual(twin.ordinaryWhite.breedingValues);
            expect(built.development).toEqual(twin.development);
            // Its own part did change: the splash white is saved as splash white.
            expect(built.ordinaryWhite.patternShifts).not.toEqual(twin.ordinaryWhite.patternShifts);
          }
        }
      }
    });
  });

  it.each(freeBuilders)('%s: drawn freely, the same inherited part', builder => {
    for (const seed of listedSeeds(30)) {
      const twin = inheritedPart(builders[builder]({ seed, colorGenotype: {} }));
      for (const pair of splashTwins) {
        expect(inheritedPart(builders[builder]({ seed, colorGenotype: withSplash(pair) }))).toEqual(twin);
      }
    }
  });

  it.each(['storeHorse', 'foal'])('%s: a splash horse uses as many random numbers as its twin', builder => {
    const drawsOf = (seed, pair, marks) => {
      const source = seededRng(seed);
      let draws = 0;
      const rng = () => {
        draws += 1;
        return source();
      };
      usable(builders[builder]({ colorGenotype: withSplash(pair), marks, rng }));
      return draws;
    };
    for (const seed of listedSeeds(30)) {
      for (const marks of [plainMarks, whiteMarks, undefined]) {
        const twin = drawsOf(seed, undefined, marks);
        for (const pair of splashTwins) {
          expect(drawsOf(seed, pair, marks)).toBe(twin);
        }
      }
    }
  });

  // Real cases: the fit's own sum is exactly 0, which shows no white. Added up again from the
  // saved parts it is a hair above 0, which would, so the masks must come from the fit's sum.
  it.each([
    ['exactZero:19670', 'face', -0.7908],
    ['exactZero:132708', 'frontRight', 0.4394],
  ])('%s: a sum of exactly zero stays plain', (horseId, region, inheritedValue) => {
    const build = pair =>
      usable(builders.oldHorse({ seed: horseId, colorGenotype: withSplash(pair), marks: plainMarks }));
    const twin = build(undefined);
    const splash = build('SW1/n');
    const sum = ({ ordinaryWhite: { breedingValues, residuals, patternShifts } }) =>
      breedingValues[region] + residuals[region] + patternShifts[region];
    expect(sum(twin)).toBe(0);
    expect(sum(splash)).toBeGreaterThan(0);
    for (const built of [twin, splash]) {
      expect(built.ordinaryWhite.breedingValues[region]).toBe(inheritedValue);
      expect(wordsOf(built.development)).toEqual(plainMarks);
    }
    expect(splash.development).toEqual(twin.development);
  });
});

describe('three generations: a foal that did not get the splash never shows it was there', () => {
  const mate = usable(builders.storeHorse({ seed: 9002, colorGenotype: {}, marks: whiteMarks })).ordinaryWhite;
  const parentOf = (seed, pair, marks) =>
    usable(builders.storeHorse({ seed, colorGenotype: withSplash(pair), marks })).ordinaryWhite;
  const foalOf = (parent, { seed, pair, marks }) =>
    usable(builders.foal({ seed, colorGenotype: withSplash(pair), marks, parents: [parent, mate] }));

  describe.each(bothMarks)('a parent with %s marks', (_, parentMarks) => {
    it.each(['SW1/n', 'SW1/SW2'])('%s that passed none on: its foal and grandfoal', pair => {
      for (const seed of listedSeeds(20)) {
        for (const marks of [plainMarks, whiteMarks, undefined]) {
          const [twinFoal, foal] = [undefined, pair].map(genes =>
            foalOf(parentOf(seed, genes, parentMarks), { seed: seed + 1000, marks }),
          );
          expect(foal).toEqual(twinFoal);
          const [twinGrandfoal, grandfoal] = [twinFoal, foal].map(({ ordinaryWhite }) =>
            foalOf(ordinaryWhite, { seed: seed + 2000, marks }),
          );
          expect(grandfoal).toEqual(twinGrandfoal);
        }
      }
    });

    it('SW1/SW3, which always passes one on: the grandfoal without it', () => {
      for (const seed of listedSeeds(20)) {
        for (const marks of [plainMarks, whiteMarks, undefined]) {
          const twinFoal = foalOf(parentOf(seed, undefined, parentMarks), { seed: seed + 1000, marks });
          const twinGrandfoal = foalOf(twinFoal.ordinaryWhite, { seed: seed + 2000, marks });
          for (const passedOn of ['SW1/n', 'SW3/n']) {
            const parent = parentOf(seed, 'SW1/SW3', parentMarks);
            const foal = foalOf(parent, { seed: seed + 1000, pair: passedOn, marks });
            expect(foal.ordinaryWhite.breedingValues).toEqual(twinFoal.ordinaryWhite.breedingValues);
            expect(foalOf(foal.ordinaryWhite, { seed: seed + 2000, marks })).toEqual(twinGrandfoal);
          }
        }
      }
    });
  });
});

// One white leg at most and no blaze, so many foals of a white parent are cut to its limits.
const strictBreed = 'Friesian';
let breedGeneticProfile;
beforeAll(async () => {
  breedGeneticProfile = (await loadBreedSourceProfiles()).get(strictBreed);
  expect(breedGeneticProfile.markingBias.maxLegsMarked).toBe(1);
});

const parentShowing = (seed, marks) => ({
  phenotype: { colorName: 'Bay', ...marks, advancedMarkings: {}, modifiers: {} },
  colorGenotype: {},
  ordinaryWhite: usable(builders.storeHorse({ seed, colorGenotype: {}, marks })).ordinaryWhite,
});
const plainParent = parentShowing(9001, plainMarks);
const whiteParent = parentShowing(9002, whiteMarks);

/** A newborn's hidden random source; it breaks on that one draw only (0: never). */
function hiddenSource(seed, brokenDraw = 0) {
  const source = seededRng(seed + 5000);
  const hidden = { draws: 0 };
  hidden.rng = () => {
    hidden.draws += 1;
    if (hidden.draws === brokenDraw) {
      throw new Error('the random source broke');
    }
    return source();
  };
  return hidden;
}

/** One newborn, and how many hidden random numbers it used. */
function newborn({ seed, colorGenotype, sire = plainParent, dam = whiteParent, brokenDraw }) {
  const hidden = hiddenSource(seed, brokenDraw);
  const birth = foalBirthMarkings({
    sire,
    dam,
    breedName: strictBreed,
    breedGeneticProfile,
    colorName: 'Bay',
    colorGenotype,
    sex: 'Filly',
    rng: seededRng(seed),
    hiddenRng: hidden.rng,
  });
  return { birth, draws: hidden.draws };
}

/** The first, free build of that newborn, and a way to build once more after it. */
function freeBuildOf({ seed, colorGenotype, sire = plainParent, dam = whiteParent, brokenDraw }) {
  const { rng } = hiddenSource(seed, brokenDraw);
  const buildAgain = options =>
    buildInheritedOrdinaryWhite({
      sireBlock: sire.ordinaryWhite,
      damBlock: dam.ordinaryWhite,
      colorGenotype,
      rng,
      ...options,
    });
  return { free: usable(buildAgain()), buildAgain };
}

const wasCut = birth => usable(birth).ordinaryWhite.provenance.conditionedOn === 'liveMarkings';
const marksOf = ({ faceMarking, legMarkings }) => ({ faceMarking, legMarkings });
/** The marks the live game gives that newborn: what it shows when a parent has no hidden white. */
const liveMarksOf = ({ sire = plainParent, ...input }) =>
  marksOf(newborn({ ...input, sire: { ...sire, ordinaryWhite: null } }).birth.markings);

describe('a foal cut back to its breed’s limits keeps the inherited part of its free draw', () => {
  it.each([['SW1/SW3'], ['SW1/n'], [undefined]])('splash %s', pair => {
    const colorGenotype = withSplash(pair);
    let cut = 0;
    for (const seed of listedSeeds(300, 0)) {
      const { birth } = newborn({ seed, colorGenotype });
      expect(wordsOf(usable(birth).development)).toEqual(marksOf(birth.markings));
      const { free, buildAgain } = freeBuildOf({ seed, colorGenotype });
      expect(birth.ordinaryWhite.breedingValues).toEqual(free.ordinaryWhite.breedingValues);
      if (wasCut(birth)) {
        cut += 1;
        // Its marks were drawn with its splash, so the fit counts that white and none comes off.
        const { markings, ...white } = birth;
        expect(white).toEqual(
          buildAgain({
            liveMarkings: markings,
            keptBreedingValues: free.ordinaryWhite.breedingValues,
            leftOutOfFit: [],
          }),
        );
      }
    }
    expect(cut).toBeGreaterThanOrEqual(100);
  });

  it('white the marks know is fitted, white they do not know is taken off after the fit', () => {
    const colorGenotype = withSplash('SW1/SW3');
    for (const seed of listedSeeds(60, 0)) {
      const fitWith = (genes, options) => {
        const { free, buildAgain } = freeBuildOf({ seed, colorGenotype: genes });
        const keptBreedingValues = free.ordinaryWhite.breedingValues;
        const built = usable(buildAgain({ liveMarkings: plainMarks, keptBreedingValues, ...options }));
        expect(built.ordinaryWhite.breedingValues).toEqual(keptBreedingValues);
        expect(wordsOf(built.development)).toEqual(plainMarks);
        return built;
      };
      const twin = fitWith({});
      expect(fitWith(colorGenotype).development).toEqual(twin.development);
      expect(fitWith(colorGenotype, { leftOutOfFit: [] }).ordinaryWhite.residuals).not.toEqual(
        fitWith(colorGenotype).ordinaryWhite.residuals,
      );
    }
  });

  it.each([['SW1/SW3'], [undefined]])('also when that fit fails and the live marks are used: splash %s', pair => {
    const colorGenotype = withSplash(pair);
    let fellBack = 0;
    for (const seed of listedSeeds(150, 0)) {
      const whole = newborn({ seed, colorGenotype });
      if (!wasCut(whole.birth)) {
        continue;
      }
      const { birth } = newborn({ seed, colorGenotype, brokenDraw: whole.draws });
      const { free, buildAgain } = freeBuildOf({ seed, colorGenotype, brokenDraw: whole.draws });
      const { breedingValues: keptBreedingValues } = free.ordinaryWhite;
      expect(marksOf(birth.markings)).toEqual(liveMarksOf({ seed, colorGenotype }));
      expect(wordsOf(usable(birth).development)).toEqual(marksOf(birth.markings));
      expect(birth.ordinaryWhite.breedingValues).toEqual(keptBreedingValues);
      // The limited fit breaks on the same draw. The live marks were rolled without its splash,
      // so the next fit leaves that white out and takes it off the own part.
      const limited = buildAgain({ liveMarkings: whole.birth.markings, keptBreedingValues, leftOutOfFit: [] });
      expect(limited.ordinaryWhite.status).toBe('quarantined');
      const { markings, ...white } = birth;
      expect(white).toEqual(buildAgain({ liveMarkings: markings, keptBreedingValues, leftOutOfFit: ['splashWhite'] }));
      fellBack += 1;
    }
    expect(fellBack).toBeGreaterThanOrEqual(20);
  });
});

describe('the whole record can be saved and read, whatever the genes', () => {
  const manyWhites = { TO_Tobiano: 'TO/to', O_FrameOvero: 'O/n', SB1_Sabino1: 'SB1/n' };
  const withW = (pair, others = {}) => withSplash('SW1/SW3', { W_DominantWhite: pair, ...others });
  const strongest = withW('W5/W20', manyWhites);
  const geneSets = [
    ['two splash genes', withSplash('SW1/SW3')],
    ['and two W20', withW('W20/W20')],
    ['and two W20, tobiano, frame and sabino', withW('W20/W20', manyWhites)],
    ['and a strong white, W20, tobiano, frame and sabino', strongest],
  ];
  const breedMeans = {
    modelVersion: 1,
    bayBlackDistribution: { value: 500, status: 'derived' },
    sooty: { value: 450, status: 'derived' },
    pangare: { value: 300, status: 'derived' },
    flaxen: { value: 400, status: 'derived' },
  };
  const storeRecord = (seed, white) =>
    buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, white, rng: seededRng(seed) });
  const parentRecord = storeRecord(1, builders.storeHorse({ seed: 9001, colorGenotype: {}, marks: plainMarks }));
  const foalRecord = (seed, white) =>
    buildInheritedTendencyRecord({
      sireTendencies: parentRecord,
      damTendencies: parentRecord,
      white,
      rng: seededRng(seed),
    });

  function expectReadable(record, marks) {
    const read = readAppearanceTendencyRecord(JSON.parse(JSON.stringify(record)));
    expect(read.state).toBe('current');
    expect(read.ignoredOrdinaryWhite).toBeUndefined();
    expect(read.record.ordinaryWhite?.status).toBe('current');
    expect(readOrdinaryWhiteBlock(read.record.ordinaryWhite).state).toBe('current');
    expect(read.record.development).toBeDefined();
    expect(developmentBlockProblems(read.record.development)).toEqual([]);
    expect(wordsOf(read.record.development)).toEqual(marks);
  }

  it.each([
    [3711, 'face'],
    [4157, 'hindRight'],
  ])('a free draw past the limit (seed %i, %s) is cut to it', (seed, region) => {
    const built = usable(builders.storeHorse({ seed, colorGenotype: strongest }));
    expectReadable(storeRecord(seed, built), wordsOf(built.development));
    expect(built.ordinaryWhite.patternShifts[region]).toBe(12);
  });

  // Without the limit check on a fit, each of these would save an own part below -12.
  it.each([830, 1018, 1265, 2247])('a limited fit past the limit (seed %i) is tried again', seed => {
    const { birth } = newborn({ seed, colorGenotype: strongest, sire: whiteParent });
    expect(wasCut(birth)).toBe(true);
    const { markings, ...white } = birth;
    expectReadable(foalRecord(seed, white), marksOf(markings));
  });

  describe('parents at the very limit of what can be read', () => {
    const everyRegion = value => Object.fromEntries(regions.map(region => [region, value]));
    const parentAt = value => ({ ...plainParent.ordinaryWhite, breedingValues: everyRegion(value) });
    const expectSaved = (seed, built) => expectReadable(foalRecord(seed, usable(built)), wordsOf(built.development));
    /** A free draw's masks are the ones its saved values give. */
    const expectMasksOfSavedValues = ({ ordinaryWhite, development: { seed, ordinaryWhiteMasks } }) =>
      expect(ordinaryWhiteMasks).toEqual(
        developOrdinaryWhiteMasks({ seed, liabilities: realizedOrdinaryWhiteLiabilities(ordinaryWhite) }),
      );

    it.each([
      [-12, 0.25],
      [12, 0.75],
    ])('two parents at %i: a foal drawn past it is held at it', (limit, firstDraw) => {
      const forSeed = hiddenSource(1);
      newDevelopmentSeed(forSeed.rng);
      const hidden = hiddenSource(1);
      // Ordinary numbers, but for the first one after the developmental seed: the face's.
      const rng = () => {
        const ordinary = hidden.rng();
        return hidden.draws === forSeed.draws + 1 ? firstDraw : ordinary;
      };
      const parents = [parentAt(limit), parentAt(limit)];
      const built = builders.foal({ colorGenotype: {}, parents, rng });
      expect(built.ordinaryWhite.breedingValues.face).toBe(limit);
      expectSaved(1, built);
      expectMasksOfSavedValues(built);
    });

    it.each(['foal', 'lateFoal'])('%s: every value stays readable, free and fitted', builder => {
      for (const limit of [-12, 12]) {
        const parents = [parentAt(limit), parentAt(limit)];
        let held = 0;
        for (const seed of listedSeeds(100)) {
          for (const colorGenotype of [{}, strongest]) {
            const free = builders[builder]({ seed, colorGenotype, parents });
            expectSaved(seed, free);
            expectMasksOfSavedValues(free);
            held += Object.values(free.ordinaryWhite.breedingValues).filter(value => value === limit).length;
          }
        }
        expect(held).toBeGreaterThan(100);
        for (const seed of listedSeeds(8)) {
          for (const marks of [plainMarks, whiteMarks]) {
            const fitted = builders[builder]({ seed, colorGenotype: strongest, marks, parents });
            expectSaved(seed, fitted);
            expect(wordsOf(fitted.development)).toEqual(marks);
          }
        }
      }
    });

    it.each(['foal', 'lateFoal'])('%s: eighty generations bred for the most and the least white', builder => {
      const total = ({ ordinaryWhite }) =>
        Object.values(ordinaryWhite.breedingValues).reduce((sum, value) => sum + value, 0);
      for (const way of [1, -1]) {
        let parents = [plainParent.ordinaryWhite, whiteParent.ordinaryWhite];
        for (let generation = 0; generation < 80; generation++) {
          const foals = listedSeeds(12, generation * 12).map(seed =>
            builders[builder]({ seed, colorGenotype: strongest, parents }),
          );
          foals.forEach((foal, i) => expectSaved(i, foal));
          foals.sort((a, b) => way * (total(b) - total(a)));
          parents = foals.slice(0, 2).map(({ ordinaryWhite }) => ordinaryWhite);
        }
        // The line did reach the limit, so the limit was put to the test.
        expect(Object.values(parents[0].breedingValues)).toContain(way * 12);
      }
    });
  });

  describe.each(geneSets)('%s', (_, colorGenotype) => {
    it('store horses, free and fitted', () => {
      for (const seed of listedSeeds(40)) {
        const free = usable(builders.storeHorse({ seed, colorGenotype }));
        expectReadable(storeRecord(seed, free), wordsOf(free.development));
        for (const marks of [plainMarks, whiteMarks]) {
          const fitted = usable(builders.storeHorse({ seed, colorGenotype, marks }));
          expectReadable(storeRecord(seed, fitted), marks);
          for (const region of regions) {
            expect(fitted.ordinaryWhite.residuals[region]).toBeGreaterThanOrEqual(-12);
          }
        }
      }
    });

    it('foals of plain and of white parents: free, limited and fallback', () => {
      const seen = { free: 0, limited: 0, fallback: 0 };
      const check = (seed, { markings, ...white }, kind) => {
        usable(white);
        expectReadable(foalRecord(seed, white), marksOf(markings));
        seen[kind] += 1;
      };
      for (const parent of [plainParent, whiteParent]) {
        const parents = { sire: parent, dam: parent };
        for (const seed of listedSeeds(25)) {
          const { free } = freeBuildOf({ seed, colorGenotype, ...parents });
          check(seed, { ...free, markings: wordsOf(free.development) }, 'free');
          const { birth, draws } = newborn({ seed, colorGenotype, ...parents });
          if (wasCut(birth)) {
            check(seed, birth, 'limited');
            const { birth: retried } = newborn({ seed, colorGenotype, ...parents, brokenDraw: draws });
            check(seed, retried, 'fallback');
          }
        }
      }
      expect(seen.free).toBe(50);
      expect(seen.limited).toBeGreaterThanOrEqual(40);
      expect(seen.fallback).toBe(seen.limited);
    });
  });
});
