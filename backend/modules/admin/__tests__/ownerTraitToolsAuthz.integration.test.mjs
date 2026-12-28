/**
 * The three trait tools are Stacey's alone (Equoria-p7g0n).
 *
 * Owner ruling Q-DESK-509 A (2026-12-07): keep the trait list with rarities,
 * the trait-reveal totals and the "run tonight's trait pass now" button, in the
 * Steward's Office, for the Owner only. Hidden traits and rarities are hers
 * alone; never admins, moderators or players.
 *   GET  /api/v1/admin/traits/definitions  (the trait list with rarities)
 *   GET  /api/v1/admin/traits/analytics    (the trait-reveal totals)
 *   POST /api/v1/admin/traits/evaluate     (run tonight's trait pass now)
 *
 * Old contract: the admin router's requireRole('admin') was their only role
 * gate, so every admin could read the rarities and the totals and run the
 * pass. Ruling: the checked-in owner reads both lists and passes the pass's
 * role gate; a checked-in admin, a moderator and a player are refused with
 * 403 'Insufficient permissions', even with a valid CSRF pair; no token is 401.
 * The owner's full run of the pass is pinned in manualJobTriggersRunLog (it
 * runs over every horse in the shared database); here she is shown past the
 * role gate, where the CSRF layer answers a request that carries no pair.
 *
 * Mutation evidence: with the owner gate removed from these three routes, the
 * admin cases fail (the admin reaches the handler and gets 200 / the CSRF 403).
 *
 * Real Express app, real JWT, real CSRF, real staff check-in, real DB. No mocks.
 *
 * Game-wide suite lock exclusive: should the owner gate ever regress, the
 * admin's request reaches the trait pass, which runs over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { traitRosterIds } from '../../traits/index.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-p7g0n';
const listRoute = '/api/v1/admin/traits/definitions';
const totalsRoute = '/api/v1/admin/traits/analytics';
const passRoute = '/api/v1/admin/traits/evaluate';

async function makeAccount(role) {
  const tag = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${role}-${tag}@example.com`,
      username: `${fixturePrefix}-${role}-${tag}`.slice(0, 30),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Trait',
      lastName: role,
      role,
      money: 0,
      settings: {},
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

function getAsCheckedIn(account, path) {
  return request(app)
    .get(path)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Cookie', account.device)
    .set('Origin', origin);
}

async function postAsCheckedIn(account, path) {
  const csrf = await fetchCsrf(app, {
    origin,
    extraCookies: [`accessToken=${account.token}`, account.device],
  });
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({});
}

describe('Q-DESK-509: the trait list, the reveal totals and the trait pass are the Owner’s alone', () => {
  const cleanup = createCleanupTracker();
  const accounts = {};

  beforeAll(async () => {
    for (const role of ['user', 'moderator', 'admin', 'owner']) {
      accounts[role] = await makeAccount(role);
    }
    const ids = Object.values(accounts).map(a => a.user.id);
    cleanup.add(() => deleteUsersInLockOrder(ids), 'trait tool accounts');
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it.each([
    ['the trait list', 'get', listRoute],
    ['the reveal totals', 'get', totalsRoute],
    ['the trait pass', 'post', passRoute],
  ])('refuses %s without a token (401)', async (_tool, method, path) => {
    const res = await request(app)[method](path).set('Origin', origin).send();

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  describe.each([
    ['a checked-in admin', 'admin'],
    ['a checked-in moderator', 'moderator'],
    ['a player', 'user'],
  ])('%s', (_who, role) => {
    it('is refused the trait list, and no rarity is sent (403)', async () => {
      const res = await getAsCheckedIn(accounts[role], listRoute);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ success: false, message: 'Insufficient permissions' });
      expect(JSON.stringify(res.body)).not.toMatch(/rarity|legendary|ultraRare/);
    });

    it('is refused the reveal totals (403)', async () => {
      const res = await getAsCheckedIn(accounts[role], totalsRoute);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ success: false, message: 'Insufficient permissions' });
      expect(res.body).not.toHaveProperty('data');
    });

    it('is refused the trait pass, even with a valid CSRF pair (403)', async () => {
      const res = await postAsCheckedIn(accounts[role], passRoute);

      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({ success: false, message: 'Insufficient permissions' });
      expect(res.body).not.toHaveProperty('data');
    });
  });

  it('gives the checked-in owner the twenty traits, each with its authored label and rarity', async () => {
    const res = await getAsCheckedIn(accounts.owner, listRoute);

    expect(res.status).toBe(200);
    expect(res.body.data.map(trait => trait.name)).toEqual(traitRosterIds);
    const heart = res.body.data.find(trait => trait.name === 'heart');
    expect(heart).toMatchObject({ label: 'Heart', type: 'positive', rarity: 'legendary' });
    const eagerLearner = res.body.data.find(trait => trait.name === 'eagerLearner');
    expect(eagerLearner).toMatchObject({ label: 'Eager Learner', rarity: 'uncommon' });
  });

  it('gives the checked-in owner the reveal totals', async () => {
    const res = await getAsCheckedIn(accounts.owner, totalsRoute);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual(
      expect.objectContaining({
        total: expect.any(Number),
        byTraitName: expect.any(Object),
        byCategory: expect.objectContaining({
          positive: expect.any(Number),
          negative: expect.any(Number),
        }),
      }),
    );
  });

  it('lets the checked-in owner past the trait pass’s role gate (the CSRF layer answers a request without a pair)', async () => {
    const res = await request(app)
      .post(passRoute)
      .set('Authorization', `Bearer ${accounts.owner.token}`)
      .set('Cookie', accounts.owner.device)
      .set('Origin', origin)
      .send({});

    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Invalid CSRF token. Please refresh the page and try again.');
  });
});
