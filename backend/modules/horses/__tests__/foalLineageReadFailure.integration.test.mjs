/**
 * A failed read of the family line stops the birth instead of costing the foal its
 * lineage stat bonus (Equoria-mdwp6; the bonus is Equoria-fq9ob).
 *
 * Defect: gatherLineage caught any error and returned an empty family, which looks
 * exactly like a family that does not qualify. The foal was saved without its 2%,
 * and nothing put it right. Now the birth fails before anything is written, the mare
 * stays in foal, and the next nightly job delivers her.
 *
 * The failure is real: the read queues behind a table lock held on a second
 * connection and PostgreSQL cancels it (pg_cancel_backend). Real database, real
 * foaling, no mocks. statRng / rng at 0.5 make the inherited part exactly the
 * parents' average, so a missing bonus shows as an exact number.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs runFoalingJob over every
 * player's rows and holds LOCK TABLE on horses and breeds.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { horseStatNames } from '../services/foalLineageStatBonus.mjs';
import { createFoalFromPregnancy, runFoalingJob } from '../services/foalingService.mjs';

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-mdwp6-${tag}`;
const startMoney = 1000;
const steady = () => 0.5;
const statsOf = value => Object.fromEntries(horseStatNames.map(stat => [stat, value]));
const parentStats = statsOf(100);
// Parents' average 100, plus 2% of it.
const statsWithBonus = statsOf(102);

const cleanup = createCleanupTracker();
const showIds = [];
let barrierClient;
let owner;
let breed;

const lockTable = {
  horses: tx => tx.$executeRaw`LOCK TABLE "horses" IN ACCESS EXCLUSIVE MODE`,
  breeds: tx => tx.$executeRaw`LOCK TABLE "breeds" IN ACCESS EXCLUSIVE MODE`,
};

async function horse(label, data) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-${label}`,
      dateOfBirth: gameCalendarDate(new Date(), -8 * 365),
      age: 8,
      breedId: breed.id,
      userId: owner.id,
      healthStatus: 'Good',
      ...data,
    }),
  });
}

async function dressageResult(horseId) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-Show-${showIds.length + 1}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 20,
      entryFee: 10,
      prize: 100,
      runDate: new Date(),
    },
  });
  showIds.push(show.id);
  await prisma.competitionResult.create({
    data: {
      horseId,
      showId: show.id,
      score: 70,
      placement: 2,
      discipline: 'Dressage',
      runDate: new Date(),
      showName: show.name,
    },
  });
}

/** An overdue mare whose family qualifies: three grandparents competed most in Dressage. */
async function overdueMare(label) {
  const grandsire = await horse(`${label}-GSire`, { sex: 'Stallion' });
  const granddam = await horse(`${label}-GDam`, { sex: 'Mare' });
  const damSire = await horse(`${label}-DamSire`, { sex: 'Stallion' });
  for (const grandparent of [grandsire, granddam, damSire]) {
    await dressageResult(grandparent.id);
  }
  const sire = await horse(`${label}-Sire`, {
    sex: 'Stallion',
    sireId: grandsire.id,
    damId: granddam.id,
    ...parentStats,
  });
  const dam = await horse(`${label}-Dam`, {
    sex: 'Mare',
    sireId: damSire.id,
    ...parentStats,
    inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
    pregnancySireId: sire.id,
    pregnancyFeedingsByTier: {},
    pendingFoalName: `${prefix}-${label}-Foal`,
  });
  const record = await prisma.breedingRecord.create({
    data: {
      kind: 'ownPair',
      status: 'COMPLETED',
      fee: 0,
      sireId: sire.id,
      damId: dam.id,
      mareOwnerId: owner.id,
      stallionOwnerId: owner.id,
      sireName: sire.name,
      damName: dam.name,
      mareOwnerName: owner.username,
      stallionOwnerName: owner.username,
    },
  });
  return { sire, dam, record };
}

/** Everything a birth writes, for one mare and the owner's purse. */
async function birthState({ dam, record }) {
  const [mare, foals, link, notices, user, ledgerRows] = await Promise.all([
    prisma.horse.findUniqueOrThrow({ where: { id: dam.id } }),
    prisma.horse.findMany({ where: { damId: dam.id }, orderBy: { id: 'asc' } }),
    prisma.breedingRecord.findUniqueOrThrow({ where: { id: record.id } }),
    prisma.notification.findMany({ where: { userId: owner.id, type: 'foalBorn' } }),
    prisma.user.findUniqueOrThrow({ where: { id: owner.id }, select: { money: true } }),
    prisma.userTransaction.count({ where: { userId: owner.id } }),
  ]);
  const foalIds = foals.map(foal => foal.id);
  return {
    mare,
    foals,
    linkedFoalId: link.foalId,
    notices: notices.filter(({ payload }) => foalIds.includes(payload.foalId)).length,
    allNotices: notices.length,
    money: user.money,
    ledgerRows,
  };
}

function expectBornOnceWithBonus(state) {
  expect(state.foals).toHaveLength(1);
  const [foal] = state.foals;
  expect(Object.fromEntries(horseStatNames.map(stat => [stat, foal[stat]]))).toEqual(statsWithBonus);
  expect(state.linkedFoalId).toBe(foal.id);
  expect(state.notices).toBe(1);
  expect(state.mare).toMatchObject({ inFoalSinceDate: null, pregnancySireId: null });
  expect(state.money).toBe(startMoney);
  expect(state.ledgerRows).toBe(0);
}

