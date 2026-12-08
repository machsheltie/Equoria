/**
 * Integration Test: Admin Cron API Routes — Real Database
 *
 * Tests admin API endpoints (manual trait trigger, foal listing, trait
 * definitions) using the real database.
 * No mocks — validates actual HTTP routing, admin auth, response structure,
 * and real database queries for foal listing.
 *
 * Endpoints tested (adminRouter is mounted at /api/v1/admin — backend/app.mjs):
 * - POST /api/v1/admin/traits/evaluate   — manual trait evaluation
 * - GET  /api/v1/admin/foals/development — foals in development period
 * - GET  /api/v1/admin/traits/definitions — trait definitions reference
 *
 * Old contract: this suite also read GET /admin/cron/status and started and
 * stopped the scheduler through POST /admin/cron/start and /stop. Owner ruling
 * q158 (Equoria-s6cd0): the job status moved to the Owner's Server Health
 * (modules/staff/__tests__/serverJobsAndConnectionsAuthz) and start/stop were
 * retired (404, __tests__/integration/retiredDuplicateRoutes).
 *
 * Auth tested:
 * - All endpoints require admin authentication (401 without token)
 *
 * Old contract: the admin ran the trait evaluation and read the trait
 * definitions. Owner ruling Q-DESK-509 A (2026-12-07, Equoria-p7g0n): both are
 * the Owner's alone, so those two cases run as the owner; the admin's refusal
 * is pinned in modules/admin/__tests__/ownerTraitToolsAuthz.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the trait evaluation
 * route over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, beforeAll, afterAll, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { traitRosterIds } from '../../modules/traits/rules/epigeneticTraits.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../tests/helpers/authHelper.mjs';
import bcrypt from 'bcryptjs';

import { fetchCsrf } from '../../tests/helpers/csrfHelper.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../tests/helpers/fixtureColor.mjs';
// Equoria-1ohys: fail-loud, scoped cleanup. The old afterAll wrapped its
// deletes in a swallowed empty catch arm + an outer try/catch console.warn, so
// a leaked foal/groom/user (Horse.userId onDelete:Restrict, schema:282) stayed
// hidden and could trip the canonical NULL-phenotype sentinel (Equoria-a429/lfj5).
import { createCleanupTracker } from '../helpers/failLoudCleanup.mjs';
import { checkedInDeviceCookie } from '../../tests/helpers/staffDeviceFixture.mjs';
import { testHorseData } from '../helpers/createTestHorse.mjs';

// Import the real app — no mocks
const app = (await import('../../app.mjs')).default;

describe('INTEGRATION: Admin Cron API Routes — Real Database', () => {
  const cleanup = createCleanupTracker();

  let adminUser;
  let adminToken;
  let adminDevice; // Equoria-n256i (owner ruling q289): admin tools need the staff check-in
  let ownerUser;
  let ownerToken;
  let ownerDevice;
  let ownerCsrf;
  let testFoal;
  const ts = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}`;

  beforeAll(async () => {
    // rounds=1: fast in tests; the password is never verified (JWT is generated
    // directly via generateTestToken). bcrypt rounds=10 can exceed 60s under
    // full-suite --runInBand load (cronJobs timeout, Equoria-v1qf follow-up).
    const hashedPassword = await bcrypt.hash('AdminPassword123!', 1);
    // Equoria-1ohys: register fail-loud, scoped cleanup. FK order: foal child
    // rows -> horse (Horse.userId onDelete:Restrict) -> groom -> user.
    cleanup.add(async () => {
      if (!testFoal) {
        return;
      }
      await prisma.foalDevelopment.deleteMany({ where: { foalId: testFoal.id } });
      await prisma.foalActivity.deleteMany({ where: { foalId: testFoal.id } });
      await prisma.groomAssignment.deleteMany({ where: { foalId: testFoal.id } });
      await prisma.horse.deleteMany({ where: { id: testFoal.id } });
    }, 'foal children + foal horse');
    cleanup.add(async () => {
      if (!adminUser) {
        return;
      }
      await prisma.groom.deleteMany({ where: { userId: adminUser.id } });
      await prisma.user.deleteMany({ where: { id: adminUser.id } });
    }, 'admin groom + user');
    cleanup.add(async () => {
      if (!ownerUser) {
        return;
      }
      await prisma.user.deleteMany({ where: { id: ownerUser.id } });
    }, 'owner user');

    adminUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `cron_admin_${ts}`,
        email: `cron_admin_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'CronAdmin',
        lastName: 'Tester',
        role: 'admin',
      },
    });

    // Generate a JWT token with admin role for the real user
    adminToken = generateTestToken({ id: adminUser.id, role: 'admin' });
    adminDevice = await checkedInDeviceCookie(adminUser.id);

    // Q-DESK-509 A: the trait tools are the Owner's alone.
    ownerUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `cron_owner_${ts}`,
        email: `cron_owner_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'CronOwner',
        lastName: 'Tester',
        role: 'owner',
      },
    });
    ownerToken = generateTestToken({ id: ownerUser.id, role: 'owner' });
    ownerDevice = await checkedInDeviceCookie(ownerUser.id);
    // Equoria-plw0h: per-user CSRF binding. The adminRouter mounts
    // authenticateToken BEFORE csrfProtection (backend/app/routers.mjs), so
    // on every admin mutation the CSRF sessionIdentifier resolves to
    // req.user.id. The token must therefore be ISSUED under that same
    // identity — fetched AFTER the owner's token exists, forwarding it as an
    // accessToken cookie so tryPopulateUserFromAccessCookie binds issuance
    // to ownerUser.id. An anonymous (salt-bound) token correctly 403s.
    ownerCsrf = await fetchCsrf(app, { extraCookies: [`accessToken=${ownerToken}`, ownerDevice] });

    // Create a real foal (age 0) so the foals/development endpoint has data
    testFoal = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `CronTestFoal_${ts}`,
        sex: 'Colt',
        dateOfBirth: new Date(),
        age: 0,
        userId: adminUser.id,
        bondScore: 65,
        epigeneticModifiers: { positive: [], negative: [], hidden: [] },
      }),
    });
  }, 120000); // 120s — bcrypt + two DB creates can be slow under full-suite load

  afterAll(() => cleanup.run(), 120000); // 120s — DB operations can be slow under full-suite --runInBand load

  describe('Admin API Endpoints', () => {
    it('should manually trigger trait evaluation', async () => {
      const response = await request(app)
        .post('/api/v1/admin/traits/evaluate')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', ownerCsrf.cookieHeader)
        .set('X-CSRF-Token', ownerCsrf.csrfToken);

      // Distinguish the rejecting middleware: a CSRF-binding regression must
      // surface as a CSRF defect, not fold into the generic status assertion.
      expect(response.body?.code).not.toBe('invalidCsrfToken');
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toContain('completed successfully');
    });

    it('should get foals in development from the real database', async () => {
      // The historical snake_case-Prisma-field bug in this route (bond_score
      // vs bondScore → Prisma validation error → 500) is fixed: the
      // controller now selects camelCase fields
      // (backend/modules/admin/controllers/adminController.mjs#getFoalDevelopment).
      // Assert the working contract unconditionally — a 500 here is a real
      // regression and must fail loudly, not be excused by a fallback branch.
      const response = await request(app)
        .get('/api/v1/admin/foals/development')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${adminToken}`)
        .set('Cookie', adminDevice)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('foals');
      expect(response.body.data).toHaveProperty('count');
      expect(Array.isArray(response.body.data.foals)).toBe(true);

      // Our test foal (age 0) should appear in the results
      const foalIds = response.body.data.foals.map(f => f.id);
      expect(foalIds).toContain(testFoal.id);

      // Verify the foal data structure
      const ourFoal = response.body.data.foals.find(f => f.id === testFoal.id);
      expect(ourFoal).toBeTruthy();
      expect(ourFoal.name).toBe(testFoal.name);
      expect(ourFoal.age).toBe(0);
    });

    // Old contract: the admin reference list answered the legacy { positive, negative, rare }
    // table (resilient, calm, intelligent, bold, nervous, legendaryBloodline ... with reveal
    // conditions and base chances). Owner ruling 2026-10-27 (q117) replaced the trait roster with
    // twenty traits, so it now answers those, and only those (Equoria-qw4kp).
    it('should get trait definitions: the twenty roster traits', async () => {
      const response = await request(app)
        .get('/api/v1/admin/traits/definitions')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${ownerToken}`)
        .set('Cookie', ownerDevice)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.data.map(trait => trait.name)).toEqual(traitRosterIds);
      for (const trait of response.body.data) {
        expect(trait).toHaveProperty('label');
        expect(trait).toHaveProperty('category', 'epigenetic');
        expect(trait).toHaveProperty('rarity');
        expect(trait).not.toHaveProperty('conflicts');
      }
      expect(response.body.data.map(trait => trait.name)).not.toContain('legendaryBloodline');
    });

    it('requires admin authentication — rejects missing token', async () => {
      await request(app).get('/api/v1/admin/foals/development').set('Origin', 'http://localhost:3000').expect(401);
    });

    it('requires admin role — rejects non-admin user', async () => {
      const regularToken = generateTestToken({ id: adminUser.id, role: 'user' });
      await request(app)
        .get('/api/v1/admin/foals/development')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${regularToken}`)
        .expect(403);
    }, 120000);
  });
});
