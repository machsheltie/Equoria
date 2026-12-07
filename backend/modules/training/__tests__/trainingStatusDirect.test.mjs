/**
 * INTEGRATION TEST: getTrainingStatus against the real test database.
 *
 * Split from trainingControllerDirect.test.mjs to keep that file under the test
 * file-size ratchet (Equoria-i6lbj). The status reflects age, the global 7-day
 * cooldown, the horse's discipline score and the gain the next session adds.
 * Nothing is mocked.
 */

import { describe, beforeAll, beforeEach, afterAll, expect, it } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { getTrainingStatus } from '../controllers/trainingController.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../../../tests/helpers/assignTrainer.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.dateOfBirth on every player's rows and recompute
// Horse.age (modules/staff/services/timeBackRules.mjs). This file builds horses
// whose birth date lies in the range a time-back moves and asserts their birth
// date, live age or an age gate, so a time-back in the other CI worker would
// change them mid-test. It takes the game-wide suite lock in shared mode first
// and releases it last. It changes nothing game-wide, so other shared holders run
// alongside it (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

afterAll(() => cleanupTestTrainers(), 60000);

let testUser;
let testBreedId;
let testHorseEligible;
let testHorseYoung;
let testHorseRecentTraining;

// Every fixture's cleanup is registered the moment it exists, scoped to this
// suite's own user and breed ids (Equoria-h40y6).
const cleanup = createCleanupTracker();

// A fresh 4 game-year-old horse with a trainer, owned by the suite's user.
async function createFreshAdultHorse(name, sex = 'Stallion') {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name,
      dateOfBirth: birthDateForAge(4), // 4 game-years (28 days) — Equoria-vdw5/ffsi
      sex,
      userId: testUser.id,
      breedId: testBreedId,
      speed: 50,
      stamina: 50,
      agility: 50,
      healthStatus: 'Excellent',
      lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
    }),
  });
  await assignTestTrainer(horse);
  return horse;
}

function horseFixture(name, overrides) {
  return {
    ...fixtureColor(),
    name,
    sex: 'Stallion',
    userId: testUser.id,
    breedId: testBreedId,
    healthStatus: 'Excellent',
    lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
    ...overrides,
  };
}

