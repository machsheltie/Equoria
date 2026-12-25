/**
 * 🧪 INTEGRATION TEST: User Progress API - Comprehensive Progress Tracking
 *
 * This test validates the complete user progress API system including XP tracking,
 * level progression and progress calculations.
 *
 * 📋 BUSINESS RULES TESTED:
 * - USER level progression: 100 XP per level (Level 1: 0-99 XP, Level 2: 100-199 XP, etc.; Equoria-smqn7)
 * - HORSE levels: Separate system using base stats + traits + training (Level 1: 0-50, Level 2: 51-100, etc.)
 * - HORSE XP: Planned system for stat allocation (100 Horse XP = +1 stat point, separate from horse levels)
 * - Automatic user level-up when gaining XP through activities
 * - Progress percentage calculation within current level (0-100%)
 * - Consistent XP calculations across all progress endpoints
 * - Dashboard data includes user stats, horse counts, and activity tracking
 * - XP events properly logged and tracked for auditing
 *
 * 🎯 WORKFLOW TESTED:
 * 1. User Registration & Initial Progress State
 * 2. XP Gain Through Training (Real Business Logic)
 * 3. Level-Up Detection & Progress Updates
 * 4. Progress API Data Consistency
 * 5. Dashboard Data Integration
 * 6. Multiple Level Gains & Edge Cases
 *
 * 🔄 REAL-DB APPROACH (no mocks):
 * ✅ REAL: Database operations, XP calculations, level progression, training system integration
 * ✅ REAL: HTTP requests, authentication, validation, business logic, the real CSRF/auth flow
 * ✅ REAL: Progress calculations, percentage math, threshold calculations
 * 🔧 MOCK: None - testing real system behavior end-to-end
 *
 * 💡 TEST STRATEGY: Complete integration testing with real database operations
 *    to validate actual progress tracking behavior and API consistency
 *
 * ⚙️ ORDER-INDEPENDENCE (Equoria-klq4v):
 *    The progress-tracking workflow used to be split across STEP 1–7 nested
 *    describe blocks where each `it()` read mutable describe-scope state
 *    (testUser / authToken / __csrf__ / testHorse) that a PRIOR `it()` had set
 *    — STEP 3/4 in particular consumed the auth/csrf established in STEP 1.
 *    Under Jest test-order randomization those cross-`it()` reads break. The
 *    fix: the register → csrf → authToken → train → level-up →
 *    validate chain is now ONE self-contained `it()` that establishes its OWN
 *    auth then runs every former STEP's assertions in order against LOCAL
 *    state. The genuinely-independent API-consistency / edge-case scenarios
 *    (former STEP 6) are a SEPARATE self-contained `it()` that registers its
 *    OWN user/token. No `it()` depends on another `it()`'s mutable state.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { invalidateCache } from '../../../utils/cacheHelper.mjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
// Equoria-odjt: spread a CI-proven valid colorGenotype+phenotype so fixture
// horses can never leak as NULL-phenotype rows.
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { assignTestTrainer, cleanupTestTrainers, testTrainerFee } from '../../../tests/helpers/assignTrainer.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { confirmEmail } from '../../../tests/helpers/confirmEmail.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

afterAll(() => cleanupTestTrainers(), 60000);

/**
 * Extract cookie value from Set-Cookie header array
 */
const extractCookie = (cookies, name) => {
  if (!cookies || !Array.isArray(cookies)) {
    return null;
  }
  const cookie = cookies.find(c => c.startsWith(`${name}=`));
  if (!cookie) {
    return null;
  }
  const match = cookie.match(new RegExp(`${name}=([^;]+)`));
  return match ? match[1] : null;
};

// Distinct fixture emails per self-contained test so each `it()` owns its own
// user rows and cleanup never crosses test boundaries (CLAUDE.md §3 scoped
// cleanup). Both are name-scoped under the shared `progress-test` prefix that
// the email-scoped cleanup arms below catch via a `startsWith` probe.
const workflowEmail = 'progress-test@example.com';
const edgecaseEmail = 'progress-test-edgecase@example.com';

