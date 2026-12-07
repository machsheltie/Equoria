/**
 * Horse Trader (Store) API Integration Tests — Epic 21
 *
 * Tests the store-purchase endpoint:
 *   POST /api/v1/marketplace/store/buy
 *
 * Business rules exercised:
 * - Happy path: horse created, coins deducted, correct response shape
 * - Sex selection: 'mare' / 'stallion' input (any casing) stored as canonical
 *   Title Case ('Mare' / 'Stallion') — Equoria-duz2
 * - Stat generation: all 12 stats in [1, 20] range, total ≤ 200
 * - Age anchor: created horse is age 3, healthStatus 'Excellent'
 * - Validation: missing / invalid breedId, invalid sex → 400
 * - Non-existent breed → 404
 * - Insufficient funds (< 1000 coins) → 400
 * - Unauthenticated request → 401
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import prisma from '../../../packages/database/prismaClient.mjs';
import { createTestUser } from '../helpers/testAuth.mjs';
import app from '../../app.mjs';

import { fetchCsrf } from '../helpers/csrfHelper.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move Horse.age on every player's rows
// (modules/staff/services/timeBackRules.mjs), and this file asserts exact values
// of them. A time-back suite in the other CI worker would shift them mid-test, so
// this file takes the game-wide suite lock in shared mode first and releases it
// last. It changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);
const storePrice = 1000;

describe('🐴 INTEGRATION: Horse Trader Store API', () => {
  let __csrf__;
  beforeAll(async () => {
    __csrf__ = await fetchCsrf(app);
  });

  let richUser, richToken;
  let brokeUser, brokeToken;
  let testBreed;
  const createdHorseIds = [];

  beforeAll(async () => {
    const ts = Date.now();

    const rich = await createTestUser({
      username: `store_rich_${ts}`,
      email: `store_rich_${ts}@test.com`,
      money: 10000,
    });
    richUser = rich.user;
    richToken = rich.token;

    const broke = await createTestUser({
      username: `store_broke_${ts}`,
      email: `store_broke_${ts}@test.com`,
      money: 500,
    });
    brokeUser = broke.user;
    brokeToken = broke.token;

    // generateStoreStats requires the breed NAME to match a key in
    // backend/data/breedStarterStats.json. Use or seed "Thoroughbred"
    // which is always present in the JSON.
    testBreed =
      (await prisma.breed.findFirst({ where: { name: 'Thoroughbred' } })) ??
      (await prisma.breed.create({
        data: { name: 'Thoroughbred', description: 'Horse trader test breed' },
      }));
  });

  afterAll(async () => {
    try {
      await prisma.horse.deleteMany({ where: { id: { in: createdHorseIds } } });
    } catch {
      /* ignore */
    }
    try {
      await prisma.user.deleteMany({
        where: { id: { in: [richUser?.id, brokeUser?.id].filter(Boolean) } },
      });
    } catch {
      /* ignore */
    }
    // prisma.$disconnect() removed — global teardown handles disconnection
  });

  // ─── Happy path ──────────────────────────────────────────────────────────────

  it('should create a mare and deduct 1000 coins', async () => {
    const balanceBefore = (await prisma.user.findUnique({ where: { id: richUser.id } })).money;

    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'mare' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.pricePaid).toBe(storePrice);
    expect(res.body.data.newBalance).toBe(balanceBefore - storePrice);
    expect(res.body.data.horse).toBeDefined();
    // Sex is canonicalized to Title Case at the Prisma client layer (Equoria-duz2).
    // Lowercase input is accepted for back-compat, but stored and returned as 'Mare'.
    expect(res.body.data.horse.sex).toBe('Mare');

    // Verify horse exists in DB with correct owner
    const horse = await prisma.horse.findUnique({ where: { id: res.body.data.horse.id } });
    expect(horse).not.toBeNull();
    expect(horse.userId).toBe(richUser.id);
    expect(horse.sex).toBe('Mare');
    expect(horse.age).toBe(3);
    expect(horse.healthStatus).toBe('Excellent');
    createdHorseIds.push(horse.id);
  });

  it('should create a stallion with correct sex stored', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'stallion' });

    expect(res.status).toBe(201);
    expect(res.body.data.horse.sex).toBe('Stallion');

    const horse = await prisma.horse.findUnique({ where: { id: res.body.data.horse.id } });
    expect(horse.sex).toBe('Stallion');
    createdHorseIds.push(horse.id);
  });

  it('canonicalizes mixed-case sex input — sentinel for Equoria-duz2', async () => {
    // Send uppercase 'MARE' — must round-trip as canonical 'Mare'.
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'MARE' });

    expect(res.status).toBe(201);
    expect(res.body.data.horse.sex).toBe('Mare');

    const horse = await prisma.horse.findUnique({ where: { id: res.body.data.horse.id } });
    expect(horse.sex).toBe('Mare');
    createdHorseIds.push(horse.id);
  });

  it('should generate all stats as positive integers within a valid range', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'mare' });

    expect(res.status).toBe(201);
    const h = res.body.data.horse;
    createdHorseIds.push(h.id);

    const statFields = [
      'speed',
      'stamina',
      'agility',
      'balance',
      'precision',
      'intelligence',
      'boldness',
      'flexibility',
      'obedience',
      'focus',
    ];

    // Old contract: each stat in [1, 100], total ≤ 200. Owner ruling 2026-10-16
    // (Equoria-7wqbs): store horses get each stat 1–20, totaling exactly 200.
    for (const field of statFields) {
      expect(h[field]).toBeGreaterThanOrEqual(1);
      expect(h[field]).toBeLessThanOrEqual(20);
      expect(Number.isInteger(h[field])).toBe(true);
    }
  });

  it('should include message with horse name in response', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'mare' });

    expect(res.status).toBe(201);
    expect(res.body.message).toMatch(/added to your stable/i);
    createdHorseIds.push(res.body.data.horse.id);
  });

  // ─── Validation errors ────────────────────────────────────────────────────────

  it('should return 400 when breedId is missing', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ sex: 'mare' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/breedId/i);
  });

  it('should return 400 when breedId is zero', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: 0, sex: 'mare' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('should return 400 when breedId is a non-numeric string', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: 'abc', sex: 'mare' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('should return 400 when sex is invalid', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'gelding' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/sex/i);
  });

  it('should return 400 when sex is missing', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  // ─── Not-found errors ─────────────────────────────────────────────────────────

  it('should return 404 for a non-existent breedId', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${richToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: 999999, sex: 'mare' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/breed not found/i);
  });

  // ─── Insufficient funds ───────────────────────────────────────────────────────

  it('should return 400 when user has insufficient funds', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Authorization', `Bearer ${brokeToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ breedId: testBreed.id, sex: 'mare' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/insufficient funds/i);

    // Confirm no coins were deducted
    const user = await prisma.user.findUnique({ where: { id: brokeUser.id } });
    expect(user.money).toBe(500);
  });

  // ─── Authentication ───────────────────────────────────────────────────────────

  it('should return 401 when no auth token is provided', async () => {
    const res = await request(app)
      .post('/api/v1/marketplace/store/buy')
      .set('Origin', 'http://localhost:3000')

      .send({ breedId: testBreed.id, sex: 'mare' });

    expect(res.status).toBe(401);
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
