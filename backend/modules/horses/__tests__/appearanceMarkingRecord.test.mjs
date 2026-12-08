/**
 * Equoria-8xxnf.13: the stored ordinary-white block and the permanent
 * development block. Before the cutover a horse's saved masks read back as
 * exactly the marking words it shows; a foal reads only its parents'
 * breeding values (never their masks, residuals or words); legacy horses are
 * seeded from their own words as 'legacyInferred'; nothing redraws a saved
 * mask; and the four slice 4 tendencies and the pigment block are untouched.
 *
 * Real code, seeded random sources, no database.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { developOrdinaryWhiteMasks, legRegions, ordinaryWhiteRegions } from '../services/appearanceMarkingGeometry.mjs';
import { realizedOrdinaryWhiteLiabilities } from '../services/appearanceMarkingModel.mjs';
import {
  awaitsParentOrdinaryWhite,
  buildFoundationOrdinaryWhite,
  buildInheritedOrdinaryWhite,
  buildLateInheritedOrdinaryWhite,
  buildLegacySeedOrdinaryWhite,
  developmentBlockProblems,
  liveMarkingWords,
  ordinaryWhiteLabelsOf,
  readOrdinaryWhiteBlock,
} from '../services/appearanceMarkingRecord.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';

const faceWords = ['none', 'star', 'strip', 'blaze', 'snip'];
const legWords = ['none', 'coronet', 'pastern', 'sock', 'stocking'];
const morganLike = {
  face: { none: 0.35, star: 0.25, strip: 0.2, blaze: 0.12, snip: 0.08 },
  legsGeneralProbability: 0.35,
};
const breedMeans = {
  modelVersion: 1,
  bayBlackDistribution: { value: 500, status: 'derived' },
  sooty: { value: 450, status: 'derived' },
  pangare: { value: 300, status: 'derived' },
  flaxen: { value: 400, status: 'derived' },
};

const phenotypeShowing = (face, legs) => ({
  colorName: 'Bay',
  faceMarking: face,
  legMarkings: Object.fromEntries(legRegions.map((leg, i) => [leg, legs[i]])),
});

function savedWords(development) {
  const labels = ordinaryWhiteLabelsOf(development);
  return [labels.face.legacyTerm, ...legRegions.map(leg => labels.legs[leg].legacyTerm)];
}

/** Every face word with a rotating set of leg words, with and without white genes. */
function liveCases() {
  const cases = [];
  faceWords.forEach((face, f) => {
    legWords.forEach((_, l) => {
      const legs = legRegions.map((__, i) => legWords[(l + i * (f + 1)) % legWords.length]);
      for (const colorGenotype of [
        { E_Extension: 'E/e' },
        { W_DominantWhite: 'W20/W20', TO_Tobiano: 'TO/to', SW_SplashWhite: 'SW1/n' },
      ]) {
        cases.push({ face, legs, colorGenotype });
      }
    });
  });
  return cases;
}