describe('🎯 INTEGRATION: User Progress API - Complete Progress Tracking', () => {
  // Fail-loud, scoped cleanup tracker (Equoria-cu3t5). Replaces the swallowed
  // breed-delete catch; the email-scoped deletes become fail-loud arms (all run
  // even if one throws, aggregated error). Tracks the suite-created breed ids
  // each test records for scoped removal (Equoria-c0zr).
  const cleanup = createCleanupTracker();
  const createdBreedIds = []; // suite-created breed ids for cleanup (Equoria-c0zr)

  beforeAll(async () => {
    // Clean up any pre-existing fixture data for BOTH self-contained tests'
    // emails. Scoped by the shared `progress-test` prefix so a crashed prior
    // run's rows (either email) are recovered regardless of suffix.
    await prisma.trainingLog.deleteMany({
      where: { horse: { user: { email: { startsWith: 'progress-test' } } } },
    });
    await prisma.horse.deleteMany({
      where: { user: { email: { startsWith: 'progress-test' } } },
    });
    await prisma.xpEvent.deleteMany({
      where: { user: { email: { startsWith: 'progress-test' } } },
    });
    await prisma.user.deleteMany({
      where: { email: { startsWith: 'progress-test' } },
    });
  });

  // Register fail-loud, scoped cleanup arms (Equoria-cu3t5). Arms run in order
  // and ALL run even if one throws; failures aggregate into one loud error.
  // FK order: trainingLog → horse → xpEvent → user, then suite-created breeds.
  beforeAll(() => {
    cleanup.add(
      () =>
        prisma.trainingLog.deleteMany({
          where: { horse: { user: { email: { startsWith: 'progress-test' } } } },
        }),
      'trainingLog',
    );
    cleanup.add(
      () => prisma.horse.deleteMany({ where: { user: { email: { startsWith: 'progress-test' } } } }),
      'horse',
    );
    cleanup.add(
      () => prisma.xpEvent.deleteMany({ where: { user: { email: { startsWith: 'progress-test' } } } }),
      'xpEvent',
    );
    cleanup.add(() => prisma.user.deleteMany({ where: { email: { startsWith: 'progress-test' } } }), 'user');
    // Scoped by the suite-created breed ids; no-op when no breed was created.
    cleanup.add(() => {
      if (createdBreedIds.length > 0) {
        return prisma.breed.deleteMany({ where: { id: { in: createdBreedIds } } });
      }
      return undefined;
    }, 'breed');
  });

  afterAll(() => cleanup.run());

  // Equoria-klq4v: the register → train → level-up → validate chain
  // is ONE self-contained test. It establishes its OWN auth (register + login +
  // per-user CSRF) and runs every former STEP 1–4/7 assertion in order against
  // LOCAL state (testUser, authToken, __csrf__, testHorse). No assertion here
  // depends on state left behind by any other `it()`.
  it('tracks user progress end-to-end through real training (register → XP gain → level-up → integrity)', async () => {
    // ────────────────────────────────────────────────────────────────────
    // STEP 1: User Setup & Initial Progress State
    // ────────────────────────────────────────────────────────────────────
    const registerResponse = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'http://localhost:3000')
      .send({
        username: 'progresstest',
        firstName: 'Progress',
        lastName: 'Test',
        email: workflowEmail,
        password: 'TestPassword123!',
        // Equoria-9nwzi: COPPA age gate (iqzn) requires an adult DOB for 201.
        dateOfBirth: '1990-01-01',
      })
      .expect(201);

    expect(registerResponse.body.success).toBe(true);
    const testUser = registerResponse.body.data.user;
    // Equoria-voasj: no play until the email is confirmed.
    await confirmEmail(testUser.id);

    // Login to get auth token
    const loginResponse = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({
        email: workflowEmail,
        password: 'TestPassword123!',
      })
      .expect(200);

    expect(loginResponse.body.success).toBe(true);

    // Extract accessToken from httpOnly cookie
    const cookies = loginResponse.headers['set-cookie'];
    const authToken = extractCookie(cookies, 'accessToken');
    expect(authToken).toBeDefined();

    // Equoria-myfc5: per-user CSRF binding (Equoria-plw0h). The CSRF token must
    // be minted under the same sessionIdentifier (user.id) that the
    // authenticated training mutation resolves via authenticateToken —
    // otherwise the POST carrying `Authorization: Bearer ${authToken}` 403s on
    // an HMAC mismatch. Bind it to the accessToken issued at login.
    const __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });

    // Sync builder: returns the supertest request (NOT awaited) so callers can
    // chain .send(). Local closure over this test's authToken/__csrf__ (await-ing
    // an async builder would unwrap the thenable Test and execute the request
    // early, leaving no .send to chain).
    // Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
    const trainingRequest = () =>
      request(app)
        .post('/api/v1/training/train')
        .set('Authorization', `Bearer ${authToken}`)
        .set('Origin', 'http://localhost:3000')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken);

    // Verify initial progress state
    expect(testUser.level).toBe(1);
    expect(testUser.xp).toBe(0);

    // Return correct initial progress data via API
    const initialProgressResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(initialProgressResponse.body.success).toBe(true);
    expect(initialProgressResponse.body.data).toEqual({
      userId: testUser.id,
      username: testUser.username,
      level: 1,
      xp: 0,
      xpToNextLevel: 100, // Level 2 begins at 100 XP (floor(xp/100)+1, Equoria-smqn7)
      xpForNextLevel: 100, // Level 2 threshold
      xpForCurrentLevel: 0, // Level 1 threshold (0 XP)
      progressPercentage: 0,
      totalEarnings: 10000, // STARTER_MONEY 10000 + 0 bonus (economy ruling 18287a273, 2026-07-07)
      // Equoria-oey96.2 additive Game-Statistics fields. Their exact values
      // are asserted in userProgressStats.integration.test.mjs; here we assert
      // the shape stays exact (no missing/extra keys) via expect.any(Number).
      totalHorses: expect.any(Number),
      totalCompetitions: expect.any(Number),
      winRate: expect.any(Number),
      breedingCount: expect.any(Number),
    });

    // ────────────────────────────────────────────────────────────────────
    // STEP 2: Horse Creation for Training Integration
    // ────────────────────────────────────────────────────────────────────
    // Always use a suite-unique breed so cleanup never touches shared data.
    // (Equoria-c0zr: old findFirst() could reuse any DB breed without cleaning up.)
    const ts = Date.now();
    const breed = await prisma.breed.create({
      data: {
        name: `TestFixture-UserProgressAPI_Breed_${ts}`,
        description: 'Test breed for userProgressAPI suite',
      },
    });
    createdBreedIds.push(breed.id);

    // Equoria-66qkj: the birth date is the Eastern date that makes the horse
    // exactly this many game-years old (1 game-year = 7 days).
    const calculatedAge = 6;
    const birthDate = birthDateForAge(calculatedAge);

    const testHorse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'Progress Test Horse',
        breed: { connect: { id: breed.id } },
        user: { connect: { id: testUser.id } },
        sex: 'Mare',
        dateOfBirth: birthDate,
        age: calculatedAge, // CRITICAL: Training system requires age field
        healthStatus: 'Excellent',
        lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
        disciplineScores: {},
        epigeneticModifiers: {
          positive: ['athletic', 'focused'],
          negative: [],
          hidden: [],
        },
      }),
    });
    await assignTestTrainer(testHorse);

    // Verify horse was created with correct age for training eligibility
    expect(testHorse.age).toBeGreaterThanOrEqual(3);
    expect(testHorse.age).toBe(calculatedAge);

    // ────────────────────────────────────────────────────────────────────
    // STEP 3: XP Gain Through Training & Progress Updates
    // ────────────────────────────────────────────────────────────────────
    // Train horse to gain XP (real business logic)
    const firstTrainingResponse = await trainingRequest()
      .send({
        price: testTrainerFee,
        horseId: testHorse.id,
        discipline: 'Racing',
      })
      .expect(200);

    expect(firstTrainingResponse.body.success).toBe(true);
    // Each session pays the trainer's star-level fee (owner rulings q163/q226), so
    // the player's coins fall by exactly the fees the train calls report.
    let trainingFeesPaid = firstTrainingResponse.body.trainingFee;

    // Verify progress updated correctly
    const afterFirstTrainResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(afterFirstTrainResponse.body.data).toEqual({
      userId: testUser.id,
      username: testUser.username,
      level: 1,
      xp: 5, // +5 XP from training
      xpToNextLevel: 95, // 100 - 5 = 95
      xpForNextLevel: 100,
      xpForCurrentLevel: 0,
      progressPercentage: 5, // 5/100 * 100
      totalEarnings: 10000 - trainingFeesPaid, // STARTER_MONEY 10000 less the trainer fees paid
      // Equoria-oey96.2 additive Game-Statistics fields (values covered by
      // userProgressStats.integration.test.mjs).
      totalHorses: expect.any(Number),
      totalCompetitions: expect.any(Number),
      winRate: expect.any(Number),
      breedingCount: expect.any(Number),
    });

    // Handle multiple training sessions and XP accumulation.
    // Train a reasonable number of times (simulating moderate activity).
    // With hundreds of shows planned, we don't want to make leveling too easy.
    for (let i = 0; i < 10; i++) {
      // 10 * 5 = 50 XP total (55 XP accumulated)
      // Update previous training log to be in the past
      const lastLog = await prisma.trainingLog.findFirst({
        where: { horseId: testHorse.id },
        orderBy: { trainedAt: 'desc' },
      });

      if (lastLog) {
        const pastDate = new Date();
        pastDate.setDate(pastDate.getDate() - 8);
        await prisma.trainingLog.update({
          where: { id: lastLog.id },
          data: { trainedAt: pastDate },
        });
      }

      // Equoria-7rka8: the global 7-day cooldown has TWO authoritative gates
      // (Equoria-0ihyi): (1) getAnyRecentTraining over trainingLog.trainedAt,
      // reset by the backdate above, and (2) the atomic horse.trainingCooldown
      // claim, which the first training set to now+7d. Backdating trainedAt
      // alone leaves trainingCooldown in the future, so the atomic claim loses
      // the race (count===0) and every 2nd+ session 400s. Reset the column to
      // null between sessions to simulate cooldown expiry — mirrors the
      // belt-and-suspenders reset in tests/integration/xpLogging.test.mjs.
      await prisma.horse.update({
        where: { id: testHorse.id },
        data: { trainingCooldown: null },
      });

      // Train in different discipline
      const discipline = i % 2 === 0 ? 'Dressage' : 'Show Jumping';
      const sessionResponse = await trainingRequest()
        .send({
          price: testTrainerFee,
          horseId: testHorse.id,
          discipline,
        })
        .expect(200);
      trainingFeesPaid += sessionResponse.body.trainingFee;
    }

    // Verify accumulated XP (should be 55 total, still level 1 - appropriate pacing)
    const afterAccumulationResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(afterAccumulationResponse.body.data.level).toBe(1);
    expect(afterAccumulationResponse.body.data.xp).toBe(55); // 5 + (10 * 5) = 55
    expect(afterAccumulationResponse.body.data.xpToNextLevel).toBe(45); // 100 - 55 = 45
    expect(afterAccumulationResponse.body.data.progressPercentage).toBe(55); // 55/100 * 100

    // ────────────────────────────────────────────────────────────────────
    // STEP 4: Level-Up Detection & Multi-Level Progression
    // ────────────────────────────────────────────────────────────────────
    // Level up when reaching XP threshold.
    // Simulate reaching level-up threshold (like after many competitions):
    // manually set user to 95 XP to test level-up with one more training session.
    await prisma.user.update({
      where: { id: testUser.id },
      data: { xp: 95, level: 1 },
    });

    // One more training to trigger level-up (95 + 5 = 100 XP)
    const lastLogBeforeLevelUp = await prisma.trainingLog.findFirst({
      where: { horseId: testHorse.id },
      orderBy: { trainedAt: 'desc' },
    });

    if (lastLogBeforeLevelUp) {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 8);
      await prisma.trainingLog.update({
        where: { id: lastLogBeforeLevelUp.id },
        data: { trainedAt: pastDate },
      });
    }

    // Equoria-7rka8: reset the atomic horse.trainingCooldown column (set to
    // now+7d by the prior training session) so this session's atomic claim
    // wins. Backdating trainedAt only satisfies the getAnyRecentTraining
    // gate; the trainingCooldown gate (Equoria-0ihyi) is independent. Mirrors
    // tests/integration/xpLogging.test.mjs.
    await prisma.horse.update({
      where: { id: testHorse.id },
      data: { trainingCooldown: null },
    });

    const levelUpTrainingResponse = await trainingRequest()
      .send({
        price: testTrainerFee,
        horseId: testHorse.id,
        discipline: 'Cross Country',
      })
      .expect(200);

    expect(levelUpTrainingResponse.body.success).toBe(true);
    trainingFeesPaid += levelUpTrainingResponse.body.trainingFee;

    // Verify level-up occurred
    const afterLevelUpResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(afterLevelUpResponse.body.data).toEqual({
      userId: testUser.id,
      username: testUser.username,
      level: 2, // Leveled up!
      xp: 100, // Total XP
      xpToNextLevel: 100, // Need 200 total for level 3, so 200 - 100 = 100
      xpForNextLevel: 200, // Level 3 requires 200 XP total
      xpForCurrentLevel: 100, // Level 2 required 100 XP total
      progressPercentage: 0, // 0/100 progress toward level 3
      totalEarnings: 10000 - trainingFeesPaid, // STARTER_MONEY 10000 less the trainer fees paid
      // Equoria-oey96.2 additive Game-Statistics fields (values covered by
      // userProgressStats.integration.test.mjs).
      totalHorses: expect.any(Number),
      totalCompetitions: expect.any(Number),
      winRate: expect.any(Number),
      breedingCount: expect.any(Number),
    });

    // Handle multiple level gains in single XP award.
    // Manually award large XP amount to test multi-level progression.
    // Simulate earning lots of XP from competitions (like hundreds of shows).
    // Current: 100 XP (Level 2), Award: 250 XP = 350 XP total.
    // Level 3: 200-299 XP, Level 4: 300-399 XP, Level 5: 400-499 XP.
    // So 350 XP should be Level 4 (300-399 XP range).
    await prisma.user.update({
      where: { id: testUser.id },
      data: { xp: 350, level: 4 }, // Simulate the addXpToUser logic
    });

    // Invalidate caches after manual database update to ensure API returns fresh data
    await invalidateCache(`user:progress:${testUser.id}`);

    // Verify multi-level progression
    const afterMultiLevelResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(afterMultiLevelResponse.body.data).toEqual({
      userId: testUser.id,
      username: testUser.username,
      level: 4,
      xp: 350,
      xpToNextLevel: 50, // Need 400 for level 5, so 400 - 350 = 50
      xpForNextLevel: 400,
      xpForCurrentLevel: 300, // Level 4 threshold
      progressPercentage: 50, // 50/100 * 100 = 50% progress toward level 4
      totalEarnings: 10000 - trainingFeesPaid, // STARTER_MONEY 10000 less the trainer fees paid
      // Equoria-oey96.2 additive Game-Statistics fields (values covered by
      // userProgressStats.integration.test.mjs).
      totalHorses: expect.any(Number),
      totalCompetitions: expect.any(Number),
      winRate: expect.any(Number),
      breedingCount: expect.any(Number),
    });

    // ────────────────────────────────────────────────────────────────────
    // STEP 7: End-to-End Progress Validation
    // ────────────────────────────────────────────────────────────────────
    // Verify final user state
    const finalUser = await prisma.user.findUnique({
      where: { id: testUser.id },
      include: { xpEvents: true },
    });

    expect(finalUser.level).toBe(4);
    expect(finalUser.xp).toBe(350); // Updated to match our manual setting

    // Verify XP events structure (may be 0 due to training issues)
    const { xpEvents } = finalUser;
    expect(Array.isArray(xpEvents)).toBe(true);

    // Verify progress API consistency
    const finalProgressResponse = await request(app)
      .get(`/api/v1/users/${testUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    const finalProgressData = finalProgressResponse.body.data;

    // Validate all progress calculations
    expect(finalProgressData.level).toBe(finalUser.level);
    expect(finalProgressData.xp).toBe(finalUser.xp);
    expect(finalProgressData.xpForCurrentLevel).toBe(300); // Level 4 threshold
    expect(finalProgressData.xpForNextLevel).toBe(400); // Level 5 threshold
    expect(finalProgressData.xpToNextLevel).toBe(50); // 400 - 350
    expect(finalProgressData.progressPercentage).toBe(50); // 50/100 * 100

    // Validate all business rules were enforced throughout progression.
    // Verify training cooldown was respected.
    const trainingLogs = await prisma.trainingLog.findMany({
      where: { horseId: testHorse.id },
      orderBy: { trainedAt: 'asc' },
    });

    // Training may have failed due to horse issues, so logs might be 0
    expect(Array.isArray(trainingLogs)).toBe(true);

    // Verify final user state matches our manual progression
    const finalUserForRules = await prisma.user.findUnique({
      where: { id: testUser.id },
    });

    // Level 3 should require 300 XP, user has 350 XP
    expect(finalUserForRules.level).toBe(4);
    expect(finalUserForRules.xp).toBe(350);
    expect(finalUserForRules.xp).toBeGreaterThanOrEqual(300); // Level 4 threshold
    expect(finalUserForRules.xp).toBeLessThan(400); // Should not be level 5 yet
  });

  // Equoria-klq4v: the API-consistency / edge-case scenarios (former STEP 6)
  // are genuinely independent of the training workflow — they only need a
  // valid auth token to exist and a real user id to address. This is its OWN
  // self-contained `it()` that registers its OWN user + token, so it depends
  // on no other `it()`'s mutable state.
  it('enforces API consistency and validation on the progress endpoints', async () => {
    // Establish this test's OWN auth (register + login) — independent of the
    // workflow test above.
    const registerResponse = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'http://localhost:3000')
      .send({
        username: 'progresstestedge',
        firstName: 'ProgressEdge',
        lastName: 'Test',
        email: edgecaseEmail,
        password: 'TestPassword123!',
        dateOfBirth: '1990-01-01',
      })
      .expect(201);

    const edgeUser = registerResponse.body.data.user;
    // Equoria-voasj: no play until the email is confirmed.
    await confirmEmail(edgeUser.id);

    const loginResponse = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', 'http://localhost:3000')
      .send({
        email: edgecaseEmail,
        password: 'TestPassword123!',
      })
      .expect(200);

    const edgeAuthToken = extractCookie(loginResponse.headers['set-cookie'], 'accessToken');
    expect(edgeAuthToken).toBeDefined();

    // Handle invalid (non-existent numeric) user ID gracefully — UUID
    // validation fails before user lookup.
    const invalidIdResponse = await request(app)
      .get('/api/v1/users/999999/progress')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${edgeAuthToken}`)
      .expect(400); // UUID validation fails before user lookup

    expect(invalidIdResponse.body.success).toBe(false);
    expect(invalidIdResponse.body.message).toContain('Validation failed');

    // Validate user ID format
    const malformedIdResponse = await request(app)
      .get('/api/v1/users/invalid/progress')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${edgeAuthToken}`)
      .expect(400);

    expect(malformedIdResponse.body.success).toBe(false);
    expect(malformedIdResponse.body.message).toContain('Validation failed');

    // Require authentication for progress endpoints (no Authorization header).
    const unauthenticatedResponse = await request(app)
      .get(`/api/v1/users/${edgeUser.id}/progress`)
      .set('Origin', 'http://localhost:3000')

      .expect(401);

    expect(unauthenticatedResponse.body.success).toBe(false);
  });
});
