/**
 * Equoria-e31ko.1 (slice 2): the avatar HTTP routes with the real catalog, which stays
 * `ready: false` until the art lands. Real database, real auth middleware, real CSRF,
 * real 2 KB body cap. No mocks. (Successful saves are covered at service level in
 * avatarSave.integration.test.mjs against the test catalog; this file's refusal
 * contract ends by design in B7, when `ready` turns true.)
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { avatarCatalog } from '../rules/avatarCatalog.mjs';
import { grantAttireEntryTx } from '../services/attireEntryService.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();
const players = {};

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-avatarhttp-${label}-${suffix}@test.com`,
      username: `TestFixture-avatarhttp-${label}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Avatar',
      lastName: label,
      emailVerified: true,
    },
  });
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }, `fixture user ${label}`);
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

const storedAvatar = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } })).avatar;

beforeAll(async () => {
  players.a = await makePlayer('a');
  players.b = await makePlayer('b');
  // Player b owns a piece; player a must never see it.
  await prisma.$transaction(tx =>
    grantAttireEntryTx(tx, {
      userId: players.b.user.id,
      itemId: avatarCatalog.items[0].id,
      color: avatarCatalog.items[0].colors[0],
      origin: 'ownerGrant',
    }),
  );
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('avatar routes: sign-in required', () => {
  it.each([
    ['get', '/api/v1/avatar/catalog', undefined],
    ['get', '/api/v1/avatar', undefined],
    ['put', '/api/v1/avatar', avatarCatalog.defaultLook],
  ])('%s %s without a token is refused', async (method, path, body) => {
    const pending = request(app)[method](path).set('Origin', ORIGIN);
    if (method !== 'get') {
      const csrf = await fetchCsrf(app, { origin: ORIGIN });
      pending.set('Cookie', csrf.cookieHeader).set('X-CSRF-Token', csrf.csrfToken);
    }
    const res = await (body === undefined ? pending.send() : pending.send(body));
    expect(res.status).toBe(401);
  });

  it('a PUT without the CSRF token is refused', async () => {
    const res = await request(app)
      .put('/api/v1/avatar')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${players.a.token}`)
      .send(avatarCatalog.defaultLook);
    expect(res.status).toBe(403);
    expect(await storedAvatar(players.a.user.id)).toBeNull();
  });
});

describe('avatarSaveRefusedBeforeReadyHttp: the dressing room is closed', () => {
  it('GET /avatar/catalog offers nothing but the revision and ready: false', async () => {
    const res = await send('get', '/api/v1/avatar/catalog', players.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ assetRevision: avatarCatalog.assetRevision, ready: false });
  });

  it('a well-formed PUT naming real catalog ids is 409 and writes nothing', async () => {
    const res = await send('put', '/api/v1/avatar', players.a).send(avatarCatalog.defaultLook);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe("The dressing room isn't open yet");
    expect(JSON.stringify(res.body)).not.toContain(avatarCatalog.defaultLook.base);
    expect(await storedAvatar(players.a.user.id)).toBeNull();
  });

  it('cross-account: a body naming another player changes nobody', async () => {
    const res = await send('put', '/api/v1/avatar', players.a).send({
      ...avatarCatalog.defaultLook,
      userId: players.b.user.id,
    });
    expect(res.status).toBe(409);
    expect(await storedAvatar(players.a.user.id)).toBeNull();
    expect(await storedAvatar(players.b.user.id)).toBeNull();
  });
});

describe('own read', () => {
  it("GET /avatar answers about herself only: no avatar yet and none of another player's attire", async () => {
    const res = await send('get', '/api/v1/avatar', players.a);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ avatar: null, entries: [] });
  });

  it('GET /avatar lists her own entries with authored labels', async () => {
    const res = await send('get', '/api/v1/avatar', players.b);
    expect(res.status).toBe(200);
    expect(res.body.data.entries).toHaveLength(1);
    expect(res.body.data.entries[0]).toMatchObject({
      itemId: avatarCatalog.items[0].id,
      itemLabel: avatarCatalog.items[0].label,
    });
  });
});

describe('request size cap (R-11)', () => {
  it('a JSON body over 2 KB is 413 and writes nothing', async () => {
    const res = await send('put', '/api/v1/avatar', players.a).send({
      ...avatarCatalog.defaultLook,
      pad: 'x'.repeat(3000),
    });
    expect(res.status).toBe(413);
    expect(await storedAvatar(players.a.user.id)).toBeNull();
  });

  it('a body that is not JSON is 415', async () => {
    const res = await send('put', '/api/v1/avatar', players.a).set('Content-Type', 'text/plain').send('hello');
    expect(res.status).toBe(415);
  });

  it('a bodyless GET passes untouched', async () => {
    const res = await send('get', '/api/v1/avatar', players.a);
    expect(res.status).toBe(200);
  });

  it('other routes keep the global parser (a body over 2 KB is not refused by this cap)', async () => {
    const res = await send('put', '/api/v1/auth/profile', players.a).send({ bio: 'x'.repeat(3000) });
    expect(res.status).not.toBe(413);
  });
});

describe('the avatar column is not writable through the profile routes (R-06)', () => {
  it('PUT /auth/profile never stores an avatar key', async () => {
    await send('put', '/api/v1/auth/profile', players.a).send({
      bio: 'Hello',
      avatar: avatarCatalog.defaultLook,
    });
    expect(await storedAvatar(players.a.user.id)).toBeNull();
  });

  it('PATCH /auth/profile/preferences never stores an avatar key', async () => {
    await send('patch', '/api/v1/auth/profile/preferences', players.a).send({
      avatar: avatarCatalog.defaultLook,
    });
    expect(await storedAvatar(players.a.user.id)).toBeNull();
  });
});
