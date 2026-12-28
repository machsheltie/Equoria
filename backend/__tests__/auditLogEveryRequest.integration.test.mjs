/**
 * Audit log: every audited request leaves exactly one record (Equoria-8lbew).
 *
 * Real app over a real socket, real database, players of its own. The requests are
 * PUT /api/v1/auth/profile, one audited change that needs no other fixtures.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import http from 'node:http';
import { Writable } from 'node:stream';
import express from 'express';
import winston from 'winston';
import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { globalAuditTrail, storeAuditLog } from '../middleware/auditLog.mjs';
import { createCompressionMiddleware } from '../services/apiResponseOptimizationService.mjs';
import logger from '../utils/logger.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from './helpers/rowLockBarrier.mjs';

const tag = `auditEvery${randomBytes(5).toString('hex')}`;
const profilePath = '/api/v1/auth/profile';
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
let server;
let player;
let token;
let csrf;

beforeAll(async () => {
  server = http.createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  csrf = await fetchCsrf(app);
});

beforeEach(async () => {
  const suffix = randomBytes(5).toString('hex');
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `auditevery_${suffix}`,
      email: `TestFixture-auditEvery-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Audit',
      lastName: 'Every',
    },
  });
  token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const { id, username } = player;
  cleanup.add(
    () => prisma.auditLog.deleteMany({ where: { metadata: { path: ['query', 'suite'], equals: username } } }),
    'signed-out audit rows',
  );
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: id } }), 'audit rows');
  cleanup.add(() => prisma.user.delete({ where: { id } }), 'player');
});

afterEach(() => cleanup.run(), 30000);

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await once(server, 'close');
  await barrierClient.$disconnect();
});

/** Sends a change as `path` spells its address; `leave: true` does not wait for the answer. */
function change(body, { path = profilePath, headers = {}, leave = false } = {}) {
  const text = JSON.stringify(body);
  const req = http.request({
    host: '127.0.0.1',
    port: server.address().port,
    method: 'PUT',
    path,
    agent: false,
    headers: {
      Origin: 'http://localhost:3000',
      Authorization: `Bearer ${token}`,
      Cookie: csrf.cookieHeader.map(cookie => cookie.split(';')[0]).join('; '),
      'X-CSRF-Token': csrf.csrfToken,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(text),
      ...headers,
    },
  });
  if (leave) {
    req.on('error', () => {}); // the socket this test closes itself
    req.end(text);
    return req;
  }
  return new Promise((resolve, reject) => {
    req.on('error', reject);
    req.on('response', res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.end(text);
  });
}

/** The same change without a sign-in: refused before anything reads or tidies its fields. */
const changeSignedOut = (body, query = '') =>
  change(body, { path: `${profilePath}?suite=${player.username}${query}`, headers: { Authorization: '' } });
const recordsByAddress = () => recordsOf({ metadata: { path: ['query', 'suite'], equals: player.username } });

/** The record is written after the answer: wait for it, then long enough to see a second one. */
async function recordsOf(where = { userId: player.id }) {
  const deadline = Date.now() + 5000;
  while ((await prisma.auditLog.count({ where })) === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  await new Promise(resolve => setTimeout(resolve, 200));
  return prisma.auditLog.findMany({ where });
}

const stableNameOf = async id =>
  (await prisma.user.findUnique({ where: { id }, select: { settings: true } })).settings?.stableName;

describe('audit log: every audited request leaves its record (Equoria-8lbew)', () => {
  it('a change whose text holds a zero character', async () => {
    expect(await change({ stableName: 'Moon\u0000light' })).toBe(200);
    expect(await stableNameOf(player.id)).toBe('Moonlight');

    const rows = await recordsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: 'authentication',
      path: profilePath,
      statusCode: 200,
      success: true,
    });
    expect(rows[0].metadata.body).toEqual({ stableName: 'Moon\\u0000light' });
  });

  it.each([
    ['a zero character in a value', { note: 'a\u0000b' }, { note: 'a\\u0000b' }],
    ['a zero character in a field name', { 'no\u0000te': 'x' }, { 'no\\u0000te': 'x' }],
    ['the first half of an emoji', { note: 'a\ud83db' }, { note: 'a\\ud83db' }],
    ['the last half of an emoji, in a list', { notes: [{ a: '\ude00' }] }, { notes: [{ a: '\\ude00' }] }],
    ['a whole emoji and written-out escapes', { note: '\u{1F40E}\\u0000\n"' }, { note: '\u{1F40E}\\u0000\n"' }],
  ])('a refused request with %s', async (_label, body, recorded) => {
    expect(await changeSignedOut(body)).toBe(401);
    const rows = await recordsByAddress();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: null, statusCode: 401, success: false });
    expect(rows[0].metadata.body).toEqual(recorded);
  });

  it.each([
    ['a date that is none', new Date('none'), null],
    ['a gap in a list', [undefined, 1], [null, 1]],
    ['a big whole number', 12n, '12'],
  ])('a checked field that became %s', async (_label, value, recorded) => {
    await storeAuditLog({
      userId: player.id,
      method: 'PUT',
      path: profilePath,
      statusCode: 200,
      requestBody: { value },
    });
    const rows = await recordsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0].metadata.body).toEqual({ value: recorded });
  });

  it('a zero character in the address', async () => {
    expect(await change({ stableName: 'Moonlight' }, { path: `${profilePath}?note=a%00b` })).toBe(200);
    const rows = await recordsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0].metadata.query).toEqual({ note: 'a\\u0000b' });
  });

  it('keeps private fields hidden, however their names are written', async () => {
    const body = {
      stableName: 'Moon\u0000light',
      password: 'TestFixture-a\u0000',
      'pass\u0000word': 'TestFixture-b',
      'to\ud83dken': 'TestFixture-c',
      nested: [{ 'date\u0000OfBirth': 'TestFixture-d' }],
      'co\u0000de': 'TestFixture-e',
    };
    expect(await changeSignedOut(body, '&to%00ken=TestFixture-f')).toBe(401);
    const rows = await recordsByAddress();
    expect(rows).toHaveLength(1);
    expect(rows[0].metadata.body.stableName).toBe('Moon\\u0000light');
    expect(JSON.stringify(rows[0].metadata)).not.toContain('TestFixture-a');
    expect(JSON.stringify(rows[0].metadata)).not.toMatch(/TestFixture-[b-f]/);
  });

  it.each([
    ['capital letters', '/API/V1/Auth/PROFILE'],
    ['the full address', `http://localhost${profilePath}`],
    ['a fragment', `${profilePath}#top`],
  ])('an address with %s', async (_label, path) => {
    expect(await change({ stableName: 'Moonlight' }, { path })).toBe(200);
    expect(await stableNameOf(player.id)).toBe('Moonlight');
    const rows = await recordsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'authentication', resource: 'auth', statusCode: 200 });
    expect(rows[0].path.toLowerCase()).toBe(profilePath);
  });

  it('a player who leaves at once is still named, with what the game answered', async () => {
    // Close the socket as soon as the whole request has arrived, before the player is looked up.
    server.once('request', req => req.once('end', () => req.socket.destroy()));
    change({ stableName: 'Moonlight' }, { path: `${profilePath}?suite=${player.username}`, leave: true });
    await recordsOf();
    const rows = await recordsByAddress(); // named or not: there is one
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: player.id, statusCode: 200, success: true });
    expect(await stableNameOf(player.id)).toBe('Moonlight');
  });

  it('a player who leaves while the game works on it has one record, completed when it is done', async () => {
    const lockPlayer = tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;
    const barrier = await holdLock(barrierClient, lockPlayer);
    let early;
    try {
      const gone = once(server, 'request').then(([req]) => once(req.socket, 'close'));
      const req = change({ stableName: 'Moonlight' }, { leave: true });
      await barrier.waitForQueued(1);
      req.destroy();
      await gone;
      early = await recordsOf();
    } finally {
      await barrier.release();
    }
    const rows = await recordsOf({ userId: player.id, statusCode: { gt: 0 } });
    expect(early).toHaveLength(1);
    expect(early[0]).toMatchObject({ statusCode: 0, success: false });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: early[0].id, statusCode: 200, success: true });
    expect(await stableNameOf(player.id)).toBe('Moonlight');
  });

  it('a player who leaves while the finished answer is being compressed keeps what the game answered', async () => {
    // The line is full and closes at the first compressed piece, so compression never completes.
    let sent;
    server.prependOnceListener('request', (req, res) => {
      const { write } = res;
      res.write = function writeThenLeave(...args) {
        sent = { encoding: res.getHeader('content-encoding'), complete: res.writableEnded };
        write.apply(this, args);
        req.socket.destroy();
        return false;
      };
    });
    const bio = 'é'.repeat(500); // makes the answer long enough to compress
    change({ stableName: 'Moonlight', bio }, { headers: { 'Accept-Encoding': 'gzip' }, leave: true });
    const rows = await recordsOf();
    expect(sent).toEqual({ encoding: 'gzip', complete: false });
    expect(await stableNameOf(player.id)).toBe('Moonlight');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ statusCode: 200, success: true });
  });
});

