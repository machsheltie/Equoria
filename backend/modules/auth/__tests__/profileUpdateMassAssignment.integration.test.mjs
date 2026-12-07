/**
 * Sentinel-positive integration test for CWE-915/CWE-269 mass-assignment /
 * self-privilege-escalation on the account-edit door, PUT /api/v1/auth/profile.
 *
 * Moved here from modules/users/__tests__/userUpdateMassAssignment (Equoria-qia4j)
 * by Equoria-xfzxz: that suite drove PUT /api/v1/users/:id, the duplicate
 * account-edit door removed by owner ruling Q-DESK-511 A (2026-12-07). Every
 * assertion now runs against the door the game uses. Two changes, both because
 * of what this door writes:
 *   - Each protected field rides with a legitimate `bio` change, so the request
 *     is accepted (200) and the protected field is proven ignored, not merely
 *     refused with the rest of the body.
 *   - The allowlist positives were firstName and lastName, which only the
 *     removed door wrote. This door writes username, bio and the display /
 *     notification settings; those are the positives now.
 *
 * FAILING TEST FIRST (EDGE_CASE_FIX_DISCIPLINE §1):
 *   - These tests MUST FAIL against the un-patched controller.
 *   - After the allowlist fix is applied they MUST PASS.
 *
 * No bypass headers. Real auth token. Real CSRF. Real DB writes + re-reads.
 * Co-located in backend/modules/users/__tests__/ per module-test convention.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';

const ORIGIN = 'http://localhost:3000';

/** Unique hex suffix so parallel test runs never collide on username/email. */
const uid = () => randomBytes(4).toString('hex');

let user;
let token;
const cleanup = createCleanupTracker();

