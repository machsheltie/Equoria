/**
 * An ended session stops at its next request (Equoria-4f8ul).
 *
 * Whether a session is still open is remembered for up to 30 seconds. A
 * password reset, password change, email change, ban or freeze ends every
 * session of the player, so each one now also drops what is remembered about
 * them, and an answer that was being read at that moment is not remembered.
 *
 * Real database, real HTTP, nothing mocked.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import * as sessionFamilies from '../../../utils/sessionFamilies.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../helpers/rowLockBarrier.mjs';
import {
  checkIn,
  createUserFactory,
  preparePost,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'PlayerPassword123!';
const newPassword = 'RescuedPass9!x';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sessioncache');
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
const renew = refreshToken => post('/api/v1/auth/refresh-token', {}, { Cookie: `refreshToken=${refreshToken}` });
const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

async function signIn(user, password = PASSWORD) {
  const response = await post('/api/v1/auth/login', { email: user.email, password });
  expect(response.status).toBe(200);
  const accessToken = cookieValue(response, 'accessToken');
  return {
    accessToken,
    refreshToken: cookieValue(response, 'refreshToken'),
    familyId: jwt.decode(accessToken).familyId,
  };
}

const readProfile = accessToken =>
  request(app).get('/api/v1/auth/profile').set('Origin', ORIGIN).set('Authorization', `Bearer ${accessToken}`);

const linkToken = kind => {
  const mail = readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .findLast(entry => entry.kind === kind);
  return new URL(mail.preview).searchParams.get('token');
};

const changes = {
  'a password reset': async user => {
    expect((await post('/api/v1/auth/forgot-password', { email: user.email })).status).toBe(200);
    const token = linkToken('password-reset');
    return () => post('/api/v1/auth/reset-password', { token, newPassword });
  },
  'a password change': user =>
    preparePost('/api/v1/auth/change-password', user, { oldPassword: PASSWORD, newPassword }),
  'an email change': async user => {
    const email = `sessioncache-new-${uid()}${uid()}@test.com`;
    const stage = await preparePost('/api/v1/auth/email-change/request', user, { email, password: PASSWORD });
    expect((await stage()).status).toBe(200);
    const token = linkToken('email-change');
    return () =>
      request(app)
        .get(`/api/v1/auth/email-change/confirm?token=${encodeURIComponent(token)}`)
        .set('Origin', ORIGIN);
  },
};

const conduct = async (user, action, body = {}) => {
  const send = await preparePost(
    `/api/v1/staff/conduct/${user.id}/${action}`,
    steward,
    { reason: 'cache check', ...body },
    steward.device,
  );
  const response = await send();
  expect(response.status).toBe(200);
};

describe('a session ended by a change', () => {
  it.each(Object.keys(changes))(
    'is refused at its next request after %s',
    async name => {
      const user = await makePlayer();
      const session = await signIn(user);
      const change = await changes[name](user);
      // The game now remembers this session as open.
      expect((await readProfile(session.accessToken)).status).toBe(200);

      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`,
      );
      const heldSecond = Math.floor(Date.now() / 1000);
      let renewing;
      let changing;
      try {
        renewing = Promise.resolve(renew(session.refreshToken));
        await barrier.waitForQueued(1);
        changing = Promise.resolve(change());
        await barrier.waitForQueued(2);
        const queuedSecond = Math.floor(Date.now() / 1000);
        expect(queuedSecond).toBeGreaterThanOrEqual(heldSecond);
        while (Math.floor(Date.now() / 1000) <= queuedSecond) {
          await sleep(20);
        }
      } finally {
        await barrier.release();
      }
      const [renewal, changed] = await Promise.all([renewing, changing]);
      expect({ renewal: renewal.status, change: changed.status }).toEqual({ renewal: 200, change: 200 });

      // Only the session check can refuse this token: it is not older than the
      // change, in the whole seconds the other check compares.
      const accessToken = cookieValue(renewal, 'accessToken');
      const { passwordChangedAt } = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(jwt.decode(accessToken).iat).toBeGreaterThanOrEqual(Math.floor(passwordChangedAt.getTime() / 1000));

      const response = await readProfile(accessToken);
      expect({ status: response.status, message: response.body.message }).toEqual({
        status: 401,
        message: 'Session ended. Please login again.',
      });
    },
    60_000,
  );

  it.each([
    ['a ban', 'ban/account', {}],
    ['a freeze', 'freeze', { days: 1 }],
  ])(
    'is no longer remembered as open after %s',
    async (_name, action, body) => {
      const user = await makePlayer();
      const { familyId } = await signIn(user);
      expect(await sessionFamilies.isSessionOpen(familyId, user.id)).toBe(true);

      await conduct(user, action, body);

      expect(await sessionFamilies.isSessionOpen(familyId, user.id)).toBe(false);
    },
    30_000,
  );

  it.each([
    ['one session', ({ familyId }) => sessionFamilies.forgetSessions([familyId])],
    ['all of a player', (_session, user) => sessionFamilies.forgetSessionsOfUser(user.id)],
  ])('is not remembered from a read already under way when forgetting %s', async (_name, forget) => {
    const user = await makePlayer();
    const session = await signIn(user);

    const reading = sessionFamilies.isSessionOpen(session.familyId, user.id);
    forget(session, user);
    expect(await reading).toBe(true);
    await prisma.refreshToken.deleteMany({ where: { userId: user.id } });

    expect(await sessionFamilies.isSessionOpen(session.familyId, user.id)).toBe(false);
  });
});

describe('a session that nothing ended', () => {
  it('opens and works straight after a password reset', async () => {
    const user = await makePlayer();
    const reset = await changes['a password reset'](user);
    expect((await reset()).status).toBe(200);

    const session = await signIn(user, newPassword);

    expect((await readProfile(session.accessToken)).status).toBe(200);
  }, 30_000);

  it('keeps working after a warning', async () => {
    const user = await makePlayer();
    const session = await signIn(user);
    expect((await readProfile(session.accessToken)).status).toBe(200);

    await conduct(user, 'warn');

    expect((await readProfile(session.accessToken)).status).toBe(200);
  }, 30_000);
});
