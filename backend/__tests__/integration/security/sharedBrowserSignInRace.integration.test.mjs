/**
 * Two players, one browser (Equoria-n2z7d).
 *
 * A sign-in ends the session the browser held, whoever it belonged to, and a
 * renewal of that session already under way ends with it. The first player's
 * other devices stay signed in.
 *
 * Real database, real HTTP, nothing mocked. Each race holds a real row, sends
 * the first request, and sends the second only once the first is seen queued on
 * it (raceUnderLock), so the order a case names is the order that happens.
 *
 * No access token of the first player is used before a race: that would store a
 * "session is open" answer and hide what the race left.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../helpers/rowLockBarrier.mjs';
import {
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
  renewed,
  signIn,
  tokensOf,
  withUsedToken,
  worthOf,
} from '../../helpers/sessionRace.mjs';
import {
  createUserFactory,
  preparePost,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

/** Longer than a transaction may wait for a row (5 seconds). */
const busyRowMs = 6500;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sharedbrowser');
const barrierClient = createBarrierClient();
let passwordHash;

beforeAll(async () => {
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.conductBlock.deleteMany({ where: { sourceUserId: scope() } }), 'blocks');
  cleanup.add(() => prisma.directMessage.deleteMany({ where: { senderId: scope() } }), 'messages');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
  passwordHash = await bcrypt.hash(playerPassword, 4);
}, 60_000);

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 60_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const makePlayer = (extra = {}) => makeUser('user', { password: passwordHash, ...extra });

/** The first player: a session in this browser, renewed once, and one on another device. */
async function firstPlayer() {
  const player = await withUsedToken(() => makePlayer());
  return { ...player, other: await signIn(player.user) };
}

/** Each prepares a sign-in and returns its sender, given the browser's cookies. */
const signIns = {
  'by password': async () => {
    const user = await makePlayer();
    return { user, send: Cookie => login(user, { Cookie }) };
  },
  'by emailed code': async () => {
    const user = await makePlayer({ emailLoginCodeEnabled: true });
    const challenge = await login(user);
    expect(challenge.status).toBe(202);
    const mail = readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map(line => JSON.parse(line))
      .findLast(entry => entry.kind === 'player-login-code');
    const body = {
      challengeToken: challenge.body.data.challengeToken,
      code: mail.preview.match(/\b(\d{6})\b/)[1],
    };
    return { user, send: Cookie => post('/api/v1/auth/login/verify-code', body, { Cookie }) };
  },
};

const cookieOf = tokens => `refreshToken=${tokens.refreshToken}`;

async function expectHandedOver({ first, second, signedIn }) {
  expect({
    browser: await liveInSession(first.live.refreshToken),
    otherDevice: await liveInSession(first.other.refreshToken),
    second: await liveTokens(second),
  }).toEqual({ browser: 0, otherDevice: 1, second: 1 });
  expect(await profileStatus(first.live.accessToken)).toBe(401);
  expect(await profileStatus(first.other.accessToken)).toBe(200);
  expect(await profileStatus(tokensOf(signedIn).accessToken)).toBe(200);
}

describe.each(Object.keys(signIns))('a second player signs in %s on the same browser', name => {
  it('and a renewal sent right behind it is refused', async () => {
    const first = await firstPlayer();
    const second = await signIns[name]();

    const [signedIn, renewal] = await raceUnderLock(holdToken(first.held), [
      () => second.send(cookieOf(first.live)),
      () => renew(first.live.refreshToken),
    ]);

    expect({ signIn: signedIn.status, renewal: renewal.status }).toEqual({ signIn: 200, renewal: 401 });
    await expectHandedOver({ first, second: second.user, signedIn });
  }, 60_000);

  it('and a renewal already under way ends with the session', async () => {
    const first = await firstPlayer();
    const second = await signIns[name]();

    const [renewal, signedIn] = await raceUnderLock(holdToken(first.live.refreshToken), [
      () => renew(first.live.refreshToken),
      () => second.send(cookieOf(first.live)),
    ]);

    expect({ signIn: signedIn.status, renewal: renewal.status }).toEqual({ signIn: 200, renewal: 200 });
    await expectHandedOver({ first, second: second.user, signedIn });
    expect(await worthOf(renewal)).toEqual({ access: 401, refresh: 401 });
  }, 60_000);

  it('after the renewal has finished', async () => {
    const first = await firstPlayer();
    const second = await signIns[name]();
    const live = await renewed(first.live);

    const signedIn = await second.send(cookieOf(live));

    expect(signedIn.status).toBe(200);
    await expectHandedOver({ first: { ...first, live }, second: second.user, signedIn });
  }, 60_000);
});