describe('a foundation horse', () => {
  it('free (after the cutover): a current block and masks whose words come from its own geometry', () => {
    const built = buildFoundationOrdinaryWhite({ markingBias: morganLike, colorGenotype: {}, rng: seededRng(1) });
    expect(readOrdinaryWhiteBlock(built.ordinaryWhite).state).toBe('current');
    expect(built.ordinaryWhite.provenance).toEqual({
      kind: 'breedSeed',
      regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'breedPrior'])),
      conditionedOn: 'nothing',
    });
    expect(developmentBlockProblems(built.development)).toEqual([]);
    expect(built.development.ordinaryWhiteMasks).toEqual(
      developOrdinaryWhiteMasks({
        seed: built.development.seed,
        liabilities: realizedOrdinaryWhiteLiabilities(built.ordinaryWhite),
      }),
    );
  });

  it('before the cutover: its masks read as exactly the live words it shows, white genes or not', () => {
    const rng = seededRng(0x2b);
    for (const { face, legs, colorGenotype } of liveCases()) {
      const built = buildFoundationOrdinaryWhite({
        markingBias: morganLike,
        colorGenotype,
        liveMarkings: phenotypeShowing(face, legs),
        rng,
      });
      expect(built.ordinaryWhite.status).toBe('current');
      expect(built.ordinaryWhite.provenance.conditionedOn).toBe('liveMarkings');
      expect(savedWords(built.development)).toEqual([face, ...legs]);
    }
  });

  it('unreadable live words quarantine the block (nothing is guessed) and no masks are made', () => {
    for (const liveMarkings of [null, { faceMarking: 'star' }, phenotypeShowing('stripe', legWords.slice(1))]) {
      const built = buildFoundationOrdinaryWhite({ markingBias: morganLike, liveMarkings, rng: seededRng(2) });
      expect(built.ordinaryWhite.status).toBe('quarantined');
      expect(built.development).toBeNull();
    }
    expect(liveMarkingWords(phenotypeShowing('stripe', ['none', 'none', 'none', 'boot'])).problems).toEqual([
      { code: 'liveMarkingUnknown', region: 'face' },
      { code: 'liveMarkingUnknown', region: 'hindRight' },
    ]);
  });

  it('never throws: a failing random source quarantines', () => {
    const failing = () => {
      throw new Error('rng down');
    };
    const built = buildFoundationOrdinaryWhite({ markingBias: morganLike, rng: failing });
    expect(built.ordinaryWhite.problems).toEqual([{ code: 'buildFailed', message: 'rng down' }]);
  });
});

describe('a foal', () => {
  const parent = seed =>
    buildFoundationOrdinaryWhite({ markingBias: morganLike, colorGenotype: {}, rng: seededRng(seed) });

  it('reads only its parents’ breeding values: their masks, residuals, effects and words never matter', () => {
    const sire = parent(11);
    const dam = parent(12);
    const words = phenotypeShowing('star', ['coronet', 'none', 'sock', 'none']);
    const fromBlocks = (sireBlock, damBlock) =>
      buildInheritedOrdinaryWhite({ sireBlock, damBlock, liveMarkings: words, rng: seededRng(77) });
    const original = fromBlocks(sire.ordinaryWhite, dam.ordinaryWhite);
    const scrambled = block => ({
      ...block,
      residuals: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 2.5])),
      patternShifts: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 1.5])),
    });
    expect(fromBlocks(scrambled(sire.ordinaryWhite), scrambled(dam.ordinaryWhite))).toEqual(original);
    expect(original.ordinaryWhite.provenance.kind).toBe('inherited');
    expect(savedWords(original.development)).toEqual(['star', 'coronet', 'none', 'sock', 'none']);
  });

  it('never copies a parent’s mask, even when it shows the same words', () => {
    const words = phenotypeShowing('blaze', ['stocking', 'stocking', 'sock', 'sock']);
    const rng = seededRng(0xc0);
    const sire = buildFoundationOrdinaryWhite({ markingBias: morganLike, liveMarkings: words, rng });
    const dam = buildFoundationOrdinaryWhite({ markingBias: morganLike, liveMarkings: words, rng });
    const parentIds = new Set(
      [sire, dam].flatMap(({ development }) => [
        development.ordinaryWhiteMasks.faceMarkingMask.maskId,
        ...legRegions.map(leg => development.ordinaryWhiteMasks.legMarkingMasks[leg].maskId),
      ]),
    );
    for (let i = 0; i < 20; i++) {
      const foal = buildInheritedOrdinaryWhite({
        sireBlock: sire.ordinaryWhite,
        damBlock: dam.ordinaryWhite,
        liveMarkings: words,
        rng,
      });
      expect(savedWords(foal.development)).toEqual(['blaze', 'stocking', 'stocking', 'sock', 'sock']);
      expect(parentIds.has(foal.development.ordinaryWhiteMasks.faceMarkingMask.maskId)).toBe(false);
      for (const leg of legRegions) {
        expect(parentIds.has(foal.development.ordinaryWhiteMasks.legMarkingMasks[leg].maskId)).toBe(false);
      }
    }
  });

  it('a parent without a current block makes the foal wait, with no masks', () => {
    const waiting = buildInheritedOrdinaryWhite({
      sireBlock: parent(1).ordinaryWhite,
      damBlock: undefined,
      rng: seededRng(5),
    });
    expect(waiting.development).toBeNull();
    expect(awaitsParentOrdinaryWhite(waiting.ordinaryWhite)).toBe(true);
    expect(waiting.ordinaryWhite.problems).toEqual([
      { code: 'parentOrdinaryWhiteNotCurrent', parent: 'dam', state: 'missing' },
    ]);
  });

  it('the late (backfill) build is deterministic per horse id and honours its words', () => {
    const input = {
      sireBlock: parent(21).ordinaryWhite,
      damBlock: parent(22).ordinaryWhite,
      liveMarkings: phenotypeShowing('snip', ['pastern', 'none', 'none', 'coronet']),
    };
    const first = buildLateInheritedOrdinaryWhite({ horseId: 4242, ...input });
    expect(buildLateInheritedOrdinaryWhite({ horseId: 4242, ...input })).toEqual(first);
    expect(buildLateInheritedOrdinaryWhite({ horseId: 4243, ...input })).not.toEqual(first);
    expect(savedWords(first.development)).toEqual(['snip', 'pastern', 'none', 'none', 'coronet']);
  });
});

