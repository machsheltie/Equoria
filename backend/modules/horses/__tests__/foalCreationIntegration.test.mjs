/**
 * Integration Test: Foal Creation API — Real Database
 *
 * Tests the POST /api/v1/horses/foals endpoint with real database operations.
 * No mocks — validates actual pregnancy initiation, parent validation, and
 * database persistence.
 *
 * UPDATED 2026-04-29 (B3, parent Equoria-3gqg) — feed-system redesign:
 * breeding no longer creates a foal Horse row immediately. The endpoint sets
 * the dam's pregnancy state (`inFoalSinceDate`, `pregnancySireId`,
 * `pregnancyFeedingsByTier`, leaving `lastBredDate` until foaling) and returns 200 with
 * `{ success, data: { pregnancyStarted, damId, sireId, foalDueDate } }`.
 * Foal materialisation happens 7 days later in the foaling job (B5) via
 * `foalingService.createFoalFromPregnancy()`. Tests that previously asserted
 * on `data.foal.*` are rewritten to assert the new pregnancy contract — the
 * behavioral coverage is the same (validation + persistence), but the
 * contract is delayed-foaling rather than instant-foal.
 *
 * Business rules tested:
 * - Pregnancy API: POST /api/v1/horses/foals accepts valid breeding data
 * - Request validation: name, breedId, sireId, damId, sex, healthStatus
 * - Database integration: dam pregnancy columns, breed validation, parent lookup
 * - Breeding system: sire and dam must exist to start a pregnancy
 * - Response handling: proper HTTP status codes and error messages
 */

