// Unit tests for conformation show scoring engine.
// Co-located per CONTRIBUTING.md convention (Epic 21-1):
//   backend/modules/competition/__tests__/conformationShowScoring.test.mjs
// Covers Story 31F-1 ACs: entry validation (AC3), age class (AC4) and the overall
// conformation helper. The score itself (old AC1/AC2/AC5) was replaced by the
// Equoria-k1p62.9 rulings; see the RETIRED notes below.
//
// Strategy: Pure scoring functions (no Prisma) are tested directly without mocks.
// Only validateConformationEntry requires Prisma mock (calls groomAssignment.findFirst).

// NO MOCKS. Equoria-p6fx (no-mocks doctrine epic 2026-04-30): converted from
// jest.unstable_mockModule of db + logger to a real-DB integration test.
// All scoring/age-class/synergy functions are pure (no DB) and tested without
// any mocks. validateConformationEntry queries prisma.groomAssignment.findFirst
// internally — that section creates real users + horses + grooms + assignments.

import { afterAll, beforeAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  calculateConformationScore,
  getConformationAgeClass,
  validateConformationEntry,
  conformationShowConfig,
  conformationAgeClasses,
} from '../services/conformationShowService.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const suitePrefix = 'cfsco';

// ---------------------------------------------------------------------------
// Shared test fixtures
// ---------------------------------------------------------------------------

const fullConformationScores = {
  head: 70,
  neck: 80,
  shoulders: 60,
  back: 75,
  hindquarters: 65,
  legs: 85,
  hooves: 70,
  topline: 75,
};

/** Arithmetic mean of fullConformationScores = (70+80+60+75+65+85+70+75) / 8 = 580/8 = 72.5 → rounded = 73 */
const expectedConformationMean = Math.round((70 + 80 + 60 + 75 + 65 + 85 + 70 + 75) / 8);

// ---------------------------------------------------------------------------
// Task 4.2: calculateConformationScore — arithmetic mean of 8 regions
// ---------------------------------------------------------------------------

describe('calculateConformationScore', () => {
  test('returns arithmetic mean of all 8 regions (integer)', () => {
    const score = calculateConformationScore(fullConformationScores);
    expect(score).toBe(expectedConformationMean);
    expect(Number.isInteger(score)).toBe(true);
  });

  test('returns 50 (neutral) when conformationScores is null', () => {
    const score = calculateConformationScore(null);
    expect(score).toBe(50);
  });

  test('returns 50 (neutral) when conformationScores is undefined', () => {
    const score = calculateConformationScore(undefined);
    expect(score).toBe(50);
  });

  test('returns 50 (neutral) when conformationScores is not an object', () => {
    expect(calculateConformationScore('invalid')).toBe(50);
    expect(calculateConformationScore(42)).toBe(50);
  });

  test('handles partial scores — treats missing regions as 0', () => {
    // Only one region provided; the rest default to 0
    const partial = { head: 80 };
    // calculateOverallConformation maps missing keys as ?? 0
    const score = calculateConformationScore(partial);
    // (80 + 0*7) / 8 = 10
    expect(score).toBe(10);
  });

  test('works when all regions are 0', () => {
    const zeros = { head: 0, neck: 0, shoulders: 0, back: 0, hindquarters: 0, legs: 0, hooves: 0, topline: 0 };
    expect(calculateConformationScore(zeros)).toBe(0);
  });

  test('works when all regions are 100', () => {
    const maxes = {
      head: 100,
      neck: 100,
      shoulders: 100,
      back: 100,
      hindquarters: 100,
      legs: 100,
      hooves: 100,
      topline: 100,
    };
    expect(calculateConformationScore(maxes)).toBe(100);
  });
});

// ---------------------------------------------------------------------------
// getHandlerScore / showHandlingSkillScores — RETIRED (Equoria-k1p62.9)
// Old contract: the groom's showHandlingSkill mapped to a 0-100 handler score
// (novice 20 .. master 100) weighted 20%. New ruling (Stacey, Q-G6 and Q-G6-FINAL,
// 2026-12-04): groom stars and that skill give nothing; the 35-point Show Handling
// part of Presentation comes from the groom's growth items. Pinned in
// conformationScoreRules.test.mjs.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Task 4.4: getConformationAgeClass — all 5 bands + boundary values
// ---------------------------------------------------------------------------

