/**
 * A server fault never closes a live-updates connection that is open, and never
 * opens one unchecked (Equoria-hbgar).
 *
 * The fault is real: the sign-in read queues behind a table lock held on a second
 * connection and PostgreSQL cancels it. Real server, real sign-ins, real
 * database, nothing mocked.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on
 * refresh_tokens.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { authenticateToken } from '../../../middleware/auth.mjs';
import { streamUserEvents } from '../../../modules/events/controllers/eventStreamController.mjs';
import { getActiveConnectionMetrics, userListenerCount } from '../../../services/eventBus.mjs';
import { createNotification } from '../../../utils/notificationService.mjs';
import { forgetSessions } from '../../../utils/sessionFamilies.mjs';
import { createTestUser } from '../../config/test-helpers.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import { closeServer, createLiveUpdatesClient, holdsWithin, listen } from '../../helpers/liveUpdatesClient.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../helpers/rowLockBarrier.mjs';

const promptlyMs = 2_000;
const cleanup = createCleanupTracker();
const userIds = [];
const servers = [];
const liveUpdates = createLiveUpdatesClient();
const barrierClient = createBarrierClient();
const originalHeartbeat = process.env.SSE_HEARTBEAT_MS;

beforeAll(() => {
  const scope = () => ({ in: userIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refreshTokens');
  cleanup.add(() => prisma.userPresence.deleteMany({ where: { userId: scope() } }), 'userPresence');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
});

afterEach(async () => {
  if (originalHeartbeat === undefined) {
    delete process.env.SSE_HEARTBEAT_MS;
  } else {
    process.env.SSE_HEARTBEAT_MS = originalHeartbeat;
  }
  liveUpdates.closeAll();
  for (const server of servers.splice(0)) {
    await closeServer(server);
  }
  expect(await holdsWithin(() => getActiveConnectionMetrics().total === 0, promptlyMs)).toBe(true);
});

afterAll(() => cleanup.run(), 60_000);

async function serve(served) {
  const server = await listen(served);
  servers.push(server);
  return server;
}

async function signedInPlayer() {
  const user = await createTestUser();
  userIds.push(user.id);
  const response = await request(app)
    .post('/api/v1/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: user.plainPassword });
  expect(response.status).toBe(200);
  const accessToken = response.headers['set-cookie']
    .find(cookie => cookie.startsWith('accessToken='))
    .split(';')[0]
    .slice('accessToken='.length);
  return { user, accessToken, familyId: jwt.decode(accessToken).familyId };
}

const holdSignIns = () =>
  holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "refresh_tokens" IN ACCESS EXCLUSIVE MODE`);

/** Wait for the one queued sign-in read and have PostgreSQL cancel it. */
async function cancelQueuedRead(barrier) {
  await barrier.waitForQueued(1);
  const pids = await blockedSessionPids(barrierClient, barrier.pid);
  expect(pids).toHaveLength(1);
  await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int) AS cancelled`;
}

const pingsOf = stream => stream.text.split(': ping').length - 1;

async function expectServerAnswers(server) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/health`);
  await response.arrayBuffer();
  expect(response.status).toBe(200);
}

async function expectNoticeArrives(user, stream, mark) {
  await createNotification(user.id, 'statGain', { stat: mark, amount: 1 });
  expect(await holdsWithin(() => stream.text.includes(mark), promptlyMs)).toBe(true);
  expect(stream.closed).toBe(false);
}

describe('a live connection while the server cannot read sign-ins', () => {
  it('stays open when a later check fails, and the next checks still close it', async () => {
    process.env.SSE_HEARTBEAT_MS = '20';
    const { user, accessToken, familyId } = await signedInPlayer();
    const server = await serve(app);
    const stream = liveUpdates.open(server, accessToken);
    expect(await stream.answered).toBe(200);

    const barrier = await holdSignIns();
    try {
      await cancelQueuedRead(barrier);
      // A whole round of beats later the next check is queued, so the failed one is over.
      const before = pingsOf(stream);
      expect(await holdsWithin(() => pingsOf(stream) >= before + 13, 10_000)).toBe(true);
      await barrier.waitForQueued(1);
      await expectNoticeArrives(user, stream, 'afterTheFault');
      await expectServerAnswers(server);
    } finally {
      await barrier.release();
    }

    await prisma.refreshToken.deleteMany({ where: { familyId } });
    expect(await holdsWithin(() => stream.closed, promptlyMs)).toBe(true);
    expect(await holdsWithin(() => userListenerCount(user.id) === 0, promptlyMs)).toBe(true);
  }, 60_000);

  it('runs one check at a time', async () => {
    process.env.SSE_HEARTBEAT_MS = '20';
    const { accessToken } = await signedInPlayer();
    const stream = liveUpdates.open(await serve(app), accessToken);
    expect(await stream.answered).toBe(200);

    const barrier = await holdSignIns();
    try {
      await barrier.waitForQueued(1);
      const before = pingsOf(stream);
      // Two more checks would have come round.
      expect(await holdsWithin(() => pingsOf(stream) >= before + 30, 10_000)).toBe(true);
      expect(await blockedSessionPids(barrierClient, barrier.pid)).toHaveLength(1);
    } finally {
      await barrier.release();
    }
  }, 60_000);

  /** A stream whose opening check has to read the held table. */
  async function openWhileHeld({ accessToken, familyId }) {
    const held = Promise.withResolvers();
    const between = express();
    const forgetAndHold = async (_req, _res, next) => {
      forgetSessions([familyId]);
      held.resolve(await holdSignIns());
      next();
    };
    between.get('/stream', authenticateToken, forgetAndHold, streamUserEvents);
    between.get('/health', (_req, res) => res.sendStatus(200));
    const server = await serve(between);
    const stream = liveUpdates.open(server, accessToken, '/stream');
    return { server, stream, barrier: await held.promise };
  }

  it('is not opened when its sign-in ends while that is being read', async () => {
    const player = await signedInPlayer();
    const { stream, barrier } = await openWhileHeld(player);
    try {
      await barrier.waitForQueued(1);
      // What every change that ends sessions calls. The read still finds the row.
      forgetSessions([player.familyId]);
    } finally {
      await barrier.release();
    }
    expect(await stream.answered).toBe(401);
    expect(userListenerCount(player.user.id)).toBe(0);
  }, 60_000);

  it('is not opened when the check at its opening fails', async () => {
    const player = await signedInPlayer();
    const { server, stream, barrier } = await openWhileHeld(player);
    try {
      await cancelQueuedRead(barrier);
      expect(await stream.answered).toBe(503);
    } finally {
      await barrier.release();
    }
    expect(await holdsWithin(() => stream.text.endsWith('}'), promptlyMs)).toBe(true);
    expect(JSON.parse(stream.text)).toEqual({
      success: false,
      message: 'The server could not check your sign-in just now, please retry in a moment.',
      status: 'error',
    });
    expect(userListenerCount(player.user.id)).toBe(0);
    await expectServerAnswers(server);
  }, 60_000);
});
