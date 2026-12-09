/**
 * Horse id path and body parameters stay inside the Postgres Int range (Equoria-yqii4).
 *
 * GET /api/v1/horses/:horseId/competition-history, POST /api/v1/horses/:id/stud-listing
 * (studFee) and POST /api/v1/horses/foals (stableId) accepted any positive integer,
 * so a value above 2147483647 reached Prisma and the route answered 500.
 * Real Express app, real DB.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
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
const rssLimitBytes = 1.5 * 1024 * 1024 * 1024;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > rssLimitBytes) {
    throw new Error(`Memory guard: test process RSS ${rss} bytes exceeds 1.5 GB`);
  }
});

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

  it('POST /horses/foals answers 400 for a stableId above the Int max', async () => {
    const { token } = await createTestUser({});
    const res = await postWithCsrf('/api/v1/horses/foals', { stableId: Number(overMax) }, token);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toContain('Stable ID must be a positive integer');
  });
});