describe('getConformationAgeClass', () => {
  test('age 0 → Weanling', () => {
    expect(getConformationAgeClass(0)).toBe(conformationAgeClasses.WEANLING);
  });

  test('age 0.5 → Weanling', () => {
    expect(getConformationAgeClass(0.5)).toBe(conformationAgeClasses.WEANLING);
  });

  test('age 1 → Yearling (boundary: exactly 1)', () => {
    expect(getConformationAgeClass(1)).toBe(conformationAgeClasses.YEARLING);
  });

  test('age 1.5 → Yearling', () => {
    expect(getConformationAgeClass(1.5)).toBe(conformationAgeClasses.YEARLING);
  });

  test('age 2 → Youngstock (boundary: exactly 2)', () => {
    expect(getConformationAgeClass(2)).toBe(conformationAgeClasses.YOUNGSTOCK);
  });

  test('age 2.9 → Youngstock', () => {
    expect(getConformationAgeClass(2.9)).toBe(conformationAgeClasses.YOUNGSTOCK);
  });

  test('age 3 → Junior (boundary: exactly 3)', () => {
    expect(getConformationAgeClass(3)).toBe(conformationAgeClasses.JUNIOR);
  });

  test('age 5 → Junior (upper boundary of Junior band)', () => {
    expect(getConformationAgeClass(5)).toBe(conformationAgeClasses.JUNIOR);
  });

  test('age 5.9 → Junior', () => {
    expect(getConformationAgeClass(5.9)).toBe(conformationAgeClasses.JUNIOR);
  });

  test('age 6 → Senior (boundary: exactly 6)', () => {
    expect(getConformationAgeClass(6)).toBe(conformationAgeClasses.SENIOR);
  });

  test('age 20 → Senior', () => {
    expect(getConformationAgeClass(20)).toBe(conformationAgeClasses.SENIOR);
  });

  test('conformationAgeClasses has 5 entries', () => {
    expect(Object.keys(conformationAgeClasses)).toHaveLength(5);
  });

  test('age -1 (negative) → Weanling (guarded, not SENIOR)', () => {
    expect(getConformationAgeClass(-1)).toBe(conformationAgeClasses.WEANLING);
  });

  test('NaN → Weanling (guarded, not SENIOR)', () => {
    expect(getConformationAgeClass(NaN)).toBe(conformationAgeClasses.WEANLING);
  });

  test('Infinity → Weanling (guarded, not SENIOR)', () => {
    expect(getConformationAgeClass(Infinity)).toBe(conformationAgeClasses.WEANLING);
  });
});

// ---------------------------------------------------------------------------
// calculateSynergy and the 65/20/8/7 calculateConformationShowScore — RETIRED
// (Equoria-k1p62.9). Old contract: 65% conformation, 20% handler skill, 8% bond,
// 7% groom-personality x temperament synergy, no luck, a neutral 50 for missing
// conformation. New rulings (Stacey): Q-G6 / Q-G6-FINAL (50 conformation / 20
// movement / 15 Presentation / 10 temperament / 5 bond), Q-DESK-463 (the
// Conformation temperament row replaces the personality synergy), Q-DESK-478..483
// (luck, ties, Turnout, Readiness, broken data held, gaited fifth gait). The new
// score is pinned in conformationScoreRules.test.mjs and, at settlement, in
// conformationShowScoreSettlement.integration.test.mjs.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Task 4.6: validateConformationEntry — missing groom, bad health, age < 1
// ---------------------------------------------------------------------------

