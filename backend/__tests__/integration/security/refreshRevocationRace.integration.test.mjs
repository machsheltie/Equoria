/**
 * A session renewal that overlaps a change which ends sessions (Equoria-5mp0l).
 *
 * A password reset, password change, email change, ban, freeze, log-out or
 * replayed sign-in ends the sessions it can see. A renewal running at the same
 * moment writes a new token row that statement cannot see. Both now take the
 * player's User row lock, so one waits for the other and nothing is left open.
 *
 * Real database, real HTTP, nothing mocked. Most cases hold one of the player's
 * OTHER token rows, one that comes before the live token both by id and by
 * place in the table. The change stops on that row with its view of the table
 * already fixed; only then is the renewal sent, and only once the renewal has
 * answered or is itself queued is the row released (raceUnderLock).
 *
 * No session's access token is used before a reset, change, ban or freeze race:
 * that would store a "session is open" answer and hide what the race left.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { hashRefreshToken } from '../../../utils/tokenRotationService.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import {
  checkIn,
  createUserFactory,
  preparePost,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'PlayerPassword123!';
const newPassword = 'RescuedPass9!x';
/** Longer than a transaction may wait for a row (5 seconds). */
const busyRowMs = 6500;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('refreshrace');
const barrierClient = createBarrierClient();
const originalSaltRounds = process.env.BCRYPT_SALT_ROUNDS;

let passwordHash;
let steward;

beforeAll(async () => {
  process.env.BCRYPT_SALT_ROUNDS = '4';
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  passwordHash = await bcrypt.hash(PASSWORD, 4);
  startEmailCapture();
  steward = await makeUser('moderator');
  steward.device = await checkIn(steward);
  stopEmailCapture();
}, 60_000);

afterAll(async () => {
  if (originalSaltRounds === undefined) {
    delete process.env.BCRYPT_SALT_ROUNDS;
  } else {
    process.env.BCRYPT_SALT_ROUNDS = originalSaltRounds;
  }
  await barrierClient.$disconnect();
  await cleanup.run();
}, 60_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const makePlayer = () => makeUser('user', { password: passwordHash });

const post = (url, body, headers = {}) => request(app).post(url).set('Origin', ORIGIN).set(headers).send(body);
const login = user => post('/api/v1/auth/login', { email: user.email, password: PASSWORD });
const renew = refreshToken => post('/api/v1/auth/refresh-token', {}, { Cookie: `refreshToken=${refreshToken}` });

const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);
const tokensOf = response => ({
  accessToken: cookieValue(response, 'accessToken'),
  refreshToken: cookieValue(response, 'refreshToken'),
});

async function signIn(user) {
  const response = await login(user);
  expect(response.status).toBe(200);
  return tokensOf(response);
}
async function renewed(tokens) {
  const response = await renew(tokens.refreshToken);
  expect(response.status).toBe(200);
  return tokensOf(response);
}

const liveTokens = user =>
  prisma.refreshToken.count({
    where: { userId: user.id, isActive: true, isInvalidated: false, expiresAt: { gt: new Date() } },
  });

const profileStatus = async accessToken =>
  (await request(app).get('/api/v1/auth/profile').set('Origin', ORIGIN).set('Authorization', `Bearer ${accessToken}`))
    .status;

/** What the tokens a renewal handed out are worth now. */
async function worthOf(response) {
  const { accessToken, refreshToken } = tokensOf(response);
  return { access: await profileStatus(accessToken), refresh: (await renew(refreshToken)).status };
}

const holdUser = user => tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;
const holdToken = refreshToken => tx =>
  tx.$queryRaw`SELECT id FROM "refresh_tokens" WHERE "tokenHash" = ${hashRefreshToken(refreshToken)} FOR UPDATE`;

/** Does a statement over the player's tokens reach `held` before `live`? */
async function reachedFirst(held, live) {
  const [row] = await prisma.$queryRaw`
    SELECT h.id < l.id AS "byId", h.ctid < l.ctid AS "byPlace"
    FROM "refresh_tokens" h, "refresh_tokens" l
    WHERE h."tokenHash" = ${hashRefreshToken(held)} AND l."tokenHash" = ${hashRefreshToken(live)}`;
  return row.byId && row.byPlace;
}

