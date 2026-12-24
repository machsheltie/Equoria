/**
 * Foal Care Streak Data Test Suite
 * Storage of the care streak count and the last care date.
 *
 * 📋 BUSINESS RULES TESTED:
 * - Consecutive days counter tracks unbroken care streaks
 * - Last care date enables grace period calculations
 *
 * Owner ruling 2026-12-04 (BF-07-FINAL, Equoria-6iqw): Horse.taskLog is retired; FoalActivity and
 * GroomInteraction rows are the record of care. Old contract here (file
 * foalTaskLogStreakData.test.mjs): the Horse row also stored a {task: count} map. The cases that
 * only stored that map are removed, and the combined, null and data-type cases keep their streak and
 * date checks.
 *
 * 🧪 TESTING APPROACH: real database, no mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

describe('Foal Care Streak Data', () => {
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
        id: `test-user-care-streak-${uniqueSuffix}`,
        username: `carestreakuser_${uniqueSuffix}`,
        email: `carestreak_${uniqueSuffix}@example.com`,
        password: 'TestPassword123!',
        firstName: 'Care',
        lastName: 'Streak',
        money: 1000,
      },
    });

    // Create test foal
    testFoal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Test Foal Care Streak',
        sex: 'Colt',
        dateOfBirth: gameCalendarDate(new Date(), -365), // 1 real year ago
        age: 1, // game-years (post Equoria-son6: Horse.age is game-years, not days)
        user: {
          connect: { id: testUser.id },
        },
        bondScore: 50,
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

  describe('Combined Streak Data', () => {
    it('should update all foal care fields together', async () => {
      const consecutiveDays = 6;

      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: consecutiveDays,
          lastGroomed: lastCareDate,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(consecutiveDays);
      expect(foal.lastGroomed).toEqual(lastCareDate);
    });

    it('should simulate realistic foal development progression', async () => {
      // Day 1: First care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 1,
          lastGroomed: day1Date,
        },
      });

      // Day 3: Second care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 2,
          lastGroomed: day3Date,
        },
      });

      // Day 5: Third care session
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 3,
          lastGroomed: day5Date,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(3);
      expect(foal.lastGroomed).toEqual(day5Date);
    });

    it('should reset the streak and keep the last care date', async () => {
      // Build up a streak
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 7,
          lastGroomed: day7Date,
        },
      });

      // Reset the streak (missed days)
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 0,
          // lastGroomed could be updated or remain for grace period logic
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.consecutiveDaysFoalCare).toBe(0);
      expect(foal.lastGroomed).toEqual(day7Date);
    });
  });

  describe('Data Integrity and Edge Cases', () => {
    it('should handle null values gracefully (nullable fields null; non-nullable streak rejects null)', async () => {
      // lastGroomed (DateTime?) is nullable in the schema.
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          lastGroomed: null,
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      expect(foal.lastGroomed).toBeNull();

      // consecutiveDaysFoalCare is `Int @default(0)` (NOT NULL) in
      // Prisma schema — the streak counter is always a number, with 0 (not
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

    it('should preserve data types correctly', async () => {
      await prisma.horse.update({
        where: { id: testFoal.id },
        data: {
          consecutiveDaysFoalCare: 7,
          lastGroomed: new Date(), // Set a date for testing
        },
      });

      const foal = await prisma.horse.findUnique({
        where: { id: testFoal.id },
      });

      // Verify data types
      expect(typeof foal.consecutiveDaysFoalCare).toBe('number');
      // Use constructor.name check to avoid cross-realm Date mismatch with --experimental-vm-modules
      expect(foal.lastGroomed?.constructor?.name).toBe('Date');
    });
  });
});