describe('validateConformationEntry (real DB)', () => {
  // Suite-scoped fixtures: a real user + real horse + real groom + real
  // active assignment that's older than the 2-day timing requirement.
  // Each test uses these as the baseline; tests that need a different
  // shape mutate POJO copies (the function reads from POJOs but queries
  // assignment via prisma).
  let user;
  let horse; // POJO matching horse.id in DB
  let groom; // POJO matching groom.id in DB

  beforeAll(async () => {
    await cleanupValidationFixtures();
    const uid = randomBytes(8).toString('hex');
    user = await prisma.user.create({
      data: {
        id: `${suitePrefix}-${uid}`,
        username: `${suitePrefix}_${uid}`,
        email: `${suitePrefix}-${uid}@example.com`,
        firstName: 'Cfsco',
        lastName: 'Test',
        password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyGJ4lxPcxqy',
        emailVerified: true,
      },
    });

    const dbHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'ValidHorse',
        sex: 'Mare',
        dateOfBirth: new Date('2022-01-01'),
        age: 3,
        healthStatus: 'Excellent',
        bondScore: 50,
        temperament: 'calm',
        conformationScores: fullConformationScores,
        user: { connect: { id: user.id } },
      }),
    });
    const dbGroom = await prisma.groom.create({
      data: {
        name: 'ValidGroom',
        personality: 'gentle',
        user: { connect: { id: user.id } },
      },
    });

    // Real groom assignment older than the 2-day timing requirement.
    await prisma.groomAssignment.create({
      data: {
        groom: { connect: { id: dbGroom.id } },
        foal: { connect: { id: dbHorse.id } },
        user: { connect: { id: user.id } },
        isActive: true,
        createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      },
    });

    // POJOs that the validation function consumes directly. IDs match
    // the real DB rows so the internal groomAssignment.findFirst query
    // resolves correctly.
    horse = {
      id: dbHorse.id,
      name: 'ValidHorse',
      userId: user.id,
      age: 3,
      health: 'Excellent',
      conformationScores: fullConformationScores,
      bondScore: 50,
      temperament: 'calm',
    };
    groom = {
      id: dbGroom.id,
      name: 'ValidGroom',
      userId: user.id,
      showHandlingSkill: 'skilled',
      personality: 'gentle',
    };
  }, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  afterAll(cleanupValidationFixtures, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  test('passes when all requirements are met', async () => {
    const result = await validateConformationEntry(horse, groom, user.id);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  test('assigns correct age class for valid horse', async () => {
    const result = await validateConformationEntry(horse, groom, user.id);
    expect(result.ageClass).toBe(conformationAgeClasses.JUNIOR);
  });

  test('rejects when groom is not assigned to horse', async () => {
    // Use POJO IDs that don't match any real assignment.
    const otherHorse = { ...horse, id: 999999998 };
    const otherGroom = { ...groom, id: 999999999 };
    const result = await validateConformationEntry(otherHorse, otherGroom, user.id);
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Groom must be assigned to this horse before entering conformation shows');
  });

  // Old contract: a groom assigned less than 2 days ago was refused ("at least
  // N days"). Owner ruling 2026-10-29 (q272, Equoria-roa3f): any groom
  // currently assigned is enough.
  test('accepts a groom assigned only an hour ago', async () => {
    // Create a fresh user/horse/groom with a recent assignment.
    const u = await prisma.user.create({
      data: {
        id: `${suitePrefix}-recent-${randomBytes(8).toString('hex')}`,
        username: `${suitePrefix}_recent_${randomBytes(4).toString('hex')}`,
        email: `${suitePrefix}-recent-${randomBytes(4).toString('hex')}@example.com`,
        firstName: 'Recent',
        lastName: 'Test',
        password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyGJ4lxPcxqy',
        emailVerified: true,
      },
    });
    const h = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'RecentHorse',
        sex: 'Mare',
        dateOfBirth: new Date('2022-01-01'),
        age: 3,
        healthStatus: 'Excellent',
        bondScore: 50,
        temperament: 'calm',
        user: { connect: { id: u.id } },
      }),
    });
    const g = await prisma.groom.create({
      data: {
        name: 'RecentGroom',
        personality: 'gentle',
        user: { connect: { id: u.id } },
      },
    });
    await prisma.groomAssignment.create({
      data: {
        groom: { connect: { id: g.id } },
        foal: { connect: { id: h.id } },
        user: { connect: { id: u.id } },
        isActive: true,
        createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000), // 1 hour ago
      },
    });

    const result = await validateConformationEntry(
      {
        id: h.id,
        name: 'RecentHorse',
        userId: u.id,
        age: 3,
        health: 'Excellent',
        conformationScores: fullConformationScores,
        bondScore: 50,
        temperament: 'calm',
      },
      { id: g.id, name: 'RecentGroom', userId: u.id, showHandlingSkill: 'skilled', personality: 'gentle' },
      u.id,
    );
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  // Old contract: this validator refused any health other than Excellent/Good.
  // Owner ruling 2026-10-23 (Equoria-0d4wa): conformation uses the one health
  // bar — only critical displayed health blocks — applied by the entry route
  // and checkConformationEntryInTx (healthIsTheOnlyConsequence.integration).
  test.each(['Poor', 'Fair', 'Injured'])(
    'does not judge health itself (%s) — the entry route applies the critical-health bar',
    async health => {
      const result = await validateConformationEntry({ ...horse, health }, groom, user.id);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    },
  );

  test('accepts horse with age 0 (Weanling)', async () => {
    const weanling = { ...horse, age: 0, health: 'Excellent' };
    const result = await validateConformationEntry(weanling, groom, user.id);
    expect(result.valid).toBe(true);
    expect(result.ageClass).toBe(conformationAgeClasses.WEANLING);
  });

  test('rejects horse with age < 0 (invalid age)', async () => {
    const negativeAge = { ...horse, age: -1 };
    const result = await validateConformationEntry(negativeAge, groom, user.id);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.toLowerCase().includes('age'))).toBe(true);
  });

  // CWE-639 (Equoria-fspi): The 'You do not own this horse'/'You do not own
  // this groom' branches were removed from validateConformationEntry as
  // dead-code — ownership is enforced upstream by the controller via
  // findOwnedResource('horse'/'groom') before this service is called. Cross-
  // user enumeration is prevented at the route by returning 404, not 403,
  // for cross-user resources. The service no longer asserts ownership; it
  // trusts the caller to pass owned entities. These tests now document the
  // new architecture: when a service caller manually passes a foreign-owner
  // entity, no ownership error fires (because the rest of the validation
  // can still surface other failures, the test asserts the absence of the
  // ownership branch, not its presence).
  test('does not assert ownership — enforced upstream by controller (CWE-639 architecture)', async () => {
    const notMyHorse = { ...horse, userId: 'other-user' };
    const result = await validateConformationEntry(notMyHorse, groom, user.id);
    expect(result.errors).not.toContain('You do not own this horse');
    expect(result.errors).not.toContain('You do not own this groom');
  });

  test('does not assert groom ownership — enforced upstream (CWE-639 architecture)', async () => {
    const notMyGroom = { ...groom, userId: 'other-user' };
    const result = await validateConformationEntry(horse, notMyGroom, user.id);
    expect(result.errors).not.toContain('You do not own this groom');
    expect(result.errors).not.toContain('You do not own this horse');
  });

  test('includes warning for missing conformationScores but does not reject', async () => {
    const horseNoScores = { ...horse, conformationScores: null };
    const result = await validateConformationEntry(horseNoScores, groom, user.id);
    expect(result.warnings.some(w => w.toLowerCase().includes('conformation scores'))).toBe(true);
  });

  test('returns assignment on success', async () => {
    const result = await validateConformationEntry(horse, groom, user.id);
    expect(result.assignment).toBeDefined();
    expect(result.assignment.groomId).toBe(groom.id);
    expect(result.assignment.foalId).toBe(horse.id);
  });
});

async function cleanupValidationFixtures() {
  const users = await prisma.user.findMany({
    where: { id: { startsWith: suitePrefix } },
    select: { id: true },
  });
  if (users.length === 0) {
    return;
  }
  const userIds = users.map(u => u.id);
  const grooms = await prisma.groom.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const groomIds = grooms.map(g => g.id);
  if (groomIds.length > 0) {
    await prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } });
  }
  await prisma.horse.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.groom.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

// ---------------------------------------------------------------------------
// conformationShowConfig — structural checks
// ---------------------------------------------------------------------------

describe('conformationShowConfig', () => {
  // Old contract: the config also held the 65/20/8/7 weights (conformation,
  // handler, bond, temperament synergy). New ruling Q-G6 (Stacey, 2026-12-04):
  // 50/20/15/10/5, which live in rules/conformationShowRules.mjs
  // (conformationScoreWeights, pinned in conformationScoreRules.test.mjs).

  test('minAge is 0 (Weanlings allowed)', () => {
    expect(conformationShowConfig.minAge).toBe(0);
  });

  test('config is frozen — cannot be mutated at runtime', () => {
    expect(Object.isFrozen(conformationShowConfig)).toBe(true);
  });
});