describe('two sign-ins at once never wait for each other in a circle', () => {
  const twoIds = () => [crypto.randomUUID(), crypto.randomUUID()].sort();

  it('when each player presents the other’s session', async () => {
    const [lowId, highId] = twoIds();
    const low = await makePlayer({ id: lowId });
    const high = await makePlayer({ id: highId });
    const lowTokens = await signIn(low);
    const highTokens = await signIn(high);

    const responses = await raceUnderLock(holdUser(low), [
      () => login(low, { Cookie: cookieOf(highTokens) }),
      () => login(high, { Cookie: cookieOf(lowTokens) }),
    ]);

    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect([await liveTokens(low), await liveTokens(high)]).toEqual([1, 1]);
    expect(await liveInSession(lowTokens.refreshToken)).toBe(0);
    expect(await liveInSession(highTokens.refreshToken)).toBe(0);
  }, 60_000);

  it('when the first player is just then writing to the one signing in', async () => {
    const [staffId, playerId] = twoIds();
    const staff = await makeUser('moderator', { id: staffId, password: passwordHash });
    const player = await makePlayer({ id: playerId });
    // Known here already, so the only thing the sign-in below queues for is its session.
    const { cookie } = createBrowser();
    expect((await login(staff, { Cookie: cookie })).status).toBe(200);
    const playerTokens = await signIn(player);
    const write = await preparePost('/api/v1/messages', player, {
      recipientId: staff.id,
      subject: 'Lost gate key',
      content: 'Could you help me find the paddock gate?',
    });

    // The message holds its sender's row and refers to its recipient's.
    const [signedIn, written] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${staff.id} FOR UPDATE`,
      [() => login(staff, { Cookie: `${cookieOf(playerTokens)}; ${cookie}` }), write],
    );

    expect({ signIn: signedIn.status, message: written.status }).toEqual({ signIn: 200, message: 201 });
    expect(await liveInSession(playerTokens.refreshToken)).toBe(0);
  }, 60_000);
});

describe('a sign-in and a write that only refers to the player', () => {
  // An insert that names a player holds that player's row FOR KEY SHARE.
  it.each(Object.keys(signIns))(
    'do not wait for each other (%s)',
    async name => {
      const first = await firstPlayer();
      const second = await signIns[name]();
      const reference = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT id FROM "User" WHERE id IN (${first.user.id}, ${second.user.id}) FOR KEY SHARE`,
      );

      const sent = { answered: false };
      let waited = false;
      const inFlight = Promise.resolve(second.send(cookieOf(first.live))).finally(() => {
        sent.answered = true;
      });
      try {
        while (!sent.answered && !waited) {
          waited = (await blockedSessionPids(barrierClient, reference.pid)).length > 0;
          await sleep(20);
        }
      } finally {
        await reference.release();
      }
      const signedIn = await inFlight;

      expect(waited).toBe(false);
      expect(signedIn.status).toBe(200);
      await expectHandedOver({ first, second: second.user, signedIn });
    },
    60_000,
  );
});

describe('what a sign-in on the same browser leaves alone', () => {
  it('the same player’s other devices, when that player signs in again', async () => {
    const first = await firstPlayer();

    const again = await login(first.user, { Cookie: cookieOf(first.live) });

    expect(again.status).toBe(200);
    expect(await liveInSession(first.live.refreshToken)).toBe(0);
    expect(await liveInSession(first.other.refreshToken)).toBe(1);
    expect(await liveTokens(first.user)).toBe(2);
  }, 60_000);

  it('the first player’s session, when the sign-in is refused', async () => {
    const first = await firstPlayer();
    const second = await makePlayer();
    const browser = createBrowser();

    const refused = await changeWhileQueued(
      barrierClient,
      holdUser(second),
      () => login(second, { Cookie: `${cookieOf(first.live)}; ${browser.cookie}` }),
      () => browser.ban(first.user, second),
    );

    expect({ status: refused.status, code: refused.body.code }).toEqual({ status: 403, code: 'accessBlocked' });
    expect(await liveTokens(second)).toBe(0);
    expect((await renew(first.live.refreshToken)).status).toBe(200);
  }, 60_000);

  it('both players, when the first player’s row stays busy; the sign-in works on a retry', async () => {
    const first = await firstPlayer();
    const second = await makePlayer();
    const send = () => login(second, { Cookie: cookieOf(first.live) });

    const busy = await changeWhileQueued(barrierClient, holdUser(first.user), send, () => sleep(busyRowMs));

    expect(busy.status).toBe(503);
    expect(tokensOf(busy)).toEqual({ accessToken: undefined, refreshToken: undefined });
    expect([await liveInSession(first.live.refreshToken), await liveTokens(second)]).toEqual([1, 0]);

    expect((await send()).status).toBe(200);
    expect([await liveInSession(first.live.refreshToken), await liveTokens(second)]).toEqual([0, 1]);
  }, 60_000);
});