import { describe, beforeAll, afterAll, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import bcrypt from 'bcryptjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createFoalFromPregnancy } from '../../../modules/horses/services/foalingService.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
// Equoria-n7qa3: fail-loud scoped cleanup — a swallowed cleanup delete leaks
// fixtures into the canonical DB and trips downstream sentinels (CLAUDE.md §2).
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// This file plants a mare in foal for 8 days with a sire: a due mare. Suites that
// hold the game-wide lock exclusive run the foaling job over every due mare in
// the database, and time-back suites move Horse.inFoalSinceDate on every
// player's rows (modules/staff/services/timeBackRules.mjs); either would foal or
// un-due this file's mare mid-test. It takes the game-wide suite lock in shared
// mode first and releases it last. It changes nothing game-wide, so other shared
// holders run alongside it (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

// Import the real app — no mocks
const app = (await import('../../../app.mjs')).default;

describe('INTEGRATION: Foal Creation API — Real Database', () => {
  let __csrf__;

  const cleanup = createCleanupTracker();
  let testUser;
  let testBreed;
  let testSire;
  let testDam;
  let authToken;
  const createdFoalIds = [];
  // Equoria-zalyb: horse names are capped at 40 characters, and these fixture
  // names are PLAYER-SUPPLIED payloads on POST /horses/foals, so they must fit
  // the same rule a player's name does. Two random segments (17 characters) keep
  // every `<Prefix>_${ts}` below the cap while staying collision-free.
  const ts = `${randomBytes(4).toString('hex')}_${randomBytes(4).toString('hex')}`;

  beforeAll(async () => {
    // Create a real user in the database
    // rounds=1: fast in tests; password is never verified (JWT generated directly)
    const hashedPassword = await bcrypt.hash('TestPassword123!', 1);
    // FK-order scoped cleanup (Equoria-n7qa3). Horse.userId is onDelete:Restrict
    // (schema:282): every foal/parent horse owned by testUser must be deleted
    // BEFORE the user, or the user delete throws. Tasks read the live
    // createdFoalIds / parent ids at run() time. Fail-loud: any failure reds
    // afterAll so a real leak is fixed at source rather than swallowed.
    cleanup.add(
      () => prisma.foalDevelopment.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'foalDevelopment(foals)',
    );
    cleanup.add(
      () => prisma.foalActivity.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'foalActivity(foals)',
    );
    cleanup.add(
      () => prisma.groomAssignment.deleteMany({ where: { foalId: { in: createdFoalIds } } }),
      'groomAssignment(foals)',
    );
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: createdFoalIds } } }), 'foalHorses');
    // Parent horses (sire + dam) — also owned by testUser, delete before the user.
    cleanup.add(
      () => prisma.horse.deleteMany({ where: { id: { in: [testSire?.id, testDam?.id].filter(Boolean) } } }),
      'parentHorses',
    );
    // Do NOT delete the shared "Thoroughbred" breed — other suites use it.
    cleanup.add(() => prisma.groom.deleteMany({ where: { userId: testUser.id } }), 'groom(user)');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUser.id } }), 'user');

    testUser = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `foalcreation_user_${ts}`,
        email: `foalcreation_${ts}@example.com`,
        password: hashedPassword,
        firstName: 'FoalCreation',
        lastName: 'Tester',
        money: 10000,
      },
    });

    // Generate a JWT token for the real user
    authToken = generateTestToken({ id: testUser.id, role: 'user' });

    // Per-user CSRF binding (Equoria-plw0h): the POST /api/v1/horses/foals
    // mutations authenticate via authToken, so their sessionIdentifier resolves
    // to testUser.id. Issue the CSRF token under the same identifier (pass the
    // access cookie) or doubleCsrf 403s the legitimate breeding requests.
    __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });

    // Use a real breed name that has a profile in the DB breed cache. The
    // post-309-breeds refactor requires every breed in the DB to have
    // a matching JSON profile — random synthetic breed names no longer
    // work, so we upsert the canonical "Thoroughbred" for this suite.
    testBreed = await prisma.breed.upsert({
      where: { name: 'Thoroughbred' },
      update: {},
      create: {
        name: 'Thoroughbred',
        description: 'Thoroughbred (shared across integration suites)',
      },
    });

    // Create a real sire (adult stallion)
    const fiveYearsAgo = gameCalendarDate(new Date(), -5 * 7);
    testSire = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `FoalTestSire_${ts}`,
        sex: 'Stallion',
        dateOfBirth: fiveYearsAgo,
        age: 5,
        breedId: testBreed.id,
        userId: testUser.id,
        bondScore: 80,
        healthStatus: 'Good',
        lastFedDate: new Date(), // healthy by default so happy-path tests pass
        epigeneticModifiers: { positive: ['resilient'], negative: [], hidden: [] },
      }),
    });

    // Create a real dam (adult mare)
    const fourYearsAgo = gameCalendarDate(new Date(), -4 * 7);
    testDam = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `FoalTestDam_${ts}`,
        sex: 'Mare',
        dateOfBirth: fourYearsAgo,
        age: 4,
        breedId: testBreed.id,
        userId: testUser.id,
        bondScore: 70,
        healthStatus: 'Good',
        lastFedDate: new Date(), // healthy by default so happy-path tests pass
        epigeneticModifiers: { positive: ['calm'], negative: [], hidden: [] },
      }),
    });
  }, 120000);

  /**
   * Reset the dam's pregnancy state between tests so each `it()` block can
   * cleanly start a fresh pregnancy. The previous shape created a fresh foal
   * row each time and tracked it via `createdFoalIds`; now there are no foal
   * rows to clean up between tests, but the dam carries forward state.
   */
  async function resetDamPregnancy() {
    if (!testDam) {
      return;
    }
    await prisma.horse.update({
      where: { id: testDam.id },
      data: {
        inFoalSinceDate: null,
        pregnancySireId: null,
        pregnancyFeedingsByTier: {},
        lastBredDate: null,
        pendingFoalName: null,
      },
    });
  }

  // 120s — DB operations can be slow under full-suite --runInBand load.
  afterAll(() => cleanup.run(), 120000);

  it('should start a pregnancy and persist dam in-foal state in the database', async () => {
    await resetDamPregnancy();

    const foalData = {
      name: `IntegrationFoal_${ts}`,
      breedId: testBreed.id,
      sireId: testSire.id,
      damId: testDam.id,
      sex: 'Filly',
      healthStatus: 'Good',
    };

    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send(foalData)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toBeTruthy();
    expect(response.body.data.pregnancyStarted).toBe(true);
    expect(response.body.data.damId).toBe(testDam.id);
    expect(response.body.data.sireId).toBe(testSire.id);
    expect(response.body.data.foalDueDate).toBeTruthy();

    // No foal row yet — foaling job (B5) materialises the foal at +7 days.
    const foalCount = await prisma.horse.count({ where: { damId: testDam.id } });
    expect(foalCount).toBe(0);

    // Dam's pregnancy state is persisted.
    const dbDam = await prisma.horse.findUnique({ where: { id: testDam.id } });
    expect(dbDam.inFoalSinceDate).toBeTruthy();
    expect(dbDam.pregnancySireId).toBe(testSire.id);
    expect(dbDam.pregnancyFeedingsByTier).toEqual({});
    // Equoria-kvire (BF-06): mare cooldown starts at foaling, not conception.
    expect(dbDam.lastBredDate).toBeNull();

    // Wjxw: pendingFoalName must be persisted so the foaling job can honour
    // caller intent at delivery time. Equoria-5nwwf (owner ruling 2026-10-20):
    // the foal's breed is NOT caller intent — it is the parents' breed — and
    // Equoria-ry8lk dropped the pendingFoalBreedId column that once held it.
    expect(dbDam.pendingFoalName).toBe(foalData.name);
  });

  it('should reject a second pregnancy while the mare is already in foal', async () => {
    await resetDamPregnancy();

    const foalData = {
      name: `EpigeneticFoal_${ts}`,
      breedId: testBreed.id,
      sireId: testSire.id,
      damId: testDam.id,
      sex: 'Colt',
      healthStatus: 'Good',
    };

    // First pregnancy succeeds.
    const first = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send(foalData)
      .expect(200);
    expect(first.body.data.pregnancyStarted).toBe(true);

    // Second attempt while mare is in foal must be rejected.
    const second = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send(foalData)
      .expect(400);
    expect(second.body.success).toBe(false);
    // Equoria-mhdul: after the new cooldown guard lands, the second attempt
    // is rejected either by the cooldown guard (daysSinceLastBred=0 < 7) or
    // the in-foal advisory check, whichever fires first. Both produce 400.
    expect(second.body.message).toBeTruthy();

    // Still no foal row.
    const foalCount = await prisma.horse.count({ where: { damId: testDam.id } });
    expect(foalCount).toBe(0);
  });

  it('should reject foal creation when sireId or damId is missing', async () => {
    await resetDamPregnancy();

    // Missing sireId
    await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ name: 'TestFoal', breedId: testBreed.id, damId: testDam.id })
      .expect(400);

    // Missing damId
    await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ name: 'TestFoal', breedId: testBreed.id, sireId: testSire.id })
      .expect(400);
  });

  it('should return 404 when sire does not exist', async () => {
    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({
        name: `MissingSireFoal_${ts}`,
        breedId: testBreed.id,
        sireId: 999999,
        damId: testDam.id,
        sex: 'Colt',
      })
      .expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toContain('Sire');
  });

  it('should return 404 when dam does not exist', async () => {
    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({
        name: `MissingDamFoal_${ts}`,
        breedId: testBreed.id,
        sireId: testSire.id,
        damId: 999998,
        sex: 'Filly',
      })
      .expect(404);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toContain('Dam');
  });

  it('should accept valid breeding payload and return 200 pregnancy-started', async () => {
    await resetDamPregnancy();

    const validFoalData = {
      name: `ValidStructureFoal_${ts}`,
      breedId: testBreed.id,
      sireId: testSire.id,
      damId: testDam.id,
      sex: 'Colt',
      healthStatus: 'Good',
    };

    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send(validFoalData)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data).toHaveProperty('pregnancyStarted', true);
    expect(response.body.data).toHaveProperty('damId', testDam.id);
    expect(response.body.data).toHaveProperty('sireId', testSire.id);
    expect(response.body.data).toHaveProperty('foalDueDate');
  });

  it('should require authentication', async () => {
    await request(app)
      .post('/api/v1/horses/foals')
      .set('Origin', 'http://localhost:3000')
      .send({
        name: 'UnauthFoal',
        breedId: testBreed.id,
        sireId: testSire.id,
        damId: testDam.id,
        sex: 'Filly',
      })
      .expect(401);
  });

  // ── Health gate (Equoria-2e7e) ──────────────────────────────────────────────
  // Owner ruling 2026-10-23 (Equoria-u0jop): never fed is Bad health, and Bad
  // blocks breeding. Old contract: the refusal said "critical health".

  it('should return 400 when sire is in Bad health (never fed and vetted 25 days ago)', async () => {
    await resetDamPregnancy();
    await prisma.horse.update({
      where: { id: testSire.id },
      data: { lastFedDate: null, lastVettedDate: gameCalendarDate(new Date(), -25) },
    });

    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({
        name: `HealthGateFoal_${ts}`,
        breedId: testBreed.id,
        sireId: testSire.id,
        damId: testDam.id,
        sex: 'Filly',
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toMatch(/Bad health/);

    // Restore sire for subsequent tests
    await prisma.horse.update({
      where: { id: testSire.id },
      data: { lastFedDate: new Date(), lastVettedDate: gameCalendarDate() },
    });
  });

  it('should return 400 when dam is in Bad health (never fed and vetted 25 days ago)', async () => {
    await resetDamPregnancy();
    await prisma.horse.update({
      where: { id: testDam.id },
      data: { lastFedDate: null, lastVettedDate: gameCalendarDate(new Date(), -25) },
    });

    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({
        name: `HealthGateFoal_${ts}`,
        breedId: testBreed.id,
        sireId: testSire.id,
        damId: testDam.id,
        sex: 'Filly',
      })
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.message).toMatch(/Bad health/);

    // Restore dam health and pregnancy state for subsequent tests
    await prisma.horse.update({
      where: { id: testDam.id },
      data: {
        lastFedDate: new Date(),
        lastVettedDate: gameCalendarDate(),
        inFoalSinceDate: null,
        pregnancySireId: null,
      },
    });
  });

  // ── Equoria-wjxw: pendingFoalName persistence ───────────────────────────────

  it('should persist pendingFoalName on the dam after createFoal and store no foal breed (Equoria-5nwwf)', async () => {
    await resetDamPregnancy();

    const pendingName = `PendingFoal_${ts}`;
    const response = await request(app)
      .post('/api/v1/horses/foals')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({ name: pendingName, breedId: testBreed.id, sireId: testSire.id, damId: testDam.id })
      .expect(200);

    expect(response.body.success).toBe(true);

    const dbDam = await prisma.horse.findUnique({ where: { id: testDam.id } });
    expect(dbDam.pendingFoalName).toBe(pendingName);
  });

  it('should create the foal with the pending name and the parents breed when foaling job runs', async () => {
    await resetDamPregnancy();

    const pendingName = `StarfireFoal_${ts}`;

    // Set dam in foal state with pending intent fields (simulates createFoal having been called)
    await prisma.horse.update({
      where: { id: testDam.id },
      data: {
        inFoalSinceDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        pregnancySireId: testSire.id,
        pregnancyFeedingsByTier: {},
        pendingFoalName: pendingName,
      },
    });

    // Call createFoalFromPregnancy directly, passing the pending values as the job would
    const snapshot = await prisma.horse.findUnique({ where: { id: testDam.id } });
    const { foal } = await createFoalFromPregnancy({
      damId: testDam.id,
      options: {
        damSnapshot: snapshot,
        name: snapshot.pendingFoalName ?? undefined,
        userId: testUser.id,
        skipDamReset: true,
      },
    });
    createdFoalIds.push(foal.id);

    expect(foal.name).toBe(pendingName);
    expect(foal.breedId).toBe(testBreed.id);
  });

  it('should create the foal as `unnamed` and with the dam breed when pending fields are null', async () => {
    await resetDamPregnancy();

    // Set dam in foal state with no pending intent (nulls)
    await prisma.horse.update({
      where: { id: testDam.id },
      data: {
        inFoalSinceDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        pregnancySireId: testSire.id,
        pregnancyFeedingsByTier: {},
        pendingFoalName: null,
      },
    });

    // Call createFoalFromPregnancy directly — undefined options fall back to defaults
    const snapshot = await prisma.horse.findUnique({ where: { id: testDam.id } });
    const { foal } = await createFoalFromPregnancy({
      damId: testDam.id,
      options: {
        damSnapshot: snapshot,
        name: snapshot.pendingFoalName ?? undefined,
        userId: testUser.id,
        skipDamReset: true,
      },
    });
    createdFoalIds.push(foal.id);

    // Equoria-4fnro (OWNER RULING 2026-09-14): a foal nobody named is born
    // 'unnamed' and stays so until the player names her. This used to assert
    // `<Dam> Foal`, a generated name that read like somebody's choice.
    expect(foal.name).toBe('unnamed');
    expect(foal.breedId).toBe(testDam.breedId);
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
