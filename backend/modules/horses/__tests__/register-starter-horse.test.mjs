/**
 * Integration Tests: POST /api/v1/auth/register — Starter Horse Persistence
 *
 * Story 21R-2 Task 13 (seventh-pass correction — no mocks policy)
 *
 * Proves that POST /api/v1/auth/register creates a user AND a starter horse
 * in the real test database. Uses real Prisma, real DB — no mocked calls.
 *
 * Fail-fast contract: if the starter-horse catch-swallow in authController.mjs
 * silently drops a creation failure, the DB query here catches it immediately.
 *
 * Policy: This file uses no vi.mock, no jest.mock, no mocked Prisma clients.
 * It is an integration test — it touches the real database.
 */

import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { getHorseAgeYears } from '../../../utils/horseAge.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.dateOfBirth and Horse.age on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);
// Test-bypass headers were purged from production middleware in commits
// 5a158681 / 3590916e. Empty object preserves `.set(rateLimitBypass)`
// call-site signatures with no behavior. Rate pressure in test env is
// governed by TEST_RATE_LIMIT_* env knobs (see middleware/rateLimiting.mjs).
const rateLimitBypass = {};

describe('POST /api/v1/auth/register — starter horse integration', () => {
  let __csrf__;
  beforeAll(async () => {
    __csrf__ = await fetchCsrf(app);
  });

  let server;
  let registeredUserId = null;
  const ts = Date.now();
  const testUser = {
    username: `starthorse_${ts}`,
    email: `starthorse_${ts}@example.com`,
    password: 'TestPassword123!',
    firstName: 'Starter',
    lastName: 'Horse',
    // Equoria-9nwzi: COPPA age gate (iqzn) requires an adult DOB for 201.
    dateOfBirth: '1990-01-01',
  };

  beforeAll(async () => {
    server = app.listen(0);
  });

  afterAll(async () => {
    if (registeredUserId) {
      await prisma.refreshToken.deleteMany({ where: { userId: registeredUserId } });
      await prisma.horse.deleteMany({ where: { userId: registeredUserId } });
      await prisma.user.deleteMany({ where: { id: registeredUserId } });
    }
    if (server) {
      await new Promise(resolve => server.close(resolve));
    }
    // prisma.$disconnect() removed — global teardown handles disconnection
  });

  it('creates a user and at least one starter horse in the real database', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'http://localhost:3000')
      .set(rateLimitBypass)
      .send(testUser)
      .expect(201);

    expect(res.body.success).toBe(true);

    // Extract user ID from response
    const userId = res.body.data?.user?.id ?? res.body.data?.id;
    expect(typeof userId).toBe('string');
    registeredUserId = userId;

    // Real DB query — proves the horse was actually persisted
    const horses = await prisma.horse.findMany({ where: { userId } });
    expect(horses.length).toBeGreaterThanOrEqual(1);
    expect(horses[0].userId).toBe(userId);
  });

  it('starter horse has valid stats (not all zero)', async () => {
    if (!registeredUserId) {
      throw new Error('Previous test must pass first — no registeredUserId');
    }

    const horses = await prisma.horse.findMany({ where: { userId: registeredUserId } });
    const horse = horses[0];

    expect(horse).toBeDefined();
    // Registration creates a starter horse with base stats (≥ 1 for core stats)
    const coreStats = [horse.speed, horse.stamina, horse.agility, horse.balance, horse.precision, horse.intelligence];
    const nonZeroStats = coreStats.filter(s => s > 0);
    expect(nonZeroStats.length).toBeGreaterThan(0);
  });

  it('starter horse dateOfBirth yields the intended 3 game-years (not calendar-years)', async () => {
    if (!registeredUserId) {
      throw new Error('Previous test must pass first — no registeredUserId');
    }

    const horses = await prisma.horse.findMany({ where: { userId: registeredUserId } });
    const horse = horses[0];

    // Equoria game-year convention: 1 game-year = 7 real days. A "3 game-year"
    // starter horse must have dateOfBirth = now - 21 days, so the canonical age
    // helper reports 3 — NOT now - 3 calendar years (which reads as ~156).
    expect(horse.age).toBe(3);
    expect(getHorseAgeYears(horse.dateOfBirth)).toBe(3);
  });

  it('starter horse has a name and healthStatus', async () => {
    if (!registeredUserId) {
      throw new Error('Previous test must pass first — no registeredUserId');
    }

    const horses = await prisma.horse.findMany({ where: { userId: registeredUserId } });
    const horse = horses[0];

    expect(horse.name).toBeTruthy();
    expect(horse.healthStatus).toBeTruthy();
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
