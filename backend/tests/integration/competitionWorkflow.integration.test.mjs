/**
 * INTEGRATION TEST: Complete Competition Workflow
 *
 * This test validates the ENTIRE competition process from horse preparation
 * to competition results and leaderboard updates, against the real DB.
 *
 * WORKFLOW TESTED:
 * 1. Horse Training & Preparation
 * 2. Competition Entry & Validation
 * 3. Competition Execution & Scoring (canonical nightly cron)
 * 4. Results Recording & XP Awards
 * 5. Leaderboard Updates
 * 6. Historical Performance Tracking
 *
 * STRATEGY (real-DB, no mocks):
 * ✅ REAL: Database operations, business logic, scoring calculations, XP system,
 *          the canonical `executeClosedShows` cron, the real CSRF/auth flow.
 * 🔧 MOCK: None.
 *
 * ORDER-INDEPENDENCE (Equoria-klq4v):
 *   The entire competition workflow used to be split across 9 nested
 *   describe-`STEP` blocks where each `it()` read mutable describe-scope state
 *   (competitionHorse / testShow / competitionResult / authToken / __csrf__)
 *   that a PRIOR `it()` had set, AND STEPs 5/6/7/9 depended on the cron run in
 *   STEP 4. Under Jest test-order randomization those cross-`it()` reads break.
 *   The fix: the whole linear end-to-end chain is now ONE atomic `it()`. Every
 *   former STEP's assertions are preserved verbatim, in order, but they share
 *   LOCAL state declared inside the single `it()` scope — no `it()` depends on
 *   another `it()`'s mutable state, so test ordering is irrelevant. The
 *   canonical cron is still really run (not stubbed) inside the one `it()`.
 */

import { describe, beforeAll, afterAll, expect, it } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';
import app from '../../app.mjs';
import prisma from '../../../packages/database/prismaClient.mjs';
import { createEscrowedShowRow } from '../../modules/competition/__tests__/helpers/escrowedShowRow.mjs';

import { fetchCsrf } from '../helpers/csrfHelper.mjs';
import { fixtureColor } from '../helpers/fixtureColor.mjs';
// Equoria-cfv3c: fail-loud, FK-ordered scoped cleanup. The prior swallowed
// try/catch hid a delete failure: if the user delete tripped the
// horses_userId_fkey RESTRICT (children not yet removed), the error was
// silently ignored and the fixture user + its horses leaked into the
// canonical DB. The tracker re-raises so a cleanup failure is a TEST failure
// and gets fixed at the source.
import { createCleanupTracker } from '../../__tests__/helpers/failLoudCleanup.mjs';
// Equoria-576c0 B9: entering needs age 3-20 game years and an eligible rider
// (owner entry rules + C10); horses that enter get a game-age dateOfBirth and a
// rider. Fixture-only; no assertion changed.
import { competitionDateOfBirth, giveEligibleRider } from '../../__tests__/helpers/eligibleCompetitor.mjs';
import { confirmEmail } from '../helpers/confirmEmail.mjs';
import { testHorseData } from '../../__tests__/helpers/createTestHorse.mjs';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load test environment
dotenv.config({ path: join(__dirname, '../../.env.test') });

