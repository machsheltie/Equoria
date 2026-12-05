/**
 * telemetryAdminGuard.integration.test.mjs
 *
 * Equoria-tt62f.2 (Phase 3j Q-3J #1): the enterprise APM telemetry mounts
 * `/api/v1/memory/*` and `/api/v1/optimization/*` were retired and unmounted
 * from `backend/app/routers.mjs` (Steward operational health continues via
 * `staffServerHealthController.mjs`).
 *
 * This sentinel proves against the REAL mounted app that every former read
 * telemetry path stays closed:
 *   - unauthenticated         → 401 (authRouter requires auth)
 *   - authenticated non-admin → 404 (route unmounted)
 *   - checked-in admin        → 404 (route unmounted)
 *
 * Real-DB integration test — no mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';

const ORIGIN = 'http://localhost:3000';

// Representative READ telemetry routes from the AC (status/resources/health/
// metrics + optimization metrics/performance). The fix is a mount-level gate,
// so any of these proves coverage of the whole mount; we assert several to
// prove the gate is on the MOUNT (not just one handler).
const memoryReadRoutes = [
  '/api/v1/memory/status',
  '/api/v1/memory/metrics',
  '/api/v1/memory/resources',
  '/api/v1/memory/health',
  '/api/v1/memory/alerts',
];

const optimizationReadRoutes = [
  '/api/v1/optimization/metrics',
  '/api/v1/optimization/performance',
  '/api/v1/optimization/compression-stats',
  '/api/v1/optimization/cache-analytics',
];

const allReadRoutes = [...memoryReadRoutes, ...optimizationReadRoutes];

describe('INTEGRATION: telemetry admin guard — read endpoints (Equoria-rvmse)', () => {
  let regularToken;
  let adminToken;
  let adminDevice;

  beforeAll(async () => {
    const ts = Date.now();
    const regular = await createTestUser({
      username: `telemetry_regular_${ts}`,
      email: `telemetry_regular_${ts}@test.com`,
    });
    regularToken = regular.token;

    const admin = await createTestUser({
      username: `telemetry_admin_${ts}`,
      email: `telemetry_admin_${ts}@test.com`,
      role: 'admin',
    });
    adminToken = admin.token;
    // Equoria-n256i (owner ruling q289): admin tools need the emailed staff check-in.
    adminDevice = await checkedInDeviceCookie(admin.user.id);
  }, 120000); // 120s — DB ops can be slow under full-suite --runInBand load

  afterAll(async () => {
    await cleanupTestData();
  }, 120000);

  describe('unauthenticated → 401 (sentinel: the mount still requires auth)', () => {
    it.each(allReadRoutes)('GET %s returns 401 without a token', async route => {
      const res = await request(app).get(route).set('Origin', ORIGIN);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });
  });

  describe('authenticated NON-admin → 404 (retired APM mounts stay closed — Equoria-tt62f.2)', () => {
    it.each(allReadRoutes)('GET %s returns 404 for a non-admin user', async route => {
      const res = await request(app).get(route).set('Origin', ORIGIN).set('Authorization', `Bearer ${regularToken}`);
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('checked-in admin → 404 (retired APM mounts stay closed — Equoria-tt62f.2)', () => {
    it.each(allReadRoutes)('GET %s returns 404 for a checked-in admin user', async route => {
      const res = await request(app)
        .get(route)
        .set('Origin', ORIGIN)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminDevice);
      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });
});
