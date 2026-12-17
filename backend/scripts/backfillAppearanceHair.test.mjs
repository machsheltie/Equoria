/**
 * backfill-appearance-hair (Equoria-8xxnf.33): follow-up to the hair block of
 * Equoria-8xxnf.16 (owner ruling Q-DESK-643 A).
 *
 * Proves, on the real test database with no mocks:
 *   - a hair block stored quarantined also tells the record's problems list;
 *   - the backfill gives a horse with no hair block a current one, finishes a
 *     foal that waited for its parents, and adds the missing problems entry to
 *     a quarantined block;
 *   - a horse that already has a hair block, and every record it must not
 *     touch, comes out byte for byte the same;
 *   - a dry run writes nothing and a second apply changes nothing.
 * Every run is scoped to the horses this file creates.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import prisma from '../../packages/database/prismaClient.mjs';
import { backfillAppearanceHair } from './backfill-appearance-hair.mjs';
import {
  buildFoundationHairBlock,
  buildLateInheritedHairBlock,
  quarantinedHairBlock,
  readHairBlock,
  seededHairRandom,
} from '../modules/horses/services/appearanceHairModel.mjs';
import {
  buildInheritedTendencyRecord,
  hairQuarantineProblem,
  readAppearanceTendencyRecord,
} from '../modules/horses/services/appearanceTendencyRecord.mjs';
import { createHorse } from '../modules/horses/services/horseCreation.mjs';
import { birthDateForAge } from '../utils/horseAge.mjs';
import { fixtureColor } from '../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../utils/gameTime.mjs';
import { testHorseData } from '../__tests__/helpers/createTestHorse.mjs';

const stamp = `hairBackfill${Date.now()}`;
const ids = {};
const extraHorseIds = [];
const extraUserIds = [];
let breed;

const v1 = (extra = {}) => ({
  recordVersion: 1,
  modelVersion: 1,
  status: 'current',
  values: { bayBlackDistribution: 210, sooty: 640, pangare: 120, flaxen: 870 },
  provenance: { kind: 'legacySeed' },
  problems: [],
  ...extra,
});

const waitingHair = quarantinedHairBlock('inherited', [
  { code: 'parentHairNotCurrent', parent: 'sire', state: 'missing' },
  { code: 'parentHairNotCurrent', parent: 'dam', state: 'missing' },
]);
const failedHair = quarantinedHairBlock('breedSeed', [{ code: 'buildFailed', message: 'x' }]);
const keptHair = buildFoundationHairBlock({ rng: seededHairRandom('kept', 'test') });
const futureHair = { ...keptHair, hairModelVersion: 99 };

async function horseWith(label, { tendencies = null, sireId = null, damId = null }) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${stamp}${label}`,
      sex: 'Mare',
      age: 4,
      breedId: breed.id,
      dateOfBirth: gameCalendarDate(new Date(), 0),
    }),
  });
  const json = value => (value === null ? null : JSON.stringify(value));
  await prisma.$executeRaw`
    UPDATE horses
    SET "appearanceTendencies" = ${json(tendencies)}::jsonb,
        "sireId" = ${sireId},
        "damId" = ${damId}
    WHERE id = ${horse.id}
  `;
  ids[label] = horse.id;
}

const rows = async () =>
  Object.fromEntries(
    (await prisma.horse.findMany({ where: { id: { in: Object.values(ids) } } })).map(row => [
      Object.keys(ids).find(label => ids[label] === row.id),
      row,
    ]),
  );

const run = (options = {}) =>
  backfillAppearanceHair({ horseIds: Object.values(ids), log: () => {}, batchSize: 3, ...options });

const problemCodes = record => record.problems.map(problem => problem.code);

beforeAll(async () => {
  breed = await prisma.breed.findUnique({ where: { name: 'Morgan USA' } });
  if (!breed) {
    throw new Error('Seeded breed "Morgan USA" is missing; run npm run seed:breeds.');
  }
  // Parents are created first so they have the lower ids and are written first.
  await horseWith('sireNoHair', { tendencies: v1() });
  await horseWith('damNoHair', { tendencies: v1() });
  await horseWith('noRecordParent', {});
  await horseWith('waitingFoal', {
    tendencies: v1({ provenance: { kind: 'inherited' }, hair: waitingHair }),
    sireId: ids.sireNoHair,
    damId: ids.damNoHair,
  });
  await horseWith('blockedFoal', {
    tendencies: v1({ provenance: { kind: 'inherited' }, hair: waitingHair }),
    sireId: ids.noRecordParent,
    damId: ids.damNoHair,
  });
  await horseWith('otherQuarantine', { tendencies: v1({ hair: failedHair }) });
  await horseWith('hasHair', { tendencies: v1({ hair: keptHair }) });
  await horseWith('quarantinedRecord', {
    tendencies: { ...v1(), status: 'quarantined', values: null, problems: [{ code: 'noBreedMeans' }] },
  });
  await horseWith('unreadable', { tendencies: { recordVersion: 99 } });
  await horseWith('futureHair', { tendencies: v1({ hair: futureHair }) });
}, 60000);

afterAll(async () => {
  const all = [...Object.values(ids), ...extraHorseIds];
  const { count } = await prisma.horse.deleteMany({ where: { id: { in: all } } });
  expect(count).toBe(all.length);
  await prisma.user.deleteMany({ where: { id: { in: extraUserIds } } });
}, 60000);

describe('a quarantined hair block tells the record’s problems list', () => {
  it('the record builder lists it, with the block’s own reasons and no values', () => {
    const record = buildInheritedTendencyRecord({
      sireTendencies: v1(),
      damTendencies: v1(),
    });
    expect(record.status).toBe('current');
    expect(record.hair.status).toBe('quarantined');
    expect(record.problems).toEqual([{ code: 'hairBlockQuarantined', reasons: ['parentHairNotCurrent'] }]);
    expect(readAppearanceTendencyRecord(record).state).toBe('current');
    expect(hairQuarantineProblem(keptHair)).toBeNull();
  });

  it('a foal born through createHorse of parents with no hair block stores the entry', async () => {
    const owner = await prisma.user.create({
      data: {
        email: `${stamp}@test.invalid`,
        username: stamp,
        password: 'irrelevant-hash',
        firstName: 'Hair',
        lastName: 'Backfill',
        emailVerified: true,
        money: 1000,
      },
    });
    extraUserIds.push(owner.id);
    const foal = await createHorse(
      {
        name: `${stamp}born`,
        sex: 'Filly',
        breedId: breed.id,
        age: 0,
        dateOfBirth: birthDateForAge(0),
        userId: owner.id,
        sireId: ids.sireNoHair,
        damId: ids.damNoHair,
      },
      prisma,
      { tendencyRng: seededHairRandom(7, 'born') },
    );
    extraHorseIds.push(foal.id);
    const { appearanceTendencies } = await prisma.horse.findUnique({
      where: { id: foal.id },
      select: { appearanceTendencies: true },
    });
    const read = readAppearanceTendencyRecord(appearanceTendencies);
    expect(read.state).toBe('current');
    expect(read.record.hair.status).toBe('quarantined');
    expect(read.record.problems).toEqual([{ code: 'hairBlockQuarantined', reasons: ['parentHairNotCurrent'] }]);
  });
});

describe('backfill-appearance-hair', () => {
  it('a dry run reports what it would write and writes nothing', async () => {
    const before = await rows();
    const summary = await run();
    expect(summary).toMatchObject({
      mode: 'dryRun',
      scanned: 10,
      seeded: 2,
      quarantined: 0,
      alreadyHasHair: 1,
      notCurrent: 2,
      unreadableKept: 1,
      unreadableIds: [ids.unreadable],
      unreadableHairKept: 1,
      unreadableHairIds: [ids.futureHair],
      // In a dry run the parents are not written, so both foals still wait.
      awaitingParents: 2,
      stillAwaitingParents: 2,
      lateInherited: 0,
      problemEntryAdded: 3,
      written: 0,
    });
    expect(await rows()).toEqual(before);
  });

  it('--apply fills missing hair blocks, finishes the waiting foal and adds the missing entries', async () => {
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({
      mode: 'apply',
      seeded: 2,
      lateInherited: 1,
      stillAwaitingParents: 1,
      stillAwaitingParentIds: [ids.blockedFoal],
      problemEntryAdded: 2,
      written: 5,
      changedDuringRun: 0,
      failed: 0,
    });
    const after = await rows();

    for (const label of ['sireNoHair', 'damNoHair']) {
      const read = readAppearanceTendencyRecord(after[label].appearanceTendencies);
      expect(read.state).toBe('current');
      expect(read.record.hair.status).toBe('current');
      expect(readHairBlock(read.record.hair).state).toBe('current');
      expect(read.record.hair.provenance.kind).toBe('breedSeed');
      expect(read.record.problems).toEqual([]);
      // Seeded from the horse id: the block is the one a rebuild gives.
      expect(read.record.hair).toEqual(buildFoundationHairBlock({ rng: seededHairRandom(ids[label], 'legacySeed') }));
    }

    // The foal is finished from its parents' new blocks, and its entry is gone.
    const foalRecord = after.waitingFoal.appearanceTendencies;
    expect(foalRecord.hair).toEqual(
      buildLateInheritedHairBlock({
        horseId: ids.waitingFoal,
        sireHair: after.sireNoHair.appearanceTendencies.hair,
        damHair: after.damNoHair.appearanceTendencies.hair,
      }),
    );
    expect(foalRecord.hair.status).toBe('current');
    expect(foalRecord.problems).toEqual([]);

    // A foal whose parent still has no hair keeps its block and is now told.
    expect(after.blockedFoal.appearanceTendencies.hair).toEqual(waitingHair);
    expect(after.blockedFoal.appearanceTendencies.problems).toEqual([
      { code: 'hairBlockQuarantined', reasons: ['parentHairNotCurrent'] },
    ]);

    // A block quarantined for another reason keeps its block and gains the entry.
    expect(after.otherQuarantine.appearanceTendencies.hair).toEqual(failedHair);
    expect(problemCodes(after.otherQuarantine.appearanceTendencies)).toEqual(['hairBlockQuarantined']);
    expect(after.otherQuarantine.appearanceTendencies.problems[0].reasons).toEqual(['buildFailed']);
  });

  it('copies every other part of each written record exactly and touches nothing else', async () => {
    const after = await rows();
    for (const label of ['sireNoHair', 'damNoHair', 'waitingFoal', 'blockedFoal', 'otherQuarantine']) {
      const { hair: _hair, problems: _problems, ...rest } = after[label].appearanceTendencies;
      const {
        hair: _h,
        problems: _p,
        ...expected
      } = v1({
        ...(label.endsWith('Foal') ? { provenance: { kind: 'inherited' } } : {}),
      });
      expect(rest).toEqual(expected);
    }
  });

  it('leaves a horse that already has a hair block, and every record it must not touch, as stored', async () => {
    const after = await rows();
    expect(after.hasHair.appearanceTendencies).toEqual(v1({ hair: keptHair }));
    expect(after.futureHair.appearanceTendencies).toEqual(v1({ hair: futureHair }));
    expect(after.unreadable.appearanceTendencies).toEqual({ recordVersion: 99 });
    expect(after.quarantinedRecord.appearanceTendencies.status).toBe('quarantined');
    expect(after.quarantinedRecord.appearanceTendencies.hair).toBeUndefined();
    expect(after.noRecordParent.appearanceTendencies).toBeNull();
  });

  it('is idempotent: a second --apply writes nothing and changes no row', async () => {
    const before = await rows();
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({
      written: 0,
      seeded: 0,
      lateInherited: 0,
      problemEntryAdded: 0,
      changedDuringRun: 0,
      failed: 0,
      alreadyHasHair: 6,
      stillAwaitingParents: 1,
    });
    expect(await rows()).toEqual(before);
  });

  it('a foal that was still waiting is finished once its parent has a block', async () => {
    const json = value => JSON.stringify(value);
    await prisma.$executeRaw`
      UPDATE horses SET "appearanceTendencies" = ${json(v1())}::jsonb WHERE id = ${ids.noRecordParent}
    `;
    const summary = await run({ apply: true });
    expect(summary).toMatchObject({ seeded: 1, lateInherited: 1, written: 2, stillAwaitingParents: 0 });
    const after = await rows();
    expect(after.blockedFoal.appearanceTendencies.hair.status).toBe('current');
    expect(after.blockedFoal.appearanceTendencies.problems).toEqual([]);
    expect((await run({ apply: true })).written).toBe(0);
  });
});