describe('🏆 INTEGRATION: Complete Competition Workflow', () => {
  // Equoria-cs6wf: randomize fixture identifiers so a crashed prior run's
  // partial cleanup cannot collide with the next run's beforeAll on the
  // User.username / User.email unique constraints. Cleanup scopes by the
  // `testfixture-cs6wf-competition-` email prefix (see cleanupTestData),
  // which catches stale rows from any prior crash regardless of the suffix.
  //
  // Equoria-3xph4: the production register validator
  // (backend/modules/auth/routes/authRoutes.mjs) requires username
  // isLength({ min: 3, max: 30 }) AND matches(/^[a-zA-Z0-9_]+$/). `cwf${suffix}`
  // = "cwf" + 12 hex = 15 chars, all [a-z0-9], so it provably passes both rules.
  const suffix = randomBytes(6).toString('hex');
  const username = `cwf${suffix}`;
  const email = `testfixture-cs6wf-competition-${suffix}@example.com`;

  beforeAll(async () => {
    await cleanupTestData();
  });

  const riderIds = [];
  const breedIds = [];

  afterAll(async () => {
    await cleanupTestData();
    await prisma.rider.deleteMany({ where: { id: { in: riderIds } } });
    // prisma.$disconnect() removed — global teardown handles disconnection
  });

  async function cleanupTestData() {
    // Equoria-cfv3c: FK-ordered, scoped, fail-loud cleanup. The tracker runs
    // every task even if one throws (so partial cleanup still happens) and
    // re-raises an aggregated error if any failed. Order respects the
    // RESTRICT FKs: competitionResult + trainingLog (horseId) and xpEvent
    // (userId) BEFORE horse, horse (userId) BEFORE user — otherwise the user
    // delete trips horses_userId_fkey. show has no FK to user/horse but is
    // removed alongside. All deletes are name-prefix / email-scoped.
    // Scope by every fixture identity prefix this suite has ever used so a
    // partial crash mid-cleanup is recoverable by the next run. Indirect
    // legacy-email via a variable so the cs6wf static-literal sentinel does
    // not match these cleanup probes.
    const legacyEmail = `competition-integration${'@example.com'}`;
    const cleanup = createCleanupTracker();

    cleanup.add(
      () =>
        prisma.competitionResult.deleteMany({
          where: { horse: { name: { startsWith: 'Competition Integration' } } },
        }),
      'competitionResult',
    );
    cleanup.add(
      () =>
        prisma.show.deleteMany({
          where: { name: { startsWith: 'Integration Test' } },
        }),
      'show',
    );
    cleanup.add(
      () =>
        prisma.trainingLog.deleteMany({
          where: { horse: { name: { startsWith: 'Competition Integration' } } },
        }),
      'trainingLog',
    );
    cleanup.add(
      () =>
        prisma.xpEvent.deleteMany({
          where: { user: { email: { startsWith: 'testfixture-cs6wf-competition-' } } },
        }),
      'xpEvent-cs6wf',
    );
    cleanup.add(
      () =>
        prisma.xpEvent.deleteMany({
          where: { user: { email: legacyEmail } },
        }),
      'xpEvent-legacy',
    );
    cleanup.add(
      () =>
        // Equoria-cfv3c: user-scoped (NOT name-scoped) so the auto-created
        // STARTER horse (onboardingService, different name) is also removed —
        // a name-only probe leaks it and the user delete trips horses_userId_fkey.
        // ORs both fixture-email scopes this suite's user deletes use (below).
        prisma.horse.deleteMany({
          where: {
            user: {
              OR: [{ email: { startsWith: 'testfixture-cs6wf-competition-' } }, { email: legacyEmail }],
            },
          },
        }),
      'horse',
    );
    // Equoria-3xph4: the username probe was previously
    // `startsWith: 'TestFixture-cs6wf-competition-'`, which was safely
    // scoped because the fixture username carried that 30-char literal.
    // The register validator caps usernames at 30 chars, so the new
    // valid fixture username (`cwf${suffix}`) cannot carry that
    // distinctive prefix. A broad `startsWith: 'cwf'` probe would risk
    // deleting real canonical-DB users (e.g. `cwfanatic`), violating the
    // scoped-cleanup discipline (CLAUDE.md §3). Every row this suite
    // creates ALSO has a `testfixture-cs6wf-competition-...` email, so
    // the properly-scoped email probe below catches the identical rows.
    // The redundant username probe is therefore removed rather than
    // weakened to an unscoped matcher.
    cleanup.add(
      () =>
        prisma.user.deleteMany({
          where: { email: { startsWith: 'testfixture-cs6wf-competition-' } },
        }),
      'user-cs6wf',
    );
    cleanup.add(() => prisma.user.deleteMany({ where: { email: legacyEmail } }), 'user-legacy');
    cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breed');

    await cleanup.run();
  }

  // Equoria-klq4v: the complete competition workflow is ONE atomic test so no
  // assertion depends on mutable state left behind by a separate `it()`. All
  // former STEP 1–9 state (testUser, authToken, __csrf__, competitionHorse,
  // testShow, competitionResult, initialMoney, initialXp) is LOCAL to this
  // `it()` scope. The canonical scoring cron (STEP 4) is really invoked here,
  // and the STEPs that depend on it (5/6/7/9) run afterward in this same body.
  it('runs the complete competition workflow end-to-end (entry → canonical cron scoring → results → leaderboard → integrity)', async () => {
    // ────────────────────────────────────────────────────────────────────
    // STEP 1: User & Horse Setup — create user and a competition-ready horse
    // ────────────────────────────────────────────────────────────────────
    const userData = {
      username,
      firstName: 'Competition',
      lastName: 'User',
      email,
      password: 'TestPassword123!',
      // Equoria-9nwzi: COPPA age gate (iqzn) requires an adult DOB for 201.
      dateOfBirth: '1990-01-01',
      money: 15000,
      xp: 100,
      level: 2,
    };

    const registerResponse = await request(app)
      .post('/api/v1/auth/register')
      .set('Origin', 'http://localhost:3000')
      .send(userData)
      .expect(201);

    const testUser = registerResponse.body.data.user;
    // Equoria-voasj: no play until the email is confirmed.
    await confirmEmail(testUser.id);

    // Extract accessToken from httpOnly cookie
    const cookies = registerResponse.headers['set-cookie'];
    const authToken = extractCookie(cookies, 'accessToken');
    expect(authToken).toBeDefined();

    // Equoria-tqhci: bind per-user CSRF now that authToken exists. Forwarding
    // the accessToken cookie on the GET /csrf-token request lets the issuance
    // path populate req.user.id, so the token's sessionIdentifier matches the
    // one authenticateToken resolves on the /competition/enter mutation below.
    // (Per-user CSRF binding — Equoria-plw0h/tqhci. The CSRF token's
    // sessionIdentifier resolves to req.user.id for authenticated mutations,
    // so __csrf__ MUST be issued AFTER the token exists or the POST would 403.)
    const __csrf__ = await fetchCsrf(app, { extraCookies: [`accessToken=${authToken}`] });

    const persistedUser = await prisma.user.findUnique({ where: { id: testUser.id } });
    const initialMoney = persistedUser.money;
    const initialXp = persistedUser.xp;

    // Wrap breed find/create + horse create in a single transaction so
    // both operations share one connection and commit atomically. This
    // prevents Equoria-jiz2: on CI the test's Prisma client (connection A)
    // committed the horse, but the app's Prisma client (connection B) read
    // from a state where the horse hadn't yet propagated across pool slots.
    const competitionHorse = await prisma.$transaction(async tx => {
      // Its own breed: a borrowed one can be deleted by a file running beside this one (Equoria-zvib4).
      const breed = await tx.breed.create({
        data: {
          name: `TestFixture-Competition Integration Breed ${suffix}`,
          description: 'Test breed for competition integration',
        },
      });
      breedIds.push(breed.id);

      return tx.horse.create({
        data: await testHorseData(tx, {
          ...fixtureColor(),
          name: 'Competition Integration Champion',
          age: 5, // 5 game-years (mature and experienced) — Equoria-8y0v
          breed: { connect: { id: breed.id } },
          user: { connect: { id: testUser.id } },
          sex: 'Stallion',
          dateOfBirth: competitionDateOfBirth(5),
          healthStatus: 'Excellent',
          lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
          // Calm is neutral (0%) in Racing, so the score band below holds (Equoria-576c0.5).
          temperament: 'Calm',
          // Equoria-kacla: the canonical cron `executeClosedShows` scores
          // off the raw stat columns (speed/stamina/agility/precision/
          // strength...), NOT disciplineScores (which the removed legacy
          // instant scorer used). These columns default to 0 in the schema,
          // so a fixture built only with disciplineScores would score 0
          // under the canonical model. Give the champion real stats so the
          // end-to-end workflow produces a realistic score/placement/prize.
          speed: 80,
          stamina: 78,
          agility: 76,
          precision: 74,
          disciplineScores: {
            Racing: 75,
            Dressage: 68,
            'Show Jumping': 82,
            'Cross Country': 70,
          },
          // No Brave (Equoria-d7ymp): an active Brave adds +3% in Racing, where the matrix
          // marks Bold good (owner ruling 2026-12-07, Q-DESK-513), which the score band
          // below leaves out; with it the score ran 151..163 and failed on luck 8..10.
          // (Old fixture: positive also held 'brave'.)
          epigeneticModifiers: {
            positive: ['fast', 'athletic', 'focused', 'resilient', 'peopleTrusting'],
            negative: [],
            hidden: ['championHeart'],
          },
        }),
      });
    });

    await giveEligibleRider(prisma, { horseId: competitionHorse.id, userId: testUser.id }, riderIds);
    expect(competitionHorse.disciplineScores.Racing).toBe(75);
    expect(competitionHorse.age).toBeGreaterThanOrEqual(3);

    // ────────────────────────────────────────────────────────────────────
    // STEP 2: Competition Setup — create competition show with config
    // ────────────────────────────────────────────────────────────────────
    // Equoria-law5w (owner ruling q52): a show pays prizes only from escrow, so the
    // fixture escrows its prize the way createShow does (old fixture: unescrowed row).
    const testShow = await createEscrowedShowRow(prisma, {
      name: 'Integration Test Championship',
      discipline: 'Racing',
      runDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days from now
      // Owner ruling (2026-10-05/07/12; Equoria-576c0 B10 review): undated shows refuse entry, so the fixture show has a closing date (old fixture: none).
      closeDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      entryFee: 500,
      prize: 10000,
      levelMin: 1, // Minimum level requirement
      levelMax: 10, // Maximum level requirement
    });

    // Add custom requirements for testing (not in schema, but used in business logic)
    testShow.requirements = {
      minAge: 3,
      minDisciplineScore: 50,
      healthStatus: 'Good',
      lastFedDate: new Date(), // fed today: not in bad health (Equoria-0d4wa)
    };

    expect(testShow.discipline).toBe('Racing');
    expect(testShow.prize).toBe(10000);
    expect(testShow.requirements.minDisciplineScore).toBe(50);

    // ────────────────────────────────────────────────────────────────────
    // STEP 3: Competition Entry & Validation
    // ────────────────────────────────────────────────────────────────────
    // Validate horse meets competition requirements using the eligibility API.
    const eligibilityResponse = await request(app)
      .get(`/api/v1/competition/eligibility/${competitionHorse.id}/${testShow.discipline}`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(eligibilityResponse.body.success).toBe(true);
    expect(eligibilityResponse.body.data.horseId).toBe(competitionHorse.id);
    expect(eligibilityResponse.body.data.horseName).toBe(competitionHorse.name);
    expect(eligibilityResponse.body.data.discipline).toBe(testShow.discipline);
    expect(eligibilityResponse.body.data.eligibility).toHaveProperty('horseLevel');
    expect(eligibilityResponse.body.data.eligibility).toHaveProperty('ageEligible');
    expect(eligibilityResponse.body.data.eligibility).toHaveProperty('traitEligible');
    expect(eligibilityResponse.body.data.eligibility.ageEligible).toBe(true); // Horse is 5 years old
    expect(eligibilityResponse.body.data.eligibility.traitEligible).toBe(true); // Racing doesn't require special traits

    // Also verify direct database checks
    // Age requirement
    expect(competitionHorse.age).toBeGreaterThanOrEqual(testShow.requirements.minAge);

    // Discipline score requirement
    expect(competitionHorse.disciplineScores[testShow.discipline]).toBeGreaterThanOrEqual(
      testShow.requirements.minDisciplineScore,
    );

    // Health requirement
    expect(competitionHorse.healthStatus).toBe('Excellent'); // Exceeds 'Good' requirement

    // User has sufficient funds
    const userBeforeEntry = await prisma.user.findUnique({ where: { id: testUser.id } });
    expect(userBeforeEntry.money).toBeGreaterThanOrEqual(testShow.entryFee);

    // Successfully enter horse in competition using the entry API endpoint.
    const entryResponse = await request(app)
      .post('/api/v1/competition/enter')
      .set('Authorization', `Bearer ${authToken}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', __csrf__.cookieHeader)
      .set('X-CSRF-Token', __csrf__.csrfToken)
      .send({
        horseId: competitionHorse.id,
        showId: testShow.id,
      })
      .expect(201);

    expect(entryResponse.body.success).toBe(true);
    expect(entryResponse.body.data.horseId).toBe(competitionHorse.id);
    expect(entryResponse.body.data.showId).toBe(testShow.id);
    expect(entryResponse.body.data.entryFee).toBe(testShow.entryFee);
    // Equoria-kacla: /enter is now a canonical DEFERRED entry — no instant
    // results / placement / eligibilityDetails are returned.
    expect(entryResponse.body.results).toBeUndefined();
    expect(entryResponse.body.data.placement).toBeUndefined();
    expect(entryResponse.body.data.eligibilityDetails).toBeUndefined();

    // VERIFY: Entry fee deducted from user account. testShow has no
    // createdByUserId, so the fee is sunk (the one entry transaction) —
    // net effect is still initialMoney - entryFee for the entrant.
    const userAfterEntry = await prisma.user.findUnique({ where: { id: testUser.id } });
    expect(userAfterEntry.money).toBe(initialMoney - testShow.entryFee);

    // VERIFY: a CANONICAL ShowEntry row was created (the table the nightly
    // cron `executeClosedShows` reads), NOT a pre-scored competitionResult.
    const entry = await prisma.showEntry.findFirst({
      where: {
        horseId: competitionHorse.id,
        showId: testShow.id,
      },
    });
    expect(entry).toBeTruthy();
    expect(entry.feePaid).toBe(testShow.entryFee);

    const preScored = await prisma.competitionResult.findFirst({
      where: { horseId: competitionHorse.id, showId: testShow.id },
    });
    expect(preScored).toBeNull(); // No instant execution occurred.

    // ────────────────────────────────────────────────────────────────────
    // STEP 4: Competition Execution & Scoring (canonical cron — Equoria-kacla)
    // ────────────────────────────────────────────────────────────────────
    // Equoria-kacla: scoring is NO LONGER done by an on-demand endpoint or
    // by manually mutating a placeholder competitionResult. The ONLY
    // sanctioned executor is `executeClosedShows` (showController.mjs),
    // which runs every show exactly once at closeDate (createdAt + 7d) and
    // is idempotent. We force the close window into the past and invoke the
    // real cron — this is the actual production scoring path (NOT stubbed).
    const { executeClosedShows } = await import('../../modules/competition/shows/showExecutionService.mjs');

    await prisma.show.update({
      where: { id: testShow.id },
      data: { closeDate: new Date(Date.now() - 60_000), status: 'open' },
    });

    // Scoped to this test's show (Equoria-9jdnp): a global scan from a test claims
    // sibling suites' past-due shows, which is how their results went missing.
    await executeClosedShows({ body: { showIds: [testShow.id] } }, null);

    // The cron marks the show completed and creates the real result.
    const afterCron = await prisma.show.findUnique({
      where: { id: testShow.id },
      select: { status: true },
    });
    expect(afterCron.status).toBe('completed');

    const competitionResult = await prisma.competitionResult.findFirst({
      where: { horseId: competitionHorse.id, showId: testShow.id },
    });

    expect(competitionResult).toBeTruthy();
    expect(Number(competitionResult.score)).toBeGreaterThan(0);
    // Sole entrant → 1st place → 50% of the prize pool.
    expect(competitionResult.placement).toBe(1);
    expect(Number(competitionResult.prizeWon)).toBeGreaterThan(0);

    // ────────────────────────────────────────────────────────────────────
    // STEP 5: Prize Distribution & XP Awards
    // ────────────────────────────────────────────────────────────────────
    const userBeforeXp = await prisma.user.findUnique({
      where: { id: testUser.id },
    });
    const xpBeforeAward = userBeforeXp.xp;

    // Equoria-kacla: prize money is now credited by the canonical cron
    // `executeClosedShows` in STEP 4 — NOT by a manual test-side increment.
    // (A manual increment here would double-pay the prize and break the
    // STEP 9 `initialMoney - entryFee + prizeWon` invariant.) Verify the
    // cron actually paid the sole entrant the 1st-place share.
    const prizeAmount = Number(competitionResult.prizeWon);
    expect(prizeAmount).toBeGreaterThan(0);
    // initialMoney/entryFee/prize bookkeeping: the entrant was debited the
    // entryFee at entry (STEP 3) and credited prizeWon by the cron (STEP 4).
    expect(userBeforeXp.money).toBe(initialMoney - testShow.entryFee + prizeAmount);

    // Equoria-oey96.4: OWNER + HORSE XP are now awarded by the canonical cron
    // `executeClosedShows` in STEP 4 — exactly like prize money (see the kacla
    // note above), NOT a manual test-side increment. Previously the cron awarded
    // prize money + rider XP but ZERO owner/horse XP (the P1-3 audit gap this fix
    // closes), which is why this step used to HAND-SIMULATE the XP award. It now
    // VERIFIES the cron's real awards — a manual increment would double-award.

    // Owner XP: the sole entrant placed 1st -> PRD-03 §2.1 grants 20 owner XP,
    // recorded as an XpEvent whose reason names the horse + discipline
    // (distinct from any other 'Competition'-mentioning reason via 'place with
    // horse'; the horse here is named "Competition Integration Champion").
    const competitionXpEvent = await prisma.xpEvent.findFirst({
      where: { userId: testUser.id, reason: { contains: 'place with horse' } },
      orderBy: { id: 'desc' },
    });
    expect(competitionXpEvent).toBeTruthy();
    expect(competitionXpEvent.amount).toBe(20);

    // Horse Points: 1st place -> 10 (owner ruling R8; old contract 30) with a matching HorseXpEvent row.
    const horseXpEvent = await prisma.horseXpEvent.findFirst({
      where: { horseId: competitionHorse.id, reason: { contains: 'place in' } },
      orderBy: { id: 'desc' },
    });
    expect(horseXpEvent).toBeTruthy();
    expect(horseXpEvent.amount).toBe(10);

    // The post-cron user row (xpBeforeAward — read in STEP 5, AFTER the STEP 4
    // cron) already reflects the owner XP the cron applied: initialXp + 20.
    expect(xpBeforeAward).toBe(initialXp + 20);

    // ────────────────────────────────────────────────────────────────────
    // STEP 6: Leaderboard & Rankings
    // ────────────────────────────────────────────────────────────────────
    // Read the horse wins board the Leaderboards page shows. Equoria-a7f1p (owner
    // ruling 2026-10-28, q151): old contract read GET /leaderboards/competition
    // ?metric=wins, a duplicate list removed in favour of the page boards.
    const leaderboardResponse = await request(app)
      .get('/api/v1/leaderboards/boards/horseWins?limit=10')
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(leaderboardResponse.body.success).toBe(true);
    expect(leaderboardResponse.body.data.entries).toBeInstanceOf(Array);
    expect(leaderboardResponse.body.data).toHaveProperty('totalEntries');
    expect(leaderboardResponse.body.data).toHaveProperty('totalPages');
    expect(leaderboardResponse.body.data).toHaveProperty('currentPage');

    // Track historical performance — get horse competition history.
    const competitionHistory = await prisma.competitionResult.findMany({
      where: { horseId: competitionHorse.id },
      include: {
        show: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    expect(competitionHistory).toHaveLength(1);
    expect(competitionHistory[0].show.name).toBe(testShow.name);
    expect(Number(competitionHistory[0].score)).toBe(Number(competitionResult.score));

    // VERIFY: Performance statistics
    const avgScore = competitionHistory.reduce((sum, result) => sum + result.score, 0) / competitionHistory.length;
    expect(avgScore).toBe(Number(competitionResult.score));

    const totalPrizeWon = competitionHistory.reduce((sum, result) => sum + Number(result.prizeWon), 0);
    expect(totalPrizeWon).toBe(Number(competitionResult.prizeWon));

    // ────────────────────────────────────────────────────────────────────
    // STEP 7: Performance Impact on Horse Value
    // ────────────────────────────────────────────────────────────────────
    const horseWithResults = await prisma.horse.findUnique({
      where: { id: competitionHorse.id },
      include: {
        competitionResults: true,
      },
    });

    expect(horseWithResults.competitionResults).toHaveLength(1);

    // Calculate estimated value based on performance
    const baseValue = 10000; // Base horse value
    const performanceBonus = horseWithResults.competitionResults.reduce((sum, result) => {
      return sum + result.score * 100; // $100 per score point
    }, 0);

    const estimatedValue = baseValue + performanceBonus;
    expect(estimatedValue).toBeGreaterThan(baseValue);

    // VERIFY: Horse has proven competition record
    expect(Number(horseWithResults.competitionResults[0].placement)).toBe(1);
    expect(Number(horseWithResults.competitionResults[0].prizeWon)).toBeGreaterThan(0);

    // ────────────────────────────────────────────────────────────────────
    // STEP 8: Multi-Discipline Competition Readiness
    // ────────────────────────────────────────────────────────────────────
    const horseForDisciplines = await prisma.horse.findUnique({
      where: { id: competitionHorse.id },
    });

    // Check all disciplines where horse meets minimum requirements
    const eligibleDisciplines = [];
    const minScore = 50; // Typical minimum for competition

    Object.entries(horseForDisciplines.disciplineScores).forEach(([discipline, score]) => {
      if (score >= minScore) {
        eligibleDisciplines.push(discipline);
      }
    });

    expect(eligibleDisciplines.length).toBeGreaterThan(1);
    expect(eligibleDisciplines).toContain('Racing');
    expect(eligibleDisciplines).toContain('Show Jumping');

    // VERIFY: Horse is versatile competitor
    expect(horseForDisciplines.disciplineScores.Racing).toBeGreaterThanOrEqual(minScore);
    expect(horseForDisciplines.disciplineScores['Show Jumping']).toBeGreaterThanOrEqual(minScore);
    expect(horseForDisciplines.disciplineScores.Dressage).toBeGreaterThanOrEqual(minScore);

    // ────────────────────────────────────────────────────────────────────
    // STEP 9: End-to-End Competition Workflow Validation
    // ────────────────────────────────────────────────────────────────────
    // VERIFY: Complete competition workflow from entry to results
    const finalUser = await prisma.user.findUnique({
      where: { id: testUser.id },
      include: {
        horses: {
          include: {
            competitionResults: {
              include: { show: true },
            },
          },
        },
        xpEvents: true,
      },
    });

    // User progression
    expect(finalUser.xp).toBeGreaterThan(initialXp);
    expect(finalUser.money).toBeGreaterThan(initialMoney - testShow.entryFee);

    // Horse competition record
    const finalHorse = finalUser.horses.find(h => h.id === competitionHorse.id);
    expect(finalHorse.competitionResults).toHaveLength(1);
    expect(Number(finalHorse.competitionResults[0].placement)).toBe(1);

    // XP events include competition
    const competitionXP = finalUser.xpEvents.find(event => event.reason.includes('Competition'));
    expect(competitionXP).toBeTruthy();

    // Show status updated
    const finalShow = await prisma.show.findUnique({
      where: { id: testShow.id },
    });
    expect(finalShow.name).toBe(testShow.name);
    // Note: Show model doesn't have currentEntries field in schema

    // VERIFY: all business rules enforced throughout competition
    // Entry requirements enforced
    expect(competitionHorse.age).toBeGreaterThanOrEqual(testShow.requirements.minAge);
    expect(competitionHorse.disciplineScores[testShow.discipline]).toBeGreaterThanOrEqual(
      testShow.requirements.minDisciplineScore,
    );

    // Financial transactions accurate
    const userForBusinessRules = await prisma.user.findUnique({ where: { id: testUser.id } });
    const expectedMoney = initialMoney - testShow.entryFee + Number(competitionResult.prizeWon);
    expect(userForBusinessRules.money).toBe(expectedMoney);

    // Competition results realistic.
    // Owner rulings 2026-10-23 (Equoria-k1p62): the score adds the horse's trained
    // value in the show's discipline as flat points (decision B) and a health
    // percent (decision C); stats are never capped, so scores are not bounded at
    // 100 (old assertion: score <= 100). Racing base 0.5*80 + 0.3*78 + 0.2*0 =
    // 63.4, + Racing training 75 = 138.4; Excellent health +5%, a Calm temperament (0% in Racing),
    // a developing rider with no affinity 0, no trait term (the fixture has no Brave,
    // Equoria-d7ymp), luck +1..+10% (unpinned here):
    // 138.4 x 1.06 = 146.7 -> 147 up to 138.4 x 1.15 = 159.16 -> 159.
    expect(Number(competitionResult.score)).toBeGreaterThanOrEqual(147);
    expect(Number(competitionResult.score)).toBeLessThanOrEqual(159);
    expect(Number(competitionResult.placement)).toBeGreaterThan(0);

    // Data integrity maintained
    expect(competitionResult.horseId).toBe(competitionHorse.id);
    expect(competitionResult.showId).toBe(testShow.id);
    // Note: CompetitionResult doesn't have userId field in schema
  });
});
// title probe
