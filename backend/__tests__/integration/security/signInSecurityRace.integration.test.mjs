/**
 * A sign-in that overlaps a security change (Equoria-7gsqq, Codex 7gsqq-r1).
 *
 * A login checks the password, the account's standing and the emailed-code
 * setting, and only then opens a session. A password reset, an email change, a
 * ban or the setting itself can commit in between. Those changes delete the
 * sessions they find, so a session opened afterwards on the old checks would
 * outlive them. The decision and the session now share one lock on the User row.
 *
 * Real database, real HTTP, nothing mocked and no sleeps. The test holds the
 * player's User row; each request is sent only once the one before it is seen
 * queued on that lock (pg_blocking_pids), and PostgreSQL grants a row lock in
 * queue order, so the order each case names is the order that happens.
 *
 * The holder takes FOR NO KEY UPDATE, the lock an ordinary UPDATE of the row
 * takes, so an insert that only references the player is not held up.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../helpers/deleteUsersInLockOrder.mjs';
import { createBarrierClient, holdLock } from '../../helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import {
  checkIn,
  createUserFactory,
  preparePost,
  raceUnderLock,
  sha256,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'PlayerPassword123!';
const newPassword = 'RescuedPass9!x';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('signinrace');
const barrierClient = createBarrierClient();
const originalSaltRounds = process.env.BCRYPT_SALT_ROUNDS;

let passwordHash;
let steward;
let owner;

beforeAll(async () => {
  process.env.BCRYPT_SALT_ROUNDS = '4';
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.conductBlock.deleteMany({ where: { sourceUserId: scope() } }), 'blocks');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  passwordHash = await bcrypt.hash(PASSWORD, 4);
  startEmailCapture();
  steward = await makeUser('moderator');
  steward.device = await checkIn(steward);
  owner = await makeUser('owner');
  owner.device = await checkIn(owner);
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

const makePlayer = (extra = {}) => makeUser('user', { password: passwordHash, ...extra });

const post = (url, body, headers = {}) => request(app).post(url).set('Origin', ORIGIN).set(headers).send(body);
const login = (user, headers) => post('/api/v1/auth/login', { email: user.email, password: PASSWORD }, headers);
const verify = ({ challengeToken, code }, headers) =>
  post('/api/v1/auth/login/verify-code', { challengeToken, code }, headers);

const mails = () => {
  try {
    return readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
};
const newestMail = kind => mails().findLast(mail => mail.kind === kind);
const codesMailed = () => mails().filter(mail => mail.kind === 'player-login-code').length;
const linkToken = kind => new URL(newestMail(kind).preview).searchParams.get('token');

/** The password step of an opted-in player: the challenge and its mailed code. */
async function pendingCode(user, headers) {
  const response = await login(user, headers);
  expect(response.status).toBe(202);
  return {
    challengeToken: response.body.data.challengeToken,
    code: newestMail('player-login-code').preview.match(/\b(\d{6})\b/)[1],
  };
}

const holdUser = user => tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;

const sessionCookies = response =>
  (response.headers['set-cookie'] ?? []).filter(cookie => /^(accessToken|refreshToken)=/.test(cookie));
const cookieValue = (response, name) =>
  sessionCookies(response)
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

const openSessions = user => prisma.refreshToken.count({ where: { userId: user.id } });

async function expectNoSession(user, response) {
  expect({ cookies: sessionCookies(response), sessions: await openSessions(user) }).toEqual({
    cookies: [],
    sessions: 0,
  });
}

/** Each prepares a real request that ends the player's sessions, and returns its sender. */
const revocations = {
  'a password reset': async user => {
    expect((await post('/api/v1/auth/forgot-password', { email: user.email })).status).toBe(200);
    const token = linkToken('password-reset');
    return () => post('/api/v1/auth/reset-password', { token, newPassword });
  },
  'a password change': user =>
    preparePost('/api/v1/auth/change-password', user, { oldPassword: PASSWORD, newPassword }),
  'an email change': async user => {
    const email = `signinrace-new-${uid()}${uid()}@test.com`;
    const stage = await preparePost('/api/v1/auth/email-change/request', user, { email, password: PASSWORD });
    expect((await stage()).status).toBe(200);
    const token = linkToken('email-change');
    return () =>
      request(app)
        .get(`/api/v1/auth/email-change/confirm?token=${encodeURIComponent(token)}`)
        .set('Origin', ORIGIN);
  },
};
const revocationNames = Object.keys(revocations);