describe('audit log: an answer sent in pieces counts once it is complete (Equoria-8lbew)', () => {
  /**
   * No audited address answers in pieces today, so this serves one that does, behind the real
   * compression and audit steps in the app's order. `work` gets the answer after its first piece.
   */
  async function answerInPieces(encoding, work) {
    const pieces = express();
    pieces.set('env', 'test'); // Express prints no stack
    pieces.use(createCompressionMiddleware(), globalAuditTrail);
    pieces.put(profilePath, (req, res, next) => {
      req.user = { id: player.id, email: player.email, role: 'user' };
      res.type('json').write('{"first":true,');
      res.flush();
      work(req, res, next);
    });
    const piecesServer = http.createServer(pieces).listen(0, '127.0.0.1');
    await once(piecesServer, 'listening');
    cleanup.add(async () => {
      piecesServer.closeAllConnections();
      piecesServer.close();
      await once(piecesServer, 'close');
    }, 'server that answers in pieces');
    const req = http.request({
      host: '127.0.0.1',
      port: piecesServer.address().port,
      method: 'PUT',
      path: profilePath,
      agent: false,
      headers: { 'Accept-Encoding': encoding },
    });
    req.on('error', () => {}); // the line is cut on purpose
    req.end();
    return req;
  }

  it.each(['identity', 'gzip'])('left half way, then completed (%s)', async encoding => {
    let answer;
    const req = await answerInPieces(encoding, (_req, res) => {
      answer = res;
    });
    const [incoming] = await once(req, 'response');
    incoming.on('error', () => {});
    expect(incoming.statusCode).toBe(200);
    const gone = once(answer, 'close');
    req.destroy();
    await gone;
    const early = await recordsOf();
    expect(early).toHaveLength(1);
    expect(early[0]).toMatchObject({ statusCode: 0, success: false });

    answer.end('"last":true}');
    const rows = await recordsOf({ userId: player.id, statusCode: { gt: 0 } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: early[0].id, statusCode: 200, success: true });
  });

  it.each(['identity', 'gzip'])('broken off by an error is no success (%s)', async encoding => {
    await answerInPieces(encoding, (_req, _res, next) => next(new Error('broken off')));
    const rows = await recordsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ statusCode: 0, success: false });
  });
});

describe('audit log: a record that cannot be written is reported (Equoria-8lbew)', () => {
  it('logs which request it was and why, and nothing the player sent', async () => {
    let logged = '';
    const stream = new Writable({
      write(chunk, _encoding, done) {
        logged += chunk;
        done();
      },
    });
    const transport = new winston.transports.Stream({ stream });
    logger.add(transport);
    try {
      await storeAuditLog({
        operationType: 'authentication',
        method: 'PUT',
        path: `/api/v1/auth/${tag}`,
        statusCode: Number.NaN, // the column refuses it
        userId: player.id,
        userEmail: player.email,
        requestBody: { note: 'TestFixture-sentText' },
      });
    } finally {
      logger.remove(transport);
    }
    expect(logged).toContain('[audit] Failed to persist audit log to DB');
    expect(logged).toContain(`"path":"/api/v1/auth/${tag}"`);
    expect(logged).toContain(`"userId":"${player.id}"`);
    expect(logged).toContain('"action":"authentication"');
    expect(logged).toMatch(/"reason":"[^"]*statusCode/);
    expect(logged).not.toContain('TestFixture-sentText');
    expect(logged).not.toContain(player.email);
  });
});
