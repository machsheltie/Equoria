/**
 * Equoria-yn6py, piece 2a: the one word `limit` on a stored ordinary eye color
 * (Q-DESK-1323) and its two readers. readIrisBackgroundBlock asks whether the
 * shape is valid; readStoredIrisBlock asks whether a horse's eyes may come from
 * it. Pure; no database.
 */

import { describe, expect, it } from '@jest/globals';
import * as detailReaders from '../services/appearanceDetailReaders.mjs';
import { resolveLocalPigmentAnatomy } from '../services/appearanceLocalPigmentAnatomy.mjs';
import { readAppearanceTendencyRecord } from '../services/appearanceTendencyRecord.mjs';

const {
  coatStructureTraits,
  facialFurnishingInheritedTraits,
  facialFurnishingResidualTraits,
  longHairDetailInheritedTraits,
  longHairDetailResidualTraits,
  readCoatStructureBlock,
  readFacialFurnishingsBlock,
  readIrisBackgroundBlock,
  readLongHairDetailBlock,
  readStoredIrisBlock,
} = detailReaders;

const inherited = { kind: 'inherited', axes: { hue: 'inherited' }, sources: {} };
const sourced = { kind: 'breedSeed', axes: { hue: 'qualitative' }, sources: { hue: 'a named source' } };
const newHorse = { kind: 'breedSeed', axes: { hue: 'gameDefault' }, sources: {} };
const oldHorse = { kind: 'legacySeed', axes: { hue: 'gameDefault' }, sources: {} };

const current = (extra = {}) => ({
  irisBackgroundVersion: 1,
  status: 'current',
  breedingValues: { hue: -1 },
  residuals: { hue: 0.25 },
  provenance: inherited,
  problems: [],
  ...extra,
});
const quarantined = (extra = {}) => ({
  irisBackgroundVersion: 1,
  status: 'quarantined',
  breedingValues: null,
  residuals: null,
  provenance: { kind: 'inherited', axes: {}, sources: {} },
  problems: [{ code: 'parentIrisNotCurrent', parent: 'sire', state: 'missing' }],
  ...extra,
});
const hues = (limit, value, variation) =>
  current({ limit, breedingValues: { hue: value }, residuals: { hue: variation } });

const expectBoth = (block, state, problems = []) => {
  for (const read of [readIrisBackgroundBlock, readStoredIrisBlock]) {
    expect(read(block)).toEqual({
      state,
      block: state === 'unreadable' || state === 'missing' ? null : block,
      problems,
    });
  }
};
const invalidLimit = [{ code: 'invalidLimit' }];

