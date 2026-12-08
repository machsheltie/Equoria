/**
 * Retired-route 410 replies must name replacement routes that are really mounted
 * (Equoria-xfzxz, Codex VERDICT REVISE). The 410 bodies once recommended
 * `POST /api/shows/create` and `POST /api/competition/enter`, but only the
 * versioned `/api/v1/*` mounts exist, so a player following the advice got 404.
 *
 * Real app, real `equoria_test` database, no mocks. For every retired door the
 * test reads the "METHOD /api/..." paths out of the 410 message and calls each
 * one; a mounted route answers 401/400/403/etc., never 404.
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
const uid = () => randomBytes(6).toString('hex');
const cleanup = createCleanupTracker();

let user;
let token;

// Every authenticated retired door that answers 410.
const retiredDoors = [
  { method: 'post', url: '/api/v1/competition/enter-show' },
  { method: 'post', url: '/api/v1/competition/execute' },
  { method: 'put', url: '/api/v1/horses/1' },
  { method: 'post', url: '/api/v1/horses/1/award-xp' },
  { method: 'post', url: '/api/v1/grooms/interact' },
  { method: 'put', url: '/api/v1/grooms/1/bonus-traits' },
];

const recommendedRoutes = message =>
  [...String(message).matchAll(/\b(GET|POST|PUT|PATCH|DELETE) (\/api\/[^\s,;]+)/g)].map(m => ({
    method: m[1].toLowerCase(),
    label: m[1],
    url: m[2].replace(/[.)]+$/, '').replace(/:[A-Za-z]+/g, '1'),
  }));

beforeAll(async () => {
  cleanup.add(() => (user ? prisma.user.delete({ where: { id: user.id } }) : undefined), 'user');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `xfzxz-${uid()}@test.com`,
      username: `xfzxz${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Retired',
      lastName: 'Door',
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
}, 30000);

afterAll(() => cleanup.run(), 30000);

async function call(method, url) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const pending = request(app)[method](url);
  return pending
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({});
}

describe('Equoria-xfzxz: 410 replies recommend routes that are mounted', () => {
  for (const door of retiredDoors) {
    it(`${door.method.toUpperCase()} ${door.url} answers 410 and every path it recommends is versioned and mounted`, async () => {
      const res = await call(door.method, door.url);
      expect(res.status).toBe(410);

      // No unversioned /api/<x> advice: only /api/v1/* is mounted.
      const unversioned = [...String(res.body.message).matchAll(/\/api\/(?!v1\/)\S+/g)].map(m => m[0]);
      expect(unversioned).toEqual([]);

      for (const rec of recommendedRoutes(res.body.message)) {
        // Anonymous on purpose: a mounted route refuses with 401/403 before any
        // lookup, while a real 404 would mean the path is not mounted at all
        // (an authenticated call to a made-up horse id 404s for the wrong reason).
        const followed = await request(app)[rec.method](rec.url).set('Origin', ORIGIN).send({});
        expect({ route: `${rec.method} ${rec.url}`, status: followed.status }).not.toEqual({
          route: `${rec.method} ${rec.url}`,
          status: 404,
        });
      }
    });
  }

  it('the two competition replies recommend show creation and entry', async () => {
    for (const door of retiredDoors.slice(0, 2)) {
      const res = await call(door.method, door.url);
      const recs = recommendedRoutes(res.body.message).map(r => `${r.label} ${r.url}`);
      expect(recs).toEqual(expect.arrayContaining(['POST /api/v1/shows/create', 'POST /api/v1/competition/enter']));
    }
  });
});
