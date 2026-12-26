/**
 * A live-updates connection lasts as long as its sign-in (Equoria-hbgar).
 *
 * When a sign-in ends, its open connections close; the player's other devices
 * keep theirs, and a renewal or a warning closes nothing.
 *
 * "Closes" is within two seconds of the change's answer. "Stays" is a notice
 * made afterwards that still arrives on the same connection. Real server, real
 * sign-ins, real database, nothing mocked.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import express from 'express';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { streamUserEvents } from '../../../modules/events/controllers/eventStreamController.mjs';
import { getActiveConnectionMetrics, userListenerCount } from '../../../services/eventBus.mjs';
import { createNotification } from '../../../utils/notificationService.mjs';
import { endSession, watchSession } from '../../../utils/sessionFamilies.mjs';
import { hashRefreshToken } from '../../../utils/tokenRotationService.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { closeServer, createLiveUpdatesClient, holdsWithin, listen } from '../../helpers/liveUpdatesClient.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../helpers/rowLockBarrier.mjs';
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
const promptlyMs = 2_000;
const busyRowMs = 5_500;

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('streamend');
const barrierClient = createBarrierClient();
const liveUpdates = createLiveUpdatesClient();
const original = {
  BCRYPT_SALT_ROUNDS: process.env.BCRYPT_SALT_ROUNDS,
  SSE_HEARTBEAT_MS: process.env.SSE_HEARTBEAT_MS,
};
const restoreEnv = name => {
  if (original[name] === undefined) {
    delete process.env[name];
  } else {
    process.env[name] = original[name];
  }
};

let passwordHash;
let steward;
let server;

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
  server = await listen(app);
}, 60_000);

afterAll(async () => {
  restoreEnv('BCRYPT_SALT_ROUNDS');
  try {
    if (server) {
      await closeServer(server);
    }
    await barrierClient.$disconnect();
  } finally {
    await cleanup.run();
  }
}, 60_000);

let openBefore;

beforeEach(() => {
  startEmailCapture();
  openBefore = getActiveConnectionMetrics().total;
});
afterEach(async () => {
  restoreEnv('SSE_HEARTBEAT_MS');
  stopEmailCapture();
  liveUpdates.closeAll();
  // Nothing a case opened is left behind on the server.
  expect(await holdsWithin(() => getActiveConnectionMetrics().total === openBefore, promptlyMs)).toBe(true);
});

const makePlayer = () => makeUser('user', { password: passwordHash });
const post = (url, body, headers = {}) => request(app).post(url).set('Origin', ORIGIN).set(headers).send(body);
const renew = refreshToken => post('/api/v1/auth/refresh-token', {}, { Cookie: `refreshToken=${refreshToken}` });
const cookieValue = (response, name) =>
  (response.headers['set-cookie'] ?? [])
    .find(cookie => cookie.startsWith(`${name}=`))
    ?.split(';')[0]
    .slice(name.length + 1);

/** Sign in, in the browser that holds `heldRefreshToken` when one is given. */
async function signIn(user, heldRefreshToken) {
  const response = await post(
    '/api/v1/auth/login',
    { email: user.email, password: PASSWORD },
    heldRefreshToken ? { Cookie: `refreshToken=${heldRefreshToken}` } : {},
  );
  expect(response.status).toBe(200);
  const accessToken = cookieValue(response, 'accessToken');
  return {
    user,
    accessToken,
    refreshToken: cookieValue(response, 'refreshToken'),
    familyId: jwt.decode(accessToken).familyId,
  };
}

async function openStream(user, accessToken) {
  const before = userListenerCount(user.id);
  const stream = liveUpdates.open(server, accessToken);
  expect(await stream.answered).toBe(200);
  expect(await holdsWithin(() => userListenerCount(user.id) === before + 1, promptlyMs)).toBe(true);
  return stream;
}

/** A signed-in device with its live connection open. */
async function openDevice(user, heldRefreshToken) {
  const session = await signIn(user, heldRefreshToken);
  return { ...session, stream: await openStream(user, session.accessToken) };
}

async function expectClosed(user, streams, listenersLeft = 0) {
  expect(await holdsWithin(() => streams.every(stream => stream.closed), promptlyMs)).toBe(true);
  expect(await holdsWithin(() => userListenerCount(user.id) === listenersLeft, promptlyMs)).toBe(true);
}

async function expectStays(user, stream) {
  const mark = uid();
  await createNotification(user.id, 'statGain', { stat: mark, amount: 1 });
  expect(await holdsWithin(() => stream.text.includes(mark), promptlyMs)).toBe(true);
  expect(stream.closed).toBe(false);
}

