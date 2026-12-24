/**
 * A server fault while a request's sign-in is checked is never answered as a
 * refusal, and lets nothing through (Equoria-51day).
 *
 * authenticateToken reads the account, its standing and the session. A failed
 * read used to be answered 401, which a browser takes for "signed out". Now it is
 * a 503, and the same cookie works once the database does. Every real refusal is
 * answered as before.
 *
 * Every fault is real: the read queues behind a table lock held on a second
 * connection and PostgreSQL cancels it. Each player has only just signed in, so no
 * cached answer stands in for the read. Real database, real HTTP, nothing mocked.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on User,
 * conduct_records and refresh_tokens.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { setTimeout as sleep } from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser } from '../../../__tests__/config/test-helpers.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const faultBody = {
  success: false,
  message: 'The server could not check your sign-in just now, please retry in a moment.',
  status: 'error',
};

const cleanup = createCleanupTracker();
const userIds = [];
let barrierClient;
let user;

beforeAll(() => {
  barrierClient = createBarrierClient();
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => prisma.conductRecord.deleteMany({ where: { userId: { in: userIds } } }), 'conductRecords');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } }), 'refreshTokens');
  cleanup.add(() => prisma.userPresence.deleteMany({ where: { userId: { in: userIds } } }), 'userPresence');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
});

afterAll(() => cleanup.run(), 60_000);

beforeEach(async () => {
  user = await createTestUser();
  userIds.push(user.id);
}, 30_000);

const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

async function signIn() {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', ORIGIN)
    .send({ email: user.email, password: user.plainPassword });
  expect(response.status).toBe(200);
  return ['accessToken', 'refreshToken'].map(name => `${name}=${cookieValue(response, name)}`);
}

const readProfile = cookies => request(app).get('/api/v1/auth/profile').set('Origin', ORIGIN).set('Cookie', cookies);
const answerOf = ({ status, body }) => ({ status, message: body.message });

const liveTokens = () =>
  prisma.refreshToken.count({ where: { userId: user.id, isActive: true, isInvalidated: false } });

const lockUsers = tx => tx.$executeRaw`LOCK TABLE "User" IN ACCESS EXCLUSIVE MODE`;
const lockConduct = tx => tx.$executeRaw`LOCK TABLE "conduct_records" IN ACCESS EXCLUSIVE MODE`;
const lockSessions = tx => tx.$executeRaw`LOCK TABLE "refresh_tokens" IN ACCESS EXCLUSIVE MODE`;

/** Send a request and have PostgreSQL cancel each read it queues on the locked table. */
async function whileReadsFail(lockTable, send) {
  const barrier = await holdLock(barrierClient, lockTable);
  const sent = { settled: false };
  let cancelled = 0;
  const inFlight = Promise.resolve(send()).finally(() => {
    sent.settled = true;
  });
  try {
    const deadline = Date.now() + 15_000;
    while (!sent.settled) {
      if (Date.now() > deadline) {
        throw new Error(`the request did not answer after ${cancelled} cancelled reads`);
      }
      for (const pid of await blockedSessionPids(barrierClient, barrier.pid)) {
        await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int) AS cancelled`;
        cancelled += 1;
      }
      await sleep(20);
    }
  } finally {
    await barrier.release();
  }
  expect(cancelled).toBeGreaterThan(0);
  return inFlight;
}

describe('a server fault during the sign-in check answers 503 and nothing else', () => {
  it.each([
    ['the account', lockUsers],
    ['its standing', lockConduct],
    ['the session', lockSessions],
  ])(
    'when %s cannot be read; the same cookie then works',
    async (_label, lockTable) => {
      const cookies = await signIn();

      const faulted = await whileReadsFail(lockTable, () => readProfile(cookies));

      expect({ status: faulted.status, body: faulted.body }).toEqual({ status: 503, body: faultBody });
      expect(cookieValue(faulted, 'accessToken')).toBeUndefined();
      expect(cookieValue(faulted, 'refreshToken')).toBeUndefined();

      const read = await readProfile(cookies);
      expect(read.status).toBe(200);
      expect(read.body.data.user.id).toBe(user.id);
    },
    60_000,
  );

  it('at a log-out: the cookies and the session are untouched, and pressing again logs out', async () => {
    const cookies = await signIn();
    const token = jwt.decode(cookies[0].slice('accessToken='.length));
    // The CSRF token is bound to the player; asking for it reads nothing behind the
    // session check's cache, which stays empty for the log-out itself.
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookies });
    const logOut = () =>
      request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken);

    const faulted = await whileReadsFail(lockSessions, logOut);

    expect({ status: faulted.status, body: faulted.body }).toEqual({ status: 503, body: faultBody });
    expect(faulted.headers['set-cookie'] ?? []).toEqual([]);
    expect(await prisma.refreshToken.count({ where: { familyId: token.familyId, isActive: true } })).toBe(1);
    expect(await liveTokens()).toBe(1);

    expect((await logOut()).status).toBe(200);
    expect(await liveTokens()).toBe(0);
  }, 60_000);
});

describe('a real refusal is still a refusal', () => {
  it('401 for an expired access token', async () => {
    const expired = jwt.sign({ userId: user.id, type: 'access' }, process.env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: -60,
    });
    expect(answerOf(await readProfile([`accessToken=${expired}`]))).toEqual({ status: 401, message: 'Token expired' });
  });

  it('401 for a session that has ended', async () => {
    const cookies = await signIn();
    await prisma.refreshToken.updateMany({ where: { userId: user.id }, data: { isActive: false } });
    expect(answerOf(await readProfile(cookies))).toEqual({
      status: 401,
      message: 'Session ended. Please login again.',
    });
  }, 30_000);

  it('401 after the password changed', async () => {
    const cookies = await signIn();
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordChangedAt: new Date(Date.now() + 5_000) },
    });
    expect(answerOf(await readProfile(cookies))).toEqual({
      status: 401,
      message: 'Session invalidated. Please login again.',
    });
  }, 30_000);

  it('403 with its reason for a frozen account', async () => {
    const cookies = await signIn();
    await prisma.conductRecord.create({
      data: {
        userId: user.id,
        kind: 'freeze',
        reason: 'TestFixture-51day',
        issuedById: user.id,
        issuedByRole: 'moderator',
        freezeDays: 1,
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const response = await readProfile(cookies);
    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code: 'accountFrozen' });
  }, 30_000);
});
