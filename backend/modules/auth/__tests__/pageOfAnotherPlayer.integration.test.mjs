/**
 * A request from the page of a player who is not the one signed in is refused, and
 * neither reads nor changes anything of the player who is (Equoria-111ea).
 *
 * The page names its player in the X-Equoria-Player header. The name can only
 * refuse: who is asking still comes from the sign-in cookie alone. Real database,
 * real HTTP, real CSRF, nothing mocked.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser } from '../../../__tests__/config/test-helpers.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const pagePlayer = 'X-Equoria-Player';
const refusal = {
  status: 409,
  body: {
    success: false,
    status: 'error',
    code: 'differentPlayer',
    message: 'Another player is signed in on this browser.',
  },
};

const cleanup = createCleanupTracker();
let first;
let second;
/** The second player's sign-in: the cookies this browser now holds. */
let cookies;

/** The cookies of a new sign-in. */
async function signIn(player) {
  const signedIn = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: player.email, password: player.plainPassword });
  expect(signedIn.status).toBe(200);
  return signedIn.headers['set-cookie'].map(cookie => cookie.split(';')[0]);
}

beforeAll(async () => {
  first = await createTestUser();
  second = await createTestUser();
  const userId = { in: [first.id, second.id] };
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId } }), 'refreshTokens');
  cleanup.add(() => prisma.userPresence.deleteMany({ where: { userId } }), 'userPresence');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId } }), 'transactions');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: userId } }), 'users');

  cookies = await signIn(second);
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

const answerOf = ({ status, body }) => ({ status, body });

const balances = async () => {
  const rows = await prisma.user.findMany({
    where: { id: { in: [first.id, second.id] } },
    select: { id: true, money: true },
  });
  return Object.fromEntries(rows.map(({ id, money }) => [id, money]));
};

async function collectPay(headers) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookies });
  return request(app)
    .post('/api/v1/bank/claim')
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .set(headers)
    .send({});
}

const read = (path, headers) => request(app).get(path).set('Origin', ORIGIN).set('Cookie', cookies).set(headers);

describe('a page of the first player, while the second is signed in', () => {
  it('cannot collect pay for the second: 409, nobody’s coins change', async () => {
    const before = await balances();

    expect(answerOf(await collectPay({ [pagePlayer]: first.id }))).toEqual(refusal);

    expect(await balances()).toEqual(before);
  });

  it.each(['/api/v1/auth/profile', '/api/v1/bank/claim-status', '/api/v1/inventory'])(
    'reads nothing of the second from %s: 409',
    async path => {
      expect(answerOf(await read(path, { [pagePlayer]: first.id }))).toEqual(refusal);
    },
  );

  it('a name that is no player’s is refused too', async () => {
    expect(answerOf(await read('/api/v1/bank/claim-status', { [pagePlayer]: '' }))).toEqual(refusal);
  });
});

describe('everybody else is answered as before', () => {
  it.each([
    ['her own page', () => ({ [pagePlayer]: second.id })],
    ['a page that names nobody', () => ({})],
  ])('%s', async (_label, headers) => {
    const profile = await read('/api/v1/auth/profile', headers());
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.id).toBe(second.id);
  });

  it('her own page collects her pay', async () => {
    const before = await balances();
    const collected = await collectPay({ [pagePlayer]: second.id });
    expect(collected.status).toBe(200);
    const after = await balances();
    expect(after[second.id]).toBe(before[second.id] + collected.body.data.amount);
    expect(after[first.id]).toBe(before[first.id]);
  });

  it('a name without a sign-in opens nothing: 401', async () => {
    const answer = await request(app).get('/api/v1/auth/profile').set('Origin', ORIGIN).set(pagePlayer, first.id);
    expect(answer.status).toBe(401);
  });
});

it('a page served from another allowed address may send the name', async () => {
  const answer = await request(app)
    .options('/api/v1/bank/claim')
    .set('Origin', ORIGIN)
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', pagePlayer.toLowerCase());
  expect(answer.status).toBeLessThan(300);
  expect(answer.headers['access-control-allow-headers'].toLowerCase()).toContain(pagePlayer.toLowerCase());
});

describe('a log-out names its player (Equoria-vsjlv)', () => {
  async function logOut(jar, playerId) {
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: jar });
    return request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .set(pagePlayer, playerId)
      .send();
  }
  const cookiesCleared = answer =>
    (answer.headers['set-cookie'] ?? []).map(cookie => cookie.split('=')[0]).filter(name => /Token$/.test(name));

  it('the first player’s does not end the second’s sign-in, however often it is sent', async () => {
    for (let sent = 0; sent < 2; sent += 1) {
      const answer = await logOut(cookies, first.id);
      expect(answerOf(answer)).toEqual(refusal);
      expect(answer.headers['set-cookie']).toBeUndefined();
    }
    const profile = await read('/api/v1/auth/profile', { [pagePlayer]: second.id });
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.id).toBe(second.id);
  });

  it('her own ends that sign-in and no other of hers', async () => {
    const here = await signIn(second);

    const answer = await logOut(here, second.id);

    expect(answer.status).toBe(200);
    expect(cookiesCleared(answer).sort()).toEqual(['accessToken', 'refreshToken']);
    const profileWith = jar => request(app).get('/api/v1/auth/profile').set('Origin', ORIGIN).set('Cookie', jar);
    expect((await profileWith(here)).status).toBe(401);
    expect((await profileWith(cookies)).status).toBe(200);
  });
});