const prepareLogOut = device => preparePost('/api/v1/auth/logout', { token: device.accessToken });

const linkToken = kind => {
  const mail = readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .findLast(entry => entry.kind === kind);
  return new URL(mail.preview).searchParams.get('token');
};

const conduct =
  (action, body = {}) =>
  user =>
    preparePost(
      `/api/v1/staff/conduct/${user.id}/${action}`,
      steward,
      { reason: 'live updates check', ...body },
      steward.device,
    );

/** Each resolves to the request that makes the change. */
const changes = {
  'a password reset': async user => {
    expect((await post('/api/v1/auth/forgot-password', { email: user.email })).status).toBe(200);
    const token = linkToken('password-reset');
    return () => post('/api/v1/auth/reset-password', { token, newPassword });
  },
  'a password change': user =>
    preparePost('/api/v1/auth/change-password', user, { oldPassword: PASSWORD, newPassword }),
  'an email change': async user => {
    const email = `streamend-new-${uid()}${uid()}@test.com`;
    const stage = await preparePost('/api/v1/auth/email-change/request', user, { email, password: PASSWORD });
    expect((await stage()).status).toBe(200);
    const token = linkToken('email-change');
    return () =>
      request(app)
        .get(`/api/v1/auth/email-change/confirm?token=${encodeURIComponent(token)}`)
        .set('Origin', ORIGIN);
  },
  'a ban': conduct('ban/account'),
  'a freeze': conduct('freeze', { days: 1 }),
};

