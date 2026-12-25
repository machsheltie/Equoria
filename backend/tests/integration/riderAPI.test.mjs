/**
 * Old contract: hire by private offer ID. Q-DESK-873 B: hire by shared pool rider ID.
 *
 * Rider API Integration Tests
 * Tests for the shared rider pool and assignment workflow.
 *
 * Test Coverage:
 * - GET /api/v1/riders/free-agents
 * - POST /api/v1/riders/free-agents/hire
 * - GET /api/v1/riders/user/:userId
 * - GET /api/v1/riders/assignments
 * - POST /api/v1/riders/assignments
 * - DELETE /api/v1/riders/assignments/:id
 * - DELETE /api/v1/riders/:id/dismiss
 * - Authentication requirements
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { createTestUser, createTestHorse, cleanupTestData } from '../helpers/testAuth.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import app from '../../app.mjs';

import { fetchCsrf } from '../helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../__tests__/helpers/failLoudCleanup.mjs';
import { hire, makeWaitingRider } from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { staffLevelFee } from '../../constants/staffLevels.mjs';

const cleanup = createCleanupTracker();
// Riders dismissed into the hire pool (q177): no userId, so tracked by id for cleanup.
const pooledRiderIds = [];

describe('🏇 INTEGRATION: Rider API', () => {
  // Equoria-rnbzn: per-user CSRF binding — issued AFTER the auth token exists
  // (in the dependent beforeAll below) and bound to testUser by forwarding its
  // accessToken cookie on the issuance GET. Bound up front to the fallback
  // salt, the token would 403 against the resolved req.user.id on every
  // mutation.
  let __csrf__;

  let testUser;
  let authToken;
  let testHorse;

  beforeAll(async () => {
    // Equoria-rnbzn: randomize the previously-fixed `_${Date.now()}` fixtures —
    // collision-free under parallel real-DB workers. Username stays within
    // [A-Za-z0-9_] 3-30 chars; email remains valid.
    const uid = randomBytes(6).toString('hex');
    const userData = await createTestUser({
      username: `testuser_rider_${uid}`,
      email: `rider_test_${uid}@test.com`,
      money: 20000,
      level: 5, // Room for the independent hire, roster, and assignment cases.
    });
    testUser = userData.user;
    authToken = userData.token;

    testHorse = await createTestHorse({
      userId: testUser.id,
      name: `TestHorse_rider_${uid}`,
    });

    __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });
  });

  afterAll(async () => {
    // Equoria-rnbzn: FK-ordered, fail-loud cleanup. Order matters because
    // Horse.userId is onDelete: Restrict (Equoria-v58ta) — the user delete
    // (in cleanupTestData) FAILS if any horse still references it. Delete the
    // user-scoped rider assignments + riders first (RiderAssignment.horseId is
    // Cascade, so they also fall when the tracked horse is removed by
    // cleanupTestData, but removing them up front keeps teardown order
    // explicit), then cleanupTestData() removes the tracked horse BEFORE the
    // user. All deletes are user-scoped, never a bare deleteMany. No silent
    // no-op catch arm: a cleanup failure must surface, not be swallowed.
    await prisma.riderAssignment.deleteMany({ where: { userId: testUser?.id ?? 'none' } });
    // A dismissed rider returns to the riders-for-hire pool with no userId (owner ruling
    // 2026-10-28, q177, Equoria-xlw03), so dismissed riders are also cleaned up by id.
    await prisma.rider.deleteMany({
      where: { OR: [{ userId: testUser?.id ?? 'none' }, { id: { in: pooledRiderIds } }] },
    });
    await cleanup.run();
    await cleanupTestData();
  });

  // ─── Authentication ─────────────────────────────────────────────────────────

  describe('Authentication', () => {
    it('should require auth for all rider endpoints', async () => {
      const endpoints = [
        { method: 'get', path: '/api/v1/riders/free-agents' },
        { method: 'get', path: '/api/v1/riders/assignments' },
      ];

      for (const ep of endpoints) {
        const res = await request(app)[ep.method](ep.path).set('Origin', 'http://localhost:3000');
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
      }
    });
  });

  // ─── Shared pool ─────────────────────────────────────────────────────────────

  describe('GET /api/v1/riders/free-agents', () => {
    it('should return the pool with a waiting rider', async () => {
      const waiting = await makeWaitingRider(cleanup, { starLevel: 'advanced' });
      const res = await request(app)
        .get('/api/v1/riders/free-agents?level=advanced&limit=100')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('riders');
      expect(Array.isArray(res.body.data.riders)).toBe(true);
      expect(res.body.data.riders.length).toBeGreaterThan(0);

      const rider = res.body.data.riders.find(row => row.id === waiting.id);
      expect(rider).toHaveProperty('id', waiting.id);
      expect(rider).toHaveProperty('firstName');
      // q282: the star level is a rider's only level (old contract: skillLevel).
      expect(rider).toHaveProperty('starLevel');
      expect(rider).not.toHaveProperty('skillLevel');
      expect(rider).toHaveProperty('weeklyRate');
    });

    it('shows the same waiting rider on successive reads', async () => {
      const waiting = await makeWaitingRider(cleanup, { starLevel: 'advanced' });
      const res1 = await request(app)
        .get('/api/v1/riders/free-agents?level=advanced&limit=100')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);
      const res2 = await request(app)
        .get('/api/v1/riders/free-agents?level=advanced&limit=100')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      const row1 = res1.body.data.riders.find(row => row.id === waiting.id);
      const row2 = res2.body.data.riders.find(row => row.id === waiting.id);
      expect(row1).toBeDefined();
      expect(row2).toEqual(row1);
    });
  });

  describe('POST /api/v1/riders/free-agents/hire', () => {
    it('should require riderId', async () => {
      const res = await request(app)
        .post('/api/v1/riders/free-agents/hire')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject non-existent riderId', async () => {
      const res = await request(app)
        .post('/api/v1/riders/free-agents/hire')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({ riderId: 2147483647 });

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });

    it('should hire a rider and deduct correct cost', async () => {
      await prisma.user.update({ where: { id: testUser.id }, data: { money: 20000 } });
      const waiting = await makeWaitingRider(cleanup, { starLevel: 'advanced' });
      const res = await hire({ token: authToken }, waiting);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('rider');
      expect(res.body.data).toHaveProperty('cost');
      expect(res.body.data).toHaveProperty('remainingMoney');

      const expectedCost = staffLevelFee(waiting.starLevel);
      expect(res.body.data.cost).toBe(expectedCost);
      expect(res.body.data.remainingMoney).toBe(20000 - expectedCost);
    });

    it('should reject hiring with insufficient funds', async () => {
      // Set user to near-zero
      await prisma.user.update({ where: { id: testUser.id }, data: { money: 1 } });

      const waiting = await makeWaitingRider(cleanup);
      const res = await hire({ token: authToken }, waiting);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toContain('Insufficient funds');

      // Restore funds
      await prisma.user.update({ where: { id: testUser.id }, data: { money: 20000 } });
    });
  });

  // ─── User Riders ─────────────────────────────────────────────────────────────

  describe('GET /api/v1/riders/user/:userId', () => {
    it('should return hired riders for the authenticated user', async () => {
      const waiting = await makeWaitingRider(cleanup);
      expect((await hire({ token: authToken }, waiting)).status).toBe(201);
      const res = await request(app)
        .get(`/api/v1/riders/user/${testUser.id}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);

      const rider = res.body.data.find(row => row.id === waiting.id);
      expect(rider).toHaveProperty('name');
      // q282: the star level is a rider's only level (old contract: skillLevel).
      expect(rider).toHaveProperty('starLevel');
      expect(rider).not.toHaveProperty('skillLevel');
      expect(rider).toHaveProperty('weeklyRate');
    });

    it('should return 404 when userId does not match authenticated user', async () => {
      const res = await request(app)
        .get('/api/v1/riders/user/different-user-id')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  // ─── Assignments ─────────────────────────────────────────────────────────────

  // Equoria-4kp53: consolidated end-to-end workflow. Previously this
  // describe spread the hire → assign → list → unassign → dismiss flow
  // across 5 separate `it()` blocks sharing mutable `hiredRiderId` /
  // `assignmentId`. That structure breaks under Jest --randomize because
  // the dismiss step in test 5 deletes the rider used by earlier tests,
  // and the assignment id from test 1 is consumed in test 4. Collapsing
  // to a single `it()` makes the sequencing explicit and removes shared
  // state between tests entirely.
  describe('Rider Assignment Workflow (sequential)', () => {
    it('hires → assigns → rejects double-assign → lists → unassigns → dismisses', async () => {
      // Ensure user has money
      await prisma.user.update({ where: { id: testUser.id }, data: { money: 20000 } });

      const waiting = await makeWaitingRider(cleanup);
      const hireRes = await hire({ token: authToken }, waiting);
      expect(hireRes.status).toBe(201);
      const hiredRiderId = hireRes.body.data.rider.id;

      // Assign
      const assignRes = await request(app)
        .post('/api/v1/riders/assignments')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({ riderId: hiredRiderId, horseId: testHorse.id });

      expect(assignRes.status).toBe(201);
      expect(assignRes.body.success).toBe(true);
      expect(assignRes.body.data).toHaveProperty('id');
      expect(assignRes.body.data.riderId).toBe(hiredRiderId);
      expect(assignRes.body.data.horseId).toBe(testHorse.id);
      const assignmentId = assignRes.body.data.id;

      // Reject double-assign
      const dupRes = await request(app)
        .post('/api/v1/riders/assignments')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({ riderId: hiredRiderId, horseId: testHorse.id });
      expect(dupRes.status).toBe(400);
      expect(dupRes.body.success).toBe(false);
      expect(dupRes.body.message).toContain('already assigned');

      // List
      const listRes = await request(app)
        .get('/api/v1/riders/assignments')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.success).toBe(true);
      expect(Array.isArray(listRes.body.data)).toBe(true);

      // Unassign
      const unassignRes = await request(app)
        .delete(`/api/v1/riders/assignments/${assignmentId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken);
      expect(unassignRes.status).toBe(200);
      expect(unassignRes.body.success).toBe(true);

      // Dismiss
      const dismissRes = await request(app)
        .delete(`/api/v1/riders/${hiredRiderId}/dismiss`)
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken);
      pooledRiderIds.push(hiredRiderId);
      expect(dismissRes.status).toBe(200);
      expect(dismissRes.body.success).toBe(true);
    });
  });

  // ─── Validation ──────────────────────────────────────────────────────────────

  describe('Validation', () => {
    it('should reject assignment with invalid riderId', async () => {
      const res = await request(app)
        .post('/api/v1/riders/assignments')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({ riderId: 'abc', horseId: testHorse.id });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should reject assignment with invalid horseId', async () => {
      const res = await request(app)
        .post('/api/v1/riders/assignments')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .send({ riderId: 1, horseId: 'abc' });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
