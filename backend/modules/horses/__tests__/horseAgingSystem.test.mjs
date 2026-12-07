/**
 * horseAgingSystem — branch-coverage tests (Equoria-rr7)
 *
 * Pure functions:
 *   calculateAgeFromBirth — date arithmetic, catch path
 *
 * Safe DB ("not found" / early-return paths only):
 *   updateHorseAge          — horse-not-found → rejects
 *   checkForMilestones      — no milestones / age-1 / additionalMilestone / retirement paths
 *   processHorseBirthdays   — horseIds array branch (returns empty when all IDs missing)
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals';
import {
  calculateAgeFromBirth,
  updateHorseAge,
  checkForMilestones,
  processHorseBirthdays,
} from '../../../utils/horseAgingSystem.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

// Equoria-kha18: a dob N Eastern game days ago, as a date-only value (the
// owner ruling: day counts are Eastern calendar days). `Date.now() - N days`
// lands on the next Eastern date from 20:00 ET and read one day short there.
const daysAgo = days => gameCalendarDate(new Date(), -days);

describe('calculateAgeFromBirth', () => {
  it('returns 0 for a horse born today', () => {
    expect(calculateAgeFromBirth(new Date())).toBe(0);
  });

  it('returns 1 for a horse born yesterday', () => {
    expect(calculateAgeFromBirth(daysAgo(1))).toBe(1);
  });

  it('returns 365 for a horse born 365 days ago', () => {
    const result = calculateAgeFromBirth(daysAgo(365));
    // allow ±1 for DST/leap boundaries
    expect(result).toBeGreaterThanOrEqual(364);
    expect(result).toBeLessThanOrEqual(366);
  });

  it('returns 0 for a future birth date', () => {
    const future = new Date(Date.now() + 86400000);
    expect(calculateAgeFromBirth(future)).toBe(0);
  });

  it('accepts ISO date string', () => {
    expect(calculateAgeFromBirth(daysAgo(10).toISOString())).toBe(10);
  });

  it('accepts a custom currentDate as second argument', () => {
    const dob = new Date('2020-01-01');
    // Noon Eastern on Jan 11 (Equoria-kha18): 2020-01-11T00:00Z is still Jan 10 in Eastern.
    const current = new Date('2020-01-11T17:00:00Z');
    expect(calculateAgeFromBirth(dob, current)).toBe(10);
  });

  it('returns 0 for identical birth and current date', () => {
    const d = new Date('2024-06-15');
    expect(calculateAgeFromBirth(d, d)).toBe(0);
  });

  it('returns a large number for an ancient date (year 1900)', () => {
    const ancient = new Date('1900-01-01');
    const result = calculateAgeFromBirth(ancient);
    expect(result).toBeGreaterThan(40000); // 100+ years in days
  });

  it('returns 0 (fail-safe) when dateOfBirth.valueOf() throws (catch branch)', () => {
    const evil = {
      valueOf() {
        throw new Error('valueOf bomb');
      },
    };
    expect(calculateAgeFromBirth(evil)).toBe(0);
  });
});

// ── processHorseBirthdays — no-horses early return ────────────────────────────

describe('processHorseBirthdays()', () => {
  it('returns totalProcessed=0 when specificHorseId does not exist in DB', async () => {
    const result = await processHorseBirthdays({ specificHorseId: -1 });
    expect(result.totalProcessed).toBe(0);
    expect(result.birthdaysFound).toBe(0);
    expect(result.milestonesTriggered).toBe(0);
    expect(result.errors).toBe(0);
    expect(typeof result.duration).toBe('number');
  });

  it('accepts dryRun option without error when specificHorseId has no match', async () => {
    const result = await processHorseBirthdays({ specificHorseId: -1, dryRun: true });
    expect(result.totalProcessed).toBe(0);
  });

  it('accepts horseIds array and returns 0 when all IDs are missing (horseIds branch)', async () => {
    const result = await processHorseBirthdays({ horseIds: [-1, -2] });
    expect(result.totalProcessed).toBe(0);
    expect(result.birthdaysFound).toBe(0);
    expect(typeof result.duration).toBe('number');
  });
});

// ── updateHorseAge — horse-not-found error path ───────────────────────────────

describe('updateHorseAge()', () => {
  it('rejects with "Horse with ID -1 not found" for a non-existent horse', async () => {
    await expect(updateHorseAge(-1)).rejects.toThrow('Horse with ID -1 not found');
  });
});

// ── checkForMilestones — various milestone branch paths ───────────────────────

describe('checkForMilestones()', () => {
  it('returns empty arrays when no age threshold is crossed (previousAge=newAge=0)', async () => {
    const result = await checkForMilestones(-1, 0, 0);
    expect(result.milestonesTriggered).toEqual([]);
    expect(result.retirementTriggered).toBe(false);
  });

  // Old contract: crossing 7 days ran the age-1 tag evaluation from the foal task log and
  // recorded 'age_1_trait_evaluation'. That evaluation named traits off the owner's 2026-10-27
  // roster and wrote a key nothing reads, so it is removed (Equoria-qw4kp): 7 days is no milestone.
  it('crossing the 7-day threshold triggers no milestone', async () => {
    const result = await checkForMilestones(-1, 0, 7);
    expect(result.milestonesTriggered).toEqual([]);
    expect(result.retirementTriggered).toBe(false);
  });

  it('enters additionalMilestone loop for 14-day threshold (horse not found → no-op)', async () => {
    const result = await checkForMilestones(-1, 13, 14);
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
  });

  it('enters additionalMilestone loop for 21-day threshold (horse not found → no-op)', async () => {
    const result = await checkForMilestones(-1, 20, 21);
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
  });

  it('triggers retirement milestone when crossing 147-day threshold', async () => {
    const result = await checkForMilestones(-1, 146, 147);
    expect(result.retirementTriggered).toBe(true);
    expect(result.milestonesTriggered).toContain('retirement');
  });

  it('returns shape with all expected keys', async () => {
    const result = await checkForMilestones(-1, 0, 0);
    expect(result).toHaveProperty('milestonesTriggered');
    expect(result).toHaveProperty('retirementTriggered');
  });

  it('returns fallback when newAge comparison throws (outer catch path lines 337-338)', async () => {
    // previousAge=0 < 147 is true → short-circuit evaluates newAge >= 147
    // evil.valueOf() throws → propagates past inner try (not wrapped) → outer catch fires
    const evil = {
      valueOf() {
        throw new Error('evil valueOf');
      },
    };
    const result = await checkForMilestones(-1, 0, evil);
    expect(result.milestonesTriggered).toEqual([]);
    expect(result.retirementTriggered).toBe(false);
  });
});

// ── updateHorseAge — DB-fixture paths (lines 95-135) ─────────────────────────
// Covers the age-up-to-date early-return (calculatedAge === storedAge → ageUpdated:false)
// and the age-update path (calculatedAge !== storedAge → DB update → ageUpdated:true).

describe('updateHorseAge() — DB-fixture paths (lines 95-135) (Equoria-jkht)', () => {
  let fixtureUser;
  let currentAgeHorse;
  let staleAgeHorse;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    // Scoped, fail-loud cleanup (Equoria-n7qa3): horses by name-prefix BEFORE
    // the user (Horse.userId onDelete:Restrict, schema:282).
    cleanup.add(() => prisma.horse.deleteMany({ where: { name: { startsWith: 'TestFixture-HAS-' } } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: fixtureUser.id } }), 'user');

    fixtureUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `has-fixture-${ts}-${Math.random().toString(36).slice(2, 8)}@test.com`,
        username: `hasfix${ts}${Math.random().toString(36).slice(2, 6)}`,
        password: 'irrelevant-hash',
        firstName: 'HAS',
        lastName: 'Fixture',
        money: 1000,
      },
    });

    // Horse born today, stored age=0 → calculatedAge=0 === storedAge → early return (lines 95-107)
    currentAgeHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HAS-Current-${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date(),
        age: 0,
        userId: fixtureUser.id,
      }),
    });

    // Horse born 7 days ago (1 game-year), stored age=0 → calculatedAge=1 !== storedAge → DB update
    // Updated for Equoria-son6 game-year semantics (1 week = 1 game year)
    staleAgeHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-HAS-Stale-${ts}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -7),
        age: 0,
        userId: fixtureUser.id,
      }),
    });
  }, 30000);

  afterAll(() => cleanup.run(), 30000);

  it('returns { ageUpdated:false } when calculated age equals stored age (lines 95-107)', async () => {
    const result = await updateHorseAge(currentAgeHorse.id);
    expect(result.ageUpdated).toBe(false);
    expect(result.hadBirthday).toBe(false);
    expect(result.horseId).toBe(currentAgeHorse.id);
    expect(typeof result.newAge).toBe('number');
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
  });

  it('returns { ageUpdated:true } when calculated age differs from stored age (lines 109-135)', async () => {
    const result = await updateHorseAge(staleAgeHorse.id);
    expect(result.ageUpdated).toBe(true);
    expect(result.newAge).toBeGreaterThanOrEqual(1);
    expect(result.horseId).toBe(staleAgeHorse.id);
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
  });
});

// ── checkForMilestones — milestone age 14 DB-fixture (lines 250-308) ─────────────
// Covers the if(horse) block and both eligibility branches. Post Equoria-son6 /
// Equoria-nxga: horse.age stores GAME YEARS. milestoneTraitEvaluator no longer
// divides by 365 — milestoneAge IS horse.age.
//   not-eligible (303-306): horse.age=0 → milestoneAge 0 → not in MILESTONE_AGES
//   eligible+success (254-296): horse.age=2 → milestoneAge 2 → in MILESTONE_AGES
//   (checkForMilestones(id,13,14) crosses the 14-day threshold = game-year 2)

describe('checkForMilestones() — milestone age 14 DB-fixture paths (lines 250-308) (Equoria-rr7)', () => {
  let masUser;
  let masHorseNotEligible;
  let masHorseEligible;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);
    // Scoped, fail-loud cleanup (Equoria-n7qa3): horses by name-prefix BEFORE
    // the user (Horse.userId onDelete:Restrict, schema:282).
    cleanup.add(() => prisma.horse.deleteMany({ where: { name: { startsWith: 'TestFixture-MAS-' } } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: masUser.id } }), 'user');

    masUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `mas-fixture-${ts}-${rand()}@test.com`,
        username: `masfix${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'MAS',
        lastName: 'Fixture',
        money: 1000,
      },
    });
    // age=0 (game-years): milestoneAge 0 → not in MILESTONE_AGES → eligible:false → not-eligible branch
    masHorseNotEligible = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-MAS-NotElig-${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date(),
        age: 0,
        userId: masUser.id,
      }),
    });
    // age=2 (game-years): milestoneAge 2 → in MILESTONE_AGES, no prior milestone → eligible:true → success branch
    masHorseEligible = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-MAS-Eligible-${ts}`,
        sex: 'Filly',
        dateOfBirth: gameCalendarDate(new Date(), -14),
        age: 2,
        userId: masUser.id,
      }),
    });
  }, 30000);

  afterAll(() => cleanup.run(), 30000);

  it('enters if(horse) block and not-eligible branch (lines 250, 303-306) when horse.age=0', async () => {
    const result = await checkForMilestones(masHorseNotEligible.id, 13, 14);
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
    expect(result.retirementTriggered).toBe(false);
  });

  it('enters if(horse) block and eligible+success branch (lines 254-296) when horse.age=2 game-years', async () => {
    const result = await checkForMilestones(masHorseEligible.id, 13, 14);
    expect(Array.isArray(result.milestonesTriggered)).toBe(true);
    expect(result.retirementTriggered).toBe(false);
  });
});

// ── Equoria-bvddn.16 — age-2/3 milestone path: dead code removed, real ────────
// coverage lives in the enhanced-milestone cron. Before the fix, crossing the
// 14/21-day threshold made checkForMilestones() call
// prisma.horse.findUnique({ select: { task_log, trait_milestones } }) — neither
// field exists on Horse — which threw a PrismaClientValidationError that the
// surrounding try/catch swallowed into a single logger.error() call. The
// horse's age was already persisted before this ran (updateHorseAge, line
// ~152), so the failure was never retried.
describe('checkForMilestones() — Equoria-bvddn.16 age-2/3 dead path removal', () => {
  let bvUser;
  let bvHorse;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);
    cleanup.add(() => prisma.horse.deleteMany({ where: { name: { startsWith: 'TestFixture-BV16-' } } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: bvUser.id } }), 'user');

    bvUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `bvddn16-${ts}-${rand()}@test.com`,
        username: `bvddn16${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'BV',
        lastName: 'Fixture',
        money: 1000,
      },
    });
    bvHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-BV16-${ts}`,
        sex: 'Filly',
        // Day 15: the curiosity/play stretch (days 8-14) has ended and is due
        // (owner ruling q352, Equoria-gveno: scored the night after it ends;
        // this was day 14 while stretches were scored inside the window).
        dateOfBirth: gameCalendarDate(new Date(), -15),
        age: 2,
        userId: bvUser.id,
      }),
    });
  }, 30000);

  afterAll(() => cleanup.run(), 30000);

  let errorSpy;
  beforeEach(() => {
    errorSpy = jest.spyOn(logger, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    errorSpy.mockRestore();
  });

  it('crossing the 14-day (age 2) threshold logs no error — no more swallowed Prisma failure', async () => {
    const result = await checkForMilestones(bvHorse.id, 13, 14);

    expect(errorSpy).not.toHaveBeenCalled();
    // The dead path is gone: it never fabricates an age_2 milestone entry.
    expect(result.milestonesTriggered).not.toContain('age2TraitEvaluation');
    expect(result.milestonesTriggered).not.toContain('age2MilestoneChecked');
  });

  it('crossing the 21-day (age 3) threshold logs no error — no more swallowed Prisma failure', async () => {
    const result = await checkForMilestones(bvHorse.id, 20, 21);

    expect(errorSpy).not.toHaveBeenCalled();
    expect(result.milestonesTriggered).not.toContain('age3TraitEvaluation');
    expect(result.milestonesTriggered).not.toContain('age3MilestoneChecked');
  });

  // Equoria-z4v77.4. OLD CONTRACT: crossing the former foal windows wrote no
  // MilestoneTraitLog rows. NEW RULING (owner 2026-12-03 #1): MilestoneTraitLog
  // is dropped and the reveal ladder is the only trait writer, so crossing them
  // writes no trait history and leaves the horse's traits as they were.
  it('crossing the former foal windows writes no trait records', async () => {
    const traitsOf = async () =>
      (await prisma.horse.findUnique({ where: { id: bvHorse.id }, select: { epigeneticModifiers: true } }))
        .epigeneticModifiers;
    const before = await traitsOf();
    await checkForMilestones(bvHorse.id, 13, 14);
    await checkForMilestones(bvHorse.id, 20, 21);

    expect(await prisma.traitHistoryLog.count({ where: { horseId: bvHorse.id } })).toBe(0);
    expect(await traitsOf()).toEqual(before);
  });
});

// ── processHorseBirthdays — dryRun else-branch (lines 416-417) ───────────────────
// Requires: specificHorseId with calculatedAge > storedAge + dryRun:true

describe('processHorseBirthdays() — dryRun else-branch (lines 416-417) (Equoria-rr7)', () => {
  let pbUser;
  let pbHorse;
  const cleanup = createCleanupTracker();

  beforeAll(async () => {
    const ts = Date.now();
    const rand = () => Math.random().toString(36).slice(2, 8);
    // Scoped, fail-loud cleanup (Equoria-n7qa3): horses by name-prefix BEFORE
    // the user (Horse.userId onDelete:Restrict, schema:282).
    cleanup.add(() => prisma.horse.deleteMany({ where: { name: { startsWith: 'TestFixture-PB-' } } }), 'horses');
    cleanup.add(() => prisma.user.delete({ where: { id: pbUser.id } }), 'user');

    pbUser = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `pb-fixture-${ts}-${rand()}@test.com`,
        username: `pbfix${ts}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'PB',
        lastName: 'Fixture',
        money: 1000,
      },
    });
    // born 7 days ago (1 game-year), age=0 → calculatedAge(1) !== storedAge(0) → birthdaysFound++
    // Updated for Equoria-son6 game-year semantics (1 week = 1 game year)
    pbHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-PB-DryRun-${ts}`,
        sex: 'Colt',
        dateOfBirth: gameCalendarDate(new Date(), -7),
        age: 0,
        userId: pbUser.id,
      }),
    });
  }, 30000);

  afterAll(() => cleanup.run(), 30000);

  it('covers dryRun else-branch (lines 416-417): birthdaysFound>=1, results=[] when dryRun:true', async () => {
    const result = await processHorseBirthdays({ specificHorseId: pbHorse.id, dryRun: true });
    expect(result.birthdaysFound).toBeGreaterThanOrEqual(1);
    expect(result.totalProcessed).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(result.results)).toBe(true);
    expect(result.results).toHaveLength(0);
    expect(typeof result.duration).toBe('number');
  });
});

// ─── merged from legacy backend/tests, Equoria-wvuin ──────────────────────────
// calculateAgeFromBirth leap-year and time-of-day edge cases not covered by the
// day-delta tests above. Pure (no DB), explicit dates.
describe('calculateAgeFromBirth — leap-year & time-of-day edge cases (merged from legacy backend/tests, Equoria-wvuin)', () => {
  it('counts a leap day: Feb 29 2024 → Mar 1 2025 is 366 days', () => {
    const birth = new Date('2024-02-29T12:00:00Z');
    const now = new Date('2025-03-01T12:00:00Z');
    expect(calculateAgeFromBirth(birth, now)).toBe(366);
  });

  it('returns 0 when birth and now are the same calendar day at different times', () => {
    const birth = new Date('2025-06-01T01:00:00Z');
    const now = new Date('2025-06-01T23:00:00Z');
    expect(calculateAgeFromBirth(birth, now)).toBe(0);
  });
});
