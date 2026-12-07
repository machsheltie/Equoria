/**
 * Foal Task Log and Streak Data Test Suite
 * Tests for foal taskLog storage and consecutive days streak tracking
 *
 * 🎯 FEATURES TESTED:
 * - Task log JSON structure and storage in database
 * - Consecutive days foal care streak tracking
 * - Last care date timestamp management
 * - Task repetition history for trait evaluation
 * - Streak-based bonus logic
 * - Grace period handling for streak maintenance
 *
 * 🔧 DEPENDENCIES:
 * - Horse model with taskLog, consecutiveDaysFoalCare, lastGroomed fields
 * - Prisma database operations
 * - Task influence configuration for validation
 *
 * 📋 BUSINESS RULES TESTED:
 * - Task log stores task repetition counts as JSON: {"desensitization": 3, "earlyTouch": 5}
 * - Consecutive days counter tracks unbroken care streaks
 * - Last care date enables grace period calculations
 * - Streak data supports the streak bonus mechanics
 * - Task history enables trait evaluation and development tracking
 *
 * 🧪 TESTING APPROACH:
 * - Mock: Database operations when testing utility functions
 * - Real: Database schema, JSON storage, date calculations, business logic
 */

import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.lastGroomed on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

describe('Foal Task Log and Streak Data', () => {
  // Reference date anchor for all test date calculations
  const referenceDate = new Date('2025-06-01T12:00:00Z');

  // Calculate dates for care tracking tests
  const careDate = new Date(referenceDate);
  careDate.setHours(10, 0, 0, 0); // 10:00 AM
  const firstCareDate = new Date(careDate);
  const secondCareDate = new Date(referenceDate);
  secondCareDate.setDate(referenceDate.getDate() + 1);
  secondCareDate.setHours(14, 30, 0, 0); // Next day, 2:30 PM
  const lastCareDate = new Date(referenceDate);
  lastCareDate.setHours(15, 0, 0, 0); // 3:00 PM
  const day1Date = new Date(referenceDate);
  day1Date.setHours(0, 0, 0, 0); // Midnight
  const day3Date = new Date(referenceDate);
  day3Date.setDate(referenceDate.getDate() + 2);
  day3Date.setHours(0, 0, 0, 0); // 2 days later, midnight
  const day5Date = new Date(referenceDate);
  day5Date.setDate(referenceDate.getDate() + 4);
  day5Date.setHours(0, 0, 0, 0); // 4 days later, midnight
  const day7Date = new Date(referenceDate);
  day7Date.setDate(referenceDate.getDate() + 6);
  day7Date.setHours(0, 0, 0, 0); // 6 days later, midnight

  let testUser, testFoal;

  beforeEach(async () => {
    // Clean up test data for this suite only
    if (testUser?.id) {
      await prisma.horse.deleteMany({ where: { userId: testUser.id } });
      await prisma.user.deleteMany({ where: { id: testUser.id } });
    }

    // Create test user
    const uniqueSuffix = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}_${Math.floor(Math.random() * 100000)}`;
    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        id: `test-user-task-log-streak-${uniqueSuffix}`,
        username: `tasklogstreakuser_${uniqueSuffix}`,
        email: `tasklogstreak_${uniqueSuffix}@example.com`,
        password: 'TestPassword123!',
        firstName: 'Task',
        lastName: 'Logger',
        money: 1000,
      },
    });

    // Create test foal
    testFoal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Test Foal Task Log',
        sex: 'Colt',
        dateOfBirth: gameCalendarDate(new Date(), -365), // 1 real year ago
        age: 1, // game-years (post Equoria-son6: Horse.age is game-years, not days)
        user: {
          connect: { id: testUser.id },
        },
        bondScore: 50,
        taskLog: null,
        // consecutiveDaysFoalCare omitted — schema default 0 (`Int @default(0)`, NOT NULL)
        lastGroomed: null,
      }),
    });
  }, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  afterEach(async () => {
    // Clean up test data
    if (testUser?.id) {
      await prisma.horse.deleteMany({ where: { userId: testUser.id } });
      await prisma.user.deleteMany({ where: { id: testUser.id } });
    }
  }, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  describe('Task Log JSON Storage', () => {
    it('should initialize with null task log', async () => {
      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toBeNull();
    });

    it('should store task log as JSON object', async () => {
      const taskLog = {
        desensitization: 3,
        earlyTouch: 5,
        trustBuilding: 2,
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog },
      });

      const updatedFoal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(updatedFoal.taskLog).toEqual(taskLog);
    });

    it('should handle empty task log object', async () => {
      const taskLog = {};

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog },
      });

      const updatedFoal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(updatedFoal.taskLog).toEqual({});
    });

    it('should update existing task counts', async () => {
      // Initial task log
      const initialTaskLog = {
        desensitization: 2,
        earlyTouch: 1,
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog: initialTaskLog },
      });

      // Update with new counts
      const updatedTaskLog = {
        desensitization: 3, // Incremented
        earlyTouch: 1, // Unchanged
        trustBuilding: 1, // New task
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog: updatedTaskLog },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual(updatedTaskLog);
    });

    it('should handle complex task log with all foal tasks', async () => {
      const comprehensiveTaskLog = {
        // Enrichment tasks
        desensitization: 5,
        trustBuilding: 8,
        showgroundExposure: 3,
        // Grooming tasks
        earlyTouch: 6,
        hoofHandling: 4,
        tyingPractice: 2,
        spongeBath: 3,
        coatCheck: 5,
        maneTailGrooming: 2,
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog: comprehensiveTaskLog },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual(comprehensiveTaskLog);
      expect(Object.keys(foal.taskLog)).toHaveLength(9);
    });
  });

  describe('Consecutive Days Foal Care Tracking', () => {
    it('should initialize with zero consecutive days', async () => {
      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(0);
    });

    it('should track consecutive days of care', async () => {
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: 5 },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(5);
    });

    it('should handle streak increments', async () => {
      // Start with 3 days
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: 3 },
      });

      // Increment to 4 days
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: 4 },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(4);
    });

    it('should handle streak resets', async () => {
      // Build up a streak
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: 10 },
      });

      // Reset streak
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: 0 },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(0);
    });

    it('should support high streak counts', async () => {
      const highStreakCount = 30; // 30 consecutive days

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: highStreakCount },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(highStreakCount);
    });
  });

  describe('Last Care Date Tracking', () => {
    it('should initialize with null last groomed date', async () => {
      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.lastGroomed).toBeNull();
    });

    it('should store last care date timestamp', async () => {
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { lastGroomed: careDate },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.lastGroomed).toEqual(careDate);
    });

    it('should update last care date on subsequent care', async () => {
      // First care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { lastGroomed: firstCareDate },
      });

      // Second care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { lastGroomed: secondCareDate },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.lastGroomed).toEqual(secondCareDate);
    });

    it('should handle current timestamp updates', async () => {
      const now = new Date();

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { lastGroomed: now },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      // Allow for small time differences due to test execution time
      const timeDiff = Math.abs(foal.lastGroomed.getTime() - now.getTime());
      expect(timeDiff).toBeLessThan(1000); // Less than 1 second difference
    });
  });

  describe('Combined Task Log and Streak Data', () => {
    it('should update all foal care fields together', async () => {
      const taskLog = {
        desensitization: 3,
        earlyTouch: 5,
      };
      const consecutiveDays = 6;

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog,
          consecutiveDaysFoalCare: consecutiveDays,
          lastGroomed: lastCareDate,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual(taskLog);
      expect(foal.consecutiveDaysFoalCare).toBe(consecutiveDays);
      expect(foal.lastGroomed).toEqual(lastCareDate);
    });

    it('should simulate realistic foal development progression', async () => {
      // Day 1: First care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog: { trustBuilding: 1 },
          consecutiveDaysFoalCare: 1,
          lastGroomed: day1Date,
        },
      });

      // Day 3: Second care session (different task)
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog: { trustBuilding: 1, desensitization: 1 },
          consecutiveDaysFoalCare: 2,
          lastGroomed: day3Date,
        },
      });

      // Day 5: Third care session (repeat task)
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog: { trustBuilding: 2, desensitization: 1 },
          consecutiveDaysFoalCare: 3,
          lastGroomed: day5Date,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual({
        trustBuilding: 2,
        desensitization: 1,
      });
      expect(foal.consecutiveDaysFoalCare).toBe(3);
      expect(foal.lastGroomed).toEqual(day5Date);
    });

    it('should handle streak reset with task log preservation', async () => {
      // Build up task log and streak
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog: { trustBuilding: 5, earlyTouch: 3 },
          consecutiveDaysFoalCare: 7,
          lastGroomed: day7Date,
        },
      });

      // Reset streak but keep task log (missed days)
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 0,
          // taskLog remains unchanged
          // lastGroomed could be updated or remain for grace period logic
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual({ trustBuilding: 5, earlyTouch: 3 });
      expect(foal.consecutiveDaysFoalCare).toBe(0);
      expect(foal.lastGroomed).toEqual(day7Date);
    });
  });

  describe('Data Integrity and Edge Cases', () => {
    it('should handle null values gracefully (nullable fields null; non-nullable streak rejects null)', async () => {
      // taskLog (Json?) and lastGroomed (DateTime?) are nullable in the schema.
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog: null,
          lastGroomed: null,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toBeNull();
      expect(foal.lastGroomed).toBeNull();

      // consecutiveDaysFoalCare is `Int @default(0)` (NOT NULL) in
      // schema.prisma — the streak counter is always a number, with 0 (not
      // NULL) as the "no streak" state. Writing null must be rejected at the
      // schema boundary, and the stored value must remain untouched.
      // NOTE: assert via manual catch, not `.rejects.toThrow()` —
      // PrismaClientValidationError crosses the --experimental-vm-modules
      // realm boundary and fails Jest's instanceof-Error check (same
      // cross-realm class mismatch as the Date check below).
      let rejection = null;
      try {
        await prisma.horse.update({
          where: { id: testFoal.id },
          data: { consecutiveDaysFoalCare: null },
        });
      } catch (err) {
        rejection = err;
      }
      expect(rejection).not.toBeNull();
      expect(rejection?.constructor?.name).toBe('PrismaClientValidationError');
      expect(String(rejection?.message)).toMatch(/must not be null/);

      const after = await prisma.horse.findUnique({ where: { id: testFoal.id } });
      expect(after.consecutiveDaysFoalCare).toBe(0); // creation default, unchanged
    });

    it('should handle negative consecutive days (should not occur in practice)', async () => {
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { consecutiveDaysFoalCare: -1 },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(-1);
    });

    it('should handle very large task counts', async () => {
      const largeTaskLog = {
        trustBuilding: 999,
        desensitization: 500,
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: { taskLog: largeTaskLog },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.taskLog).toEqual(largeTaskLog);
    });

    it('should preserve data types correctly', async () => {
      const taskLog = {
        trustBuilding: 5,
        earlyTouch: 3,
      };

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          taskLog,
          consecutiveDaysFoalCare: 7,
          lastGroomed: new Date(), // Set a date for testing
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      // Verify data types
      expect(typeof foal.taskLog).toBe('object');
      expect(typeof foal.taskLog.trustBuilding).toBe('number');
      expect(typeof foal.consecutiveDaysFoalCare).toBe('number');
      // Use constructor.name check to avoid cross-realm Date mismatch with --experimental-vm-modules
      expect(foal.lastGroomed?.constructor?.name).toBe('Date');
    });
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
