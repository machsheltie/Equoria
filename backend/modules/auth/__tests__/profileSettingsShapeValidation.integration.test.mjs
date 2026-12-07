/**
 * Settings shape-validation and write atomicity on the account-edit doors the
 * game uses: PUT /api/v1/auth/profile (bio, stable name, username, display and
 * notification settings) and PATCH /api/v1/auth/profile/preferences (the known
 * preference toggles). Equoria-bddjw (CWE-915 nested-write hardening) and
 * Equoria-6p398.1 (settings write atomicity).
 *
 * Moved here from modules/users/__tests__/userSettingsShapeValidation by
 * Equoria-xfzxz: that suite drove PUT /api/v1/users/:id with a `settings` body,
 * the duplicate account-edit door removed by owner ruling Q-DESK-511 A
 * (2026-12-07). Each case now sends the same content to the live door that owns
 * it: `settings.preferences` to PATCH /auth/profile/preferences, and
 * `settings.display` / `settings.notifications` to PUT /auth/profile. The
 * assertions are unchanged. The atomicity case fails the identity part on a
 * taken username (this door's identity write) instead of a taken email, which
 * this door refuses before any write.
 *
 * The oversized-blob case needed the 4 KB cap the removed door carried; it was
 * moved onto PUT /auth/profile with this suite.
 *
 * No bypass headers. Real auth token. Real CSRF. Real DB writes + re-reads.
 * Scoped fixture cleanup.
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
/** Extra fixture users created inside individual tests. */
const extraUserIds = [];
const cleanup = createCleanupTracker();

beforeAll(async () => {
  const suffix = `${uid()}${uid()}`;
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-settingsshape-${suffix}@test.com`,
      username: `TestFixture-settingsshape-${suffix}`,
      password: '$2b$12$originalHashThatShouldNeverChange.XXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Legit',
      lastName: 'User',
      money: 500,
      role: 'user',
      // Seed server-owned settings state we expect to survive a settings update.
      settings: {
        completedOnboarding: true,
        onboardingStep: 3,
        milestones: { firstHorse: true },
        inventory: { hay: 42 },
        preferences: { emailSystem: true },
      },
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
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: extraUserIds } } }), 'extra-users');
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

/**
 * Send an account-edit request with full auth (JWT + CSRF) and return the
 * response plus a fresh DB read of the user row.
 *
 * Equoria-myfc5 / plw0h: per-user CSRF binding. The CSRF token must be issued
 * under the SAME sessionIdentifier the mutation resolves to, so the access
 * token is forwarded as a cookie on the GET /csrf-token call.
 */
async function send(method, path, body) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  const agent = request(app);
  const res = await agent[method](path)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);

  const fresh = await prisma.user.findUnique({ where: { id: user.id } });
  return { res, fresh };
}

const putProfile = body => send('put', '/api/v1/auth/profile', body);
const patchPreferences = body => send('patch', '/api/v1/auth/profile/preferences', body);

describe('PUT /api/v1/auth/profile — settings write atomicity (Equoria-6p398.1)', () => {
  it('leaves settings untouched when the identity update fails on a taken username', async () => {
    // A second account owns the username this request will try to claim.
    const suffix = `${uid()}${uid()}`;
    const other = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `testfixture-settingsatomic-${suffix}@test.com`,
        // Inside the door's 3-30 letters, digits and underscores, so the refusal
        // is the taken name, not the format.
        username: `Taken_${suffix}`,
        password: '$2b$12$originalHashThatShouldNeverChange.XXXXXXXXXXXXXXXXXXXXX',
        firstName: 'Other',
        lastName: 'User',
        money: 0,
        role: 'user',
        settings: {},
      },
    });
    extraUserIds.push(other.id);

    const before = await prisma.user.findUnique({ where: { id: user.id } });
    expect(before.settings.preferences.emailSystem).toBe(true);

    const { res, fresh } = await putProfile({
      notifications: { emailSystem: false },
      display: { theme: 'claimed' },
      username: other.username,
    });

    // The request failed …
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.status).toBe(409); // on the taken username
    // … so NO player state may have moved.
    expect(fresh.settings).toEqual(before.settings);
    expect(fresh.settings.preferences.emailSystem).toBe(true);
    expect(fresh.username).toBe(before.username);
    expect(fresh.email).toBe(before.email);
    expect(fresh.emailVerified).toBe(before.emailVerified);
  });
});

describe('account-edit doors — settings shape validation (Equoria-bddjw)', () => {
  // ─── Sentinel-positive: arbitrary nested keys MUST be rejected ──────────────

  it('MUST reject an unknown top-level settings key (PUT /auth/profile)', async () => {
    const { res, fresh } = await putProfile({ settings: { isAdmin: true, evil: 'payload' } });

    expect(res.status).toBe(400);
    // Nothing arbitrary persisted.
    expect(fresh.settings.isAdmin).toBeUndefined();
    expect(fresh.settings.evil).toBeUndefined();
  });

  it('MUST reject an unknown preference key (PATCH /auth/profile/preferences)', async () => {
    const { res, fresh } = await patchPreferences({ hackedPref: true });

    expect(res.status).toBe(400);
    expect(fresh.settings.preferences.hackedPref).toBeUndefined();
  });

  it('MUST reject a non-primitive (nested-object) preference value (PATCH /auth/profile/preferences)', async () => {
    const { res } = await patchPreferences({ emailSystem: { nested: 'object' } });
    expect(res.status).toBe(400);
  });

  it('MUST reject a non-object settings value (PUT /auth/profile display and notifications)', async () => {
    const display = await putProfile({ display: 'not-an-object' });
    expect(display.res.status).toBe(400);
    const notifications = await putProfile({ notifications: 'not-an-object' });
    expect(notifications.res.status).toBe(400);
  });

  it('MUST reject an oversized settings blob (unbounded-blob guard, PUT /auth/profile)', async () => {
    // ~5 KB string under a display key — well over the 4 KB cap.
    const huge = 'x'.repeat(5000);
    const { res, fresh } = await putProfile({ display: { highContrast: huge } });

    expect(res.status).toBe(400);
    // The huge value must not have been written.
    const stored = fresh.settings.display?.highContrast;
    expect(stored).not.toBe(huge);
  });

  // ─── Positive-path: known-key contents MUST be accepted + merged ────────────

  it('MUST accept known notifications/display/preferences keys', async () => {
    const preferences = await patchPreferences({ inAppTraining: false });
    expect(preferences.res.status).toBe(200);
    const { res, fresh } = await putProfile({
      display: { reducedMotion: true },
      notifications: { something: true },
    });

    expect(res.status).toBe(200);
    expect(fresh.settings.preferences.inAppTraining).toBe(false);
    expect(fresh.settings.display.reducedMotion).toBe(true);
    expect(fresh.settings.notifications.something).toBe(true);
  });

  it('MUST preserve server-owned settings keys (no clobber) and merge preferences', async () => {
    const { res, fresh } = await patchPreferences({ inAppNews: true });

    expect(res.status).toBe(200);
    // Server-owned keys survive the update.
    expect(fresh.settings.completedOnboarding).toBe(true);
    expect(fresh.settings.onboardingStep).toBe(3);
    expect(fresh.settings.milestones).toMatchObject({ firstHorse: true });
    expect(fresh.settings.inventory).toMatchObject({ hay: 42 });
    // New preference merged in WITHOUT clobbering the pre-seeded one.
    expect(fresh.settings.preferences.inAppNews).toBe(true);
    expect(fresh.settings.preferences.emailSystem).toBe(true);
  });
});
