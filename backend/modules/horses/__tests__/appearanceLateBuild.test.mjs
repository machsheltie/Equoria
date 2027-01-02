// Equoria-okhvz: the late (backfill) builders of hair, pigment, tendencies,
// ordinary white and eyes draw nothing without the horse's number, and answer any thrown
// value. Real builders and real readers; nothing is mocked.
import { describe, it, expect } from '@jest/globals';
import {
  awaitsParentHair,
  buildFoundationHairBlock,
  buildInheritedHairBlock,
  buildLateInheritedHairBlock,
  readHairBlock,
  seededHairRandom,
} from '../services/appearanceHairModel.mjs';
import { seededPigmentRandom } from '../services/appearancePigmentModel.mjs';
import {
  awaitsParentIris,
  buildFoundationIrisBlock,
  buildInheritedIrisBlock,
  buildLateInheritedIrisBlock,
  seededIrisRandom,
} from '../services/appearanceIrisModel.mjs';
import { readStoredIrisBlock } from '../services/appearanceDetailReaders.mjs';
import {
  awaitsParentPigment,
  buildFoundationPigmentBlock,
  buildInheritedPigmentBlock,
  buildLateInheritedPigmentBlock,
  readPigmentBlock,
} from '../services/appearancePigmentRecord.mjs';
import {
  awaitsParentTendencies,
  buildLateInheritedTendencyRecord,
  readAppearanceTendencyRecord,
} from '../services/appearanceTendencyRecord.mjs';
import {
  awaitsParentOrdinaryWhite,
  buildLateInheritedOrdinaryWhite,
  buildLegacySeedOrdinaryWhite,
  readOrdinaryWhiteBlock,
} from '../services/appearanceMarkingRecord.mjs';

const words = {
  colorName: 'Bay',
  faceMarking: 'snip',
  legMarkings: { frontLeft: 'pastern', frontRight: 'none', hindLeft: 'none', hindRight: 'coronet' },
};

const hair = seed => buildFoundationHairBlock({ rng: seededHairRandom(seed, 'okhvz') });
const pigment = seed => buildFoundationPigmentBlock({ rng: seededPigmentRandom(seed, 'okhvz') });
const tendencies = seed => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 500, sooty: 420, pangare: 359, flaxen: 380 },
  provenance: { kind: 'breedSeed' },
  problems: [],
  pigment: pigment(seed),
});
const white = seed =>
  buildLegacySeedOrdinaryWhite({ horseId: `okhvz:${seed}`, colorGenotype: {}, phenotype: words }).ordinaryWhite;

const eyes = seed => buildFoundationIrisBlock({ rng: seededIrisRandom(seed, 'okhvz') });

// A value with no text of its own: String() of it throws.
const unprintable = Object.create(null);
const throwing = () =>
  new Proxy(
    {},
    {
      get() {
        throw unprintable;
      },
    },
  );