describe('a live connection closes when its sign-in ends', () => {
  it('on log-out, and the other device keeps its own', async () => {
    const user = await makePlayer();
    const phone = await openDevice(user);
    const laptop = await openDevice(user);
    const logOut = await prepareLogOut(phone);

    expect((await logOut()).status).toBe(200);

    await expectClosed(user, [phone.stream], 1);
    // Cut, not finished: a finished answer is timed as one long request.
    expect(phone.stream.wasCut).toBe(true);
    await expectStays(user, laptop.stream);
  }, 30_000);

  it.each(Object.keys(changes))(
    'on every device after %s',
    async name => {
      const user = await makePlayer();
      const devices = [await openDevice(user), await openDevice(user)];
      const change = await changes[name](user);

      expect((await change()).status).toBe(200);

      await expectClosed(
        user,
        devices.map(device => device.stream),
      );
    },
    30_000,
  );

  it('when its sign-in names no session and all of the player are ended', async () => {
    const user = await makePlayer();
    const stream = await openStream(user, user.token);
    const freeze = await changes['a freeze'](user);

    expect((await freeze()).status).toBe(200);

    await expectClosed(user, [stream]);
  }, 30_000);

  it('when a used refresh token is presented again, on that device only', async () => {
    const user = await makePlayer();
    const phone = await openDevice(user);
    const laptop = await openDevice(user);
    expect((await renew(phone.refreshToken)).status).toBe(200);

    expect((await renew(phone.refreshToken)).status).toBe(401);

    await expectClosed(user, [phone.stream], 1);
    await expectStays(user, laptop.stream);
  }, 30_000);

  it('on the oldest device when a sixth signs in', async () => {
    const user = await makePlayer();
    const devices = [];
    for (let i = 0; i < 5; i += 1) {
      devices.push(await openDevice(user));
    }
    const [oldest, ...rest] = devices;

    await signIn(user);

    await expectClosed(user, [oldest.stream], 4);
    for (const device of rest) {
      await expectStays(user, device.stream);
    }
  }, 60_000);

  it('when the player signs in again in the same browser, whose new sign-in opens another', async () => {
    const user = await makePlayer();
    const browser = await openDevice(user);

    const again = await signIn(user, browser.refreshToken);

    await expectClosed(user, [browser.stream]);
    await expectStays(user, await openStream(user, again.accessToken));
  }, 30_000);

  it('when another player signs in in the same browser, and not on the first player’s other device', async () => {
    const user = await makePlayer();
    const other = await makePlayer();
    const shared = await openDevice(user);
    const laptop = await openDevice(user);

    await signIn(other, shared.refreshToken);

    await expectClosed(user, [shared.stream], 1);
    await expectStays(user, laptop.stream);
  }, 30_000);

  it('at once on a log-out that then has to wait for a busy account', async () => {
    const user = await makePlayer();
    const phone = await openDevice(user);
    const logOut = await prepareLogOut(phone);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`,
    );
    let isAnswered = false;
    let loggingOut;
    try {
      loggingOut = Promise.resolve(logOut()).finally(() => {
        isAnswered = true;
      });
      await barrier.waitForQueued(1);
      await expectClosed(user, [phone.stream]);
      expect(isAnswered).toBe(false);
      // Longer than a transaction may wait for the row.
      await sleep(busyRowMs);
    } finally {
      await barrier.release();
    }
    expect((await loggingOut).status).toBe(503);
  }, 60_000);

  it('whatever another connection of the same sign-in does, and the log-out is answered', async () => {
    const user = await makePlayer();
    const session = await signIn(user);
    let told = 0;
    const stopWatching = watchSession({ userId: user.id, familyId: session.familyId }, () => {
      told += 1;
      throw new Error('this connection cannot be closed');
    });
    try {
      const stream = await openStream(user, session.accessToken);
      const logOut = await prepareLogOut(session);

      expect((await logOut()).status).toBe(200);

      await expectClosed(user, [stream]);
      // A log-out announces its end twice; each connection hears it once.
      expect(told).toBe(1);
    } finally {
      stopWatching();
    }
  }, 30_000);

  it('at a later check when its row is gone without a word to the server', async () => {
    process.env.SSE_HEARTBEAT_MS = '20';
    const user = await makePlayer();
    const phone = await openDevice(user);
    const laptop = await openDevice(user);

    await prisma.refreshToken.deleteMany({ where: { familyId: phone.familyId } });

    await expectClosed(user, [phone.stream], 1);
    await expectStays(user, laptop.stream);
  }, 30_000);
});

describe('a live connection that is still opening', () => {
  /** The real sign-in check, one step in between, then the real stream. */
  async function whileOpening(step, accessToken, work) {
    const between = express();
    between.get('/stream', authenticateToken, step, streamUserEvents);
    const betweenServer = await listen(between);
    try {
      return await work(liveUpdates.open(betweenServer, accessToken, '/stream'));
    } finally {
      await closeServer(betweenServer);
    }
  }

  it('is refused when its sign-in ends after the check', async () => {
    const user = await makePlayer();
    const session = await signIn(user);
    const endIt = async (_req, _res, next) => {
      await endSession(user.id, { accessFamilyId: session.familyId });
      next();
    };

    await whileOpening(endIt, session.accessToken, async stream => {
      expect(await stream.answered).toBe(401);
      expect(await holdsWithin(() => stream.text.endsWith('}'), promptlyMs)).toBe(true);
      expect(JSON.parse(stream.text)).toEqual({
        success: false,
        message: 'Session ended. Please login again.',
        status: 'error',
      });
      expect(userListenerCount(user.id)).toBe(0);
    });
  }, 30_000);

  it('leaves nothing behind when its browser has already left', async () => {
    const user = await makePlayer();
    const session = await signIn(user);
    const reached = Promise.withResolvers();
    const passed = Promise.withResolvers();
    const waitForItToLeave = (req, _res, next) => {
      req.on('close', () => {
        next();
        passed.resolve();
      });
      reached.resolve();
    };

    await whileOpening(waitForItToLeave, session.accessToken, async stream => {
      await reached.promise;
      stream.leave();
      await passed.promise;
      expect(await holdsWithin(() => userListenerCount(user.id) === 0, promptlyMs)).toBe(true);
    });
  }, 30_000);
});

describe('a live connection stays open', () => {
  it('through a renewal', async () => {
    const user = await makePlayer();
    const device = await openDevice(user);

    expect((await renew(device.refreshToken)).status).toBe(200);

    await expectStays(user, device.stream);
  }, 30_000);

  it('through two renewals at once', async () => {
    const user = await makePlayer();
    const device = await openDevice(user);
    const tokenHash = hashRefreshToken(device.refreshToken);

    const answers = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "refresh_tokens" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`,
      [() => renew(device.refreshToken), () => renew(device.refreshToken)],
    );

    expect(answers.map(answer => answer.status)).toEqual([200, 200]);
    await expectStays(user, device.stream);
  }, 30_000);

  it('through a warning from staff', async () => {
    const user = await makePlayer();
    const device = await openDevice(user);
    const warn = await conduct('warn')(user);

    expect((await warn()).status).toBe(200);

    await expectStays(user, device.stream);
  }, 30_000);

  it('through its own later checks while the sign-in is good', async () => {
    process.env.SSE_HEARTBEAT_MS = '20';
    const user = await makePlayer();
    const device = await openDevice(user);
    const pings = () => device.stream.text.split(': ping').length - 1;

    // Three checks have come round: one is every twelfth beat.
    expect(await holdsWithin(() => pings() >= 40, 10_000)).toBe(true);

    await expectStays(user, device.stream);
  }, 30_000);
});
