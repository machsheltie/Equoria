/**
 * A server that is told to stop closes its live-updates connections, finishes the requests it
 * has and stops cleanly, and only a crash is an error exit (Equoria-71iqo).
 *
 * Real `node backend/server.mjs` processes on this suite's own database, real sign-ins and real
 * connections. Windows has no polite stop signal for a child process, so the child raises the
 * signal, or crashes, when the test tells it to. The last case is a stream that is still opening,
 * which needs the real app in this process.
 *
 * Game-wide suite lock exclusive: a starting server fills the shared rider pool and runs the
 * staff pay catch-up, and the last case holds LOCK TABLE on refresh_tokens.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { authenticateToken } from '../middleware/auth.mjs';
import { streamUserEvents } from '../modules/events/controllers/eventStreamController.mjs';
import { userListenerCount } from '../services/eventBus.mjs';
import * as sessions from '../utils/sessionFamilies.mjs';
import { createTestUser } from './config/test-helpers.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { closeServer, createLiveUpdatesClient, holdsWithin, listen } from './helpers/liveUpdatesClient.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';
import { lastRun } from './helpers/startServerOnce.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const origin = 'http://localhost:3000';
const promptlyMs = 2_000;
const secret = () => `${randomBytes(48).toString('base64url')}aA1!`;
const childSecrets = { JWT_SECRET: secret(), JWT_REFRESH_SECRET: secret() };

/** In the child: a message names a stop signal to raise, or a way to crash. */
const obey = `process.on('message', message => {
  if (message === 'throw') setImmediate(() => { throw new Error('planted crash'); });
  else if (message === 'reject') Promise.reject(new Error('planted crash'));
  else process.emit(message, message);
});`;

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const liveUpdates = createLiveUpdatesClient();
const userIds = [];
const children = [];
const servers = [];

beforeAll(async () => {
  const scope = () => ({ in: userIds });
  const ridersBefore = (await prisma.rider.findMany({ select: { id: true } })).map(row => row.id);
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { notIn: ridersBefore } } }), 'new riders');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.userPresence.deleteMany({ where: { userId: scope() } }), 'presence');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
});

afterEach(async () => {
  liveUpdates.closeAll();
  for (const child of children.splice(0)) {
    await child.kill();
  }
  for (const server of servers.splice(0)) {
    await closeServer(server);
  }
});

afterAll(() => cleanup.run(), 60_000);

async function freePort() {
  const probe = net.createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
}

/** A real server process, started and done with what it does at start. */
async function startServer(nodeEnv) {
  const port = await freePort();
  const { JEST_WORKER_ID: _worker, ...env } = process.env;
  const catchUpBefore = (await lastRun('staffPayCatchUp'))?.id ?? 0;
  const child = spawn(
    process.execPath,
    ['--max-old-space-size=512', '--import', `data:text/javascript,${encodeURIComponent(obey)}`, 'backend/server.mjs'],
    {
      cwd: repoRoot,
      env: {
        ...env,
        ...childSecrets,
        NODE_ENV: nodeEnv,
        PORT: String(port),
        ALLOWED_ORIGINS: origin,
        EQUORIA_TEST_LOGS: '1',
      },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    },
  );
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
    });
  }
  const exited = once(child, 'exit').then(([code]) => code);
  const running = () => child.exitCode === null && child.signalCode === null;
  const server = {
    address: () => ({ port }),
    url: route => `http://localhost:${port}${route}`,
    output: () => output,
    exited,
    tell: message => child.send(message),
    async kill() {
      if (running()) {
        child.kill('SIGKILL');
      }
      await exited;
    },
    async until(condition, what, timeoutMs = 45_000) {
      const deadline = Date.now() + timeoutMs;
      while (!(await condition())) {
        if (!running() || Date.now() > deadline) {
          throw new Error(`the server never ${what}. Its output ended:\n${output.slice(-3000)}`);
        }
        await sleep(50);
      }
    },
    printed: text => server.until(() => output.includes(text), `printed "${text}"`),
  };
  children.push(server);
  await server.printed('new riders to the pool');
  if (nodeEnv === 'production') {
    await server.until(async () => {
      const run = await lastRun('staffPayCatchUp');
      return run?.id > catchUpBefore && run.status === 'success';
    }, 'settled staff pay');
  }
  return server;
}

async function makeUser() {
  const user = await createTestUser();
  userIds.push(user.id);
  return user;
}

/** `Connection: close`, so no idle connection of the test's own keeps a stopping server open. */
const logIn = (server, user) =>
  fetch(server.url('/api/v1/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, Connection: 'close' },
    body: JSON.stringify({ email: user.email, password: user.plainPassword }),
  });

const accessTokenOf = cookies =>
  cookies
    .find(cookie => cookie.startsWith('accessToken='))
    .split(';')[0]
    .slice('accessToken='.length);

async function signedInToken(server) {
  const answer = await logIn(server, await makeUser());
  await answer.arrayBuffer();
  expect(answer.status).toBe(200);
  return accessTokenOf(answer.headers.getSetCookie());
}

