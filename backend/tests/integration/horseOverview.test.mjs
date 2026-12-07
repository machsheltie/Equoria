/**
 * 🧪 INTEGRATION TEST: Horse Overview API - Real Database Integration
 *
 * This test validates the horse overview endpoint with real database operations
 * and minimal strategic mocking following the proven balanced mocking approach.
 *
 * 📋 BUSINESS RULES TESTED:
 * - Horse overview data retrieval: Complete horse information with related data
 * - Training status calculation: Next training date based on 7-day cooldown
 * - Competition history: Most recent competition result display
 * - Data transformation: Proper API response formatting and field mapping
 * - Error handling: 404 for missing horses, validation for invalid IDs
 * - Optional field handling: Graceful handling of null/missing data
 *
 * 🎯 FUNCTIONALITY TESTED:
 * 1. GET /api/horses/:id/overview - Complete horse overview endpoint
 * 2. Real database queries - Horse, competition, and training data retrieval
 * 3. Business logic validation - Training cooldown calculations
 * 4. Data transformation - API response formatting
 * 5. Error scenarios - Missing horses, invalid IDs
 * 6. Edge cases - Minimal data, null fields
 *
 * 🔄 BALANCED MOCKING APPROACH:
 * ✅ REAL: Database operations, business logic, API responses, data transformation
 * ✅ REAL: Training calculations, competition queries, error handling
 * 🔧 MOCK: Logger only (external dependency)
 *
 * 💡 TEST STRATEGY: Integration testing with real database to validate
 *    complete workflow and actual business logic implementation
 */

import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../helpers/authHelper.mjs';

import { fetchCsrf } from '../helpers/csrfHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../helpers/fixtureColor.mjs';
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

// Logger mock removed (Equoria-z2dji, USER DECISION Option A): logger is a
// non-behavior-shaping output side-channel; CLAUDE.md §3 is zero-exception
// on mocks. The real logger.mjs now runs against the real DB integration path.

