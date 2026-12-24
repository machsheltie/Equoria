/**
 * A sign-up opens its session the way a sign-in does (Equoria-jqoh6): in a
 * browser that already holds a session it leaves only the new player's usable,
 * a renewal already under way included.
 *
 * Real database, real HTTP, nothing mocked. The races hold a real row and send
 * the second request only once the first is seen queued on it (raceUnderLock).
 * A sign-up that ends no session queues on nothing, so on such code the races
 * fail on their results, not on a timeout.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { createBarrierClient } from '../../helpers/rowLockBarrier.mjs';
import {
  ORIGIN,
  changeWhileQueued,
  createBrowser,
  holdToken,
  holdUser,
  liveInSession,
  liveTokens,
  login,
  playerPassword,
  post,
  profileStatus,
  renew,
  sessionCookies,
  signIn,
  tokensOf,
  withUsedToken,
  worthOf,
} from '../../helpers/sessionRace.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import {
  createUserFactory,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('signupsession');
const signedUpEmails = [];
const barrierClient = createBarrierClient();
const originalSaltRounds = process.env.BCRYPT_SALT_ROUNDS;
let passwordHash;

beforeAll(async () => {
  process.env.BCRYPT_SALT_ROUNDS = '4';
  const scope = () => ({ in: createdUserIds });
  cleanup.add(async () => {
    const signedUp = await prisma.user.findMany({
      where: { email: { in: signedUpEmails } },
      select: { id: true },
    });
    createdUserIds.push(...signedUp.map(user => user.id));
  }, 'find signed-up players');
  cleanup.add(() => prisma.conductBlock.deleteMany({ where: { sourceUserId: scope() } }), 'blocks');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.emailVerificationToken.deleteMany({ where: { userId: scope() } }), 'email links');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: scope() } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
  passwordHash = await bcrypt.hash(playerPassword, 4);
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

/** The first player: a session in this browser, renewed once, and one on another device. */
async function firstPlayer() {
  const player = await withUsedToken(() => makeUser('user', { password: passwordHash }));
  return { ...player, other: await signIn(player.user) };
}

/** A real sign-up from a browser holding `cookies`, ready to send. */
async function prepareSignUp(cookies = []) {
  const name = `signup${uid()}${uid()}`;
  const email = `${name}@test.com`;
  signedUpEmails.push(email);
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookies });
  const body = {
    username: name,
    email,
    password: playerPassword,
    firstName: 'New',
    lastName: 'Player',
    dateOfBirth: '1990-01-01',
  };
  return {
    email,
    send: () =>
      post('/api/v1/auth/register', body, {
        Cookie: csrf.cookieHeader.join('; '),
        'X-CSRF-Token': csrf.csrfToken,
      }),
  };
}

const outcomeOf = response => ({
  status: response.status,
  sessionIssued: response.body.data?.sessionIssued,
});
const signedUp = { status: 201, sessionIssued: true };
const accountOnly = { status: 201, sessionIssued: false };

async function expectHandedOver(first, response) {
  expect({
    browser: await liveInSession(first.live.refreshToken),
    otherDevice: await liveInSession(first.other.refreshToken),
    newPlayer: await liveTokens(response.body.data.user),
  }).toEqual({ browser: 0, otherDevice: 1, newPlayer: 1 });
  expect(await profileStatus(first.live.accessToken)).toBe(401);
  expect((await renew(first.other.refreshToken)).status).toBe(200);
  expect(await profileStatus(tokensOf(response).accessToken)).toBe(200);
  expect((await renew(tokensOf(response).refreshToken)).status).toBe(200);
}

describe('a sign-up from a browser that already holds a session', () => {
  it('leaves only the new player’s session usable, and other devices alone', async () => {
    const first = await firstPlayer();
    // Used just before, so its "session is open" answer is still remembered.
    expect(await profileStatus(first.live.accessToken)).toBe(200);
    const { send } = await prepareSignUp(sessionCookies(first.live));

    const response = await send();

    expect(outcomeOf(response)).toEqual(signedUp);
    await expectHandedOver(first, response);
    expect((await renew(first.live.refreshToken)).status).toBe(401);
  }, 60_000);

  it('refuses a renewal sent right behind it', async () => {
    const first = await firstPlayer();
    const { send } = await prepareSignUp([`refreshToken=${first.live.refreshToken}`]);

    const [response, renewal] = await raceUnderLock(holdToken(first.held), [
      send,
      () => renew(first.live.refreshToken),
    ]);

    expect({ signUp: outcomeOf(response), renewal: renewal.status }).toEqual({ signUp: signedUp, renewal: 401 });
    await expectHandedOver(first, response);
  }, 60_000);

  it('ends a renewal already under way with the session', async () => {
    const first = await firstPlayer();
    const { send } = await prepareSignUp([`refreshToken=${first.live.refreshToken}`]);

    const [renewal, response] = await raceUnderLock(holdToken(first.live.refreshToken), [
      () => renew(first.live.refreshToken),
      send,
    ]);

    expect({ signUp: outcomeOf(response), renewal: renewal.status }).toEqual({ signUp: signedUp, renewal: 200 });
    await expectHandedOver(first, response);
    expect(await worthOf(renewal)).toEqual({ access: 401, refresh: 401 });
  }, 60_000);

  it('opens no session, and leaves the first player’s, when the browser is banned meanwhile', async () => {
    const first = await firstPlayer();
    const browser = createBrowser();
    const { email, send } = await prepareSignUp([`refreshToken=${first.live.refreshToken}`, browser.cookie]);

    const response = await changeWhileQueued(barrierClient, holdUser(first.user), send, () =>
      browser.ban(first.user, first.user),
    );

    expect(outcomeOf(response)).toEqual(accountOnly);
    expect(tokensOf(response)).toEqual({ accessToken: undefined, refreshToken: undefined });
    expect(await liveTokens(await prisma.user.findUniqueOrThrow({ where: { email } }))).toBe(0);
    expect((await renew(first.live.refreshToken)).status).toBe(200);
  }, 60_000);

  it('leaves the first player’s session when the new one cannot be opened', async () => {
    const first = await firstPlayer();
    const { email, send } = await prepareSignUp([`refreshToken=${first.live.refreshToken}`]);
    const secret = process.env.JWT_REFRESH_SECRET;

    let response;
    try {
      delete process.env.JWT_REFRESH_SECRET;
      response = await send();
    } finally {
      process.env.JWT_REFRESH_SECRET = secret;
    }

    expect(outcomeOf(response)).toEqual(accountOnly);
    expect((await renew(first.live.refreshToken)).status).toBe(200);
    expect((await login({ email })).status).toBe(200);
  }, 60_000);
});

describe('a sign-up from a browser without a session', () => {
  it('signs the new player in, once, as a player', async () => {
    const { send } = await prepareSignUp();

    const response = await send();

    expect(outcomeOf(response)).toEqual(signedUp);
    const { accessToken, refreshToken } = tokensOf(response);
    expect(jwt.decode(accessToken).role).toBe('user');
    expect(await liveTokens(response.body.data.user)).toBe(1);
    expect(await profileStatus(accessToken)).toBe(200);
    expect((await renew(refreshToken)).status).toBe(200);
  }, 60_000);
});