async function openStream(server, accessToken) {
  const stream = liveUpdates.open(server, accessToken);
  expect(await stream.answered).toBe(200);
  expect(await holdsWithin(() => stream.text.includes('event: streamReady'), promptlyMs)).toBe(true);
  return stream;
}

/** The connection is dropped, not finished, which the browser opens again by itself. */
async function expectCut(stream) {
  expect(await holdsWithin(() => stream.closed, promptlyMs)).toBe(true);
  expect(stream.wasCut).toBe(true);
}

async function expectCleanStop(server, exitCode) {
  expect(await server.exited).toBe(exitCode);
  expect(server.output()).not.toContain('Forced shutdown');
  expect(server.output()).toContain('Disconnecting database');
  expect(server.output()).toContain('Graceful shutdown complete');
}

/** Run `work` while a sign-in is held in the database, then let it finish and expect its answer. */
async function whileASignInIsHeld(server, work) {
  const user = await makeUser();
  const barrier = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR NO KEY UPDATE`,
  );
  let settled;
  try {
    // Settled from the start, so a server that cuts the request fails the test below and
    // not the process.
    settled = Promise.allSettled([logIn(server, user)]);
    await barrier.waitForQueued(1);
    await work();
  } finally {
    await barrier.release();
  }
  const [{ value: response, reason }] = await settled;
  expect(reason).toBeUndefined();
  await response.arrayBuffer();
  expect(response.status).toBe(200);
}

const stopsStarted = server => server.output().split('Starting graceful shutdown').length - 1;

describe('a server told to stop (Equoria-71iqo)', () => {
  it('cuts its live connection and stops at once, and the next server takes the same sign-in', async () => {
    const server = await startServer('test');
    const token = await signedInToken(server);
    const stream = await openStream(server, token);

    server.tell('SIGTERM');

    await expectCut(stream);
    await expectCleanStop(server, 0);
    await openStream(await startServer('test'), token);
  }, 120_000);

  it('stops its timed jobs first, finishes the request it has, and ignores a second signal', async () => {
    const server = await startServer('production');
    const stream = await openStream(server, await signedInToken(server));

    await whileASignInIsHeld(server, async () => {
      server.tell('SIGTERM');
      await expectCut(stream);
      expect(server.output()).toContain('All cron jobs stopped');
      expect(server.output()).not.toContain('HTTP server closed');
      server.tell('SIGINT');
      await sleep(300);
    });

    await expectCleanStop(server, 0);
    expect(stopsStarted(server)).toBe(1);
  }, 120_000);

  it.each([
    ['an uncaught exception', 'throw'],
    ['an unhandled rejection', 'reject'],
  ])(
    'after %s still cleans up, and exits as an error',
    async (_what, crash) => {
      const server = await startServer('test');
      const stream = await openStream(server, await signedInToken(server));

      server.tell(crash);

      await expectCut(stream);
      await expectCleanStop(server, 1);
    },
    120_000,
  );

  it('exits as an error when it crashes while a signal is stopping it', async () => {
    const server = await startServer('test');

    await whileASignInIsHeld(server, async () => {
      server.tell('SIGTERM');
      await server.printed('Starting graceful shutdown');
      server.tell('reject');
      await server.printed('Unhandled Rejection at');
    });

    await expectCleanStop(server, 1);
    expect(stopsStarted(server)).toBe(1);
  }, 120_000);
});

// Last: once told to close, this process opens no more streams.
describe('a live connection still opening when the server stops (Equoria-71iqo)', () => {
  it('is answered 503, as is one asked for afterwards, and neither is told its sign-in ended', async () => {
    const user = await makeUser();
    const login = await request(app)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email: user.email, password: user.plainPassword });
    expect(login.status).toBe(200);
    const token = accessTokenOf(login.headers['set-cookie']);
    const { familyId } = jwt.decode(token);

    const held = Promise.withResolvers();
    const forgetAndHold = async (_req, _res, next) => {
      // The stream's own check has to read the held table.
      sessions.forgetSessions([familyId]);
      held.resolve(
        await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "refresh_tokens" IN ACCESS EXCLUSIVE MODE`),
      );
      next();
    };
    const between = express();
    between.get('/opening', authenticateToken, forgetAndHold, streamUserEvents);
    between.get('/later', authenticateToken, streamUserEvents);
    const server = await listen(between);
    servers.push(server);

    const opening = liveUpdates.open(server, token, '/opening');
    const barrier = await held.promise;
    try {
      await barrier.waitForQueued(1);
      sessions.endAllWatched();
    } finally {
      await barrier.release();
    }
    const later = liveUpdates.open(server, token, '/later');

    for (const stream of [opening, later]) {
      expect(await stream.answered).toBe(503);
      expect(await holdsWithin(() => stream.text.endsWith('}'), promptlyMs)).toBe(true);
      expect(JSON.parse(stream.text)).toEqual({
        success: false,
        message: 'The server is restarting, please retry in a moment.',
        status: 'error',
      });
    }
    expect(userListenerCount(user.id)).toBe(0);
  }, 60_000);
});