describe('🏇 INTEGRATION: Horse Overview API - Real Database Integration', () => {
  let __csrf__;
  beforeAll(async () => {
    __csrf__ = await fetchCsrf(app);
  });

  let testHorse;
  let testUser;
  let authToken;
  // Equoria-cs6wf: randomize fixture identifiers so a crashed prior run's
  // partial cleanup cannot collide with the next run's beforeEach on the
  // User.username / User.email unique constraints. Cleanup scopes by
  // `startsWith: 'TestFixture-cs6wf-'` to catch any stale rows regardless
  // of suffix.
  const suffix = randomBytes(6).toString('hex');
  const username = `TestFixture-cs6wf-horseoverview-${suffix}`;
  const email = `testfixture-cs6wf-horseoverview-${suffix}@example.com`;

  // Equoria-zt4un: every sweep below is scoped to horses OWNED by this suite's
  // fixture users. It used to match `name: startsWith 'TestHorse'`, which is also
  // the name prefix createTestHorse() gives every other suite's horse
  // (`TestHorse_<uid>`), so under parallel workers this suite deleted horses out
  // from under suites that were mid-test (inventoryEquip got 404/409 on its own
  // horse). The horses this suite creates all belong to its fixture user, so the
  // owner is the identity to sweep by.
  const fixtureOwner = {
    OR: [
      { username: { startsWith: 'TestFixture-cs6wf-horseoverview-' } },
      { email: { startsWith: 'testfixture-cs6wf-horseoverview-' } },
      // Legacy static-name sweep — covers stale rows from pre-cs6wf runs.
      { email: { startsWith: 'test-horse-overview' } },
    ],
  };
  const sweepFixtureRows = async () => {
    await prisma.competitionResult.deleteMany({ where: { horse: { user: fixtureOwner } } });
    await prisma.trainingLog.deleteMany({ where: { horse: { user: fixtureOwner } } });
    await prisma.riderAssignment.deleteMany({ where: { horse: { user: fixtureOwner } } });
    await prisma.rider.deleteMany({ where: { lastName: { startsWith: 'TestFixture-97se-' } } });
    await prisma.horse.deleteMany({ where: { user: fixtureOwner } });
    await prisma.user.deleteMany({ where: fixtureOwner });
  };

  beforeEach(async () => {
    // Clean up any existing test data (scoped by fixture owner so stale rows
    // from any prior crashed run are caught regardless of the random suffix
    // used at the time).
    await sweepFixtureRows();

    // Create test user
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username,
        firstName: 'Test',
        lastName: 'User',
        email,
        password: 'hashedpassword',
        level: 5,
        xp: 150,
        money: 5000,
      },
    });

    // Generate JWT token for authentication
    authToken = generateTestToken({ id: testUser.id, email: testUser.email });

    // Create or find test breed
    const testBreed =
      (await prisma.breed.findFirst()) ||
      (await prisma.breed.create({
        data: {
          name: 'Thoroughbred',
          description: 'Test breed for horse overview integration',
        },
      }));

    // Create test horse with real data
    testHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'TestHorse Nova',
        age: 5,
        sex: 'Mare',
        breed: { connect: { id: testBreed.id } },
        user: { connect: { id: testUser.id } },
        dateOfBirth: new Date('2020-01-01'),
        healthStatus: 'Excellent',
        disciplineScores: {
          Dressage: 25,
          'Show Jumping': 10,
        },
        totalEarnings: 2200,
        tack: {
          saddleBonus: 5,
          bridleBonus: 3,
        },
      }),
    });
  }, 120000); // 120s — cleanup + user/horse create can be slow under full-suite load

  afterEach(async () => {
    // Clean up test data (scoped by every fixture identity prefix this
    // suite has ever used, so a partial crash mid-cleanup is recoverable).
    await sweepFixtureRows();
  }, 120000); // 120s — cascade deletes can be slow under full-suite load

  describe('GET /api/horses/:id/overview', () => {
    it('should return complete horse overview data successfully', async () => {
      // Create training history (7 days ago, so next training is available now)
      const lastTrainingDate = new Date();
      lastTrainingDate.setDate(lastTrainingDate.getDate() - 7);

      await prisma.trainingLog.create({
        data: {
          horseId: testHorse.id,
          discipline: 'Dressage',
          trainedAt: lastTrainingDate,
        },
      });

      // The horse's rider is its active RiderAssignment.
      const overviewRider = await prisma.rider.create({
        data: {
          firstName: 'Jenna',
          lastName: `TestFixture-97se-${randomBytes(4).toString('hex')}`,
          personality: 'daring',
          starLevel: 'advanced',
          weeklyRate: 400,
          userId: testUser.id,
        },
      });
      await prisma.riderAssignment.create({
        data: { riderId: overviewRider.id, horseId: testHorse.id, userId: testUser.id, isActive: true },
      });

      // Create test show for competition result
      const testShow = await prisma.show.create({
        data: {
          name: `Summer Invitational ${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}`,
          discipline: 'Dressage',
          levelMin: 1,
          levelMax: 10,
          entryFee: 100,
          prize: 1000,
          runDate: new Date('2025-06-01'),
          hostUserId: testUser.id,
        },
      });

      // Create competition result
      await prisma.competitionResult.create({
        data: {
          horseId: testHorse.id,
          showId: testShow.id,
          showName: 'Summer Invitational',
          discipline: 'Dressage',
          placement: 1,
          score: 95.5,
          prizeWon: 1000,
          runDate: new Date('2025-06-01'),
        },
      });

      const response = await request(app)
        .get(`/api/v1/horses/${testHorse.id}/overview`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Horse overview retrieved successfully');

      const { data } = response.body;

      // Verify horse basic info
      expect(data.id).toBe(testHorse.id);
      expect(data.name).toBe('TestHorse Nova');
      expect(data.age).toBe(5);

      // Verify discipline scores
      expect(data.disciplineScores).toEqual({
        Dressage: 25,
        'Show Jumping': 10,
      });

      // Verify next training date (should be "never" since 7 days have passed)
      expect(data.nextTrainingDate).toBe('never');

      // Verify earnings
      expect(data.earnings).toBe(2200);

      // Verify last show result exists
      expect(data.lastShowResult).toBeDefined();
      expect(data.lastShowResult.showName).toBe('Summer Invitational');
      expect(data.lastShowResult.placement).toBe(1);

      // Verify rider info: the horse's active RiderAssignment (Equoria-97se).
      expect(data.rider).toEqual({
        id: overviewRider.id,
        name: `${overviewRider.firstName} ${overviewRider.lastName}`,
        // Owner ruling 2026-10-28 (q229) changed this contract: the rider's old 1-10
        // level gave way to the star level.
        starLevel: 'advanced',
      });
      // Owner ruling 2026-10-29 (q283): no visible rider speciality (old contract:
      // speciality: 'Dressage').

      // Verify tack info
      expect(data.tack).toEqual({
        saddleBonus: 5,
        bridleBonus: 3,
      });
    }, 120000); // 120s — multiple DB creates can be slow under full-suite load

    it('should return 404 for non-existent horse', async () => {
      const response = await request(app)
        .get('/api/v1/horses/99999/overview')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Horse not found');
    });

    it('should return validation error for invalid horse ID', async () => {
      const response = await request(app)
        .get('/api/v1/horses/invalid/overview')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should handle horse with no training history gracefully', async () => {
      const response = await request(app)
        .get(`/api/v1/horses/${testHorse.id}/overview`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const { data } = response.body;
      expect(data.nextTrainingDate).toBe('never');
      expect(data.lastShowResult).toBe('never');
    });

    it('should calculate next training date correctly when horse has recent training', async () => {
      // Create recent training (3 days ago, so next training in 4 days)
      const lastTrainingDate = new Date();
      lastTrainingDate.setDate(lastTrainingDate.getDate() - 3);

      await prisma.trainingLog.create({
        data: {
          horseId: testHorse.id,
          discipline: 'Dressage',
          trainedAt: lastTrainingDate,
        },
      });

      const expectedNextTraining = new Date(lastTrainingDate);
      expectedNextTraining.setDate(expectedNextTraining.getDate() + 7);

      // Equoria-w0qb7: the overview reads Horse.trainingCooldown, the column a
      // real train call sets (old contract: it read the latest TrainingLog).
      await prisma.horse.update({
        where: { id: testHorse.id },
        data: { trainingCooldown: expectedNextTraining },
      });

      const response = await request(app)
        .get(`/api/v1/horses/${testHorse.id}/overview`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const { data } = response.body;
      expect(new Date(data.nextTrainingDate)).toEqual(expectedNextTraining);
    });

    it('should handle missing optional fields gracefully', async () => {
      // Create or find test breed for minimal horse
      const minimalBreed =
        (await prisma.breed.findFirst()) ||
        (await prisma.breed.create({
          data: {
            name: 'Quarter Horse',
            description: 'Test breed for minimal horse',
          },
        }));

      // Create minimal horse with real data
      const minimalHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'TestHorse Minimal',
          age: 3,
          sex: 'Stallion',
          breed: { connect: { id: minimalBreed.id } },
          user: { connect: { id: testUser.id } },
          dateOfBirth: new Date('2022-01-01'),
          healthStatus: 'Good',
          disciplineScores: {},
          totalEarnings: 0,
          tack: {},
        }),
      });

      const response = await request(app)
        .get(`/api/v1/horses/${minimalHorse.id}/overview`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      const { data } = response.body;
      expect(data.name).toBe('TestHorse Minimal');
      expect(data.disciplineScores).toEqual({});
      expect(data.earnings).toBe(0);
      expect(data.tack).toEqual({});
      expect(data.rider).toBe('none');
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