/**
 * A player whose `held` row a statement reaches before the `live` one. The
 * database may put a newer row in space an older one left, so a player whose
 * rows landed the other way round is set aside for a fresh one.
 */
async function playerWith(arrange) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const user = await makePlayer();
    const rows = await arrange(user);
    if (await reachedFirst(rows.held, rows.live.refreshToken)) {
      return { user, ...rows };
    }
  }
  throw new Error('no player whose held row comes before the live one in ten attempts');
}

/** `held` belongs to an older sign-in on another device. */
const withOlderSignIn = () =>
  playerWith(async user => {
    const older = await signIn(user);
    return { held: older.refreshToken, live: await signIn(user) };
  });

/** `held` is the used token the live one replaced, in the same session. */
const withUsedToken = () =>
  playerWith(async user => {
    const first = await signIn(user);
    return { held: first.refreshToken, live: await renewed(first) };
  });

const newestMail = kind =>
  readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .findLast(mail => mail.kind === kind);
const linkToken = kind => new URL(newestMail(kind).preview).searchParams.get('token');

const prepareConduct = (action, body) => user =>
  preparePost(`/api/v1/staff/conduct/${user.id}/${action}`, steward, { reason: 'race check', ...body }, steward.device);

/** Each prepares a real request that ends the player's sessions, and returns its sender. */
const changes = {
  'a password reset': async user => {
    expect((await post('/api/v1/auth/forgot-password', { email: user.email })).status).toBe(200);
    const token = linkToken('password-reset');
    return () => post('/api/v1/auth/reset-password', { token, newPassword });
  },
  'a password change': user =>
    preparePost('/api/v1/auth/change-password', user, { oldPassword: PASSWORD, newPassword }),
  'an email change': async user => {
    const email = `refreshrace-new-${uid()}${uid()}@test.com`;
    const stage = await preparePost('/api/v1/auth/email-change/request', user, { email, password: PASSWORD });
    expect((await stage()).status).toBe(200);
    const token = linkToken('email-change');
    return () =>
      request(app)
        .get(`/api/v1/auth/email-change/confirm?token=${encodeURIComponent(token)}`)
        .set('Origin', ORIGIN);
  },
  'an account ban': prepareConduct('ban/account', {}),
  'an account freeze': prepareConduct('freeze', { days: 1 }),
};
const changeNames = Object.keys(changes);
/** A banned or frozen account is refused as such before its session is looked at. */
const endedAccessStatus = name => (/ban|freeze/.test(name) ? 403 : 401);

/** The real log-out request of these cookies, ready to send. */
async function prepareLogout(cookies) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookies });
  return () =>
    request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});
}
const sessionCookies = tokens => [`accessToken=${tokens.accessToken}`, `refreshToken=${tokens.refreshToken}`];

const clearedCookies = response =>
  (response.headers['set-cookie'] ?? [])
    .filter(cookie => /^[^=]+=;/.test(cookie) && /Expires=Thu, 01 Jan 1970/.test(cookie))
    .map(cookie => cookie.split('=')[0])
    .sort();

/**
 * Send a request while the player's row is held for longer than a transaction
 * may wait. `whileHeld` runs once the request has answered or is queued on it.
 */
async function sendWhileRowIsBusy(user, send, whileHeld) {
  const barrier = await holdLock(barrierClient, holdUser(user));
  const heldSince = Date.now();
  const sent = { settled: false };
  const inFlight = Promise.resolve(send()).finally(() => {
    sent.settled = true;
  });
  let seen;
  try {
    while (!sent.settled && (await blockedSessionPids(barrierClient, barrier.pid)).length === 0) {
      if (Date.now() - heldSince > 15_000) {
        throw new Error('the request neither answered nor queued on the player row');
      }
      await sleep(20);
    }
    seen = await whileHeld();
    if (!sent.settled) {
      await sleep(busyRowMs);
    }
  } finally {
    await barrier.release();
  }
  return { response: await inFlight, seen };
}

