/**
 * 🧪 Email Verification System - Integration Tests (TDD RED Phase)
 *
 * End-to-end integration tests for email verification workflow.
 * Tests complete user journey from registration to verification.
 *
 * Phase 1, Day 6-7: Email Verification System
 */

import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  createTestUser,
  extractCookieValue as _extractCookieValue,
  resetRateLimitStore,
} from '../../../__tests__/config/test-helpers.mjs';
import { randomBytes } from 'node:crypto';
import { generateVerificationToken, hashVerificationToken } from '../services/emailVerificationService.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';

import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
describe('Email Verification System - Integration Tests', () => {
  let __csrf__;
  beforeAll(async () => {
    __csrf__ = await fetchCsrf(app);
  });

  let testUser, _testPassword, authToken;

  // Fixture-prefix-scoped, FK-ordered, FAIL-LOUD (no catch) cleanup shared by
  // beforeEach (stale rows from prior crashed runs) and afterAll (this run's
  // final fixtures — without the afterAll the last test's testUser always
  // outlived the run and leaked into the canonical DB).
  const cleanupFixtureRows = async () => {
    const cleanupEmailMatchers = [
      { email: { contains: 'emailint_' } },
      { email: { contains: 'newuser_' } },
      { email: { contains: 'newuser2_' } },
      { email: { contains: 'devuser_' } },
      { email: { contains: 'workflow_' } },
    ];
    const cleanupUsers = await prisma.user.findMany({
      where: { OR: cleanupEmailMatchers },
      select: { id: true },
    });
    const cleanupUserIds = cleanupUsers.map(user => user.id);

    if (cleanupUserIds.length > 0) {
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: cleanupUserIds } },
      });
    }
    await prisma.emailVerificationToken.deleteMany({
      where: { OR: cleanupEmailMatchers },
    });
    // FK order (Equoria-v58ta): Horse.userId is onDelete:Restrict and the
    // route-registered fixtures (newuser_/workflow_/...) own a starter
    // horse — horses must be deleted before their users.
    await prisma.horse.deleteMany({
      where: { userId: { in: cleanupUserIds } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: cleanupUserIds } },
    });
  };

  beforeEach(async () => {
    resetRateLimitStore();

    await cleanupFixtureRows();

    // Create test user
    const timestamp = Date.now();
    const userData = await createTestUser({
      username: `emailint_${timestamp}`,
      email: `emailint_${timestamp}@example.com`,
      // This suite exercises the confirmation flow, so its player starts unconfirmed.
      emailVerified: false,
    });
    testUser = userData;
    _testPassword = userData.plainPassword;

    // Generate JWT token for authentication using test helper
    authToken = generateTestToken({ id: testUser.id, email: testUser.email });
  });

  afterAll(async () => {
    await cleanupFixtureRows();
  });

  // Equoria-uy73: raw verification tokens are no longer persisted. Tests that
  // previously stored a raw token in the DB and read it back via `token.token`
  // now must keep the raw token in local scope. This helper seeds a row and
  // returns the raw token the test needs for the verification URL.
  const seedTestVerificationToken = async (overrides = {}) => {
    const rawToken = overrides.rawToken ?? generateVerificationToken();
    await prisma.emailVerificationToken.create({
      data: {
        tokenHash: hashVerificationToken(rawToken),
        userId: overrides.userId ?? testUser.id,
        email: overrides.email ?? testUser.email,
        expiresAt: overrides.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000),
        ...(overrides.usedAt !== undefined ? { usedAt: overrides.usedAt } : {}),
      },
    });
    return rawToken;
  };

  describe('POST /auth/register - Email Verification Integration', () => {
    it('shouldCreateVerificationTokenOnRegistration', async () => {
      const timestamp = Date.now();
      const newUser = {
        username: `newuser_${timestamp}`,
        email: `newuser_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: 'New',
        lastName: 'User',
        dateOfBirth: '1990-01-01', // Equoria-iqzn: COPPA age gate (adult DOB)
      };

      const response = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(response.status).toBe(201);
      expect(response.body.data.emailVerificationSent).toBe(true);
      expect(response.body.data.user.emailVerified).toBe(false);

      // Check token was created
      const tokens = await prisma.emailVerificationToken.findMany({
        where: { email: newUser.email },
      });

      expect(tokens.length).toBe(1);
      expect(tokens[0].usedAt).toBeNull();
    });

    it('shouldIncludeEmailVerifiedStatusInResponse', async () => {
      const timestamp = Date.now();
      const newUser = {
        username: `newuser2_${timestamp}`,
        email: `newuser2_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: 'New',
        lastName: 'User',
        dateOfBirth: '1990-01-01', // Equoria-iqzn: COPPA age gate (adult DOB)
      };

      const response = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(response.status).toBe(201);
      expect(response.body.data.user).toHaveProperty('emailVerified');
      expect(response.body.data.user.emailVerified).toBe(false);
      expect(response.body.message).toContain('verify your account');
    });

    it('shouldLogVerificationEmailInDevelopmentMode', async () => {
      // This test verifies development mode behavior
      const timestamp = Date.now();
      const newUser = {
        username: `devuser_${timestamp}`,
        email: `devuser_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: 'Dev',
        lastName: 'User',
        dateOfBirth: '1990-01-01', // Equoria-iqzn: COPPA age gate (adult DOB)
      };

      const response = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(response.status).toBe(201);
      expect(response.body.data.emailVerificationSent).toBe(true);

      // In development, email should be logged (check via token existence).
      // Raw token is not stored at rest (Equoria-uy73) — assert the hash
      // column is the expected 64-char SHA-256 hex digest.
      const token = await prisma.emailVerificationToken.findFirst({
        where: { email: newUser.email },
      });

      expect(token).toBeDefined();
      expect(token.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('shouldStoreHashNotRawVerificationTokenAtRest', async () => {
      // Equoria-7lfth sentinel-positive: ADR-006 claims verification tokens
      // are hashed at rest, but the only existing stored-value check is a
      // format regex (/^[a-f0-9]{64}$/) — which a stubbed identity hash on a
      // hex-ish raw token could silently pass. This mirrors the refresh-token
      // negative sentinel (token-rotation.test.mjs:144) with an explicit
      // assertion that the DB value is NOT the raw token AND IS exactly the
      // SHA-256 digest. If hashVerificationToken() ever degrades to identity,
      // this test fails before plaintext verification tokens re-enter the DB.
      const rawToken = await seedTestVerificationToken();

      const tokenRecord = await prisma.emailVerificationToken.findUnique({
        where: { tokenHash: hashVerificationToken(rawToken) },
      });

      expect(tokenRecord).toBeDefined();
      // Negative: stored value must NOT equal the raw token.
      expect(tokenRecord.tokenHash).not.toBe(rawToken);
      // Positive: stored value IS exactly the SHA-256 hex digest of the raw.
      expect(tokenRecord.tokenHash).toBe(hashVerificationToken(rawToken));
    });
  });

  describe('GET /auth/verify-email', () => {
    it('shouldVerifyEmailWithValidToken', async () => {
      // Create verification token (raw stays in local scope — Equoria-uy73)
      const rawToken = await seedTestVerificationToken();

      const response = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Email verified successfully');
      expect(response.body.data.verified).toBe(true);
      expect(response.body.data.user.emailVerified).toBe(true);
    });

    it('shouldUpdateUserEmailVerifiedStatus', async () => {
      const rawToken = await seedTestVerificationToken();

      await request(app).get(`/api/v1/auth/verify-email?token=${rawToken}`).set('Origin', 'http://localhost:3000');

      const user = await prisma.user.findUnique({
        where: { id: testUser.id },
      });

      expect(user.emailVerified).toBe(true);
      expect(user.emailVerifiedAt).toBeDefined();
      expect(user.emailVerifiedAt?.constructor?.name).toBe('Date');
    });

    it('shouldMarkTokenAsUsed', async () => {
      const rawToken = await seedTestVerificationToken();

      await request(app).get(`/api/v1/auth/verify-email?token=${rawToken}`).set('Origin', 'http://localhost:3000');

      const tokenRecord = await prisma.emailVerificationToken.findUnique({
        where: { tokenHash: hashVerificationToken(rawToken) },
      });

      expect(tokenRecord.usedAt).toBeDefined();
      expect(tokenRecord.usedAt?.constructor?.name).toBe('Date');
    });

    it('shouldRejectMissingToken', async () => {
      const response = await request(app).get('/api/v1/auth/verify-email').set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('Verification token is required');
    });

    it('shouldRejectInvalidToken', async () => {
      const response = await request(app)
        .get('/api/v1/auth/verify-email?token=invalid_token_here')
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(400);
      expect(response.body.message).toBeDefined();
    });

    it('shouldRejectExpiredToken', async () => {
      const rawToken = await seedTestVerificationToken({
        expiresAt: new Date(Date.now() - 1000), // Expired 1 second ago
      });

      const response = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('expired');
    });

    it('shouldRejectAlreadyUsedToken', async () => {
      const rawToken = await seedTestVerificationToken();

      // Use token first time
      await request(app).get(`/api/v1/auth/verify-email?token=${rawToken}`).set('Origin', 'http://localhost:3000');

      // Try second time
      const response = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('already been used');
    });

    it('shouldBePubliclyAccessibleWithoutAuthentication', async () => {
      const rawToken = await seedTestVerificationToken();

      // No authentication header provided
      const response = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
    });
  });

  describe('POST /auth/resend-verification', () => {
    it('shouldCreateNewVerificationToken', async () => {
      const response = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.emailSent).toBe(true);
      expect(response.body.data.expiresAt).toBeDefined();

      // Check token was created
      const tokens = await prisma.emailVerificationToken.findMany({
        where: { userId: testUser.id },
      });

      expect(tokens.length).toBeGreaterThan(0);
    });

    it('shouldRequireAuthentication', async () => {
      const response = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000');
      expect(response.status).toBe(401);
    });

    it('shouldRejectIfEmailAlreadyVerified', async () => {
      // Verify email first
      await prisma.user.update({
        where: { id: testUser.id },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      });

      const response = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(500);
      expect(response.body.message).toContain('already verified');
    });

    it('shouldEnforceRateLimiting', async () => {
      // First resend
      await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      // Immediate second resend should fail
      const response = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(429);
      expect(response.body.message).toContain('wait');
    });

    it('shouldCleanupExpiredTokens', async () => {
      // Create expired token (hashed at rest — Equoria-uy73)
      await seedTestVerificationToken({
        expiresAt: new Date(Date.now() - 1000),
      });

      await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      // Expired token should be deleted
      const expiredTokens = await prisma.emailVerificationToken.findMany({
        where: {
          userId: testUser.id,
          expiresAt: { lt: new Date() },
        },
      });

      expect(expiredTokens.length).toBe(0);
    });
  });

  describe('GET /auth/verification-status', () => {
    it('shouldReturnUnverifiedStatusForNewUser', async () => {
      const response = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.verified).toBe(false);
      expect(response.body.data.email).toBe(testUser.email);
      expect(response.body.data.verifiedAt).toBeNull();
    });

    it('shouldReturnVerifiedStatusAfterVerification', async () => {
      // Verify email
      await prisma.user.update({
        where: { id: testUser.id },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
        },
      });

      const response = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.verified).toBe(true);
      expect(response.body.data.verifiedAt).toBeDefined();
    });

    it('shouldRequireAuthentication', async () => {
      const response = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000');
      expect(response.status).toBe(401);
    });

    it('shouldReturnUserEmailAddress', async () => {
      const response = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(response.status).toBe(200);
      expect(response.body.data.email).toBe(testUser.email);
    });
  });

  describe('Complete Email Verification Workflow', () => {
    // Equoria-uy73: raw verification tokens are no longer readable from the DB
    // (only the SHA-256 hash is stored). These end-to-end workflow tests used
    // to recover the raw token with `findFirst().then(r => r.token)` — that
    // path is intentionally closed. We capture the token from the outbound
    // email instead, which is the only legitimate channel in production.
    let capturedVerificationTokens;
    let capturedWelcomeEmails;
    let emailCapturePath;
    beforeEach(async () => {
      const os = await import('os');
      const path = await import('path');
      const fs = await import('fs');
      emailCapturePath = path.join(
        os.tmpdir(),
        `email-capture-${randomBytes(8).toString('hex')}-${Math.random()}.jsonl`,
      );
      process.env.EMAIL_CAPTURE_FILE = emailCapturePath;
      const readCapturedEmails = () => {
        if (!fs.existsSync(emailCapturePath)) {
          return [];
        }
        return fs
          .readFileSync(emailCapturePath, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map(line => JSON.parse(line));
      };
      capturedVerificationTokens = () =>
        readCapturedEmails()
          .filter(entry => entry.kind === 'verification')
          .map(entry => {
            // preview is the verification URL with ?token=RAW as the query param.
            const match = entry.preview && entry.preview.match(/[?&]token=([^&]+)/);
            return match ? decodeURIComponent(match[1]) : null;
          })
          .filter(Boolean);
      capturedWelcomeEmails = () => readCapturedEmails().filter(entry => entry.kind === 'welcome');
    });
    afterEach(async () => {
      const fs = await import('fs');
      try {
        if (emailCapturePath && fs.existsSync(emailCapturePath)) {
          fs.unlinkSync(emailCapturePath);
        }
      } catch {
        /* best-effort cleanup */
      }
      delete process.env.EMAIL_CAPTURE_FILE;
    });

    it('shouldCompleteFullRegistrationToVerificationFlow', async () => {
      const timestamp = Date.now();
      const newUser = {
        username: `workflow_${timestamp}`,
        email: `workflow_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: 'Workflow',
        lastName: 'Test',
        dateOfBirth: '1990-01-01', // Equoria-iqzn: COPPA age gate (adult DOB)
      };

      // Step 1: Register
      const registerResponse = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(registerResponse.status).toBe(201);
      expect(registerResponse.body.data.user.emailVerified).toBe(false);

      // Step 2: Recover verification token from the captured email (the only
      // place raw tokens legitimately appear after Equoria-uy73).
      const tokens = capturedVerificationTokens();
      expect(tokens.length).toBeGreaterThan(0);
      const rawToken = tokens[tokens.length - 1];

      // Step 3: Verify email
      const verifyResponse = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(verifyResponse.status).toBe(200);
      expect(verifyResponse.body.data.user.emailVerified).toBe(true);

      // Step 4: Check user in database
      const user = await prisma.user.findUnique({
        where: { email: newUser.email },
      });

      expect(user.emailVerified).toBe(true);
      expect(user.emailVerifiedAt).toBeDefined();
    });

    it('shouldGreetPlayerByReadableFirstNameInWelcomeEmailAfterSignupAndVerify', async () => {
      const timestamp = Date.now();
      const newUser = {
        username: `workflow_obrien_${timestamp}`,
        email: `workflow_obrien_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: "O'Brien",
        lastName: 'Rider',
        dateOfBirth: '1990-01-01',
      };

      const registerResponse = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(registerResponse.status).toBe(201);

      const tokens = capturedVerificationTokens();
      expect(tokens.length).toBeGreaterThan(0);
      const rawToken = tokens[tokens.length - 1];

      const verifyResponse = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(verifyResponse.status).toBe(200);

      const welcomeEmails = capturedWelcomeEmails();
      expect(welcomeEmails).toHaveLength(1);
      expect(welcomeEmails[0].to).toBe(newUser.email);
      expect(welcomeEmails[0].text).toContain("Hi O'Brien,");
      expect(welcomeEmails[0].text).not.toContain('Hi there,');
      expect(welcomeEmails[0].text).not.toContain('&#x27;');
    });

    it('shouldReturnOnlyPublicVerificationUserFieldsInVerifyEmailResponse', async () => {
      const timestamp = Date.now();
      const newUser = {
        username: `workflow_keys_${timestamp}`,
        email: `workflow_keys_${timestamp}@example.com`,
        password: 'SecurePass123!',
        firstName: 'Clara',
        lastName: 'Vale',
        dateOfBirth: '1990-01-01',
      };

      const registerResponse = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:3000')
        .send(newUser);

      expect(registerResponse.status).toBe(201);

      const tokens = capturedVerificationTokens();
      expect(tokens.length).toBeGreaterThan(0);
      const rawToken = tokens[tokens.length - 1];

      const verifyResponse = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(verifyResponse.status).toBe(200);
      expect(Object.keys(verifyResponse.body.data.user).sort()).toEqual([
        'email',
        'emailVerified',
        'emailVerifiedAt',
        'id',
      ]);
      expect(verifyResponse.body.data.user).not.toHaveProperty('firstName');
      expect(verifyResponse.body.data.user).not.toHaveProperty('username');
    });

    it('shouldFallBackToUsernameInWelcomeEmailWhenFirstNameIsAbsent', async () => {
      await prisma.user.update({
        where: { id: testUser.id },
        data: { firstName: '' },
      });
      const rawToken = await seedTestVerificationToken();

      const verifyResponse = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(verifyResponse.status).toBe(200);
      const welcomeEmails = capturedWelcomeEmails();
      expect(welcomeEmails).toHaveLength(1);
      expect(welcomeEmails[0].text).toContain(`Hi ${testUser.username},`);
      expect(welcomeEmails[0].text).not.toContain('Hi there,');
      expect(Object.keys(verifyResponse.body.data.user).sort()).toEqual([
        'email',
        'emailVerified',
        'emailVerifiedAt',
        'id',
      ]);
    });

    it('shouldHandleResendAndVerifyWorkflow', async () => {
      // Step 1: Check status (unverified)
      const statusResponse1 = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(statusResponse1.body.data.verified).toBe(false);

      // Step 2: Resend verification
      const resendResponse = await request(app)
        .post('/api/v1/auth/resend-verification')
        .set('Cookie', __csrf__.cookieHeader)
        .set('X-CSRF-Token', __csrf__.csrfToken)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(resendResponse.status).toBe(200);

      // Step 4: Recover new token from the captured email.
      const tokens = capturedVerificationTokens();
      expect(tokens.length).toBeGreaterThan(0);
      const rawToken = tokens[tokens.length - 1];

      // Step 5: Verify email
      const verifyResponse = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');

      expect(verifyResponse.status).toBe(200);

      // Step 5: Check status (verified)
      const statusResponse2 = await request(app)
        .get('/api/v1/auth/verification-status')
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${authToken}`);

      expect(statusResponse2.body.data.verified).toBe(true);
    });

    it('shouldPreventMultipleVerificationAttempts', async () => {
      const rawToken = await seedTestVerificationToken();

      // First verification
      const response1 = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');
      expect(response1.status).toBe(200);

      // Second verification attempt
      const response2 = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');
      expect(response2.status).toBe(400);
      expect(response2.body.message).toContain('already been used');

      // Third verification attempt
      const response3 = await request(app)
        .get(`/api/v1/auth/verify-email?token=${rawToken}`)
        .set('Origin', 'http://localhost:3000');
      expect(response3.status).toBe(400);
    });
  });

  describe('Security and Edge Cases', () => {
    it('shouldHandleConcurrentVerificationRequests', async () => {
      const rawToken = await seedTestVerificationToken();

      // Send two concurrent verification requests
      const [response1, response2] = await Promise.all([
        request(app).get(`/api/v1/auth/verify-email?token=${rawToken}`).set('Origin', 'http://localhost:3000'),
        request(app).get(`/api/v1/auth/verify-email?token=${rawToken}`).set('Origin', 'http://localhost:3000'),
      ]);

      // One should succeed, one should fail
      const responses = [response1, response2];
      const successCount = responses.filter(r => r.status === 200).length;
      const failureCount = responses.filter(r => r.status === 400).length;

      expect(successCount).toBe(1);
      expect(failureCount).toBe(1);
    });

    it('shouldSanitizeErrorMessagesToPreventEnumeration', async () => {
      const response = await request(app)
        .get('/api/v1/auth/verify-email?token=definitely_invalid_token_123')
        .set('Origin', 'http://localhost:3000');

      expect(response.status).toBe(400);
      // Should not reveal whether user exists or not
      expect(response.body.message).not.toContain('user');
      expect(response.body.message).not.toContain('email');
    });

    it('shouldHandleMalformedTokenInput', async () => {
      const malformedTokens = [
        '',
        ' ',
        'a'.repeat(1000), // Very long token
        '<script>alert("xss")</script>',
        "'; DROP TABLE users; --",
        null,
        undefined,
      ];

      for (const malformed of malformedTokens) {
        const response = await request(app)
          .get(`/api/v1/auth/verify-email?token=${malformed || ''}`)
          .set('Origin', 'http://localhost:3000');

        expect([400, 500]).toContain(response.status);
      }
    });
  });
});
