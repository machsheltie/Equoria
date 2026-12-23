/**
 * A server fault while a sign-in renews is never answered as a refusal
 * (Equoria-eqpyu).
 *
 * The browser signs the player out when a renewal is answered 400, 401 or 403.
 * A failed read or write used to be folded into those answers, or came after
 * the renewal had already used up the cookie. Now every fault answers 503 and,
 * because the renewal is one transaction, the same cookie renews afterwards.
 *
 * Every fault is real: a row-scoped trigger refuses this suite's own write, or
 * the read queues behind a table lock held on a second connection and
 * PostgreSQL cancels it. Real database, real HTTP, nothing mocked.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file creates triggers on
 * refresh_tokens and holds LOCK TABLE on it and on conduct_records.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser } from '../../../__tests__/config/test-helpers.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { hashRefreshToken } from '../../../utils/tokenRotationService.mjs';

const ORIGIN = 'http://localhost:3000';
const faultMessage = 'The server could not renew your sign-in just now, please retry in a moment.';
const reuseMessage = 'Token reuse detected - please login again';
const invalidMessage = 'Invalid refresh token';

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

const post = (url, body, headers = {}) => request(app).post(url).set('Origin', ORIGIN).set(headers).send(body);
const renew = refreshToken => post('/api/v1/auth/refresh-token', {}, { Cookie: `refreshToken=${refreshToken}` });
const answerOf = response => ({ status: response.status, message: response.body.message });

const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

async function signIn() {
  const response = await post('/api/v1/auth/login', { email: user.email, password: user.plainPassword });
  expect(response.status).toBe(200);
  return {
    accessToken: cookieValue(response, 'accessToken'),
    refreshToken: cookieValue(response, 'refreshToken'),
  };
}

const liveTokens = () =>
  prisma.refreshToken.count({ where: { userId: user.id, isActive: true, isInvalidated: false } });

/** Run `work` while the database refuses this player's writes matching `event` and `when`. */
async function whileWritesFail(event, when, work) {
  const suffix = randomBytes(5).toString('hex');
  const name = `renewalFault${suffix}`;
  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION ${name}() RETURNS trigger AS $$
    BEGIN
      IF NEW."userId" = '${user.id}' AND ${when} THEN
        RAISE EXCEPTION 'injected test failure (TestFixture-eqpyu)';
      END IF;
      RETURN NEW;
    END $$ LANGUAGE plpgsql`);
  try {
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${name} BEFORE ${event} ON refresh_tokens FOR EACH ROW EXECUTE FUNCTION ${name}()`,
    );
    return await work();
  } finally {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${name} ON refresh_tokens`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${name}()`);
  }
}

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

async function expectFaultThenRenewal(refreshToken, faulted) {
  expect(answerOf(faulted)).toEqual({ status: 503, message: faultMessage });
  expect(cookieValue(faulted, 'refreshToken')).toBeUndefined();
  expect((await renew(refreshToken)).status).toBe(200);
}

describe('a server fault during a renewal answers 503 and the same cookie then renews', () => {
  it('when the used token cannot be marked', async () => {
    const { refreshToken } = await signIn();
    const faulted = await whileWritesFail('UPDATE', 'OLD."isActive" AND NOT NEW."isActive"', () => renew(refreshToken));
    await expectFaultThenRenewal(refreshToken, faulted);
  }, 60_000);

  it('when the new token cannot be saved', async () => {
    const { refreshToken } = await signIn();
    const faulted = await whileWritesFail('INSERT', 'TRUE', () => renew(refreshToken));
    await expectFaultThenRenewal(refreshToken, faulted);
  }, 60_000);

  it('when the account standing cannot be read', async () => {
    const { refreshToken } = await signIn();
    const faulted = await whileReadsFail(
      tx => tx.$executeRaw`LOCK TABLE "conduct_records" IN ACCESS EXCLUSIVE MODE`,
      () => renew(refreshToken),
    );
    await expectFaultThenRenewal(refreshToken, faulted);
  }, 60_000);

  it('when the token cannot be read', async () => {
    const { refreshToken } = await signIn();
    const faulted = await whileReadsFail(
      tx => tx.$executeRaw`LOCK TABLE "refresh_tokens" IN ACCESS EXCLUSIVE MODE`,
      () => renew(refreshToken),
    );
    await expectFaultThenRenewal(refreshToken, faulted);
  }, 60_000);
});

describe('a token used twice whose session cannot be ended', () => {
  it('answers 503, and the next attempt ends the session and is refused', async () => {
    const { refreshToken } = await signIn();
    expect((await renew(refreshToken)).status).toBe(200);

    const faulted = await whileWritesFail('UPDATE', 'NEW."isInvalidated"', () => renew(refreshToken));
    expect(answerOf(faulted)).toEqual({ status: 503, message: faultMessage });
    expect(await liveTokens()).toBe(1);

    expect(answerOf(await renew(refreshToken))).toEqual({ status: 401, message: reuseMessage });
    expect(await liveTokens()).toBe(0);
  }, 60_000);
});

describe('a real refusal is still a refusal', () => {
  it('401 for a token the server never signed', async () => {
    const forged = jwt.sign({ userId: user.id, type: 'refresh', familyId: 'unknown' }, 'not-the-server-key');
    expect(answerOf(await renew(forged))).toEqual({ status: 401, message: reuseMessage });
  });

  it('401 for an object in the body instead of a token', async () => {
    const response = await post('/api/v1/auth/refresh-token', { refreshToken: { value: 'a' } });
    expect(answerOf(response)).toEqual({ status: 401, message: reuseMessage });
  });

  it('401 for an expired token', async () => {
    const expired = jwt.sign(
      { userId: user.id, type: 'refresh', familyId: `expired-${user.id}` },
      process.env.JWT_REFRESH_SECRET,
      { algorithm: 'HS256', expiresIn: -60 },
    );
    await prisma.refreshToken.create({
      data: {
        tokenHash: hashRefreshToken(expired),
        userId: user.id,
        familyId: `expired-${user.id}`,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    expect(answerOf(await renew(expired))).toEqual({ status: 401, message: invalidMessage });
  });

  it('401 for a signed-out session', async () => {
    const { accessToken, refreshToken } = await signIn();
    const csrf = await fetchCsrf(app, {
      origin: ORIGIN,
      extraCookies: [`accessToken=${accessToken}`, `refreshToken=${refreshToken}`],
    });
    const loggedOut = await post(
      '/api/v1/auth/logout',
      {},
      { Cookie: csrf.cookieHeader, 'X-CSRF-Token': csrf.csrfToken },
    );
    expect(loggedOut.status).toBe(200);
    expect(answerOf(await renew(refreshToken))).toEqual({ status: 401, message: invalidMessage });
  }, 30_000);

  it('403 with its reason for a live token of a frozen account', async () => {
    const { refreshToken } = await signIn();
    await prisma.conductRecord.create({
      data: {
        userId: user.id,
        kind: 'freeze',
        reason: 'TestFixture-eqpyu',
        issuedById: user.id,
        issuedByRole: 'moderator',
        freezeDays: 1,
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });
    const response = await renew(refreshToken);
    expect({ status: response.status, code: response.body.code }).toEqual({ status: 403, code: 'accountFrozen' });
    expect(cookieValue(response, 'accessToken')).toBeUndefined();
  }, 30_000);
});