describe('🏋️ INTEGRATION: Training Controller - getTrainingStatus', () => {
  beforeAll(async () => {
    const timestamp = Date.now();
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `test-training-status-user-${timestamp}`,
        email: `training-status-${timestamp}@test.com`,
        password: 'hashedPassword',
        firstName: 'Test',
        lastName: 'User',
        xp: 100,
        level: 2,
        money: 5000,
      },
    });
    const testUserId = testUser.id;
    // FK order: training logs, then horses, then the breed, then the user.
    cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horse: { userId: testUserId } } }), 'trainingLogs');
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: testUserId } }), 'horses');
    cleanup.add(() => (testBreedId ? prisma.breed.deleteMany({ where: { id: testBreedId } }) : undefined), 'breed');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUserId } }), 'user');

    const testBreed = await prisma.breed.create({
      data: {
        name: `TrainingStatusTestBreed_${timestamp}`,
        description: 'Test breed for training status tests',
      },
    });
    testBreedId = testBreed.id;

    // 4 game-years old: eligible (age >= 3).
    const fourYearsAgo = birthDateForAge(4);

    testHorseEligible = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        horseFixture('Eligible Horse', {
          dateOfBirth: fourYearsAgo,
          age: 4,
          speed: 50,
          stamina: 50,
          agility: 50,
        }),
      ),
    });
    await assignTestTrainer(testHorseEligible);

    // Young horse (2 game-years old, under the age:3 training gate): 15 days gives a
    // 1-day buffer so floor() returns 2, staying below 21 days (3 game-years).
    const twoYearsAgo = gameCalendarDate(new Date(), -15);

    testHorseYoung = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        horseFixture('Young Horse', {
          dateOfBirth: twoYearsAgo,
          age: 2,
          sex: 'Mare',
          speed: 40,
          stamina: 40,
          agility: 40,
        }),
      ),
    });
    await assignTestTrainer(testHorseYoung);

    testHorseRecentTraining = await prisma.horse.create({
      data: await testHorseData(
        prisma,
        horseFixture('Recently Trained Horse', {
          dateOfBirth: fourYearsAgo,
          age: 4,
          speed: 60,
          stamina: 60,
          agility: 60,
        }),
      ),
    });
    await assignTestTrainer(testHorseRecentTraining);

    // Recent training log (3 days ago) and the cooldown a real train call claims
    // (Equoria-w0qb7).
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    await prisma.trainingLog.create({
      data: {
        horseId: testHorseRecentTraining.id,
        discipline: 'Racing',
        trainedAt: threeDaysAgo,
      },
    });
    await prisma.horse.update({
      where: { id: testHorseRecentTraining.id },
      data: { trainingCooldown: new Date(threeDaysAgo.getTime() + 7 * 24 * 60 * 60 * 1000) },
    });
  });

  afterAll(() => cleanup.run(), 60000);

  beforeEach(async () => {
    await prisma.trainingLog.deleteMany({ where: { horseId: testHorseEligible.id } });
    await prisma.horse.updateMany({
      where: { id: testHorseEligible.id },
      data: { trainingCooldown: null },
    });
  });

  describe('getTrainingStatus', () => {
    // No mock setup needed - using real test data

    it('should return complete status for eligible horse with no training history', async () => {
      // Use the eligible test horse (4 years old, no training history)
      const result = await getTrainingStatus(testHorseEligible.id, 'Racing');
      // The horse's stored Racing score (an earlier case in this file trains it).
      const { disciplineScores } = await prisma.horse.findUnique({
        where: { id: testHorseEligible.id },
        select: { disciplineScores: true },
      });

      expect(result).toEqual({
        eligible: true,
        reason: null,
        horseAge: 4, // testHorseEligible is 4 years old
        // Equoria-t6rdk: the status carries the horse's score in the discipline
        // (old contract: no score field, so the popup previewed 0 + 5).
        score: disciplineScores?.Racing ?? 0,
        // Equoria-i6lbj: the status carries the gain the next session adds (old
        // contract: no such field, the popup assumed a fixed 5). Owner ruling
        // 2026-12-02 makes an active Eager Learner +6, so the window shows server
        // truth; this horse has no such trait, hence 5.
        expectedDisciplineGain: 5,
        lastTrainingDate: null,
        nextEligibleDate: null,
        cooldown: null,
      });
    });

    it('should return complete status for horse in active cooldown', async () => {
      // Use the horse with recent training (3 days ago, within 7-day cooldown)
      const result = await getTrainingStatus(testHorseRecentTraining.id, 'Dressage');

      expect(result.eligible).toBe(false);
      expect(result.reason).toBe('Training cooldown active for this horse');
      expect(result.horseAge).toBe(4);
      expect(result.lastTrainingDate).toBe(null); // No training in Dressage specifically
      expect(result.cooldown.active).toBe(true);
      expect(result.cooldown.remainingDays).toBeGreaterThan(0);
      expect(result.cooldown.lastTrainingDate).toBeDefined(); // Should have the training date from Racing
    });

    it('should return complete status for horse with expired cooldown', async () => {
      // Create a horse with training 8 days ago (expired cooldown)
      const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);

      const expiredCooldownHorse = await createFreshAdultHorse('Expired Cooldown Horse', 'Stallion');

      await prisma.trainingLog.create({
        data: {
          horseId: expiredCooldownHorse.id,
          discipline: 'Racing',
          trainedAt: eightDaysAgo,
        },
      });

      const result = await getTrainingStatus(expiredCooldownHorse.id, 'Racing');

      expect(result.eligible).toBe(true);
      expect(result.reason).toBe(null);
      expect(result.horseAge).toBe(4);
      expect(result.lastTrainingDate).toBeDefined();
      expect(result.cooldown.active).toBe(false);
      expect(result.cooldown.remainingDays).toBe(0);

      // Cleanup
      await prisma.trainingLog.deleteMany({
        where: { horseId: expiredCooldownHorse.id },
      });
      await prisma.horse.delete({
        where: { id: expiredCooldownHorse.id },
      });
    });

    it('should return status for ineligible horse (under age)', async () => {
      // Use the young test horse (2 years old, fails age requirement)
      const result = await getTrainingStatus(testHorseYoung.id, 'Racing');

      expect(result).toEqual({
        eligible: false,
        reason: 'Horse is under age',
        horseAge: 2,
        score: 0, // Equoria-t6rdk: the horse's score in the discipline
        // Equoria-i6lbj: new contract field, the server's gain (5 without an
        // active Eager Learner); the old contract had no such field.
        expectedDisciplineGain: 5,
        lastTrainingDate: null,
        nextEligibleDate: null,
        cooldown: null,
      });
    });

    // Merged from the former controller business-logic suite (Equoria-k1vly).
    it('should report the last training date for a horse in cooldown in that same discipline', async () => {
      const result = await getTrainingStatus(testHorseRecentTraining.id, 'Racing');

      expect(Object.prototype.toString.call(result.lastTrainingDate)).toBe('[object Date]');
      expect(result).toEqual(
        expect.objectContaining({
          eligible: false,
          reason: expect.any(String),
          horseAge: expect.any(Number),
          cooldown: expect.objectContaining({ active: true, remainingDays: expect.any(Number) }),
        }),
      );
    });

    // Equoria-0oay8. Old contract: a failed horse read was logged and the status
    // still answered with no cooldown, so the window read "Ready" for a horse that
    // might be resting. New contract: the failure surfaces as an error (the route
    // answers 500). A horse id past the integer column's range makes the real
    // database read throw; an unknown discipline keeps canTrain from reading the
    // horse first, so this is the status' own horse read failing.
    it('rejects, rather than answering without the cooldown, when the horse read fails', async () => {
      await expect(getTrainingStatus(99999999999, 'NotARealDiscipline')).rejects.toThrow(
        /Training status check failed/,
      );
    });

    it('should report Horse not found for a horse that does not exist', async () => {
      const result = await getTrainingStatus(999999999, 'Dressage');

      expect(result).toEqual(expect.objectContaining({ eligible: false, reason: 'Horse not found' }));
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
