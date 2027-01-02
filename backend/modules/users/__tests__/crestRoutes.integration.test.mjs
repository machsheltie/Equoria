/**
 * Equoria-e31ko.2 (slice 2): the crest HTTP routes with the real catalog, which stays
 * `ready: false` until the art lands. Real database, real auth middleware, real CSRF,
 * real 2 KB body cap. No mocks. (Successful saves are covered at service level in
 * crestSave.integration.test.mjs against the test catalog; this file's refusal contract
 * ends by design when `ready` turns true.)
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { crestCatalog } from '../rules/crestCatalog.mjs';
import { testCrest } from './fixtures/crestTestCatalog.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const players = {};

// Real catalog ids, so a refusal can only come from the closed workshop.
const realCrest = () => ({
  version: 1,
  shape: crestCatalog.shapes[0].id,
  fieldPattern: crestCatalog.fieldPatterns[0].id,
  emblem: crestCatalog.emblems[0].id,
  crestColor: crestCatalog.colors[0].id,
  borderColor: crestCatalog.colors[14].id,
  textColor: crestCatalog.colors[12].id,
  bannerCut: crestCatalog.bannerCuts[0].id,
});

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-cresthttp-${label}-${suffix}@test.com`,
      username: `TestFixture-cresthttp-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Crest',
      lastName: label,
      emailVerified: true,
    },
  });
  cleanup.add(() => prisma.user.delete({ where: { id: user.id } }), `fixture user ${label}`);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return { user, token, csrf };
}

const send = (method, path, player) => {
  const pending = request(app)[method](path);
  return pending
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${player.token}`)
    .set('Cookie', player.csrf.cookieHeader)
    .set('X-CSRF-Token', player.csrf.csrfToken);
};

const storedCrest = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { stableCrest: true } })).stableCrest;

beforeAll(async () => {
  players.a = await makePlayer('a');
  players.b = await makePlayer('b');
  // Player b already has a crest; player a must never see it, and no request may change it.
  await prisma.user.update({
    where: { id: players.b.user.id },
    data: { stableCrest: testCrest() },
  });
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('crest routes: sign-in required', () => {
  it.each([
    ['get', '/api/v1/crest/catalog'],
    ['get', '/api/v1/crest'],
    ['put', '/api/v1/crest'],
  ])('%s %s without a token is refused', async (method, path) => {
    // Valid signed-out CSRF credentials, so the CSRF check cannot refuse in place of sign-in.
    const anonymous = await fetchCsrf(app, { origin: ORIGIN });
    const pending = request(app)[method](path);
    const res = await pending
      .set('Origin', ORIGIN)
      .set('Cookie', anonymous.cookieHeader)
      .set('X-CSRF-Token', anonymous.csrfToken)
      .send();
    expect(res.status).toBe(401);
  });

  it('crestAuthCsrf: a PUT without the CSRF token is refused and writes nothing', async () => {
    const res = await request(app)
      .put('/api/v1/crest')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${players.a.token}`)
      .send(realCrest());
    expect(res.status).toBe(403);
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });
});

describe('crestSaveRefusedBeforeReadyHttp: the workshop is closed', () => {
  it('GET /crest/catalog offers nothing but the revision and ready: false', async () => {
    const res = await send('get', '/api/v1/crest/catalog', players.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ assetRevision: crestCatalog.assetRevision, ready: false });
  });

  it('a well-formed PUT naming real catalog ids is 409 and writes nothing', async () => {
    const res = await send('put', '/api/v1/crest', players.a).send(realCrest());
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("The crest workshop isn't open yet");
    expect(JSON.stringify(res.body)).not.toContain(realCrest().shape);
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('even a malformed body gets the readiness refusal first (409), not a detail about the body', async () => {
    const res = await send('put', '/api/v1/crest', players.a).send({ crestUrl: 'https://x.test/a.png' });
    expect(res.status).toBe(409);
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('cross-account: a body naming another player changes nobody', async () => {
    const res = await send('put', '/api/v1/crest', players.a).send({
      ...realCrest(),
      userId: players.b.user.id,
    });
    expect(res.status).toBe(409);
    expect(await storedCrest(players.a.user.id)).toBeNull();
    expect(await storedCrest(players.b.user.id)).toEqual(testCrest());
  });
});

describe('own read', () => {
  it('GET /crest answers about herself only: none yet, and never the other player crest', async () => {
    const res = await send('get', '/api/v1/crest', players.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ crest: null });
  });

  it('GET /crest returns her own stored crest (and no player id)', async () => {
    const res = await send('get', '/api/v1/crest', players.b);
    expect(res.status).toBe(200);
    // testCrest ids are not in the real catalog; the version-1 projection still shows them.
    expect(res.body.data.crest).toMatchObject({ version: 1, shape: testCrest().shape });
    expect(JSON.stringify(res.body)).not.toContain(players.b.user.id);
  });

  it('a path or query naming another player is ignored: the answer is still the signed-in one', async () => {
    const res = await send('get', `/api/v1/crest?userId=${players.b.user.id}`, players.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ crest: null });
  });
});

describe('crestBodyLimit (CR-11)', () => {
  it('a JSON body over 2 KB is 413 and writes nothing', async () => {
    const res = await send('put', '/api/v1/crest', players.a).send({
      ...realCrest(),
      pad: 'x'.repeat(3000),
    });
    expect(res.status).toBe(413);
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('a chunked body over 2 KB is 413 (reading stops at the cap, no Content-Length to go by)', async () => {
    const server = await new Promise(resolve => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
    try {
      const status = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            host: '127.0.0.1',
            port: server.address().port,
            method: 'PUT',
            path: '/api/v1/crest',
            headers: {
              Origin: ORIGIN,
              Authorization: `Bearer ${players.a.token}`,
              Cookie: players.a.csrf.cookieHeader,
              'X-CSRF-Token': players.a.csrf.csrfToken,
              'Content-Type': 'application/json',
              'Transfer-Encoding': 'chunked',
            },
          },
          res => {
            res.resume();
            res.on('end', () => resolve(res.statusCode));
          },
        );
        req.on('error', reject);
        const body = JSON.stringify({ ...realCrest(), pad: 'x'.repeat(3000) });
        req.write(body.slice(0, 1500));
        req.write(body.slice(1500));
        req.end();
      });
      expect(status).toBe(413);
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('urlencoded and plain-text bodies are 415', async () => {
    const text = await send('put', '/api/v1/crest', players.a).set('Content-Type', 'text/plain').send('hello');
    expect(text.status).toBe(415);
    const form = await send('put', '/api/v1/crest', players.a)
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('shape=abc');
    expect(form.status).toBe(415);
  });

  it('a valid body under 2 KB is parsed and reaches the readiness refusal (409)', async () => {
    const res = await send('put', '/api/v1/crest', players.a).send({
      ...realCrest(),
      pad: 'x'.repeat(1500),
    });
    expect(res.status).toBe(409);
  });

  it('a bodyless GET passes untouched', async () => {
    const res = await send('get', '/api/v1/crest', players.a);
    expect(res.status).toBe(200);
  });

  it('other routes keep the global parser (a body over 2 KB is not refused by this cap)', async () => {
    const res = await send('put', '/api/v1/auth/profile', players.a).send({ bio: 'x'.repeat(3000) });
    expect(res.status).not.toBe(413);
  });
});

describe('crestNotWritableElsewhere (CR-06)', () => {
  it('PUT /auth/profile never stores a stableCrest key', async () => {
    await send('put', '/api/v1/auth/profile', players.a).send({
      bio: 'Hello',
      stableCrest: testCrest(),
    });
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('PATCH /auth/profile/preferences never stores a stableCrest key', async () => {
    await send('patch', '/api/v1/auth/profile/preferences', players.a).send({
      stableCrest: testCrest(),
    });
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });

  it('PUT /users/:id never stores a stableCrest key', async () => {
    await send('put', `/api/v1/users/${players.a.user.id}`, players.a).send({
      stableCrest: testCrest(),
    });
    expect(await storedCrest(players.a.user.id)).toBeNull();
  });
});

describe('crestRateLimit', () => {
  it('the profile rate limiter is on the crest routes (it exposes its rate-limit headers)', async () => {
    const res = await send('get', '/api/v1/crest', players.a);
    expect(
      Object.keys(res.headers).some(
        name => name.toLowerCase().startsWith('ratelimit') || name.toLowerCase().startsWith('x-ratelimit'),
      ),
    ).toBe(true);
  });
});