describe('a legacy horse (the markings backfill)', () => {
  it('keeps every word it shows, every region legacyInferred, deterministically', () => {
    for (const [i, { face, legs, colorGenotype }] of liveCases().entries()) {
      const input = {
        horseId: 900 + i,
        markingBias: morganLike,
        colorGenotype,
        phenotype: phenotypeShowing(face, legs),
      };
      const built = buildLegacySeedOrdinaryWhite(input);
      expect(built.ordinaryWhite.provenance).toEqual({
        kind: 'legacySeed',
        regions: Object.fromEntries(ordinaryWhiteRegions.map(region => [region, 'legacyInferred'])),
        conditionedOn: 'liveMarkings',
      });
      expect(savedWords(built.development)).toEqual([face, ...legs]);
      if (i % 10 === 0) {
        expect(buildLegacySeedOrdinaryWhite(input)).toEqual(built);
      }
    }
  });

  it('a horse with no marking words is quarantined, not guessed', () => {
    const built = buildLegacySeedOrdinaryWhite({ horseId: 1, phenotype: { colorName: 'Bay' } });
    expect(built.ordinaryWhite.problems).toEqual([{ code: 'liveMarkingsMissing' }]);
    expect(built.development).toBeNull();
  });
});

describe('reading stored blocks', () => {
  const built = buildFoundationOrdinaryWhite({
    markingBias: morganLike,
    liveMarkings: phenotypeShowing('blaze', ['sock', 'coronet', 'none', 'stocking']),
    rng: seededRng(31),
  });

  it('a mask edited after it was saved no longer matches its permanent id', () => {
    const edited = JSON.parse(JSON.stringify(built.development));
    edited.ordinaryWhiteMasks.faceMarkingMask.bridgeWidth = 10;
    expect(developmentBlockProblems(edited)).toEqual([{ code: 'maskIdMismatch', region: 'face' }]);
    expect(ordinaryWhiteLabelsOf(edited)).toBeNull();
  });

  it('survives storage that reorders keys, and reads the same words every time', () => {
    const reordered = JSON.parse(
      JSON.stringify(built.development, (key, value) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).reverse())
          : value,
      ),
    );
    expect(developmentBlockProblems(reordered)).toEqual([]);
    expect(ordinaryWhiteLabelsOf(reordered)).toEqual(ordinaryWhiteLabelsOf(built.development));
    expect(savedWords(reordered)).toEqual(['blaze', 'sock', 'coronet', 'none', 'stocking']);
  });

  it.each([
    ['a wrong model version', { ordinaryWhiteModelVersion: 2 }, 'wrongOrdinaryWhiteModelVersion'],
    ['values on a quarantined block', { status: 'quarantined' }, 'quarantinedWithValues'],
    ['an extra key', { extra: 1 }, 'unexpectedKey'],
    ['a value out of range', { breedingValues: { ...built.ordinaryWhite.breedingValues, face: 99 } }, 'invalidValue'],
  ])('rejects %s', (_label, change, code) => {
    const read = readOrdinaryWhiteBlock({ ...built.ordinaryWhite, ...change });
    expect(read.state).toBe('unreadable');
    expect(read.problems.map(problem => problem.code)).toContain(code);
  });
});

