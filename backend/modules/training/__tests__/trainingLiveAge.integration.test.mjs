/**
 * trainingLiveAge.integration.test.mjs (Equoria-5b2nj, audit ARCH-07)
 *
 * Defect: the training gates read the stored `Horse.age`, which only the
 * nightly birthday job advances. A horse whose dateOfBirth made it 21 today
 * (retired, owner ruling: horses retire at 21) still trained until that job ran.
 *
 * Contract: every training gate (the train call, the trainable-horses list and
 * the horse page's training verdict) uses the live age: a birthday the nightly
 * job has not recorded yet (dateOfBirth age = stored age + 1) counts at once. A
 * legacy row whose dateOfBirth was never back-dated keeps its stored age.
 *
 * The training status response reports that same live age (Equoria-9tne4).
 *
 * Real DB, real controller and services; id-scoped fail-loud cleanup.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { canTrain, getTrainableHorses, getTrainingStatus, trainHorse } from '../controllers/trainingController.mjs';
import { getTrainingVerdict } from '../services/trainingVerdict.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../../../tests/helpers/assignTrainer.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const rand = () => randomBytes(5).toString('hex');
const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let breedId;

/** A horse `days` Eastern calendar days old, with the stored age the nightly job last wrote. */
async function makeHorse(days, storedAge) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-5b2nj-${rand()}`,
      dateOfBirth: gameCalendarDate(new Date(), -days),
      age: storedAge,
      sex: 'Mare',
      userId: user.id,
      breedId,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
    }),
  });
  horseIds.push(horse.id);
  await assignTestTrainer(horse);
  return horse;
}

beforeAll(async () => {
  breedId = (await prisma.breed.findUnique({ where: { name: 'Thoroughbred' } })).id;
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `TestFixture-5b2nj-${rand()}`,
      email: `testfixture-5b2nj-${rand()}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Live',
      lastName: 'Age',
      money: 100000,
    },
  });
  cleanup.add(() => cleanupTestTrainers(), 'trainers');
  cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'training logs');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: user.id } }), 'xp events');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('training uses the live age (Equoria-5b2nj)', () => {
  it('a horse that turned 21 today cannot train, before the nightly job ages it', async () => {
    const horse = await makeHorse(21 * 7, 20);

    expect(await canTrain(horse.id, 'Dressage')).toEqual({
      eligible: false,
      reason: 'Horse is too old to train',
    });
    const result = await trainHorse(horse.id, 'Dressage', { actorUserId: user.id });
    expect(result.success).toBe(false);
    const after = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { trainingCooldown: true },
    });
    expect(after.trainingCooldown).toBeNull();

    const listed = (await getTrainableHorses(user.id)).find(h => h.horseId === horse.id);
    expect(listed.canTrain).toBe(false);
    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect((await getTrainingVerdict(row)).canTrainNow).toBe(false);
  });

  it('a horse whose third birthday is today can train at once', async () => {
    const horse = await makeHorse(3 * 7, 2);
    expect(await canTrain(horse.id, 'Dressage')).toMatchObject({ eligible: true });
  });

  it('a legacy horse whose dateOfBirth was never back-dated keeps its stored age', async () => {
    const horse = await makeHorse(0, 6);
    expect(await canTrain(horse.id, 'Dressage')).toMatchObject({ eligible: true });
  });
});

describe('training status reports the live age (Equoria-9tne4)', () => {
  it.each([
    [15, 2, 2, false, 'Horse is under age'],
    [21, 2, 3, true, null],
    [22, 3, 3, true, null],
    [141, 20, 20, true, null],
    [147, 20, 21, false, 'Horse is too old to train'],
    [148, 21, 21, false, 'Horse is too old to train'],
    [0, 6, 6, true, null],
    [155, 20, 20, true, null],
    [15, 21, 21, false, 'Horse is too old to train'],
    [22, null, 3, true, null],
  ])('status and gates agree: DOB days=%s stored age=%s', async (days, storedAge, age, eligible, reason) => {
    const horse = await makeHorse(days, storedAge);
    const before = await prisma.horse.findUnique({ where: { id: horse.id } });

    const status = await getTrainingStatus(horse.id, 'Dressage');
    expect(status).toMatchObject({ horseAge: age, eligible, reason });
    expect(await canTrain(horse.id, 'Dressage')).toMatchObject({ eligible, reason });
    const listed = (await getTrainableHorses(user.id)).find(h => h.horseId === horse.id);
    expect(listed).toMatchObject({ age, canTrain: eligible });
    const row = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect((await getTrainingVerdict(row)).canTrainNow).toBe(eligible);

    // Reading the status writes nothing.
    expect(row.age).toBe(storedAge);
    expect(row.trainingCooldown).toBeNull();
    expect(row.disciplineScores).toEqual(before.disciplineScores);
    expect(row.horseXp).toBe(before.horseXp);
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(0);
  });

  it('an absent horse has no age and is refused as not found', async () => {
    const absentId = 2147483000;
    expect(await prisma.horse.findUnique({ where: { id: absentId } })).toBeNull();

    expect(await getTrainingStatus(absentId, 'Dressage')).toMatchObject({
      horseAge: null,
      eligible: false,
      reason: 'Horse not found',
    });
  });

  it.each([undefined, null, 0, -1, 'not-an-id'])(
    'an invalid horse ID (%s) is an error, never a zero age',
    async horseId => {
      await expect(getTrainingStatus(horseId, 'Dressage')).rejects.toThrow(
        /^Training status check failed: Training eligibility check failed: Horse ID/,
      );
    },
  );
});