/** Cancel the one statement queued behind the horses lock, once it is the family-line read. */
async function cancelFamilyLineRead(horsesLock) {
  await horsesLock.waitForQueued(1);
  const pids = await blockedSessionPids(barrierClient, horsesLock.pid);
  expect(pids).toHaveLength(1);
  const [{ query }] = await barrierClient.$queryRaw`
    SELECT "query" FROM pg_stat_activity WHERE pid = ${pids[0]}::int`;
  // Only gatherLineage reads several horses' disciplineScores and temperament by id.
  expect(query).toMatch(/"horses"."disciplineScores", .*"horses"."temperament".* IN \(/s);
  await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int) AS cancelled`;
}

/** Run `steps` with a list of held locks; always release them and let the birth finish. */
async function withLocks(steps) {
  const held = [];
  const running = [];
  const start = promise => {
    const settled = Promise.allSettled([promise]).then(([outcome]) => outcome);
    running.push(settled);
    return settled;
  };
  const hold = async lock => {
    const barrier = await holdLock(barrierClient, lock);
    held.push(barrier);
    return barrier;
  };
  try {
    return await steps({ hold, start });
  } finally {
    await Promise.allSettled(held.map(barrier => barrier.release()));
    await Promise.all(running);
  }
}

beforeAll(async () => {
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  breed = await prisma.breed.findUniqueOrThrow({ where: { name: 'Thoroughbred' } });
  owner = await prisma.user.create({
    data: {
      email: `mdwp6-${tag}@test.invalid`,
      username: `mdwp6${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Family',
      lastName: 'Line',
      emailVerified: true,
      money: startMoney,
      settings: {},
    },
  });
  const userId = owner.id;
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { mareOwnerId: userId } }), 'breedingRecords');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId, age: 0 } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: userId } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('the family line cannot be read (Equoria-mdwp6)', () => {
  it('the birth fails and writes nothing: no foal, no notice, no charge, the mare still in foal', async () => {
    const pair = await overdueMare('single');
    const before = await birthState(pair);
    // Both parents already loaded, so the family line is the birth's first read of horses.
    const options = {
      damSnapshot: pair.dam,
      sireSnapshot: await prisma.horse.findUniqueOrThrow({ where: { id: pair.sire.id } }),
      rng: steady,
    };

    const outcome = await withLocks(async ({ hold, start }) => {
      const horses = await hold(lockTable.horses);
      const birth = start(createFoalFromPregnancy({ damId: pair.dam.id, options }));
      await cancelFamilyLineRead(horses);
      await horses.release();
      return birth;
    });

    expect(await birthState(pair)).toEqual(before);
    expect(before).toMatchObject({ foals: [], linkedFoalId: null, notices: 0, money: startMoney });
    expect(before.mare.inFoalSinceDate).not.toBeNull();
    expect(outcome.status).toBe('rejected');
    expect(outcome.reason.message).toMatch(/canceling statement due to user request/);

    // Delivered here so the job below meets only its own two mares.
    await createFoalFromPregnancy({ damId: pair.dam.id, options });
    expectBornOnceWithBonus(await birthState(pair));
  }, 60000);

  it('in the nightly job only that mare waits, and the next run delivers her foal with its bonus', async () => {
    const pairs = [await overdueMare('nightA'), await overdueMare('nightB')];

    const night = await withLocks(async ({ hold, start }) => {
      // Stop the job at the first sire's breed, then again at the read after it.
      const breeds = await hold(lockTable.breeds);
      const job = start(runFoalingJob({ rng: steady }));
      await breeds.waitForQueued(1);
      const horses = await hold(lockTable.horses);
      await breeds.release();
      await cancelFamilyLineRead(horses);
      await horses.release();
      return job;
    });

    expect(night.status).toBe('fulfilled');
    expect(night.value.errors).toHaveLength(1);
    expect(night.value.foalsBorn).toBe(1);
    const waiting = pairs.find(({ dam }) => dam.id === night.value.errors[0].damId);
    const delivered = pairs.find(pair => pair !== waiting);
    expect(waiting).toBeDefined();
    expect(await birthState(waiting)).toMatchObject({
      mare: { inFoalSinceDate: waiting.dam.inFoalSinceDate, pregnancySireId: waiting.sire.id },
      foals: [],
      linkedFoalId: null,
      notices: 0,
      money: startMoney,
      ledgerRows: 0,
    });
    expectBornOnceWithBonus(await birthState(delivered));

    // The next night, with the database well again.
    expect(await runFoalingJob({ rng: steady })).toEqual({ foalsBorn: 1, errors: [] });
    expectBornOnceWithBonus(await birthState(waiting));

    // Nobody is delivered twice.
    const settled = await Promise.all(pairs.map(birthState));
    expect(await runFoalingJob({ rng: steady })).toEqual({ foalsBorn: 0, errors: [] });
    expect(await Promise.all(pairs.map(birthState))).toEqual(settled);
  }, 90000);
});

describe('the family line is read (Equoria-mdwp6)', () => {
  it('an ordinary birth is unchanged: the parents’ average plus the bonus', async () => {
    const pair = await overdueMare('ordinary');
    expect(await runFoalingJob({ rng: steady })).toEqual({ foalsBorn: 1, errors: [] });
    expectBornOnceWithBonus(await birthState(pair));
  }, 60000);
});
