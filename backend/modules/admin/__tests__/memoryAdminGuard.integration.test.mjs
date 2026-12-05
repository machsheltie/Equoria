/**
 * memoryAdminGuard.integration.test.mjs
 *
 * Equoria-tt62f.2 (Phase 3j Q-3J #1): the destructive memory-management APM
 * endpoints (`POST /api/v1/memory/cleanup` and `POST /api/v1/memory/gc`) were
 * retired and unmounted from `backend/app/routers.mjs`.
 *
 * This sentinel proves against the REAL mounted app that both routes stay
 * closed: unauthenticated requests fail at authRouter (401) and authenticated
 * callers (both non-admin and checked-in admin) receive 404.
 *
 * Real-DB integration test — no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
describe('INTEGRATION: memory-management admin guard (21S-8)', () => {
  // Equoria-vivsi: per-user CSRF binding. On authRouter the chain is
  // authenticateToken → csrfProtection → (route-level) requireRole('admin')
  // (routers.mjs:93,95; memoryManagementRoutes.mjs:196-199,263-266). CSRF
  // therefore validates BEFORE the admin guard runs, so a salt-bound token
  // would 403 on CSRF for ANY authenticated caller — masking the real
  // role-403 (non-admin) and breaking the admin 200/400 path entirely. We
  // mint a CSRF token bound to each user (forward their accessToken on the
  // GET so getCsrfToken's tryPopulateUserFromAccessCookie resolves req.user.id
  // — csrf.mjs:95-108) so the role guard is what the test actually exercises.
  let regularToken;
  let adminToken;
  let regularCsrf;
  let adminCsrf;

  beforeAll(async () => {
    const ts = Date.now();
    const regular = await createTestUser({
      username: `memory_regular_${ts}`,
      email: `memory_regular_${ts}@test.com`,
    });
    regularToken = regular.token;

    const admin = await createTestUser({
      username: `memory_admin_${ts}`,
      email: `memory_admin_${ts}@test.com`,
      role: 'admin',
    });
    adminToken = admin.token;
    // Equoria-n256i (owner ruling q289): admin tools need the emailed staff check-in.
    const adminDevice = await checkedInDeviceCookie(admin.user.id);

    regularCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${regularToken}`] });
    adminCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${adminToken}`, adminDevice] });
  }, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  afterAll(async () => {
    await cleanupTestData();
  }, 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  describe('POST /api/v1/memory/cleanup', () => {
    it('returns 401 when unauthenticated', async () => {
      // No CSRF/auth headers: authenticateToken (authRouter) 401s before
      // csrfProtection is reached, so no token is needed for this assertion.
      const res = await request(app).post('/api/v1/memory/cleanup').set('Origin', 'http://localhost:3000').send({});
      expect(res.status).toBe(401);
    });

    it('returns 404 for authenticated non-admin user (route retired)', async () => {
      const res = await request(app)
        .post('/api/v1/memory/cleanup')
        .set('Authorization', `Bearer ${regularToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', regularCsrf.cookieHeader)
        .set('X-CSRF-Token', regularCsrf.csrfToken)
        .send({ resourceTypes: ['all'] });
      expect(res.status).toBe(404);
    });

    it('returns 404 for checked-in admin user (route retired)', async () => {
      const res = await request(app)
        .post('/api/v1/memory/cleanup')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', adminCsrf.cookieHeader)
        .set('X-CSRF-Token', adminCsrf.csrfToken)
        .send({ resourceTypes: ['all'] });
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/v1/memory/gc', () => {
    it('returns 401 when unauthenticated', async () => {
      // No CSRF/auth headers: authenticateToken (authRouter) 401s before
      // csrfProtection is reached, so no token is needed for this assertion.
      const res = await request(app).post('/api/v1/memory/gc').set('Origin', 'http://localhost:3000').send({});
      expect(res.status).toBe(401);
    });

    it('returns 404 for authenticated non-admin user (route retired)', async () => {
      const res = await request(app)
        .post('/api/v1/memory/gc')
        .set('Authorization', `Bearer ${regularToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', regularCsrf.cookieHeader)
        .set('X-CSRF-Token', regularCsrf.csrfToken)
        .send({ force: false });
      expect(res.status).toBe(404);
    });

    it('returns 404 for checked-in admin user (route retired)', async () => {
      const res = await request(app)
        .post('/api/v1/memory/gc')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', adminCsrf.cookieHeader)
        .set('X-CSRF-Token', adminCsrf.csrfToken)
        .send({ force: false });
      expect(res.status).toBe(404);
    });
  });
});
