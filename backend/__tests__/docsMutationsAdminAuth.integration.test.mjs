/**
 * 🔒 API-documentation mutations — public-write removal + runtime admin
 *     mutation retirement (Equoria-7osu4, Equoria-tt62f.3)
 *
 * Equoria-7osu4 removed the public POST mutations from `/api/docs/*`.
 * Equoria-tt62f.3 (Phase 3j Q-3J #1) retired the runtime admin mutation
 * handlers (`POST /api/v1/admin/docs/{generate,endpoints,schemas}`) as well:
 *   - Public `POST /api/docs/{generate,endpoints,schemas}` → 404.
 *   - Anonymous / non-admin `POST /api/v1/admin/docs/*` → rejected at the
 *     adminRouter auth/role gate (401/403).
 *   - Checked-in admin `POST /api/v1/admin/docs/{generate,endpoints,schemas}`
 *     → 404 (handlers retired; no runtime disk writes to swagger.yaml).
 *   - Served `GET /api-docs/swagger.json` stays intact.
 *   - The read pages `GET /api/docs/{health,metrics,validation,coverage,analytics}`
 *     were removed by owner ruling Q-DESK-510 A (Equoria-xfzxz) and answer 404;
 *     the coverage trend they reported is read from apiDocumentationService.
 *
 * No mocks. Real Express app, real DB, real JWT, real CSRF.
 */

import request from 'supertest';
import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from './helpers/deleteUsersInLockOrder.mjs';
import { checkedInDeviceCookie } from '../tests/helpers/staffDeviceFixture.mjs';
import { getDocumentationCoverageTrend } from '../services/apiDocumentationService.mjs';

const ORIGIN = 'http://localhost:3000';
const adminGenerate = '/api/v1/admin/docs/generate';
const adminEndpoints = '/api/v1/admin/docs/endpoints';
const adminSchemas = '/api/v1/admin/docs/schemas';

