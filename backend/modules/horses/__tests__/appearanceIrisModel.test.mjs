/**
 * Equoria-yn6py, piece 2a: the ordinary eye color a horse is born with
 * (Q-DESK-1323: only Abyssinians start with a chance of green; every other
 * horse gets one from its parents). Pure; no database. Every random source is
 * seeded or constant.
 *
 * A constant source of 0.5 draws a deviate of exactly 0, so with it a horse
 * without parents sits on the usual starting value and a foal on its parents'
 * average. The odds themselves are private and are not stated here.
 */

import { describe, expect, it } from '@jest/globals';
import {
  addIrisBackground,
  awaitsParentIris,
  buildFoundationIrisBlock,
  buildInheritedIrisBlock,
  buildLateInheritedIrisBlock,
  seededIrisRandom,
} from '../services/appearanceIrisModel.mjs';
import { irisLimitCuts, readStoredIrisBlock } from '../services/appearanceDetailReaders.mjs';
import { resolveLocalPigmentAnatomy } from '../services/appearanceLocalPigmentAnatomy.mjs';
import {
  buildBreedSeedTendencyRecord,
  buildInheritedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import {
  importersOf,
  matchingProductionFiles,
  productionFiles,
  relativeProductionPath,
} from './appearanceNotLiveTestUtils.mjs';

const half = () => 0.5;
const lowest = Number.MIN_VALUE;
const highest = 1 - Number.EPSILON / 2;
const draws = (...list) => {
  const source = () => {
    source.count += 1;
    return list[(source.count - 1) % list.length];
  };
  source.count = 0;
  return source;
};
const extremePairs = [lowest, 0.5, highest].flatMap(a => [lowest, 0.5, highest].map(b => [a, b]));

const iris = (limit, value, variation = 0) => ({
  irisBackgroundVersion: 1,
  status: 'current',
  breedingValues: { hue: value },
  residuals: { hue: variation },
  limit,
  provenance: { kind: 'inherited', axes: { hue: 'inherited' }, sources: {} },
  problems: [],
});
const withoutLimit = block => {
  const { limit: _limit, ...rest } = block;
  return rest;
};
const mask = { iris: 'brown', sclera: 'ordinary', sources: [] };
const eyeOf = block =>
  resolveLocalPigmentAnatomy({
    molecular: { dosages: {} },
    interpretation: {},
    irisBackgroundBlock: block,
    savedMaskAnatomy: { eyes: { left: mask, right: mask } },
  }).eyes.left.baseIris;

const expectUnderLimit = (block, limit) => {
  expect(readStoredIrisBlock(block)).toEqual({ state: 'current', block, problems: [] });
  expect(block.limit).toBe(limit);
  expect(block.breedingValues.hue).toBeLessThan(irisLimitCuts[limit]);
  expect(block.breedingValues.hue + block.residuals.hue).toBeLessThan(irisLimitCuts[limit]);
  // What is stored is what the database gives back.
  expect(JSON.parse(JSON.stringify(block))).toEqual(block);
};

describe('Equoria-yn6py | a horse without parents', () => {
  it('is usually brown, not hazel', () => {
    for (const irisLimit of [undefined, 'green']) {
      expect(eyeOf(buildFoundationIrisBlock({ irisLimit, rng: half }))).toBe('brown');
    }
    const rng = seededIrisRandom('usual', 'founder');
    const eyes = Array.from({ length: 2000 }, () => eyeOf(buildFoundationIrisBlock({ rng })));
    const browns = eyes.filter(eye => ['darkBrown', 'brown', 'lightBrown'].includes(eye));
    expect(browns.length).toBeGreaterThan(eyes.length / 2);
    expect(new Set(eyes).has('amber')).toBe(true);
  });

  it('only the word green gives the wider limit', () => {
    expect(buildFoundationIrisBlock({ irisLimit: 'green', rng: half }).limit).toBe('green');
    for (const irisLimit of [undefined, null, 'amber', 'Green', 'blueGreen', ['green'], true, 2.5]) {
      expect(buildFoundationIrisBlock({ irisLimit, rng: half }).limit).toBe('amber');
    }
  });

  it('can have green eyes with the green limit, and never anything past its limit', () => {
    const seen = { amber: new Set(), green: new Set() };
    for (const limit of ['amber', 'green']) {
      const rng = seededIrisRandom('limits', limit);
      for (let i = 0; i < 5000; i++) {
        const block = buildFoundationIrisBlock({ irisLimit: limit, rng });
        seen[limit].add(eyeOf(block));
      }
    }
    expect(seen.amber.has('green')).toBe(false);
    expect(seen.green.has('green')).toBe(true);
    for (const eye of ['blueGreen', 'blue', 'paleBlue']) {
      expect(seen.amber.has(eye) || seen.green.has(eye)).toBe(false);
    }
  });

  it.each(['amber', 'green'])('the most extreme draws stay under the %s limit', limit => {
    for (const pair of extremePairs) {
      expectUnderLimit(buildFoundationIrisBlock({ irisLimit: limit, rng: draws(...pair) }), limit);
    }
  });

  it('always takes two draws, held or not', () => {
    for (const pair of extremePairs) {
      const rng = draws(...pair);
      buildFoundationIrisBlock({ rng });
      expect(rng.count).toBe(2);
    }
  });

  it("keeps the horse's own variation, lighter or darker, beside its inherited value", () => {
    for (const irisLimit of ['amber', 'green']) {
      const at = own => buildFoundationIrisBlock({ irisLimit, rng: draws(0.5, own) });
      const [darker, lighter] = [at(0.3), at(0.7)];
      expect(darker.residuals.hue).toBeLessThan(0);
      expect(lighter.residuals.hue).toBeGreaterThan(0);
      expect(lighter.breedingValues).toEqual(darker.breedingValues);
    }
  });

  it.each([null, 'inherited', 'LegacySeed', 7])(
    'labels a horse given the kind %s as a new one, which the reader accepts',
    kind => {
      const block = buildFoundationIrisBlock({ kind, rng: half });
      expect(block.provenance.kind).toBe('breedSeed');
      expectUnderLimit(block, 'amber');
    },
  );

  it('says it is a game default, for a new horse and for an old one', () => {
    expect(buildFoundationIrisBlock({ rng: half }).provenance).toEqual({
      kind: 'breedSeed',
      axes: { hue: 'gameDefault' },
      sources: {},
    });
    const old = buildFoundationIrisBlock({ kind: 'legacySeed', rng: half });
    expect(old.provenance.kind).toBe('legacySeed');
    expectUnderLimit(old, 'amber');
  });
});

describe('Equoria-yn6py | a foal', () => {
  it('two amber parents never give a green foal', () => {
    const lightest = iris('amber', 1.4999);
    const rng = seededIrisRandom('amberFamily', 'foal');
    for (let i = 0; i < 2000; i++) {
      const foal = buildInheritedIrisBlock({ sireIris: lightest, damIris: lightest, rng });
      expect(foal.limit).toBe('amber');
      expect(eyeOf(foal)).not.toBe('green');
    }
  });

  it('one green parent, on either side, gives a green foal', () => {
    const [green, amber] = [iris('green', 0), iris('amber', 0)];
    for (const [sireIris, damIris] of [
      [green, amber],
      [amber, green],
      [green, green],
    ]) {
      expect(buildInheritedIrisBlock({ sireIris, damIris, rng: half }).limit).toBe('green');
    }
  });

  it('two brown-eyed green carriers can have a green-eyed foal', () => {
    const carrier = iris('green', 1, -3);
    expect(eyeOf(carrier)).toBe('brown');
    const rng = seededIrisRandom('carriers', 'foal');
    const eyes = new Set(
      Array.from({ length: 2000 }, () => eyeOf(buildInheritedIrisBlock({ sireIris: carrier, damIris: carrier, rng }))),
    );
    expect(eyes.has('green')).toBe(true);
    expect(eyes.has('blueGreen')).toBe(false);
  });

  it.each([
    ['amber', -8],
    ['amber', 1.4999],
    ['green', -8],
    ['green', 2.4999],
  ])('the most extreme draws stay under the %s limit, from parents at %d', (limit, value) => {
    const parent = iris(limit, value);
    for (const pair of extremePairs) {
      const rng = draws(...pair);
      const foal = buildInheritedIrisBlock({ sireIris: parent, damIris: parent, rng });
      expectUnderLimit(foal, limit);
      expect(rng.count).toBe(2);
    }
  });

  it("starts from its parents' average and never from a parent's own variation", () => {
    const foal = buildInheritedIrisBlock({
      sireIris: iris('amber', -2, 3),
      damIris: iris('green', 1, -6),
      rng: half,
    });
    expect(foal).toEqual(iris('green', -0.5));
  });

  it("keeps the foal's own variation, lighter or darker, beside its inherited value", () => {
    const parent = iris('green', -1);
    const at = own => buildInheritedIrisBlock({ sireIris: parent, damIris: parent, rng: draws(0.5, own) });
    const [darker, lighter] = [at(0.3), at(0.7)];
    expect(darker.residuals.hue).toBeLessThan(0);
    expect(lighter.residuals.hue).toBeGreaterThan(0);
    expect([darker, lighter].map(block => block.breedingValues.hue)).toEqual([-1, -1]);
  });

  it('finishes when the inbreeding of its parents is given as null, as if left out', () => {
    const parents = { sireIris: iris('amber', -1), damIris: iris('green', 0) };
    const at = relatedness => buildInheritedIrisBlock({ ...parents, relatedness, rng: draws(0.3, 0.7) });
    expectUnderLimit(at(null), 'green');
    expect(at(null)).toEqual(at(undefined));
    const late = relatedness => buildLateInheritedIrisBlock({ horseId: 'seed:7', ...parents, relatedness });
    expect(late(null)).toEqual(late(undefined));
  });

  it('varies less when its parents are inbred, by the shared birth rule', () => {
    const valueAt = inbreeding =>
      buildInheritedIrisBlock({
        sireIris: iris('amber', -1),
        damIris: iris('amber', -1),
        rng: draws(0.3, 0.5),
        relatedness: { sireInbreeding: inbreeding, damInbreeding: inbreeding },
      }).breedingValues.hue + 1;
    expect(valueAt(0)).toBeLessThan(0);
    expect(valueAt(0.5) / valueAt(0)).toBeCloseTo(Math.sqrt(0.5), 3);
    expect(valueAt(1)).toBe(0);
  });

  it.each([
    ['missing', undefined, 'missing'],
    ['null', null, 'missing'],
    ['quarantined', buildFoundationIrisBlock({ rng: () => Number.NaN }), 'quarantined'],
    ['damaged', { ...iris('amber', 0), status: 'other' }, 'unreadable'],
    ['over its limit', iris('amber', 1.5), 'unreadable'],
    ['without a limit', withoutLimit(iris('amber', 0)), 'unreadable'],
  ])('waits for a parent whose block is %s', (_name, bad, state) => {
    const good = iris('green', 0);
    for (const [parent, input] of [
      ['sire', { sireIris: bad, damIris: good }],
      ['dam', { sireIris: good, damIris: bad }],
    ]) {
      const rng = draws(0.5);
      const foal = buildInheritedIrisBlock({ ...input, rng });
      expect(foal).toEqual({
        irisBackgroundVersion: 1,
        status: 'quarantined',
        breedingValues: null,
        residuals: null,
        provenance: { kind: 'inherited', axes: {}, sources: {} },
        problems: [{ code: 'parentIrisNotCurrent', parent, state }],
      });
      expect(readStoredIrisBlock(foal).state).toBe('quarantined');
      expect(awaitsParentIris(foal)).toBe(true);
      expect(rng.count).toBe(0);
    }
  });

  it('names both parents when it waits for both', () => {
    expect(buildInheritedIrisBlock({ rng: half }).problems.map(problem => problem.parent)).toEqual(['sire', 'dam']);
  });
});

describe('Equoria-yn6py | a foal finished later', () => {
  const parents = { sireIris: iris('amber', -1), damIris: iris('green', 0.5) };

  it('follows the birth rule, the same every time for the same horse', () => {
    const late = buildLateInheritedIrisBlock({ horseId: 'seed:7', ...parents });
    expectUnderLimit(late, 'green');
    expect(late).toEqual(buildLateInheritedIrisBlock({ horseId: 'seed:7', ...parents }));
    expect(late).toEqual(buildInheritedIrisBlock({ ...parents, rng: seededIrisRandom('seed:7', 'inherited') }));
    expect(late).not.toEqual(buildLateInheritedIrisBlock({ horseId: 'seed:8', ...parents }));
    expect(awaitsParentIris(late)).toBe(false);
  });

  it('passes the inbreeding of its parents on', () => {
    const relatedness = { sireInbreeding: 1, damInbreeding: 1 };
    const late = buildLateInheritedIrisBlock({ horseId: 'seed:7', ...parents, relatedness });
    expect(late.breedingValues.hue).toBe(-0.25);
  });

  it.each([
    ...[undefined, null, '', 'undefined', 'null', 'seed:', 'seed:undefined', 'seed:null', Number.NaN, {}],
    ...['seed:[object Object]', 'seed:NaN', 'seed', 'seed:0', 'seed:-1', 'seed:1.5', 'seed:7 ', -1, 1.5],
  ])('without a horse number (%j) nothing is drawn and the foal goes on waiting', horseId => {
    const late = buildLateInheritedIrisBlock({ horseId, ...parents });
    expect(late).toEqual({
      irisBackgroundVersion: 1,
      status: 'quarantined',
      breedingValues: null,
      residuals: null,
      provenance: { kind: 'inherited', axes: {}, sources: {} },
      problems: [{ code: 'lateSeedMissing' }],
    });
    expect(readStoredIrisBlock(late).state).toBe('quarantined');
    expect(awaitsParentIris(late)).toBe(true);
  });

  // The scripts' shape is the run's seed, a colon and the horse's number; the
  // seed is any text, colons included.
  it.each(['seed:1', 'seed:10', 'a longer run seed:with:colons:2147483647'])(
    'accepts the seed of a real run (%s)',
    horseId => {
      expectUnderLimit(buildLateInheritedIrisBlock({ horseId, ...parents }), 'green');
    },
  );

  it('takes a plain horse number as well as a text', () => {
    expectUnderLimit(buildLateInheritedIrisBlock({ horseId: 7, ...parents }), 'green');
  });

  it('goes on waiting while a parent has no usable block', () => {
    const late = buildLateInheritedIrisBlock({ horseId: 'seed:7', sireIris: parents.sireIris });
    expect(awaitsParentIris(late)).toBe(true);
  });
});

describe('Equoria-yn6py | a broken random source', () => {
  const always = value => () => () => value;
  const throwsAfter = count => () => {
    let left = count;
    return () => {
      if (left === 0) {
        throw new Error('noRandomness');
      }
      left -= 1;
      return 0.5;
    };
  };
  const throwing = value => () => () => {
    throw value;
  };
  const unreadableMessage = {
    get message() {
      throw new Error('noMessage');
    },
  };
  it.each([
    ['throws', throwsAfter(0)],
    ['throws a value that has no text', throwing(Object.create(null))],
    ['throws an error whose message cannot be read', throwing(unreadableMessage)],
    ['throws on the second draw', throwsAfter(1)],
    ['gives no number', always(Number.NaN)],
    ['gives text', always('0.5')],
    ['gives 0', always(0)],
    ['gives 1', always(1)],
    ['is missing', () => undefined],
  ])('that %s gives a quarantined block, never an error', (_name, source) => {
    const parent = iris('amber', 0);
    for (const [kind, block] of [
      ['breedSeed', buildFoundationIrisBlock({ rng: source() })],
      ['legacySeed', buildFoundationIrisBlock({ kind: 'legacySeed', rng: source() })],
      ['inherited', buildInheritedIrisBlock({ sireIris: parent, damIris: parent, rng: source() })],
    ]) {
      expect(block.provenance.kind).toBe(kind);
      expect(block.problems).toEqual([expect.objectContaining({ code: 'buildFailed' })]);
      expect(readStoredIrisBlock(block).state).toBe('quarantined');
      expect(awaitsParentIris(block)).toBe(false);
    }
  });
});

describe('Equoria-yn6py | a call without an input', () => {
  it.each([undefined, null])('%s gives a quarantined block, never an error', input => {
    const founder = buildFoundationIrisBlock(input);
    expect(founder.provenance.kind).toBe('breedSeed');
    expect(founder.problems).toEqual([expect.objectContaining({ code: 'buildFailed' })]);
    expect(readStoredIrisBlock(founder).state).toBe('quarantined');
    for (const build of [buildInheritedIrisBlock, buildLateInheritedIrisBlock]) {
      expect(awaitsParentIris(build(input))).toBe(true);
    }
  });
});

describe('Equoria-yn6py | awaitsParentIris', () => {
  it('is true only for a foal that waits for a parent and nothing else', () => {
    const waiting = buildInheritedIrisBlock({ rng: half });
    expect(awaitsParentIris(waiting)).toBe(true);
    expect(awaitsParentIris({ ...waiting, problems: [] })).toBe(false);
    expect(awaitsParentIris({ ...waiting, problems: [...waiting.problems, { code: 'buildFailed' }] })).toBe(false);
    expect(awaitsParentIris({ ...waiting, problems: [null] })).toBe(false);
    expect(awaitsParentIris({ ...waiting, provenance: { ...waiting.provenance, kind: 'breedSeed' } })).toBe(false);
    expect(awaitsParentIris({ ...waiting, limit: 'amber' })).toBe(false);
    for (const other of [undefined, null, 'waiting', iris('amber', 0)]) {
      expect(awaitsParentIris(other)).toBe(false);
    }
  });
});

describe('Equoria-yn6py | adding the eye color to a finished record', () => {
  const mean = value => ({ value, status: 'override' });
  const breedMeans = {
    modelVersion: 1,
    bayBlackDistribution: mean(500),
    sooty: mean(400),
    pangare: mean(300),
    flaxen: mean(350),
  };
  const founder = buildBreedSeedTendencyRecord({
    breedMeans,
    colorGenotype: { E_Extension: 'E/e', A_Agouti: 'A/a' },
    rng: seededIrisRandom('record', 'founder'),
  });
  const foalOf = (sireTendencies, damTendencies) =>
    buildInheritedTendencyRecord({
      sireTendencies,
      damTendencies,
      rng: seededIrisRandom('record', 'foal'),
    });
  // Its parents have no eye block when it is built, so it can only come from the step under test.
  const foal = foalOf(founder, founder);
  const without = ({ irisBackground: _irisBackground, ...rest }) => rest;

  it('gives a horse without parents its block and changes nothing else', () => {
    expect(founder.status).toBe('current');
    const before = JSON.parse(JSON.stringify(founder));
    const added = addIrisBackground(founder, { irisLimit: 'green', rng: half });
    expect(added.irisBackground).toEqual(buildFoundationIrisBlock({ irisLimit: 'green', rng: half }));
    expect(without(added)).toEqual(before);
    expect(founder).toEqual(before);
    expect(readAppearanceTendencyRecord(added)).toEqual({
      state: 'current',
      record: added,
      problems: [],
    });
  });

  it('finishes a foal whose inbreeding is given as null', () => {
    const parent = { ...founder, irisBackground: iris('amber', -1) };
    const parents = { sireTendencies: parent, damTendencies: parent };
    const added = addIrisBackground(foal, { ...parents, relatedness: null, rng: half });
    expectUnderLimit(added.irisBackground, 'amber');
  });

  it('keeps the label of an old horse', () => {
    const old = { ...founder, provenance: { kind: 'legacySeed' } };
    expect(addIrisBackground(old, { rng: half }).irisBackground.provenance.kind).toBe('legacySeed');
  });

  it("gives a foal its parents' limit, never its own breed's", () => {
    const [green, amber] = ['green', 'amber'].map(irisLimit => addIrisBackground(founder, { irisLimit, rng: half }));
    for (const [sireTendencies, damTendencies, limit] of [
      [green, amber, 'green'],
      [amber, green, 'green'],
      [amber, amber, 'amber'],
    ]) {
      for (const irisLimit of ['amber', 'green']) {
        const added = addIrisBackground(foal, { irisLimit, sireTendencies, damTendencies, rng: half });
        expectUnderLimit(added.irisBackground, limit);
        expect(added.irisBackground.provenance.kind).toBe('inherited');
        expect(without(added)).toEqual(foal);
      }
    }
  });

  it("passes the parents' inbreeding on", () => {
    const parent = { ...founder, irisBackground: iris('amber', -1) };
    const added = addIrisBackground(foal, {
      sireTendencies: parent,
      damTendencies: parent,
      relatedness: { sireInbreeding: 1, damInbreeding: 1 },
      rng: draws(0.01, 0.5),
    });
    expect(added.irisBackground.breedingValues.hue).toBe(-1);
  });

  it('a foal of a parent without a usable eye color waits, whatever its breed', () => {
    const good = { ...founder, irisBackground: iris('green', 0) };
    const noLimit = { ...founder, irisBackground: withoutLimit(iris('green', 0)) };
    const overLimit = { ...founder, irisBackground: iris('green', 2.5) };
    const unreadable = { ...good, recordVersion: 99 };
    for (const [damTendencies, state] of [
      [founder, 'missing'],
      [undefined, 'missing'],
      [unreadable, 'missing'],
      [noLimit, 'unreadable'],
      [overLimit, 'unreadable'],
    ]) {
      const added = addIrisBackground(foal, {
        irisLimit: 'green',
        sireTendencies: good,
        damTendencies,
        rng: half,
      });
      expect(added.irisBackground.problems).toEqual([{ code: 'parentIrisNotCurrent', parent: 'dam', state }]);
      expect(awaitsParentIris(added.irisBackground)).toBe(true);
      expect(readAppearanceTendencyRecord(added).state).toBe('current');
    }
  });

  it('a quarantined, unreadable or missing record comes back as it was', () => {
    const waiting = foalOf(undefined, founder);
    expect(waiting.status).toBe('quarantined');
    for (const record of [waiting, { ...founder, recordVersion: 99 }, null, undefined]) {
      const rng = draws(0.5);
      expect(addIrisBackground(record, { rng })).toBe(record);
      expect(rng.count).toBe(0);
    }
  });

  it('never replaces a block a record already has', () => {
    const waiting = buildInheritedIrisBlock({ rng: half });
    for (const block of [iris('green', 2), waiting, { irisBackgroundVersion: 2 }]) {
      const record = { ...founder, irisBackground: block };
      expect(addIrisBackground(record, { rng: half })).toBe(record);
    }
  });

  it('a broken random source costs only the eye block', () => {
    const added = addIrisBackground(founder, { rng: () => Number.NaN });
    expect(added.irisBackground.status).toBe('quarantined');
    expect(readAppearanceTendencyRecord(added).state).toBe('current');
    expect(without(added)).toEqual(founder);
    for (const input of [undefined, null]) {
      expect(addIrisBackground(founder, input).irisBackground.status).toBe('quarantined');
    }
  });
});

describe('Equoria-yn6py | who may use the eye model', () => {
  const files = productionFiles();
  const model = 'modules/horses/services/appearanceIrisModel.mjs';
  // The exact list, empty while no horse is given an eye color. The piece that
  // connects the model names its file here, with the reason.
  const importers = [];
  const names = [
    'addIrisBackground',
    'awaitsParentIris',
    'buildFoundationIrisBlock',
    'buildInheritedIrisBlock',
    'buildLateInheritedIrisBlock',
    'seededIrisRandom',
  ];

  it('exactly the listed production files import it', () => {
    expect(files.map(relativeProductionPath)).toContain(model);
    expect(importersOf(files, 'appearanceIrisModel')).toEqual(importers);
  });

  it('no file outside the list names its functions, and the horses barrel exports none', async () => {
    const barrel = await import('../index.mjs');
    for (const name of names) {
      const naming = matchingProductionFiles(files, new RegExp(`\\b${name}\\b`));
      expect(naming).toContain(model);
      expect(naming.filter(file => file !== model && !importers.includes(file))).toEqual([]);
      expect(Object.hasOwn(barrel, name)).toBe(false);
    }
  });
});
