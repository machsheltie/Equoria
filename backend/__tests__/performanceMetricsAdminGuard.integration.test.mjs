/**
 * performanceMetricsAdminGuard.integration.test.mjs
 *
 * Equoria-xfqy4 (SECURITY P1) gated GET /api/v1/performance/metrics (process
 * uptime, node version, platform, arch, PID, memory usage and cache stats) to
 * admins: anonymous 401, non-admin 403, checked-in admin 200 with the payload.
 *
 * Old contract: that admin-only 200. New ruling (owner ruling 2026-10-28 q158,
 * Equoria-s6cd0): server memory and speed are the Owner's alone, and her
 * Steward's Office Server Health (GET /api/v1/staff/server-health, Equoria-brh8c,
 * pinned in payrollDiagnosticsAuthz.integration.test.mjs) already reports them,
 * so the route and its app-level mount were retired. Every caller, anonymous,
 * player or checked-in admin, now gets no payload; signed-in callers get the
 * app's JSON route-not-found 404.
 *
 * It still asserts that the lightweight PUBLIC health/readiness signals
 * (/health, /ready) stay unauthenticated: retiring the metrics mount must not
 * collaterally gate the liveness probes.
 *
 * Real-DB integration test, no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../app.mjs';
import { createTestUser, cleanupTestData } from '../tests/helpers/testAuth.mjs';
import { checkedInDeviceCookie } from '../tests/helpers/staffDeviceFixture.mjs';

const ORIGIN = 'http://localhost:3000';

const metricsRoute = '/api/v1/performance/metrics';
const publicHealthRoutes = ['/health', '/ready'];

describe('INTEGRATION: performance metrics route retired (Equoria-xfqy4, Equoria-s6cd0)', () => {
  let regularToken;
  let adminToken;
  let adminDevice; // Equoria-n256i (owner ruling q289): admin tools need the staff check-in

  beforeAll(async () => {
    const ts = Date.now();
    const regular = await createTestUser({
      username: `perfmetrics_regular_${ts}`,
      email: `perfmetrics_regular_${ts}@test.com`,
    });
    regularToken = regular.token;

    const admin = await createTestUser({
      username: `perfmetrics_admin_${ts}`,
      email: `perfmetrics_admin_${ts}@test.com`,
      role: 'admin',
    });
    adminToken = admin.token;
    adminDevice = await checkedInDeviceCookie(admin.user.id);
  }, 120000); // 120s — DB ops can be slow under full-suite --runInBand load

  afterAll(async () => {
    await cleanupTestData();
  }, 120000);

  describe('retired (q158, Equoria-s6cd0): nobody gets the payload', () => {
    it(`GET ${metricsRoute} gives an anonymous caller no payload`, async () => {
      const res = await request(app).get(metricsRoute).set('Origin', ORIGIN);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.data).toBeUndefined();
    });

    it(`GET ${metricsRoute} answers 404 to a signed-in player`, async () => {
      const res = await request(app)
        .get(metricsRoute)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${regularToken}`);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
    });

    it(`GET ${metricsRoute} answers 404 to a checked-in admin`, async () => {
      const res = await request(app)
        .get(metricsRoute)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminDevice);
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ success: false, message: 'Route not found' });
      expect(res.body.data).toBeUndefined();
    });
  });

  describe('lightweight public health/readiness remain public (AC: not collaterally gated)', () => {
    it.each(publicHealthRoutes)('GET %s returns 200 without a token', async route => {
      const res = await request(app).get(route).set('Origin', ORIGIN);
      // /health and /ready are intentionally unauthenticated liveness/readiness
      // probes. /ready may report 503 if the DB ping fails, but it must NEVER
      // be auth-gated (401/403) — that is the regression this asserts against.
      expect([200, 503]).toContain(res.status);
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(403);
    });
  });
});
