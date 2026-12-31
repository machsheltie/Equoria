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
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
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
const clients = [];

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
  for (const client of clients.splice(0)) {
    client.destroy();
  }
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
async function startServer(nodeEnv, extraEnv = {}) {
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
        ...extraEnv,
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
    hasExited: () => !running(),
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

const signIn = user => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: origin },
  body: JSON.stringify({ email: user.email, password: user.plainPassword }),
});

/** `Connection: close`, so this one never keeps a stopping server open. */
const logIn = (server, user) => {
  const { headers, ...rest } = signIn(user);
  return fetch(server.url('/api/v1/auth/login'), { ...rest, headers: { ...headers, Connection: 'close' } });
};

/** A client that sends all it asks over one kept-alive connection, as a proxy or a browser does. */
function keptAliveClient() {
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  clients.push(agent);
  const ask = async (server, route, { method, headers, body } = {}) => {
    const asked = http.request(server.url(route), { agent, method, headers });
    asked.end(body);
    const [answer] = await once(asked, 'response');
    return new globalThis.Response(Buffer.concat(await answer.toArray()), {
      status: answer.statusCode,
      headers: answer.headers,
    });
  };
  return { agent, ask, logIn: (server, user) => ask(server, '/api/v1/auth/login', signIn(user)) };
}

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

/** Sooner than an idle kept-alive connection would let it go, which takes Node's 5 s. */
const expectGoneAtOnce = async server => expect(await holdsWithin(server.hasExited, promptlyMs)).toBe(true);

async function expectCleanStop(server, exitCode) {
  expect(await server.exited).toBe(exitCode);
  expect(server.output()).not.toContain('Forced shutdown');
  expect(server.output()).toContain('Disconnecting database');
  expect(server.output()).toContain('Graceful shutdown complete');
}

/** Run `work` while a sign-in is held in the database, then let it finish and expect its answer. */
async function whileASignInIsHeld(server, work, send = logIn) {
  const user = await makeUser();
  const barrier = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR NO KEY UPDATE`,
  );
  let settled;
  try {
    // Settled from the start, so a server that cuts the request fails the test below and
    // not the process.
    settled = Promise.allSettled([send(server, user)]);
    await barrier.waitForQueued(1);
    await work();
  } finally {
    await barrier.release();
  }
  const [{ value: response, reason }] = await settled;
  expect(reason).toBeUndefined();
  await response.arrayBuffer();
  expect(response.status).toBe(200);
  return response;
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

  it('closes a kept-alive connection with the answer it owes there, and is gone at once', async () => {
    const server = await startServer('test');
    const client = keptAliveClient();

    const answer = await whileASignInIsHeld(
      server,
      async () => {
        server.tell('SIGTERM');
        await server.printed('Starting graceful shutdown');
      },
      client.logIn,
    );

    await expectGoneAtOnce(server);
    await expectCleanStop(server, 0);
    expect(answer.headers.get('connection')).toBe('close');
  }, 120_000);

  it('takes no more requests on a kept-alive connection whose client asks again after its answer', async () => {
    const server = await startServer('test');
    const client = keptAliveClient();
    await whileASignInIsHeld(
      server,
      async () => {
        server.tell('SIGTERM');
        await server.printed('Starting graceful shutdown');
      },
      client.logIn,
    );

    let answered = 0;
    const askUntilRefused = async () => {
      for (;;) {
        await client.ask(server, '/health');
        answered += 1;
        await sleep(200);
      }
    };
    // At the latest when the server is gone.
    await expect(askUntilRefused()).rejects.toMatchObject({ code: expect.stringMatching(/^ECONN/) });

    await expectCleanStop(server, 0);
    expect(answered).toBe(0);
  }, 120_000);

  it('finishes a download under way on a kept-alive connection, then closes it', async () => {
    const size = 32 * 1024 * 1024;
    const pageDir = await mkdtemp(path.join(os.tmpdir(), 'equoria-server-stop-'));
    cleanup.add(() => rm(pageDir, { recursive: true, force: true }), 'the page folder');
    await writeFile(path.join(pageDir, 'large.bin'), Buffer.alloc(size));
    const server = await startServer('test', { FRONTEND_DIST_DIR: pageDir });
    const { agent } = keptAliveClient();
    const [download] = await once(http.get(server.url('/large.bin'), { agent }), 'response');
    expect(download.headers.connection).toBe('keep-alive');

    // Not read yet, so most of the file is still to be sent.
    server.tell('SIGTERM');
    await server.printed('Starting graceful shutdown');
    await sleep(300);
    expect(server.output()).not.toContain('HTTP server closed');
    let received = 0;
    for await (const chunk of download) {
      received += chunk.length;
    }

    expect(received).toBe(size);
    await expectGoneAtOnce(server);
    await expectCleanStop(server, 0);
  }, 120_000);

  it('does not wait for a connection that was opened and never used', async () => {
    const server = await startServer('test');
    const unused = net.connect(server.address().port, 'localhost').on('error', () => {});
    clients.push(unused);
    await once(unused, 'connect');
    // Answered after it was opened, so the server has it by now.
    await signedInToken(server);

    server.tell('SIGTERM');

    await expectGoneAtOnce(server);
    await expectCleanStop(server, 0);
  }, 120_000);

  it('is forced to exit as an error when a request hangs', async () => {
    const server = await startServer('test');
    const user = await makeUser();
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR NO KEY UPDATE`,
    );
    try {
      const hanging = expect(logIn(server, user)).rejects.toThrow('fetch failed');
      await barrier.waitForQueued(1);
      server.tell('SIGTERM');

      expect(await server.exited).toBe(1);
      expect(server.output()).toContain('Forced shutdown after timeout');
      await hanging;
    } finally {
      await barrier.release();
    }
  }, 120_000);

  // The crash cases prove server.mjs's own handlers, which work alone only in test mode. On the
  // live site app.mjs still adds a second pair that exits 1 at once, with no clean-up, until
  // Equoria-tl359 removes it.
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

  // In test mode for the same reason (Equoria-tl359).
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
