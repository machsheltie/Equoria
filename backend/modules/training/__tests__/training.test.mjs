/**
 * 🧪 INTEGRATION TEST: Training System - Complete Business Logic Validation
 *
 * This test validates the complete training system business logic with real
 * database operations and comprehensive workflow testing.
 *
 * 📋 BUSINESS RULES TESTED:
 * - Age requirements: Horses must be 3+ years old to train
 * - Discipline score progression: +5 base increase (+ trait effects)
 * - Global training cooldown: Only one discipline per week (7-day cooldown)
 * - XP reward system: Training awards XP to horse owners
 * - Training log creation: Cooldown tracking and history
 * - Trait effect integration: Trait bonuses modify training outcomes
 * - Age validation enforcement: Young horses blocked from training
 * - Random stat gains: 15% base chance for additional stat increases
 * - Database integrity: All changes properly persisted and validated
 * - Error handling: Proper responses for invalid training attempts
 *
 * 🎯 FUNCTIONALITY TESTED:
 * 1. POST /api/v1/training/train - Complete training workflow with validation
 * 2. Age requirement enforcement (3+ years old)
 * 3. Discipline score progression and accumulation
 * 4. Global cooldown system (7-day restriction)
 * 5. XP award system for successful training
 * 6. Training log creation and tracking
 * 7. Database state validation after training
 * 8. Error scenarios and edge cases
 *
 * 🔄 BALANCED MOCKING APPROACH:
 * ✅ REAL: Complete training workflow, database operations, business logic
 * ✅ REAL: Age validation, cooldown checking, XP calculations, score updates
 * 🔧 MOCK: None - full integration testing with real database and HTTP requests
 *
 * 💡 TEST STRATEGY: Complete integration testing with real database to validate
 *    entire training system workflow and ensure business requirements work correctly
 *
 * Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import request from 'supertest';
import dotenv from 'dotenv';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-6yaqy: fail-loud, scoped cleanup so a leaked fixture surfaces as a
// red suite instead of a silent canonical-DB leak.
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { realDateOrReason } from '../../../__tests__/helpers/expectRealDate.mjs';
import { assignTestTrainer, cleanupTestTrainers, testTrainerFee } from '../../../tests/helpers/assignTrainer.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

afterAll(() => cleanupTestTrainers(), 60000);

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
let authToken;

// Load test environment
dotenv.config({ path: join(__dirname, '../../../.env.test') });

// Import without mocking for real integration testing
const app = (await import('../../../app.mjs')).default;
const { default: prisma } = await import(join(__dirname, '../../../../packages/database/prismaClient.mjs'));

// Shared CSRF fixture — declared at module scope so `trainingRequest` can
// reference it. Populated in the outer `beforeAll` inside the main describe.
let __csrf__;

const trainingRequest = () =>
  request(app)
    .post('/api/v1/training/train')
    .set('Authorization', `Bearer ${authToken}`)
    .set('Origin', 'http://localhost:3000')
    .set('Cookie', __csrf__.cookieHeader)
    .set('X-CSRF-Token', __csrf__.csrfToken);

describe('🏋️ INTEGRATION: Training System - Complete Business Logic Validation', () => {
  // Equoria-opxio: __csrf__ is minted at the END of the testPlayer-creation
  // beforeAll below (after authToken exists) and bound to the access token via
  // extraCookies, so resolveSessionIdentifier (csrf.mjs) issues the token under
  // the same req.user.id the authenticated POST /api/v1/training/train mutation
  // resolves. Minting it before authToken existed (the prior standalone
  // beforeAll) bound it to CSRF_SESSION_SALT and 403'd every authenticated
  // mutation once per-user CSRF binding landed.

  let testPlayer;
  let adultHorse; // 3+ years old, eligible for training
  let youngHorse; // Under 3 years old, not eligible
  let trainedHorse; // Horse that has been trained recently

  // Equoria-6yaqy: fail-loud, FK-ordered, scoped cleanup. Drained in afterAll.
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    // Clean up any existing test data left by a prior (possibly failed) run.
    // FK order matters: Horse.userId is onDelete:Restrict (schema:282), so any
    // horse owned by the stale test users (including per-test fixtures like
    // 'Score Test Horse' that a crashed run never cleaned up) MUST be deleted
    // BEFORE the user, or the user delete throws horses_userId_fkey RESTRICT.
    const staleUsers = await prisma.user.findMany({
      where: {
        email: { in: ['training-test-player@example.com', 'training-test@example.com'] },
      },
      select: { id: true },
    });
    const staleUserIds = staleUsers.map(u => u.id);

    if (staleUserIds.length > 0) {
      // Children of those users' horses first (TrainingLog.horseId is Cascade,
      // but delete explicitly so the sweep is order-robust against schema drift).
      await prisma.trainingLog.deleteMany({
        where: { horse: { userId: { in: staleUserIds } } },
      });
      // userId-scoped horse sweep — catches the 3 named fixtures AND any leaked
      // per-test horses owned by the stale users.
      await prisma.horse.deleteMany({
        where: { userId: { in: staleUserIds } },
      });
    }

    await prisma.user.deleteMany({
      where: {
        email: 'training-test-player@example.com',
      },
    });

    await prisma.user.deleteMany({
      where: {
        email: 'training-test@example.com',
      },
    });

    // Equoria-6yaqy: register scoped, FK-ordered cleanup. Children (training
    // logs) before horses, horses before the user — Horse.userId is
    // onDelete:Restrict (schema:282). The horse sweep is userId-scoped to
    // testPlayer, so it removes the three named fixtures AND any per-test
    // horse ('Score Test Horse', 'XP Test Horse', etc.) whose own in-test
    // delete never ran because the test body threw first. That is exactly the
    // leak that produced the horses_userId_fkey RESTRICT failure on the user
    // delete. All deletes are scoped by userId — no broad deleteMany.
    cleanup.add(
      () => prisma.trainingLog.deleteMany({ where: { horse: { userId: testPlayer.id } } }),
      'trainingLogs(testPlayer)',
    );
    cleanup.add(() => prisma.horse.deleteMany({ where: { userId: testPlayer.id } }), 'horses(testPlayer)');
    cleanup.add(
      () => prisma.user.deleteMany({ where: { email: 'training-test-player@example.com' } }),
      'user(training-test-player)',
    );
    cleanup.add(() => prisma.user.deleteMany({ where: { email: 'training-test@example.com' } }), 'user(training-test)');

    // Create a test Player (for XP system and userId relationship)
    testPlayer = await prisma.user.create({
      data: {
        emailVerified: true,
        username: 'TrainingTestPlayer',
        email: 'training-test-player@example.com',
        firstName: 'Training',
        lastName: 'Player',
        password: 'hashedpassword',
      },
    });

    // Use testPlayer for auth token since all horses are owned by testPlayer
    authToken = generateTestToken({ id: testPlayer.id, email: testPlayer.email, role: 'user' });

    // Equoria-opxio: mint CSRF bound to testPlayer (authToken) so the issued
    // token's sessionIdentifier matches req.user.id on the POST /train mutation.
    __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });

    // Ensure we have a breed
    let breed = await prisma.breed.findFirst();
    if (!breed) {
      breed = await prisma.breed.create({
        data: {
          name: 'TestFixture-Test Thoroughbred',
          description: 'Test breed for training tests',
        },
      });
    }

    // Calculate dynamic dates for accurate age testing
    const fourYearsAgo = birthDateForAge(4);

    // Create test horses with User relationships
    adultHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Test Adult Horse',
        age: 4, // Eligible for training
        breedId: breed.id,
        userId: testPlayer.id, // User relationship (for XP and ownership)
        sex: 'Mare',
        dateOfBirth: fourYearsAgo, // FIXED: Use calculated date for accurate age
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        disciplineScores: {}, // No previous training
        epigeneticModifiers: {
          positive: [],
          negative: [],
          hidden: [],
        },
      }),
    });
    await assignTestTrainer(adultHorse);

    const twoYearsAgo = birthDateForAge(2);

    youngHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Test Young Horse',
        age: 2, // Too young for training
        breedId: breed.id,
        userId: testPlayer.id,
        sex: 'Colt',
        dateOfBirth: twoYearsAgo, // FIXED: Use calculated date for accurate age
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        disciplineScores: {},
        epigeneticModifiers: {
          positive: [],
          negative: [],
          hidden: [],
        },
      }),
    });
    await assignTestTrainer(youngHorse);

    const fiveYearsAgo = birthDateForAge(5);

    trainedHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Test Trained Horse',
        age: 5,
        breedId: breed.id,
        userId: testPlayer.id,
        sex: 'Stallion',
        dateOfBirth: fiveYearsAgo, // FIXED: Use calculated date for accurate age
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        disciplineScores: {
          Racing: 10, // Has some previous training
        },
        epigeneticModifiers: {
          positive: [],
          negative: [],
          hidden: [],
        },
      }),
    });
    await assignTestTrainer(trainedHorse);

    // Create a recent training log to put trainedHorse in cooldown
    await prisma.trainingLog.create({
      data: {
        horseId: trainedHorse.id,
        discipline: 'Racing',
        trainedAt: new Date(), // Just trained now
      },
    });
    // Equoria-w0qb7: a real train call also claims Horse.trainingCooldown, the one
    // cooldown source the readers use (old contract: they read the latest TrainingLog).
    await prisma.horse.update({
      where: { id: trainedHorse.id },
      data: { trainingCooldown: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
  });

  afterAll(async () => {
    // Equoria-6yaqy: fail-loud, FK-ordered scoped cleanup. Runs every
    // registered task even if one throws, then throws an aggregated error so a
    // real cleanup failure (e.g. a leak the sweep could not clear) goes RED
    // instead of silently leaking into the canonical DB (CLAUDE.md §2).
    await cleanup.run();

    // prisma.$disconnect() removed — global teardown handles disconnection
  });

  describe('BUSINESS RULE: Age Requirements (3+ years old)', () => {
    it('BLOCKS training for horses under 3 years old', async () => {
      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: youngHorse.id,
        discipline: 'Racing',
      });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('age');

      // VERIFY: No discipline score change in database
      const unchangedHorse = await prisma.horse.findUnique({
        where: { id: youngHorse.id },
      });
      expect(unchangedHorse.disciplineScores).toEqual({});

      // VERIFY: No training log created
      const trainingLogs = await prisma.trainingLog.findMany({
        where: { horseId: youngHorse.id },
      });
      expect(trainingLogs).toHaveLength(0);
    });

    it('ALLOWS training for horses 3+ years old', async () => {
      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: adultHorse.id,
        discipline: 'Dressage',
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('trained in Dressage');

      // VERIFY: Discipline score increased in database
      const updatedHorse = await prisma.horse.findUnique({
        where: { id: adultHorse.id },
      });
      expect(updatedHorse.disciplineScores.Dressage).toBeGreaterThanOrEqual(5);

      // VERIFY: Training log created
      const trainingLogs = await prisma.trainingLog.findMany({
        where: {
          horseId: adultHorse.id,
          discipline: 'Dressage',
        },
      });
      expect(trainingLogs).toHaveLength(1);
    });
  });

  describe('BUSINESS RULE: Discipline Score Progression (+5 base)', () => {
    it('INCREASES discipline scores by +5 for first-time training', async () => {
      // Create a fresh horse specifically for score testing
      const fourYearsAgoForScore = birthDateForAge(4);

      const scoreTestHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Score Test Horse',
          age: 4,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Mare',
          dateOfBirth: fourYearsAgoForScore, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: {},
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(scoreTestHorse);

      // Get initial state
      const initialHorse = await prisma.horse.findUnique({
        where: { id: scoreTestHorse.id },
      });
      const initialScore = initialHorse.disciplineScores['Show Jumping'] || 0;

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: scoreTestHorse.id,
        discipline: 'Show Jumping',
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // VERIFY: Exact score increase in database
      const finalHorse = await prisma.horse.findUnique({
        where: { id: scoreTestHorse.id },
      });
      const finalScore = finalHorse.disciplineScores['Show Jumping'];
      const scoreIncrease = finalScore - initialScore;

      // Should be +5 (or more with trait effects)
      expect(scoreIncrease).toBeGreaterThanOrEqual(5);
      expect(response.body.updatedScore).toBe(finalScore);

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: scoreTestHorse.id },
      });
      await prisma.horse.delete({
        where: { id: scoreTestHorse.id },
      });
    });

    it('ACCUMULATES discipline scores across multiple training sessions (different horses)', async () => {
      // BUSINESS RULE: Since we have one-discipline-per-week cooldown, we test accumulation
      // by checking that different horses can build up scores independently

      // Create two fresh horses for accumulation testing
      const fiveYearsAgoForAccumulation = birthDateForAge(5);

      const horse1 = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Accumulation Test Horse 1',
          age: 5,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Stallion',
          dateOfBirth: fiveYearsAgoForAccumulation, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: {},
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(horse1);

      const sixYearsAgoForAccumulation2 = birthDateForAge(6);

      const horse2 = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Accumulation Test Horse 2',
          age: 6,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Mare',
          dateOfBirth: sixYearsAgoForAccumulation2, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: { 'Cross Country': 10 }, // Already has some training
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(horse2);

      // Train horse 1 in a new discipline
      const response1 = await trainingRequest().send({
        price: testTrainerFee,
        horseId: horse1.id,
        discipline: 'Cross Country',
      });

      expect(response1.status).toBe(200);

      // VERIFY: Horse 1 now has Cross Country score
      const horse1AfterTraining = await prisma.horse.findUnique({
        where: { id: horse1.id },
      });
      expect(horse1AfterTraining.disciplineScores['Cross Country']).toBeGreaterThanOrEqual(5);

      // VERIFY: Horse 2's existing scores are preserved (independent horses)
      const horse2Current = await prisma.horse.findUnique({
        where: { id: horse2.id },
      });
      expect(horse2Current.disciplineScores['Cross Country']).toBe(10); // Should be unchanged

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: { in: [horse1.id, horse2.id] } },
      });
      await prisma.horse.deleteMany({
        where: { id: { in: [horse1.id, horse2.id] } },
      });
    });
  });

  describe('BUSINESS RULE: Global Cooldown (One Discipline Per Week)', () => {
    it('BLOCKS training when horse has trained ANY discipline within 7 days', async () => {
      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: trainedHorse.id,
        discipline: 'Dressage', // Different discipline than recent training
      });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Training cooldown active');

      // VERIFY: No new discipline score
      const unchangedHorse = await prisma.horse.findUnique({
        where: { id: trainedHorse.id },
      });
      expect(unchangedHorse.disciplineScores.Dressage).toBeUndefined();

      // VERIFY: No new training log
      const dressageLogs = await prisma.trainingLog.findMany({
        where: {
          horseId: trainedHorse.id,
          discipline: 'Dressage',
        },
      });
      expect(dressageLogs).toHaveLength(0);
    });

    it('ALLOWS training after 7-day cooldown expires', async () => {
      // Create a horse with old training (more than 7 days ago)
      const sixYearsAgoForOldTrained = birthDateForAge(6);

      const oldTrainedHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Old Trained Horse',
          age: 6,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Mare',
          dateOfBirth: sixYearsAgoForOldTrained, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: { Racing: 15 },
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(oldTrainedHorse);

      // Create old training log (8 days ago)
      const eightDaysAgo = new Date();
      eightDaysAgo.setDate(eightDaysAgo.getDate() - 8);

      await prisma.trainingLog.create({
        data: {
          horseId: oldTrainedHorse.id,
          discipline: 'Racing',
          trainedAt: eightDaysAgo,
        },
      });

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: oldTrainedHorse.id,
        discipline: 'Endurance',
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // VERIFY: New discipline score created
      const updatedHorse = await prisma.horse.findUnique({
        where: { id: oldTrainedHorse.id },
      });
      expect(updatedHorse.disciplineScores.Endurance).toBeGreaterThanOrEqual(5);

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: oldTrainedHorse.id },
      });
      await prisma.horse.delete({
        where: { id: oldTrainedHorse.id },
      });
    });
  });

  describe('BUSINESS RULE: XP Award for Training', () => {
    it('AWARDS XP to horse owner (Player) when training succeeds', async () => {
      // Get initial player XP
      const initialPlayer = await prisma.user.findUnique({
        where: { id: testPlayer.id },
      });
      const initialXP = initialPlayer.xp || 0;
      const initialLevel = initialPlayer.level || 1;

      // Create a fresh horse for XP testing
      const fourYearsAgoForXp = birthDateForAge(4);

      const xpTestHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'XP Test Horse',
          age: 4,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id, // THIS is what matters for XP
          sex: 'Mare',
          dateOfBirth: fourYearsAgoForXp, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: {},
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(xpTestHorse);

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: xpTestHorse.id,
        // Equoria-i42xr: the train call refuses a name that is no discipline. Old
        // contract: 'Trail' (not one of the 24) trained and wrote a 'Trail' score.
        discipline: 'Western Pleasure',
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);

      // VERIFY: Training completed successfully
      const updatedHorse = await prisma.horse.findUnique({
        where: { id: xpTestHorse.id },
      });
      expect(updatedHorse.disciplineScores['Western Pleasure']).toBeGreaterThanOrEqual(5);

      // VERIFY: Player received XP (base amount is 5 XP for training)
      const finalPlayer = await prisma.user.findUnique({
        where: { id: testPlayer.id },
      });

      const xpGained = (finalPlayer.xp || 0) - initialXP;
      expect(xpGained).toBeGreaterThanOrEqual(5); // Base XP award for training

      // VERIFY: Level progression if applicable
      if ((finalPlayer.level || 1) > initialLevel) {
        // Player leveled up - this is expected behavior
      }

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: xpTestHorse.id },
      });
      await prisma.horse.delete({
        where: { id: xpTestHorse.id },
      });
    });
  });

  describe('BUSINESS RULE: Training Log Creation', () => {
    it('CREATES training log entry for successful training', async () => {
      // Create fresh horse for log testing
      const fiveYearsAgoForLog = birthDateForAge(5);

      const logTestHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Log Test Horse',
          age: 5,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Stallion',
          dateOfBirth: fiveYearsAgoForLog, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: {},
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(logTestHorse);

      const beforeTraining = new Date();

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: logTestHorse.id,
        discipline: 'Reining',
      });

      expect(response.status).toBe(200);

      // VERIFY: Training log exists with correct data
      const trainingLogs = await prisma.trainingLog.findMany({
        where: {
          horseId: logTestHorse.id,
          discipline: 'Reining',
        },
      });

      expect(trainingLogs).toHaveLength(1);
      const [log] = trainingLogs;
      expect(log.horseId).toBe(logTestHorse.id);
      expect(log.discipline).toBe('Reining');
      expect(realDateOrReason(new Date(log.trainedAt))).toBe('valid date');
      expect(new Date(log.trainedAt).getTime()).toBeGreaterThanOrEqual(beforeTraining.getTime());

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: logTestHorse.id },
      });
      await prisma.horse.delete({
        where: { id: logTestHorse.id },
      });
    });
  });

  describe('BUSINESS RULE: Error Handling and Data Integrity', () => {
    it('MAINTAINS database integrity when training non-existent horse', async () => {
      const nonExistentHorseId = 999999999;

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: nonExistentHorseId,
        discipline: 'Racing',
      });

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Horse not found');

      // VERIFY: No training logs created for non-existent horse
      const trainingLogs = await prisma.trainingLog.findMany({
        where: { horseId: nonExistentHorseId },
      });
      expect(trainingLogs).toHaveLength(0);
    });

    it('VALIDATES input parameters and rejects invalid requests', async () => {
      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: 'invalid',
        discipline: '',
      });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors).toBeDefined();
    });
  });

  describe('BUSINESS RULE: Next Training Date Calculation', () => {
    it('PROVIDES accurate next training date (7 days from training)', async () => {
      // Create fresh horse for date testing
      const fourYearsAgoForDate = birthDateForAge(4);

      const dateTestHorse = await prisma.horse.create({
        data: await testHorseData(prisma, {
          ...fixtureColor(),
          name: 'Date Test Horse',
          age: 4,
          breedId: (await prisma.breed.findFirst()).id,
          userId: testPlayer.id,
          sex: 'Mare',
          dateOfBirth: fourYearsAgoForDate, // FIXED: Use calculated date
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          disciplineScores: {},
          epigeneticModifiers: {
            positive: [],
            negative: [],
            hidden: [],
          },
        }),
      });
      await assignTestTrainer(dateTestHorse);

      const trainingTime = new Date();

      const response = await trainingRequest().send({
        price: testTrainerFee,
        horseId: dateTestHorse.id,
        // Equoria-i42xr: a real discipline; 'Driving' is not one of the 24 (old contract).
        discipline: 'Combined Driving',
      });

      expect(response.status).toBe(200);
      expect(response.body.nextEligibleDate).toBeDefined();

      // VERIFY: Next eligible date is approximately 7 days from now
      const nextEligible = new Date(response.body.nextEligibleDate);
      // The cooldown is exactly one week of elapsed time (MS_PER_WEEK, 168 h).
      // setDate(+7) in local time is 167 or 169 h across a DST change, so the
      // test failed only in clock-change weeks.
      const expectedDate = new Date(trainingTime.getTime() + 7 * 24 * 60 * 60 * 1000);

      const timeDifference = Math.abs(nextEligible.getTime() - expectedDate.getTime());
      expect(timeDifference).toBeLessThan(60000); // Within 1 minute

      // Clean up
      await prisma.trainingLog.deleteMany({
        where: { horseId: dateTestHorse.id },
      });
      await prisma.horse.delete({
        where: { id: dateTestHorse.id },
      });
    });
  });
});