describe('Equoria-yn6py | the limit of a stored ordinary eye color', () => {
  it.each([
    ['inherited', inherited],
    ['a named source', sourced],
  ])('a block without a limit (%s) stays valid in shape, but no horse may use it', (_name, provenance) => {
    const block = current({ provenance, breedingValues: { hue: 5 } });
    expect(readIrisBackgroundBlock(block)).toEqual({ state: 'current', block, problems: [] });
    expect(readStoredIrisBlock(block)).toEqual({
      state: 'unreadable',
      block: null,
      problems: [{ code: 'limitMissing' }],
    });
  });

  it.each([
    ['inherited', inherited],
    ['a named source', sourced],
    ['a new horse', newHorse],
    ['an old horse', oldHorse],
  ])('reads a finished block with a limit (%s)', (_name, provenance) => {
    for (const limit of ['amber', 'green']) {
      expectBoth(current({ limit, provenance }), 'current');
    }
  });

  it.each([
    ['amber', 1.5],
    ['green', 2.5],
  ])('%s: the inherited value and its sum with the variation both stay under %d', (limit, cut) => {
    const under = cut - 0.0001;
    expectBoth(hues(limit, under, 0), 'current');
    expectBoth(hues(limit, 0, under), 'current');
    expectBoth(hues(limit, -2, cut + 1), 'current');
    expectBoth(hues(limit, -8, -8), 'current');
    expectBoth(hues(limit, cut, -1), 'unreadable', invalidLimit);
    expectBoth(hues(limit, 0, cut), 'unreadable', invalidLimit);
    expectBoth(hues(limit, under, 0.0001), 'unreadable', invalidLimit);
  });

  it.each([
    ['amber', 'amber', 'green'],
    ['green', 'green', 'blueGreen'],
  ])('%s ends where the eye rules turn %s into %s', (limit, last, next) => {
    const cut = { amber: 1.5, green: 2.5 }[limit];
    const eye = { iris: 'brown', sclera: 'ordinary', sources: [] };
    const eyeAt = hue =>
      resolveLocalPigmentAnatomy({
        molecular: { dosages: {} },
        interpretation: {},
        irisBackgroundBlock: current({ breedingValues: { hue }, residuals: { hue: 0 } }),
        savedMaskAnatomy: { eyes: { left: eye, right: eye } },
      }).eyes.left.baseIris;
    expect(eyeAt(cut - 0.0001)).toBe(last);
    expect(eyeAt(cut)).toBe(next);
  });

  it.each([['blueGreen'], ['Green'], [''], [null], [1.5], [true], [['green']], ['toString']])(
    'refuses %j as a limit',
    limit => {
      expectBoth(current({ limit }), 'unreadable', invalidLimit);
    },
  );

  it.each([
    ['a new horse', newHorse],
    ['an old horse', oldHorse],
  ])('refuses the label of %s without a limit', (_name, provenance) => {
    expectBoth(current({ provenance }), 'unreadable', invalidLimit);
  });

  it('keeps a quarantined block without a limit, and refuses one with a limit', () => {
    for (const kind of ['inherited', 'breedSeed', 'legacySeed']) {
      const provenance = { kind, axes: {}, sources: {} };
      expectBoth(quarantined({ provenance }), 'quarantined');
      expectBoth(quarantined({ provenance, limit: 'amber' }), 'unreadable', invalidLimit);
    }
  });

  it('never lets a game choice pass as evidence', () => {
    for (const provenance of [
      { ...newHorse, sources: { hue: 'a named source' } },
      { ...oldHorse, axes: { hue: 'measured' }, sources: { hue: 'a named source' } },
      { ...inherited, axes: { hue: 'gameDefault' } },
    ]) {
      expectBoth(current({ limit: 'amber', provenance }), 'unreadable', [{ code: 'invalidProvenance' }]);
    }
  });

  it('reports a damaged value once, and a missing block as missing', () => {
    expectBoth(current({ limit: 'amber', breedingValues: { hue: '1' } }), 'unreadable', [
      { code: 'invalidTraitMap', field: 'breedingValues' },
    ]);
    expectBoth(undefined, 'missing');
    expectBoth(null, 'missing');
  });

  it('a value over its limit costs only the eye block, never the record', () => {
    const record = {
      recordVersion: 1,
      modelVersion: 1,
      status: 'current',
      values: { bayBlackDistribution: 500, sooty: 420, pangare: 359, flaxen: 380 },
      provenance: { kind: 'breedSeed' },
      problems: [],
    };
    const stored = { ...record, irisBackground: hues('amber', 1.5, 0) };
    expect(readAppearanceTendencyRecord(stored)).toEqual({
      state: 'current',
      record,
      problems: [],
      ignoredIrisBackground: invalidLimit,
    });
    const good = { ...record, irisBackground: current({ limit: 'amber', provenance: oldHorse }) };
    expect(readAppearanceTendencyRecord(good).record).toBe(good);
  });

  it.each([
    ['coat', readCoatStructureBlock, 'coatStructureVersion', coatStructureTraits, coatStructureTraits],
    [
      'face',
      readFacialFurnishingsBlock,
      'facialFurnishingsVersion',
      facialFurnishingInheritedTraits,
      facialFurnishingResidualTraits,
    ],
    [
      'long-hair',
      readLongHairDetailBlock,
      'longHairDetailVersion',
      longHairDetailInheritedTraits,
      longHairDetailResidualTraits,
    ],
  ])('the %s block gets neither a limit nor the new labels', (_name, read, versionKey, traits, residualTraits) => {
    const all = (list, value) => Object.fromEntries(list.map(trait => [trait, value]));
    const block = {
      [versionKey]: 1,
      status: 'current',
      breedingValues: all(traits, 0),
      residuals: all(residualTraits, 0),
      provenance: { kind: 'inherited', axes: all(traits, 'inherited'), sources: {} },
      problems: [],
    };
    expect(read(block).state).toBe('current');
    expect(read({ ...block, limit: 'amber' }).problems).toEqual([{ code: 'unexpectedKey' }]);
    for (const kind of ['breedSeed', 'legacySeed']) {
      const provenance = { kind, axes: all(traits, 'gameDefault'), sources: {} };
      expect(read({ ...block, provenance }).problems).toEqual([{ code: 'invalidProvenance' }]);
    }
  });

  it('the horses barrel does not export the stored-eye reader', async () => {
    const barrel = await import('../index.mjs');
    expect(Object.hasOwn(barrel, 'readStoredIrisBlock')).toBe(false);
  });
});