describe('a renewal that overlaps a change which ends every session', () => {
  it.each(changeNames)(
    'is refused, and no session is left after %s',
    async name => {
      const { user, held, live } = await withOlderSignIn();
      const change = await changes[name](user);

      const [changed, renewal] = await raceUnderLock(holdToken(held), [change, () => renew(live.refreshToken)]);

      expect({ change: changed.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
        change: 200,
        renewal: 401,
        live: 0,
      });
      expect(renewal.body.message).toBe('Invalid refresh token');
    },
    60_000,
  );

  it.each(changeNames)(
    'that goes first is ended by %s right behind it',
    async name => {
      const user = await makePlayer();
      const live = await signIn(user);
      const change = await changes[name](user);

      const [renewal, changed] = await raceUnderLock(holdUser(user), [() => renew(live.refreshToken), change]);

      expect({ change: changed.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
        change: 200,
        renewal: 200,
        live: 0,
      });
      expect(await worthOf(renewal)).toEqual({ access: endedAccessStatus(name), refresh: 401 });
    },
    60_000,
  );
});

describe('a renewal that overlaps a log-out', () => {
  it('leaves nothing signed in on that device', async () => {
    const { user, held, live } = await withUsedToken();
    const logout = await prepareLogout(sessionCookies(live));

    const [loggedOut, renewal] = await raceUnderLock(holdToken(held), [logout, () => renew(live.refreshToken)]);

    expect({ logout: loggedOut.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
      logout: 200,
      renewal: 200,
      live: 0,
    });
    expect(await worthOf(renewal)).toEqual({ access: 401, refresh: 401 });
  }, 60_000);

  it('leaves nothing signed in when the log-out names no session', async () => {
    const { user, held, live } = await withOlderSignIn();
    const logout = await prepareLogout([`accessToken=${user.token}`]);

    const [loggedOut, renewal] = await raceUnderLock(holdToken(held), [logout, () => renew(live.refreshToken)]);

    expect({ logout: loggedOut.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
      logout: 200,
      renewal: 200,
      live: 0,
    });
    expect(await worthOf(renewal)).toEqual({ access: 401, refresh: 401 });
  }, 60_000);

  it('ends the session at once and asks for a retry when the player row stays busy', async () => {
    const user = await makePlayer();
    const live = await signIn(user);
    const logout = await prepareLogout(sessionCookies(live));

    const { response, seen } = await sendWhileRowIsBusy(user, logout, () => liveTokens(user));

    expect(seen).toBe(0);
    expect({ status: response.status, message: response.body.message }).toEqual({
      status: 503,
      message: 'The server is busy logging you out, please retry in a moment.',
    });
    expect(clearedCookies(response)).toHaveLength(3);
    expect(clearedCookies(response)).toEqual(expect.arrayContaining(['accessToken', 'refreshToken']));
    expect(await liveTokens(user)).toBe(0);
  }, 60_000);
});

describe('a renewal that overlaps the answer to a token used twice', () => {
  it('leaves nothing signed in on that device', async () => {
    const { user, held, live } = await withUsedToken();

    const [repeated, renewal] = await raceUnderLock(holdToken(held), [
      () => renew(held),
      () => renew(live.refreshToken),
    ]);

    expect({ repeated: repeated.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
      repeated: 401,
      renewal: 200,
      live: 0,
    });
    expect(await worthOf(renewal)).toEqual({ access: 401, refresh: 401 });
  }, 60_000);

  it('ends the session at once and asks for a retry when the player row stays busy', async () => {
    const { user, held } = await withUsedToken();

    const { response, seen } = await sendWhileRowIsBusy(
      user,
      () => renew(held),
      () => liveTokens(user),
    );

    expect(seen).toBe(0);
    expect(response.status).toBe(503);
    expect((await renew(held)).status).toBe(401);
    expect(await liveTokens(user)).toBe(0);
  }, 60_000);
});

describe('a renewal of the oldest session while a sixth sign-in ends it', () => {
  it('is refused, and the five newest sessions stay', async () => {
    const { user, held, live } = await withUsedToken();
    for (let device = 0; device < 4; device += 1) {
      await signIn(user);
    }

    const [sixth, renewal] = await raceUnderLock(holdToken(held), [() => login(user), () => renew(live.refreshToken)]);

    expect({ sixth: sixth.status, renewal: renewal.status, live: await liveTokens(user) }).toEqual({
      sixth: 200,
      renewal: 401,
      live: 5,
    });
  }, 60_000);
});