describe('API-documentation mutation access control (Equoria-7osu4)', () => {
  let admin;
  let adminToken;
  let adminDevice;
  let member;
  let memberToken;
  const ts = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}`;
  const cleanup = createCleanupTracker();

  // Scoped, fail-loud cleanup — deletes only the users this suite made.
  cleanup.add(() => deleteUsersInLockOrder([admin?.id, member?.id].filter(Boolean)), 'user');

  beforeAll(async () => {
    const pw = await bcrypt.hash('AdminPassword123!', 1);
    admin = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `7osu4_admin_${ts}`,
        email: `7osu4_admin_${ts}@example.com`,
        password: pw,
        firstName: 'TestFixture-7osu4',
        lastName: 'Admin',
        role: 'admin',
      },
    });
    member = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `7osu4_member_${ts}`,
        email: `7osu4_member_${ts}@example.com`,
        password: pw,
        firstName: 'TestFixture-7osu4',
        lastName: 'Member',
        role: 'user',
      },
    });
    adminToken = generateTestToken({ id: admin.id, role: 'admin' });
    // Equoria-n256i (owner ruling q289): admin tools need the emailed staff check-in.
    adminDevice = await checkedInDeviceCookie(admin.id);
    memberToken = generateTestToken({ id: member.id, role: 'user' });
  }, 120000);

  afterAll(async () => {
    await cleanup.run();
  }, 120000);

  // ─── Sentinel-positive: the PUBLIC write routes must be GONE ─────────────────
  // The critical assertion is that they are NOT 200/201 (the old defect): an
  // authenticated NON-admin can no longer mutate documentation on the public
  // surface. The deleted routes fall through to 404.

  it('public POST /api/docs/generate is removed (404), even with a valid token', async () => {
    const res = await request(app)
      .post('/api/docs/generate')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({});
    expect(res.status).not.toBe(200);
    expect(res.status).toBe(404);
  });

  it('public POST /api/docs/endpoints is removed (404), even with a valid token', async () => {
    const res = await request(app)
      .post('/api/docs/endpoints')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ method: 'POST', path: '/api/x', summary: 'X' });
    expect(res.status).not.toBe(201);
    expect(res.status).toBe(404);
  });

  it('public POST /api/docs/schemas is removed (404), even with a valid token', async () => {
    const res = await request(app)
      .post('/api/docs/schemas')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ name: 'X', schema: { type: 'object' } });
    expect(res.status).not.toBe(201);
    expect(res.status).toBe(404);
  });

  // ─── Admin routes reject anonymous + non-admin callers ──────────────────────

  it('anonymous POST /api/v1/admin/docs/generate is rejected by auth (401)', async () => {
    const csrf = await fetchCsrf(app, { origin: ORIGIN });
    const res = await request(app)
      .post(adminGenerate)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});
    expect(res.status).not.toBe(200);
    expect(res.status).toBe(401);
  });

  it('non-admin (valid JWT + CSRF) POST /api/v1/admin/docs/endpoints is forbidden (403)', async () => {
    const csrf = await fetchCsrf(app, { origin: ORIGIN });
    const res = await request(app)
      .post(adminEndpoints)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${memberToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ method: 'POST', path: '/api/x', summary: 'X' });
    // requireRole('admin') rejects the non-admin before the handler runs.
    expect(res.status).not.toBe(201);
    expect(res.status).toBe(403);
  });

  // ─── Retired admin mutations return 404 even for a checked-in admin (Equoria-tt62f.3) ─

  it('checked-in admin POST /api/v1/admin/docs/endpoints is retired (404)', async () => {
    const csrf = await fetchCsrf(app, {
      origin: ORIGIN,
      extraCookies: [`accessToken=${adminToken}`, adminDevice],
    });
    const res = await request(app)
      .post(adminEndpoints)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({
        method: 'GET',
        path: `/api/test/7osu4-${ts}`,
        summary: '7osu4 endpoint',
      });

    expect(res.status).toBe(404);
  });

  it('checked-in admin POST /api/v1/admin/docs/schemas is retired (404)', async () => {
    const csrf = await fetchCsrf(app, {
      origin: ORIGIN,
      extraCookies: [`accessToken=${adminToken}`, adminDevice],
    });
    const res = await request(app)
      .post(adminSchemas)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({
        name: `Schema7osu4_${ts}`,
        schema: { type: 'object', properties: { id: { type: 'string' } } },
      });

    expect(res.status).toBe(404);
  });

  it('checked-in admin POST /api/v1/admin/docs/generate is retired (404)', async () => {
    const csrf = await fetchCsrf(app, {
      origin: ORIGIN,
      extraCookies: [`accessToken=${adminToken}`, adminDevice],
    });
    const res = await request(app)
      .post(adminGenerate)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});

    expect(res.status).toBe(404);
  });

  // ─── Read endpoints and served OpenAPI JSON stay intact — no regression ─────

  it('GET /api-docs/swagger.json serves the OpenAPI spec (200)', async () => {
    const res = await request(app).get('/api-docs/swagger.json').set('Origin', ORIGIN);
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBeDefined();
    expect(res.body.paths).toBeDefined();
  });

  // Old contract: GET /api/docs/health was a kept read page (401 anonymous, 200
  // signed in). Owner ruling Q-DESK-510 A (2026-12-07, Equoria-xfzxz) removed the
  // five documentation report pages, so both callers now get the app's 404.
  it('public GET /api/docs/health is gone for an anonymous caller (404)', async () => {
    const res = await request(app).get('/api/docs/health').set('Origin', ORIGIN);
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
  });

  it('GET /api/docs/health is gone for a signed-in reader (404)', async () => {
    const res = await request(app)
      .get('/api/docs/health')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
  });

  // Old contract: read through GET /api/docs/analytics (removed with the other
  // report pages, Equoria-xfzxz). That page returned this service call's trend,
  // so the same honesty contract is pinned on the service.
  it('the documentation coverage trend is honest (computed from persisted snapshots, no fabricated literal)', async () => {
    // Equoria-zr9kl: trends are now derived from persisted coverage snapshots.
    // The shape is DB-state-dependent (the canonical DB may or may not already
    // hold >=2 snapshots), so assert the contract is internally CONSISTENT — the
    // crucial invariant is that any non-null direction is a REAL classification
    // (improving/declining/stable), never the old hard-coded 'stable'/'improving'
    // literal returned regardless of data. The dedicated seeded proof lives in
    // backend/modules/docs/__tests__/documentationCoverageTrend.integration.test.mjs.
    const trends = await getDocumentationCoverageTrend();
    expect(typeof trends.tracked).toBe('boolean');
    const validDirections = [null, 'improving', 'declining', 'stable'];
    expect(validDirections).toContain(trends.coverageTrend);
    expect(validDirections).toContain(trends.qualityTrend);
    if (trends.tracked === false) {
      expect(trends.coverageTrend).toBeNull();
      expect(trends.qualityTrend).toBeNull();
    } else {
      expect(trends.coverageTrend).not.toBeNull();
      expect(trends.qualityTrend).not.toBeNull();
    }
  });
});
