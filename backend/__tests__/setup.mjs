/**
 * Jest Test Setup
 * Global configuration for all test files
 *
 * SECURITY: Test environment isolation
 */

import { beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { applyTestRateLimitProfile } from '../tests/config/testRateLimitProfile.mjs';
import { installBreedProfileCache } from '../tests/config/installBreedProfileCache.mjs';
// Test Memory Budget (2026-12-02): fail a test once this process passes 1.5 GB RSS.
import '../tests/config/memoryGuard.mjs';

// The DB breed cache, as in tests/setup.mjs (Equoria-fbnw8: no JSON fallback).
await installBreedProfileCache();

// Equoria-2yb2b.3: this file must not import packages/database/prismaClient.mjs at the top
// level (tests/setup.mjs says the same, Equoria-ctop1). A setup file is evaluated BEFORE the
// test file, so a static import made the shared client module load first with the default
// client; a suite that puts its own client on globalThis.__prisma before importing the module
// (staffRetiredColumnsNeverInSql, the query-event suites) then silently got the default one.
// Under this config's Security Gate the SQL observer saw zero statements. The helpers below
// import the client when they are CALLED, by which time the test file has run its top level.
async function sharedPrisma() {
  return (await import('../../packages/database/prismaClient.mjs')).default;
}

// Set test environment
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error'; // Reduce test noise

// Rate-limit profile: production. The Security Gate runs every limiter at the
// cap players get, unlike tests/setup.mjs's relaxed profile; the decision and
// its reasons live in tests/config/testRateLimitProfile.mjs (Equoria-bh7j8).
applyTestRateLimitProfile('production');

/**
 * Global test setup - runs once before all tests
 */
beforeAll(async () => {
  // DATABASE_URL must be present; the equoria_test sidecar DB had falsified
  // migration history, so the project switched to running tests directly
  // against the canonical equoria DB (see commit 73a5f075).
  if (!process.env.DATABASE_URL) {
    throw new Error('DANGER: DATABASE_URL is not set!');
  }

  // Clear all test data before starting
  await cleanupDatabase();
});

/**
 * Global test teardown - runs once after all tests
 */
afterAll(async () => {
  await cleanupDatabase();
  // No Prisma disconnect here (Equoria-fefh2.15, as in tests/setup.mjs). This
  // afterAll is registered before the suite's own and runs FIRST, so a disconnect
  // here killed work still in flight: a staff ticket's post-commit email delivery
  // lost its transaction ("Transaction not found ... obtained before
  // disconnecting") and the suite's cleanup then found the email unsettled
  // (Security Gate, staffTicketsAuthz). PrismaCleanupEnvironment.teardown()
  // drains Prisma after ALL suite hooks.
});

/**
 * Before each test - clean slate
 */
beforeEach(async () => {
  if (process.env.TEST_DB_RESET_PER_TEST === 'true') {
    // Optional per-test cleanup for suites that require a fresh DB.
    await cleanupDatabase();
  }
});

/**
 * After each test - cleanup
 */
afterEach(async () => {
  // Ensure all async operations complete before next test
  await new Promise(resolve => setImmediate(resolve));
});

/**
 * Clean all test data from database
 * Order matters due to foreign key constraints - delete child records first!
 */
async function cleanupDatabase() {
  if (process.env.TEST_DB_RESET_PER_TEST !== 'true') {
    return;
  }

  // HARD GUARD (Equoria-seahi / CLAUDE.md §2): .env.test points at the
  // CANONICAL (production) Equoria DB. A whole-table reset against canonical
  // would destroy every real user account + refresh token. Refuse to run any
  // reset against a DATABASE_URL that does not name a dedicated test database
  // (must contain "equoria_test"). This makes the escape hatch impossible to
  // mis-trigger against real data even if the env var is set by accident.
  const dbUrl = process.env.DATABASE_URL ?? '';
  if (!dbUrl.includes('equoria_test')) {
    throw new Error(
      'DANGER (Equoria-seahi): TEST_DB_RESET_PER_TEST=true requested a whole-table ' +
        'reset, but DATABASE_URL does not point at a dedicated test DB ' +
        '(expected substring "equoria_test"). Refusing to wipe the canonical DB. ' +
        'Use a sidecar test database for per-test resets.',
    );
  }

  try {
    const prisma = await sharedPrisma();
    // Even on a confirmed test DB, deletes are SCOPED to fixture rows only
    // (test email) — never a bare deleteMany({}). Children before parents
    // (RefreshToken FK -> User).
    await prisma.refreshToken.deleteMany({
      where: { user: { email: { contains: 'test' } } },
    });
    await prisma.user.deleteMany({
      where: { email: { contains: 'test' } },
    });
    // Add more tables here as needed, children before parents (scoped only).
  } catch (error) {
    // Ignore "table does not exist" errors
    if (!error.message?.includes('does not exist')) {
      console.error('Error cleaning database:', error.message);
    }
  }
}

/**
 * Test Helpers
 */

/**
 * Create test user with default values.
 *
 * Equoria-3gti (21R-SEC-3-REVIEW-2-ADJ-1, 2026-04-29): switched from
 * `${Date.now()}-${Math.random().toString(36).substring(7)}` to
 * `${randomBytes(8).toString('hex')}`. The legacy pattern had two collision modes that
 * surfaced as flaky failures when test scheduling shifted (e.g. after
 * adding a new test file in the security suite):
 *
 *   1. Same-millisecond Date.now() + identical Math.random() output =>
 *      duplicate id / email / username, P2002 unique-constraint
 *      violation on user.create.
 *   2. Math.random().toString(36).substring(7) returns the empty
 *      string when the base-36 representation is shorter than 7
 *      characters (~36^-5 probability per call). The `email` defaulted
 *      to test-${Date.now()}@example.com (no randomId at all), so the
 *      email-collision class was already present even without the
 *      empty-randomId case.
 *
 * randomBytes(8).toString('hex') is collision-free for any practical run length and has
 * no dependence on monotonic clocks, so removes both classes. Phase 3a
 * (commit 85246b2a) updated test-file fixtures to use slice(2,6) but
 * did NOT update this helper — that gap is what surfaced now.
 *
 * The `test-` prefix is preserved so suite-level cleanup queries that
 * filter by `where: { email: { contains: 'test' } }` continue to match.
 */
export async function createTestUser(overrides = {}) {
  const uid = randomBytes(8).toString('hex');
  const defaultUser = {
    id: `test-${uid}`,
    username: overrides.username || `testuser-${uid}`,
    email: overrides.email || `test-${uid}@example.com`,
    firstName: 'Test',
    lastName: 'User',
    password: '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewY5GyGJ4lxPcxqy', // 'password123'
    emailVerified: true, // Fixed: schema uses emailVerified, not isEmailVerified
  };

  const prisma = await sharedPrisma();
  return prisma.user.create({
    data: { emailVerified: true, ...defaultUser, ...overrides },
  });
}

/**
 * Create test refresh token.
 *
 * Equoria-uy73 (2026-04-24): raw JWTs are no longer stored at rest — the
 * DB holds only a SHA-256 hex digest. This helper hashes the synthetic
 * raw value before insert so tests keep a stable, unique row per call.
 */
export async function createTestRefreshToken(userId, overrides = {}) {
  // Equoria-uy73 (review patch P4): the `token` column is gone. A rebased
  // feature branch that still passes `token: '…'` would previously have
  // hit a Prisma validation error; the helper now silently maps to
  // tokenHash, which would let the row insert with the wrong material.
  // Fail fast instead so the rebase-induced bug is impossible to miss.
  if (Object.prototype.hasOwnProperty.call(overrides, 'token')) {
    throw new Error(
      "createTestRefreshToken: 'token' override is no longer supported (Equoria-uy73). " +
        "Use 'rawToken' for the JWT to hash, or 'tokenHash' for an explicit precomputed hash.",
    );
  }
  const { hashRefreshToken } = await import('../utils/tokenRotationService.mjs');
  // Equoria-3gti: randomBytes(8).toString('hex') replaces the Date.now()+Math.random()
  // collision-prone pattern (see createTestUser doc comment for full
  // rationale). The `test-token-` prefix is preserved for grep-friendly
  // identification in audit logs.
  const rawToken = overrides.rawToken ?? `test-token-${randomBytes(8).toString('hex')}`;

  // Caller-supplied `tokenHash` wins. Otherwise hash the raw value.
  const tokenHash = overrides.tokenHash ?? hashRefreshToken(rawToken);

  const defaultToken = {
    userId,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
    lastActivityAt: new Date(),
  };

  // Strip helper-only fields AND the legacy `token` field from overrides
  // so we never leak the removed column name into Prisma.create.
  const { rawToken: _raw, tokenHash: _hash, token: _tok, ...rest } = overrides;
  const prisma = await sharedPrisma();
  const record = await prisma.refreshToken.create({
    data: { ...defaultToken, ...rest, tokenHash },
  });
  // Expose the raw token via `.rawToken` ONLY. We deliberately do NOT also
  // alias `.token = rawToken`: a `.token` field shadowing the removed DB
  // column tempts a future caller to ship the row through code-under-test
  // that thinks it's reading the DB. Caller audit (search for `.token` on
  // refresh-token records) found no remaining reads of `record.token` —
  // the only `.token` reference in tests is `expect(session.token).toBeUndefined()`
  // on the API response, which this rename does not affect.
  record.rawToken = rawToken;
  return record;
}

/**
 * Mock Express request object
 */
export function mockRequest(overrides = {}) {
  return {
    body: {},
    query: {},
    params: {},
    headers: {},
    cookies: {},
    user: null,
    ip: '127.0.0.1',
    originalUrl: '/test',
    method: 'GET',
    get(header) {
      return this.headers[header.toLowerCase()];
    },
    ...overrides,
  };
}

/**
 * Mock Express response object (hand-rolled, no jest.fn())
 * Tracks calls so tests can assert on statusCode, body, _headers, _clearedCookies.
 */
export function mockResponse() {
  const res = {
    statusCode: 200,
    headersSent: false,
    _statusCalled: false,
    body: undefined,
    _headers: {},
    _clearedCookies: [],
    status(code) {
      this.statusCode = code;
      this._statusCalled = true;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    redirect(url) {
      this._redirectUrl = url;
      return this;
    },
    setHeader(key, value) {
      this._headers[key] = value;
      return this;
    },
    clearCookie(name) {
      this._clearedCookies.push(name);
      return this;
    },
  };
  return res;
}

/**
 * Mock Express next function (hand-rolled, no jest.fn())
 * Exposes fn.called (bool) and fn.lastArg for assertions.
 */
export function mockNext() {
  let _called = false;
  const fn = arg => {
    _called = true;
    fn.lastArg = arg;
  };
  fn.lastArg = undefined;
  Object.defineProperty(fn, 'called', { get: () => _called });
  return fn;
}

/**
 * Wait for async operations to complete
 */
export function waitForAsync() {
  return new Promise(resolve => setImmediate(resolve));
}
