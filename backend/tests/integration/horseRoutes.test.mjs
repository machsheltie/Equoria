/**
 * Horse Routes Integration Tests
 *
 * Tests for horse API endpoints — real database, no mocks.
 * Covers beta-critical flows used by the stable page and training system.
 *
 * Testing Approach: NO MOCKING — Real database operations
 * This validates actual API behavior and database constraints.
 */

import request from 'supertest';
import { randomBytes } from 'node:crypto';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../helpers/authHelper.mjs';
import { fixtureColor } from '../helpers/fixtureColor.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../helpers/assignTrainer.mjs';

import { fetchCsrf } from '../helpers/csrfHelper.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { testHorseData } from '../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.age on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

describe('Horse Routes Integration Tests', () => {
  let __csrf__;
  beforeAll(async () => {
    __csrf__ = await fetchCsrf(app);
  });

  let testUser;
  let testToken;
  let trainableHorse;
  let foalHorse;

  beforeEach(async () => {
    const ts = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}`;
    // Wrap user+horse creates in $transaction so all 3 operations run on
    // the same connection. The previous sequential calls hit
    // `horses_userId_fkey` violations under the pool=20 default: user.
    // create commits on conn A, the pool returns conn B for horse.create,
    // and B doesn't yet see the user → FK fail. Transaction-scoping
    // forces same-connection read-after-write consistency.
    const txResult = await prisma.$transaction(async tx => {
      const u = await tx.user.create({
        data: {
          emailVerified: true,
          username: `testuser_hr_${ts}`,
          email: `testuser_hr_${ts}@example.com`,
          password: 'hashedpassword123',
          firstName: 'Test',
          lastName: 'User',
        },
      });
      const h1 = await tx.horse.create({
        data: await testHorseData(tx, {
          ...fixtureColor(),
          name: `TrainableHorse_${ts}`,
          sex: 'Mare',
          dateOfBirth: birthDateForAge(4),
          age: 4,
          // Owner ruling 2026-10-22/23: a horse in Bad health cannot train, and a
          // never-fed, never-vetted horse is Bad. The trainable fixture is cared for.
          lastFedDate: new Date(),
          lastVettedDate: new Date(),
          userId: u.id,
        }),
      });
      const h2 = await tx.horse.create({
        data: await testHorseData(tx, {
          ...fixtureColor(),
          name: `FoalHorse_${ts}`,
          sex: 'Stallion',
          dateOfBirth: birthDateForAge(1),
          age: 1,
          userId: u.id,
        }),
      });
      return { user: u, trainable: h1, foal: h2 };
    });
    testUser = txResult.user;
    trainableHorse = txResult.trainable;
    foalHorse = txResult.foal;
    // Owner ruling 2026-10-26 (q81, Equoria-r8a6h): a trainer is required to
    // train, so the trainable fixture has one.
    await assignTestTrainer(trainableHorse);
    testToken = generateTestToken(testUser);
  });

  afterEach(async () => {
    if (trainableHorse) {
      await prisma.horse.deleteMany({ where: { id: trainableHorse.id } });
    }
    if (foalHorse) {
      await prisma.horse.deleteMany({ where: { id: foalHorse.id } });
    }
    await cleanupTestTrainers();
    if (testUser) {
      await prisma.user.deleteMany({ where: { id: testUser.id } });
      testUser = null;
    }
  });

  describe('GET /api/v1/horses', () => {
    test('should return horses for the authenticated user', async () => {
      const response = await request(app)
        .get('/api/v1/horses')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('success', true);
      const horseIds = response.body.data.map(h => h.id);
      expect(horseIds).toContain(trainableHorse.id);
      expect(horseIds).toContain(foalHorse.id);
    });

    test('should require authentication', async () => {
      await request(app).get('/api/v1/horses').set('Origin', 'http://localhost:3000').expect(401);
    });
  });

  // Owner ruling 2026-10-28 (q151, Equoria-a7f1p): the duplicate GET
  // /horses/trainable/:userId is retired. Old contract: these cases drove it.
  // New ruling: the Training Grounds read GET /training/trainable/:userId (the
  // same getTrainableHorses query), so the same guarantees are proven there.
  describe('GET /api/v1/training/trainable/:userId', () => {
    test('should return all horses with trainableDisciplines based on age', async () => {
      const response = await request(app)
        .get(`/api/v1/training/trainable/${testUser.id}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toBeInstanceOf(Array);

      const returned = response.body.data;
      const trainable = returned.find(h => h.horseId === trainableHorse.id);
      const foal = returned.find(h => h.horseId === foalHorse.id);

      // 4-year-old horse should have trainable disciplines
      expect(trainable).toBeDefined();
      expect(trainable.age).toBe(4);
      expect(trainable.trainableDisciplines.length).toBeGreaterThan(0);

      // 1-year-old foal is too young — controller returns it with empty disciplines
      expect(foal).toBeDefined();
      expect(foal.age).toBe(1);
      expect(foal.trainableDisciplines).toHaveLength(0);
    });

    test('should return 403 when accessing another users trainable horses', async () => {
      const otherTs = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}_other`;
      const otherUser = await prisma.user.create({
        data: {
          emailVerified: true,
          username: `other_hr_${otherTs}`,
          email: `other_hr_${otherTs}@example.com`,
          password: 'hashedpassword123',
          firstName: 'Other',
          lastName: 'User',
        },
      });

      try {
        const response = await request(app)
          .get(`/api/v1/training/trainable/${otherUser.id}`)
          .set('Origin', 'http://localhost:3000')
          .set('Authorization', `Bearer ${testToken}`)
          .expect(403);

        expect(response.body.success).toBe(false);
        expect(response.body.message).toMatch(/Forbidden/i);
      } finally {
        await prisma.user.deleteMany({ where: { id: otherUser.id } });
      }
    });

    test('should return 400 for user ID that is too long', async () => {
      const longUserId = 'a'.repeat(51);
      const response = await request(app)
        .get(`/api/v1/training/trainable/${longUserId}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${testToken}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    test('should require authentication', async () => {
      await request(app)
        .get(`/api/v1/training/trainable/${testUser.id}`)
        .set('Origin', 'http://localhost:3000')
        .expect(401);
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
