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
import {
  developOrdinaryWhiteMasks,
  legRegions,
  liabilityIntervalsForLiveWord,
  ordinaryWhiteRegions,
} from '../services/appearanceMarkingGeometry.mjs';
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
  quarantinedOrdinaryWhiteBlock,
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

  /**
   * Review round 1, I-1 (general case): a parent whose block is quarantined
   * for a reason that never clears (no readable words, a failed build) would
   * keep every descendant waiting forever. The foal stands that parent in
   * with a draw from the population prior, as for an unknown parent, and
   * says so in its problems.
   */
  it('a parent whose block can never become current is stood in for; the foal does not wait', () => {
    const noWords = buildFoundationOrdinaryWhite({
      markingBias: morganLike,
      liveMarkings: { colorName: 'Bay' },
      rng: seededRng(7),
    });
    const unreachable = quarantinedOrdinaryWhiteBlock('breedSeed', [{ code: 'liveMarkingsUnreachable' }]);
    expect(noWords.ordinaryWhite.status).toBe('quarantined');
    const words = phenotypeShowing('snip', ['coronet', 'none', 'none', 'stocking']);
    for (const [sireBlock, damBlock, stoodIn] of [
      [parent(1).ordinaryWhite, noWords.ordinaryWhite, [{ parent: 'dam', reasons: ['liveMarkingsMissing'] }]],
      [unreachable, parent(2).ordinaryWhite, [{ parent: 'sire', reasons: ['liveMarkingsUnreachable'] }]],
      [
        unreachable,
        noWords.ordinaryWhite,
        [
          { parent: 'sire', reasons: ['liveMarkingsUnreachable'] },
          { parent: 'dam', reasons: ['liveMarkingsMissing'] },
        ],
      ],
    ]) {
      const foal = buildInheritedOrdinaryWhite({ sireBlock, damBlock, liveMarkings: words, rng: seededRng(8) });
      expect(foal.ordinaryWhite.status).toBe('current');
      expect(awaitsParentOrdinaryWhite(foal.ordinaryWhite)).toBe(false);
      expect(foal.ordinaryWhite.provenance.kind).toBe('inherited');
      expect(foal.ordinaryWhite.problems).toEqual(
        stoodIn.map(entry => ({ code: 'parentOrdinaryWhiteStoodIn', ...entry })),
      );
      expect(readOrdinaryWhiteBlock(foal.ordinaryWhite).state).toBe('current');
      expect(savedWords(foal.development)).toEqual(['snip', 'coronet', 'none', 'none', 'stocking']);
    }
  });

  it('a parent that is itself waiting for its parents still makes the foal wait (its line resolves first)', () => {
    const waitingParent = buildInheritedOrdinaryWhite({ sireBlock: undefined, damBlock: undefined, rng: seededRng(9) });
    expect(awaitsParentOrdinaryWhite(waitingParent.ordinaryWhite)).toBe(true);
    const foal = buildInheritedOrdinaryWhite({
      sireBlock: parent(3).ordinaryWhite,
      damBlock: waitingParent.ordinaryWhite,
      rng: seededRng(10),
    });
    expect(awaitsParentOrdinaryWhite(foal.ordinaryWhite)).toBe(true);
    expect(foal.ordinaryWhite.problems).toEqual([
      { code: 'parentOrdinaryWhiteNotCurrent', parent: 'dam', state: 'quarantined' },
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

  it('never returns -0 for rounded mask geometry or latent values, keeping JSON round-trips and mask ids intact', () => {
    const blazeAndLegs = phenotypeShowing('blaze', ['stocking', 'sock', 'stocking', 'pastern']);
    const genotype = { E_Extension: 'E/e', A_Agouti: 'A/a', TO_Tobiano: 'TO/to' };

    // Fixed ids whose draws round a small negative to zero:
    // 113 -> hindRight.medialLateralSkew, 1483 -> face.sideBias, 18780 -> breedingValues.hindLeft.
    // Equoria-iz9sf: tobiano is left out of the fit now (Q-DESK-1328), so the inherited value that
    // rounds to zero is another horse's (it was 1088) and both mask ids changed. Same three checks.
    const skewBuilt = buildLegacySeedOrdinaryWhite({
      horseId: 113,
      markingBias: morganLike,
      colorGenotype: genotype,
      phenotype: blazeAndLegs,
    });
    expect(JSON.parse(JSON.stringify(skewBuilt))).toEqual(skewBuilt);
    expect(Object.is(skewBuilt.development.ordinaryWhiteMasks.legMarkingMasks.hindRight.medialLateralSkew, 0)).toBe(
      true,
    );
    expect(skewBuilt.development.ordinaryWhiteMasks.legMarkingMasks.hindRight.maskId).toBe(
      'hindRightMask7012c5bea66e8681f7b5',
    );

    const sideBiasBuilt = buildLegacySeedOrdinaryWhite({
      horseId: 1483,
      markingBias: morganLike,
      colorGenotype: genotype,
      phenotype: blazeAndLegs,
    });
    expect(JSON.parse(JSON.stringify(sideBiasBuilt))).toEqual(sideBiasBuilt);
    expect(Object.is(sideBiasBuilt.development.ordinaryWhiteMasks.faceMarkingMask.sideBias, 0)).toBe(true);
    expect(sideBiasBuilt.development.ordinaryWhiteMasks.faceMarkingMask.maskId).toBe('faceMaskc99d5af440e244599a62');

    const latentBuilt = buildLegacySeedOrdinaryWhite({
      horseId: 18780,
      markingBias: morganLike,
      colorGenotype: genotype,
      phenotype: blazeAndLegs,
    });
    expect(JSON.parse(JSON.stringify(latentBuilt))).toEqual(latentBuilt);
    expect(Object.is(latentBuilt.ordinaryWhite.breedingValues.hindLeft, 0)).toBe(true);
  });
});

/**
 * Review round 1, I-1: a seed for which a live word holds at only one scan
 * point gives a zero-width liability interval. Drawing on it used to throw
 * past the seed loop and quarantine the block for good, so every descendant
 * waited forever. Such a seed is a failed attempt: the next seed is tried.
 */
describe('a word one seed can show at only one point', () => {
  const pointSeed = 'd6017a00edcd52003b684a004df3e280';
  /** A source whose first four draws make the developmental seed `seedHex`, then `rest`. */
  const startingWithSeed = (seedHex, rest) => {
    const firsts = seedHex.match(/.{8}/g).map(hex => (parseInt(hex, 16) + 0.5) / 4294967296);
    let i = 0;
    return () => (i < firsts.length ? firsts[i++] : rest());
  };
  const starOnly = phenotypeShowing('star', ['none', 'none', 'none', 'none']);
  const starAndSock = phenotypeShowing('star', ['sock', 'none', 'none', 'none']);

  it('the seed really does reach "star" at one point only', () => {
    expect(liabilityIntervalsForLiveWord({ seed: pointSeed, region: 'face', liveWord: 'star' })).toEqual([
      [0.044, 0.044],
    ]);
  });

  it('a foundation horse moves on to the next seed and keeps its star', () => {
    const built = buildFoundationOrdinaryWhite({
      markingBias: morganLike,
      liveMarkings: starOnly,
      rng: startingWithSeed(pointSeed, seededRng(956)),
    });
    expect(built.ordinaryWhite.status).toBe('current');
    expect(built.ordinaryWhite.problems).toEqual([]);
    expect(built.development.seed).not.toBe(pointSeed);
    expect(savedWords(built.development)).toEqual(['star', 'none', 'none', 'none', 'none']);
  });

  it('a foal does too', () => {
    const parent = seed =>
      buildFoundationOrdinaryWhite({ markingBias: morganLike, colorGenotype: {}, rng: seededRng(seed) }).ordinaryWhite;
    const built = buildInheritedOrdinaryWhite({
      sireBlock: parent(61),
      damBlock: parent(62),
      liveMarkings: starAndSock,
      rng: startingWithSeed(pointSeed, seededRng(63)),
    });
    expect(built.ordinaryWhite.status).toBe('current');
    expect(savedWords(built.development)).toEqual(['star', 'sock', 'none', 'none', 'none']);
  });

  /**
   * Equoria-8cj34 (review 2, m-2): only a seed whose intervals hold no
   * probability is a failed attempt. A random source that never gives a usable
   * draw is a bug: the build fails at once, saying so, and is never recorded
   * as words no seed can reach.
   */
  it('a broken random source (always 0) fails the build; it is never recorded as unreachable words', () => {
    const built = buildFoundationOrdinaryWhite({
      markingBias: morganLike,
      liveMarkings: starOnly,
      rng: () => 0,
    });
    expect(built.ordinaryWhite.status).toBe('quarantined');
    expect(built.ordinaryWhite.problems).toEqual([{ code: 'buildFailed', message: 'ordinaryWhiteDrawExhausted' }]);
    expect(built.development).toBeNull();
  });

  it.each([956, 1176, 1627, 2436])('legacy horse %i showing a star and a sock gets current blocks', horseId => {
    const built = buildLegacySeedOrdinaryWhite({ horseId, phenotype: starAndSock });
    expect(built.ordinaryWhite.status).toBe('current');
    expect(built.ordinaryWhite.problems).toEqual([]);
    expect(savedWords(built.development)).toEqual(['star', 'sock', 'none', 'none', 'none']);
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