describe('inside the hidden tendency record', () => {
  const live = phenotypeShowing('strip', ['none', 'pastern', 'coronet', 'none']);

  it('adds the blocks after the four tendencies and the pigment, changing neither', () => {
    const without = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, rng: seededRng(8) });
    const withWords = buildBreedSeedTendencyRecord({
      breedMeans,
      colorGenotype: {},
      markingBias: morganLike,
      phenotype: live,
      rng: seededRng(8),
    });
    expect(withWords.values).toEqual(without.values);
    expect(withWords.pigment).toEqual(without.pigment);
    expect(savedWords(withWords.development)).toEqual(['strip', 'none', 'pastern', 'coronet', 'none']);
    expect(readAppearanceTendencyRecord(withWords)).toEqual({ state: 'current', record: withWords, problems: [] });
  });

  it('a foal record inherits the blocks; parents without them make the foal’s block wait', () => {
    const sire = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, phenotype: live, rng: seededRng(40) });
    const dam = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, phenotype: live, rng: seededRng(41) });
    const foal = buildInheritedTendencyRecord({
      sireTendencies: sire,
      damTendencies: dam,
      phenotype: live,
      rng: seededRng(42),
    });
    expect(foal.ordinaryWhite.provenance.kind).toBe('inherited');
    expect(savedWords(foal.development)).toEqual(['strip', 'none', 'pastern', 'coronet', 'none']);
    const { ordinaryWhite: _a, development: _b, ...olderSire } = sire;
    const waiting = buildInheritedTendencyRecord({ sireTendencies: olderSire, damTendencies: dam, rng: seededRng(42) });
    expect(waiting.status).toBe('current');
    expect(awaitsParentOrdinaryWhite(waiting.ordinaryWhite)).toBe(true);
    expect(Object.hasOwn(waiting, 'development')).toBe(false);
  });

  it('broken or mismatched blocks are ignored as a pair; the tendencies and pigment stay readable', () => {
    const record = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, phenotype: live, rng: seededRng(9) });
    const cases = [
      [{ ...record, development: { ...record.development, seed: 'nope' } }, 'invalidSeed'],
      [{ ...record, ordinaryWhite: { ...record.ordinaryWhite, status: 'bad' } }, 'unknownStatus'],
      [(({ ordinaryWhite: _x, ...rest }) => rest)(record), 'developmentWithoutOrdinaryWhite'],
      [(({ development: _x, ...rest }) => rest)(record), 'currentOrdinaryWhiteWithoutDevelopment'],
    ];
    for (const [stored, code] of cases) {
      const read = readAppearanceTendencyRecord(stored);
      expect(read.state).toBe('current');
      expect(read.ignoredOrdinaryWhite.map(problem => problem.code)).toContain(code);
      expect(read.record.values).toEqual(record.values);
      expect(read.record.pigment).toEqual(record.pigment);
      expect(Object.hasOwn(read.record, 'ordinaryWhite')).toBe(false);
      expect(Object.hasOwn(read.record, 'development')).toBe(false);
    }
  });

  it('a quarantined record carrying the blocks is unreadable', () => {
    const record = buildBreedSeedTendencyRecord({ breedMeans, colorGenotype: {}, phenotype: live, rng: seededRng(10) });
    const read = readAppearanceTendencyRecord({ ...record, status: 'quarantined', values: null, pigment: undefined });
    expect(read.state).toBe('unreadable');
    expect(read.problems.map(problem => problem.code)).toContain('ordinaryWhiteOnQuarantinedRecord');
  });
});
