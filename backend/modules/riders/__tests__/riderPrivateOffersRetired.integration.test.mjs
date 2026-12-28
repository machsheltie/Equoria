/**
 * Equoria-cs5sh.9: the private rider offers are retired.
 *
 * OWNER RULING (Q-DESK-873 B, 2026-12-18): riders are one shared world pool every
 * player sees. Old contract: each player had a private list of rider offers at
 * /api/v1/riders/marketplace, hired by marketplaceId, with a paid refresh. New
 * contract: a hire names a pool rider (/api/v1/riders/free-agents/hire), and the
 * three old routes answer 404 to a signed-in player and write nothing.
 *
 * Real DB, real HTTP, real auth, real CSRF. One scoped user, removed fail-loud.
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
const fixturePrefix = 'TestFixture-cs5sh9-offers';
const startingMoney = 10000;

describe('Equoria-cs5sh.9: the private rider offer routes are gone', () => {
  const cleanup = createCleanupTracker();
  let user;
  let token;
  let csrf;

  beforeAll(async () => {
    const suffix = randomBytes(6).toString('hex');
    user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${suffix}`,
        email: `${fixturePrefix}-${suffix}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Cs5sh9',
        lastName: 'Offers',
        money: startingMoney,
        settings: {},
      },
    });
    cleanup.add(() => prisma.rider.deleteMany({ where: { userId: user.id } }), 'riders');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger rows');
    cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: user.id } }), 'offer state');
    cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), 'user');
    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  const authed = req =>
    req
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${token}`)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);

  it.each([
    ['get', '/api/v1/riders/marketplace', undefined],
    ['post', '/api/v1/riders/marketplace/hire', { marketplaceId: 'mkt-rider-retired' }],
    ['post', '/api/v1/riders/marketplace/refresh', { force: true }],
  ])('%s %s answers 404 and writes nothing', async (method, path, body) => {
    const res = await authed(request(app)[method](path)).send(body);

    expect(res.status).toBe(404);
    expect(await prisma.rider.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.staffMarketplaceState.count({ where: { userId: user.id } })).toBe(0);
    const after = await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } });
    expect(Number(after.money)).toBe(startingMoney);
  });
});