const builders = [
  {
    name: 'hair',
    parents: { sireHair: hair(1), damHair: hair(2) },
    build: input => buildLateInheritedHairBlock(input),
    block: built => built,
    read: readHairBlock,
    waits: awaitsParentHair,
    lackingDam: { damHair: undefined },
    parentCode: 'parentHairNotCurrent',
    failing: { relatedness: throwing() },
    birthRule: (parents, horseId) =>
      buildInheritedHairBlock({ ...parents, rng: seededHairRandom(horseId, 'inherited') }),
  },
  {
    name: 'pigment',
    parents: { sirePigment: pigment(1), damPigment: pigment(2) },
    build: input => buildLateInheritedPigmentBlock(input),
    block: built => built,
    read: readPigmentBlock,
    waits: awaitsParentPigment,
    lackingDam: { damPigment: undefined },
    parentCode: 'parentPigmentNotCurrent',
    failing: { relatedness: throwing() },
    birthRule: (parents, horseId) =>
      buildInheritedPigmentBlock({ ...parents, rng: seededPigmentRandom(horseId, 'lateInherited') }),
  },
  {
    name: 'tendency',
    parents: { sireTendencies: tendencies(1), damTendencies: tendencies(2) },
    build: input => buildLateInheritedTendencyRecord(input),
    block: built => built,
    read: readAppearanceTendencyRecord,
    waits: awaitsParentTendencies,
    lackingDam: { damTendencies: undefined },
    parentCode: 'parentNotCurrent',
    // A list, as the builder expects, that throws as soon as it is read.
    failing: {
      allowedAgoutiPairs: new Proxy([], {
        get() {
          throw unprintable;
        },
      }),
    },
  },
  {
    name: 'ordinary white',
    parents: { sireBlock: white(1), damBlock: white(2), colorGenotype: {}, liveMarkings: words },
    build: input => buildLateInheritedOrdinaryWhite(input),
    block: built => built.ordinaryWhite,
    read: readOrdinaryWhiteBlock,
    waits: awaitsParentOrdinaryWhite,
    lackingDam: { damBlock: undefined },
    parentCode: 'parentOrdinaryWhiteNotCurrent',
    failing: { relatedness: throwing() },
  },
  {
    name: 'eye',
    parents: { sireIris: eyes(1), damIris: eyes(2) },
    build: input => buildLateInheritedIrisBlock(input),
    block: built => built,
    read: readStoredIrisBlock,
    waits: awaitsParentIris,
    lackingDam: { damIris: undefined },
    parentCode: 'parentIrisNotCurrent',
    failing: { relatedness: throwing() },
    birthRule: (parents, horseId) =>
      buildInheritedIrisBlock({ ...parents, rng: seededIrisRandom(horseId, 'inherited') }),
  },
];

const notNumbers = [
  ...[undefined, null, '', 'undefined', 'null', 'seed:', 'seed:undefined', 'seed:null', Number.NaN, {}],
  ...['seed:[object Object]', 'seed:NaN', 'seed', 'seed:0', 'seed:-1', 'seed:1.5', 'seed:7 ', -1, 1.5],
];

describe.each(builders)('Equoria-okhvz | the late $name build', builder => {
  const { parents, build, block, read, waits, lackingDam, parentCode, failing, birthRule } = builder;

  it('the parents used here are enough for a current block', () => {
    for (const horseId of [7, '7', 'seed:7']) {
      expect(block(build({ horseId, ...parents })).status).toBe('current');
    }
  });

  it('0 is a horse number like any other', () => {
    const late = build({ horseId: 0, ...parents });
    expect(block(late).status).toBe('current');
    expect(waits(block(late))).toBe(false);
    expect(late).toEqual(build({ horseId: '0', ...parents }));
    expect(late).not.toEqual(build({ horseId: 1, ...parents }));
    // Where the birth rule can be called with the same stream, it is the record.
    if (birthRule) {
      expect(late).toEqual(birthRule(parents, 0));
    }
  });

  it.each(notNumbers)('without a horse number (%j) nothing is drawn and the foal goes on waiting', horseId => {
    const late = build({ horseId, ...parents });
    const stored = block(late);
    expect(stored.status).toBe('quarantined');
    expect(stored.problems).toEqual([{ code: 'lateSeedMissing' }]);
    expect(stored.provenance.kind).toBe('inherited');
    expect(late.development ?? null).toBeNull();
    expect(read(stored).state).toBe('quarantined');
    expect(waits(stored)).toBe(true);
  });

  it('without a number a foal that lacks a parent says that first', () => {
    const stored = block(build({ ...parents, ...lackingDam }));
    expect(stored.problems).toEqual([expect.objectContaining({ code: parentCode, parent: 'dam' })]);
    expect(waits(stored)).toBe(true);
  });

  it('a value that cannot be turned into text is recorded, never thrown', () => {
    const stored = block(build({ horseId: 7, ...parents, ...failing }));
    expect(stored.status).toBe('quarantined');
    expect(stored.problems).toEqual([{ code: 'buildFailed', message: 'unreadableError' }]);
    expect(waits(stored)).toBe(false);
  });
});