const conductActions = [
  ['ban', 'ban/account', {}, 'accountBanned'],
  ['freeze', 'freeze', { days: 1 }, 'accountFrozen'],
];
const prepareConduct = (user, action, body) =>
  preparePost(`/api/v1/staff/conduct/${user.id}/${action}`, steward, { reason: 'race check', ...body }, steward.device);

async function prepareCodeSetting(user, enabled) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${user.token}`] });
  return () =>
    request(app)
      .patch('/api/v1/auth/security/email-login-code')
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({ enabled });
}

/** A browser and address of its own, and the ban that names each. */
function connection(kind) {
  const device = crypto.randomBytes(32).toString('hex');
  const ip = `203.0.${crypto.randomInt(1, 254)}.${crypto.randomInt(1, 254)}`;
  return {
    headers: { Cookie: `equoriaDevice=${device}`, 'X-Forwarded-For': ip },
    ban: user =>
      prisma.conductBlock.create({
        data: {
          kind,
          value: kind === 'ip' ? ip : sha256(device),
          reason: 'race check',
          issuedById: steward.id,
          issuedByRole: 'moderator',
          sourceUserId: user.id,
        },
      }),
  };
}

/** Send a request, and commit `change` while that request waits for the player's row. */
async function changeWhileQueued(user, send, change) {
  const barrier = await holdLock(barrierClient, holdUser(user));
  const inFlight = Promise.resolve(send());
  try {
    await barrier.waitForQueued(1);
    await change();
  } finally {
    await barrier.release();
  }
  return inFlight;
}

describe('a password login overtaken before its session opens', () => {
  it.each(revocationNames)('opens no session after %s', async name => {
    const user = await makePlayer();
    const revoke = await revocations[name](user);

    const [revoked, response] = await raceUnderLock(holdUser(user), [revoke, () => login(user)]);

    expect(revoked.status).toBe(200);
    expect({ status: response.status, message: response.body.message }).toEqual({
      status: 401,
      message: 'Invalid credentials',
    });
    await expectNoSession(user, response);
  });

  it('opens no staff session after a password reset', async () => {
    const staff = await makeUser('moderator', { password: passwordHash });
    const reset = await revocations['a password reset'](staff);

    const [revoked, response] = await raceUnderLock(holdUser(staff), [reset, () => login(staff)]);

    expect(revoked.status).toBe(200);
    expect(response.status).toBe(401);
    await expectNoSession(staff, response);
  });

  it.each(conductActions)('opens no session after an account %s', async (_name, action, body, code) => {
    const user = await makePlayer();
    const act = await prepareConduct(user, action, body);

    const [acted, response] = await raceUnderLock(holdUser(user), [act, () => login(user)]);

    expect(acted.status).toBe(200);
    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code });
    await expectNoSession(user, response);
  });

  it.each(['ip', 'device'])('opens no session after a ban of its %s', async kind => {
    const user = await makePlayer();
    const { headers, ban } = connection(kind);

    const response = await changeWhileQueued(
      user,
      () => login(user, headers),
      () => ban(user),
    );

    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code: 'accessBlocked' });
    await expectNoSession(user, response);
  });

  it('asks for the emailed code when the setting was just switched on', async () => {
    const user = await makePlayer();
    const switchOn = await prepareCodeSetting(user, true);

    const [switched, response] = await raceUnderLock(holdUser(user), [switchOn, () => login(user)]);

    expect(switched.status).toBe(200);
    expect(response.status).toBe(202);
    expect(response.body.data).toEqual({ codeRequired: true, challengeToken: expect.any(String) });
    await expectNoSession(user, response);
    expect(codesMailed()).toBe(1);
  });

  it('opens the session without a code when the setting was just switched off', async () => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const switchOff = await prepareCodeSetting(user, false);

    const [switched, response] = await raceUnderLock(holdUser(user), [switchOff, () => login(user)]);

    expect(switched.status).toBe(200);
    expect(response.status).toBe(200);
    expect(response.body.data.user.emailLoginCodeEnabled).toBe(false);
    expect({ sessions: await openSessions(user), codes: codesMailed() }).toEqual({ sessions: 1, codes: 0 });
  });

  it('gives a moderator demoted meanwhile a player session, not a staff one', async () => {
    const staff = await makeUser('moderator', { password: passwordHash });
    const demote = await preparePost(
      `/api/v1/staff/roles/${staff.id}`,
      owner,
      { role: 'user', reason: 'race check' },
      owner.device,
    );

    const [demoted, response] = await raceUnderLock(holdUser(staff), [demote, () => login(staff)]);

    expect(demoted.status).toBe(200);
    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('user');
    expect(jwt.decode(cookieValue(response, 'accessToken')).role).toBe('user');
  });
});

describe('an emailed code is never sent for a password that no longer holds', () => {
  it.each([
    ['before the login decides', true],
    ['after the login decides, before the code is made', false],
  ])('when a password reset commits %s', async (_name, resetFirst) => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const reset = await revocations['a password reset'](user);
    const signIn = () => login(user);

    const responses = await raceUnderLock(holdUser(user), resetFirst ? [reset, signIn] : [signIn, reset]);
    const [revoked, response] = resetFirst ? responses : responses.reverse();

    expect(revoked.status).toBe(200);
    expect(response.status).toBe(401);
    expect(codesMailed()).toBe(0);
    expect(await prisma.playerLoginCode.count({ where: { userId: user.id } })).toBe(0);
  });
});

describe('a correct code overtaken before its session opens', () => {
  // The code check takes the row first and lets go to compare the hash; the
  // change is already next in the queue, so it commits before the code can be
  // consumed.
  it.each(revocationNames)('opens no session after %s', async name => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const revoke = await revocations[name](user);
    const pending = await pendingCode(user);

    const [response, revoked] = await raceUnderLock(holdUser(user), [() => verify(pending), revoke]);

    expect(revoked.status).toBe(200);
    expect({ status: response.status, code: response.body.code }).toEqual({ status: 400, code: 'loginCodeExpired' });
    await expectNoSession(user, response);
  });

  it.each(conductActions)('opens no session after an account %s', async (_name, action, body, code) => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const act = await prepareConduct(user, action, body);
    const pending = await pendingCode(user);

    const [response, acted] = await raceUnderLock(holdUser(user), [() => verify(pending), act]);

    expect(acted.status).toBe(200);
    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code });
    await expectNoSession(user, response);
    // Refused before the code was consumed: the refusal undid nothing else.
    expect(await prisma.playerLoginCode.count({ where: { userId: user.id, usedAt: null } })).toBe(1);
  });

  it.each(['ip', 'device'])('opens no session after a ban of its %s', async kind => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const { headers, ban } = connection(kind);
    const pending = await pendingCode(user, headers);

    const response = await changeWhileQueued(
      user,
      () => verify(pending, headers),
      () => ban(user),
    );

    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code: 'accessBlocked' });
    await expectNoSession(user, response);
  });
});

describe('a code and its session commit together', () => {
  // Held on the player's login sighting, the one write between consuming the
  // code and answering that is outside the session transaction. Whatever the
  // request has committed by then, a revocation now must leave nothing open.
  it.each(revocationNames)('so %s right after the code is consumed ends that session', async name => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const { headers } = connection('device');
    const revoke = await revocations[name](user);
    const pending = await pendingCode(user, headers);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT id FROM "login_sightings" WHERE "userId" = ${user.id} FOR UPDATE`,
    );

    const inFlight = Promise.resolve(verify(pending, headers));
    try {
      await barrier.waitForQueued(1);
      expect(await prisma.playerLoginCode.count({ where: { userId: user.id, usedAt: { not: null } } })).toBe(1);
      expect((await revoke()).status).toBe(200);
    } finally {
      await barrier.release();
    }
    const response = await inFlight;

    expect(await openSessions(user)).toBe(0);
    const refreshed = await post(
      '/api/v1/auth/refresh-token',
      {},
      { Cookie: `refreshToken=${cookieValue(response, 'refreshToken')}` },
    );
    expect(refreshed.status).toBe(401);
  });
});
