/**
 * Horse id path and body parameters stay inside the Postgres Int range (Equoria-yqii4).
 *
 * GET /api/v1/horses/:horseId/competition-history and POST /api/v1/horses/:id/stud-listing
 * (studFee) accepted any positive integer, so a value above 2147483647 reached
 * Prisma and the route answered 500. (POST /horses/foals once had a stableId case
 * here; the Stable record and Horse.stableId were retired, Equoria-2o4x.)
 * Real Express app, real DB.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import { createTestUser, createTestHorse, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const ORIGIN = 'http://localhost:3000';

async function postWithCsrf(path, body, token) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN });
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const overMax = '2147483648';
const maxInt = 2147483647;
// The 1.5 GB resident-memory guard is the shared one (tests/config/memoryGuard.mjs, loaded by
// tests/setup.mjs). It guards the laptop and skips on CI, where a coverage-instrumented worker
// legitimately sits above 1.5 GB (Equoria-8eloy); a private copy here failed these cases on CI.

afterAll(async () => {
  await cleanupTestData();
});

describe('horse id Int range (Equoria-yqii4)', () => {
  it('GET /horses/:horseId/competition-history answers 400 above the Int max', async () => {
    const { token } = await createTestUser({});
    const res = await request(app)
      .get(`/api/v1/horses/${overMax}/competition-history`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000');
    expect(res.status).toBe(400);
  });

  it('GET /horses/:horseId/competition-history does not reject the Int max', async () => {
    const { token } = await createTestUser({});
    const res = await request(app)
      .get(`/api/v1/horses/${maxInt}/competition-history`)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000');
    expect(res.status).not.toBe(400);
  });

  it('POST /horses/:id/stud-listing answers 400 for a studFee above the Int max', async () => {
    const { user, token } = await createTestUser({});
    const stallion = await createTestHorse({ name: `StudIntRange_${Date.now()}`, userId: user.id, sex: 'Stallion' });
    const res = await postWithCsrf(`/api/v1/horses/${stallion.id}/stud-listing`, { studFee: Number(overMax) }, token);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('studFee must be a non-negative integer');
  });
});