beforeAll(async () => {
  const suffix = `${uid()}${uid()}`;
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-massassign-${suffix}@test.com`,
      username: `TestFixture-massassign-${suffix}`,
      password: '$2b$12$originalHashThatShouldNeverChange.XXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Legit',
      lastName: 'User',
      money: 500,
      role: 'user',
      settings: {},
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  // Scoped, fail-loud cleanup (Equoria-cu3t5) — only the row this suite
  // created; replaces a swallowed cleanup catch. FK order (Equoria-myfc5):
  // delete any horses owned by this fixture user BEFORE the user row, because
  // Horse.userId is onDelete:Restrict (schema:282) — a user delete would P2003
  // if a horse referenced it.
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

// ─── Helper ──────────────────────────────────────────────────────────────────

/**
 * Send PUT /api/v1/auth/profile with full auth (JWT + CSRF) and return the
 * response plus a fresh DB read of the user row.
 *
 * Equoria-myfc5 / plw0h: per-user CSRF binding. The CSRF token must be issued
 * under the SAME sessionIdentifier the mutation resolves to. The PUT
 * authenticates via the Bearer header → req.user.id; so the token must also be
 * issued bound to user.id. We forward the access token as a cookie on the
 * GET /csrf-token call (fetchCsrf shims req.user from it), and the returned
 * cookieHeader carries both that access cookie and the csrf cookie onto the PUT.
 */
async function doPut(body) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  const res = await request(app)
    .put('/api/v1/auth/profile')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);

  // Re-read the DB row so tests can assert on persisted state.
  const fresh = await prisma.user.findUnique({ where: { id: user.id } });
  return { res, fresh };
}

// ─── Sentinel-positive: PROTECTED fields MUST be immutable via this endpoint ─

describe('PUT /api/v1/auth/profile — mass-assignment protection (Equoria-qia4j)', () => {
  it('MUST NOT allow a user to self-escalate role to admin', async () => {
    const { res, fresh } = await doPut({ role: 'admin', bio: 'Role attempt' });

    // The request is valid-shaped, so it succeeds; the key assertion is on the
    // DB row — the role must not have changed.
    expect(res.status).toBe(200);
    expect(fresh.settings.bio).toBe('Role attempt');
    expect(fresh.role).toBe('user'); // PROTECTED — must remain unchanged
  });

  it('MUST NOT allow a user to set their own money arbitrarily', async () => {
    const { res, fresh } = await doPut({ money: 999_999_999, bio: 'Money attempt' });

    expect(res.status).toBe(200);
    expect(fresh.money).toBe(user.money); // PROTECTED — must remain at original 500
  });

  it('MUST NOT allow a user to overwrite their own password hash', async () => {
    const knownHash = '$2b$12$attackerKnownHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';
    const { res, fresh } = await doPut({ password: knownHash, bio: 'Password attempt' });

    expect(res.status).toBe(200);
    expect(fresh.password).toBe(user.password); // PROTECTED — original hash must stand
  });

  it('MUST NOT allow a user to set level arbitrarily', async () => {
    const { res, fresh } = await doPut({ level: 999, bio: 'Level attempt' });

    expect(res.status).toBe(200);
    expect(fresh.level).toBe(user.level); // PROTECTED
  });

  it('MUST NOT allow a user to set xp arbitrarily', async () => {
    const { res, fresh } = await doPut({ xp: 999_999, bio: 'Xp attempt' });

    expect(res.status).toBe(200);
    expect(fresh.xp).toBe(user.xp); // PROTECTED
  });

  // ─── Positive-path: the fields this door writes MUST be updatable ─────────

  it('MUST allow updating username', async () => {
    const username = `Massassign_${uid()}`;
    const { res, fresh } = await doPut({ username });

    expect(res.status).toBe(200);
    expect(fresh.username).toBe(username); // WRITABLE — must have changed
  });

  it('MUST allow updating bio', async () => {
    const { res, fresh } = await doPut({ bio: 'A legitimate barn biography' });

    expect(res.status).toBe(200);
    expect(fresh.settings.bio).toBe('A legitimate barn biography'); // WRITABLE
  });

  it('MUST allow updating display settings with known-key contents', async () => {
    // Equoria-bddjw: display / notifications are flat objects of primitives.
    const newDisplay = { highContrast: true };
    const { res, fresh } = await doPut({ display: newDisplay });

    expect(res.status).toBe(200);
    // Merged into the stored settings JSON.
    expect(fresh.settings).toMatchObject({ display: newDisplay });
  });

  // ─── Recovery-identity policy ──────────────────────────────────────────────
  //
  // CONTRACT CHANGE (Equoria-6p398.5, Finding 5): the address is immovable from
  // every ordinary profile surface; it moves only through
  // POST /auth/email-change/request (fresh password) plus confirmation of a link
  // mailed to the new address. Full flow coverage:
  // modules/auth/__tests__/emailChangeRecoveryIdentity.integration.test.mjs.

  it('MUST refuse a changed email outright, leaving address and verification untouched', async () => {
    // Mark the user as verified first.
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });

    const newEmail = `testfixture-newemail-${uid()}${uid()}@test.com`;
    const { res, fresh } = await doPut({ email: newEmail });

    expect(res.status).toBe(403);
    expect(fresh.email).toBe(user.email); // address did NOT move
    expect(fresh.emailVerified).toBe(true); // verification NOT disturbed
    expect(fresh.emailVerifiedAt).not.toBeNull();
    // And nothing was staged behind the player's back.
    expect(await prisma.emailVerificationToken.count({ where: { userId: user.id } })).toBe(0);
  });

  it('MUST NOT reset emailVerified when email is unchanged', async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });

    // Send a non-email field; email should be untouched
    const { res, fresh } = await doPut({ bio: 'NoEmailChange' });

    expect(res.status).toBe(200);
    expect(fresh.emailVerified).toBe(true); // MUST remain true — email unchanged
  });

  it('MUST NOT reset emailVerified on a no-op resubmission of the SAME email', async () => {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });

    const { res, fresh } = await doPut({ email: user.email, bio: 'SameEmail' });

    expect(res.status).toBe(200);
    expect(fresh.email).toBe(user.email);
    expect(fresh.emailVerified).toBe(true);
    expect(fresh.emailVerifiedAt).not.toBeNull();
  });
});
