/**
 * Audit log: a change made without a sign-in still names the player it was made for
 * (Equoria-8lbew). Real app, real database; emails go to the capture file, nothing is mocked.
 *
 * Every request carries a browser name of its own, which finds its one record again.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { classifyAuditAction } from '../../../middleware/auditLog.mjs';
import { requestEmailChange } from '../services/emailChangeService.mjs';
import { createVerificationToken } from '../services/emailVerificationService.mjs';

const origin = 'http://localhost:3000';
const password = 'TestFixture-Player1!';
const newPassword = 'TestFixture-Player2!';
const prefix = `auditwho${randomBytes(5).toString('hex')}`;
const cleanup = createCleanupTracker();
const saltRounds = process.env.BCRYPT_SALT_ROUNDS;
let captureFile;

beforeAll(() => {
  process.env.BCRYPT_SALT_ROUNDS = '1';
});

beforeEach(() => {
  captureFile = path.join(os.tmpdir(), `${prefix}-${randomBytes(6).toString('hex')}.jsonl`);
  process.env.EMAIL_CAPTURE_FILE = captureFile;
});

afterEach(async () => {
  delete process.env.EMAIL_CAPTURE_FILE;
  if (existsSync(captureFile)) {
    unlinkSync(captureFile);
  }
  await cleanup.run();
}, 30000);

afterAll(() => {
  if (saltRounds === undefined) {
    delete process.env.BCRYPT_SALT_ROUNDS;
  } else {
    process.env.BCRYPT_SALT_ROUNDS = saltRounds;
  }
});

const uniqueName = () => `${prefix}${randomBytes(4).toString('hex')}`;

async function makePlayer(data = {}) {
  const username = uniqueName();
  const player = await prisma.user.create({
    data: {
      username,
      email: `${username}@test.com`,
      password: await bcrypt.hash(password, 1),
      firstName: 'Audit',
      lastName: 'Who',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      ...data,
    },
  });
  cleanup.add(() => prisma.conductRecord.deleteMany({ where: { userId: player.id } }), 'conduct');
  cleanup.add(() => prisma.user.delete({ where: { id: player.id } }), 'player');
  return player;
}

/** Sends one request and returns its answer with the one record it left. */
async function send(method, url, body, headers = {}) {
  const userAgent = `${prefix}-${randomBytes(8).toString('hex')}`;
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userAgent } }), 'audit rows');
  const agent = request(app);
  const pending = agent[method](`/api/v1/auth${url}`).set({ Origin: origin, 'User-Agent': userAgent, ...headers });
  const response = await (body ? pending.send(body) : pending);
  // The record is written after the answer: wait for it, then long enough to see a second one.
  const deadline = Date.now() + 5000;
  while ((await prisma.auditLog.count({ where: { userAgent } })) === 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  await new Promise(resolve => setTimeout(resolve, 200));
  const rows = await prisma.auditLog.findMany({ where: { userAgent } });
  expect(rows).toHaveLength(1);
  return { response, row: rows[0] };
}

const login = (player, headers) => send('post', '/login', { email: player.email, password }, headers);
const refreshCookie = response =>
  response.headers['set-cookie'].find(cookie => cookie.startsWith('refreshToken=')).split(';')[0];

function capturedMail(kind) {
  const entry = readFileSync(captureFile, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line))
    .filter(mail => mail.kind === kind)
    .at(-1);
  return entry.preview;
}
const capturedToken = kind => new URL(capturedMail(kind)).searchParams.get('token');

function expectNamed({ response, row }, player, status) {
  expect(response.status).toBe(status);
  expect(row).toMatchObject({
    userId: player.id,
    action: 'authentication',
    statusCode: status,
    success: status < 400,
  });
}

/** The answer must not have gained the id. Cookies are left out: a session token holds it, as ever. */
function expectIdNotAnswered(response, player) {
  const { 'set-cookie': _cookies, ...headers } = response.headers;
  expect(JSON.stringify([headers, response.body])).not.toContain(player.id);
}

describe('audit log: the player a signed-out request changed (Equoria-8lbew)', () => {
  it('sign-up', async () => {
    const username = uniqueName();
    const result = await send('post', '/register', {
      username,
      email: `${username}@test.com`,
      password,
      firstName: 'Audit',
      lastName: 'Who',
      dateOfBirth: '1990-01-01',
    });
    const player = await prisma.user.findUniqueOrThrow({ where: { username } });
    cleanup.add(async () => {
      await prisma.horse.deleteMany({ where: { userId: player.id } });
      await prisma.user.delete({ where: { id: player.id } });
    }, 'signed-up player');
    expectNamed(result, player, 201);
  });

  it('sign-in with a password', async () => {
    const player = await makePlayer();
    expectNamed(await login(player), player, 200);
  });

  it('sign-in with an emailed code: the password step, a wrong guess and the right code', async () => {
    const player = await makePlayer({ emailLoginCodeEnabled: true });
    const first = await login(player);
    expectNamed(first, player, 202);
    expectIdNotAnswered(first.response, player);

    const { challengeToken } = first.response.body.data;
    const [code] = capturedMail('player-login-code').match(/\b\d{6}\b/);
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const guess = await send('post', '/login/verify-code', { challengeToken, code: wrong });
    expectNamed(guess, player, 400); // it spent one of the player's guesses
    expectIdNotAnswered(guess.response, player);

    expectNamed(await send('post', '/login/verify-code', { challengeToken, code }), player, 200);
  });

  it('a renewed session, then its spent token, which ends the session', async () => {
    const player = await makePlayer();
    const spent = refreshCookie((await login(player)).response);
    const renewed = await send('post', '/refresh-token', {}, { Cookie: spent });
    expectNamed(renewed, player, 200);
    expectIdNotAnswered(renewed.response, player);

    const byBody = refreshCookie(renewed.response).split('=')[1];
    expectNamed(await send('post', '/refresh', { refreshToken: byBody }), player, 200);

    const reused = await send('post', '/refresh-token', {}, { Cookie: spent });
    expectNamed(reused, player, 401);
    expectIdNotAnswered(reused.response, player);
    expect(await prisma.refreshToken.count({ where: { userId: player.id, isInvalidated: false } })).toBe(0);
  });

  it('a frozen account that is refused after proving who it is', async () => {
    const player = await makePlayer();
    const cookie = refreshCookie((await login(player)).response);
    await prisma.conductRecord.create({
      data: {
        userId: player.id,
        kind: 'freeze',
        freezeDays: 1,
        endsAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        reason: 'fixture',
        issuedById: player.id,
        issuedByRole: 'owner',
      },
    });
    for (const refused of [await login(player), await send('post', '/refresh-token', {}, { Cookie: cookie })]) {
      expectNamed(refused, player, 403);
      expectIdNotAnswered(refused.response, player);
    }
  });

  it('a forgotten password and its reset', async () => {
    const player = await makePlayer();
    const asked = await send('post', '/forgot-password', { email: player.email });
    expectNamed(asked, player, 200);
    expectIdNotAnswered(asked.response, player);

    const token = capturedToken('password-reset');
    const reset = await send('post', '/reset-password', { token, newPassword });
    expectNamed(reset, player, 200);
    expectIdNotAnswered(reset.response, player);
    expect(JSON.stringify(reset.row)).not.toContain(token);
    expect(JSON.stringify(reset.row)).not.toContain(newPassword);
    const { password: stored } = await prisma.user.findUniqueOrThrow({ where: { id: player.id } });
    expect(await bcrypt.compare(newPassword, stored)).toBe(true);
  });

  it('an email address confirmed by its link', async () => {
    const player = await makePlayer({ emailVerified: false, emailVerifiedAt: null });
    const { token } = await createVerificationToken(player.id, player.email);
    const confirmed = await send('get', `/verify-email?token=${encodeURIComponent(token)}`);
    expectNamed(confirmed, player, 200);
    expect(JSON.stringify(confirmed.row)).not.toContain(token);

    const again = await send('get', `/verify-email?token=${encodeURIComponent(token)}`);
    expect(again.response.status).toBe(400);
    expect(again.row).toMatchObject({ userId: null, success: false });
  });

  it('only the two links that change an account are recorded, whichever way they are opened', () => {
    for (const method of ['GET', 'HEAD']) {
      expect(classifyAuditAction(method, '/api/v1/auth/verify-email')).toBe('authentication');
      expect(classifyAuditAction(method, '/API/v1/auth/email-change/confirm/')).toBe('authentication');
      expect(classifyAuditAction(method, '/api/v1/auth/email-change/status')).toBeNull();
      expect(classifyAuditAction(method, '/api/v1/auth/profile')).toBeNull();
    }
    expect(classifyAuditAction('OPTIONS', '/api/v1/auth/verify-email')).toBeNull();
  });

  it('a change of email address confirmed by its link', async () => {
    const player = await makePlayer();
    const accessToken = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${accessToken}`] });
    const email = `${uniqueName()}@test.com`;
    const asked = await send(
      'post',
      '/email-change/request',
      { email, password },
      { Cookie: csrf.cookieHeader, 'X-CSRF-Token': csrf.csrfToken },
    );
    expectNamed(asked, player, 200); // signed in: named as before

    const token = capturedToken('email-change');
    const confirmed = await send('get', `/email-change/confirm?token=${encodeURIComponent(token)}`);
    expectNamed(confirmed, player, 200);
    expectIdNotAnswered(confirmed.response, player);
    expect(JSON.stringify(confirmed.row)).not.toContain(token);
  });
});

describe('audit log: a request that proved nothing names nobody (Equoria-8lbew)', () => {
  it('a wrong password and an unknown address answer and are recorded alike', async () => {
    const player = await makePlayer();
    const wrong = { password: 'TestFixture-Wrong1!' };
    const known = await send('post', '/login', { email: player.email, ...wrong });
    const unknown = await send('post', '/login', { email: `${uniqueName()}@test.com`, ...wrong });
    expect(known.response.status).toBe(401);
    expect(unknown.response.status).toBe(401);
    expect(Object.keys(known.response.headers).sort()).toEqual(Object.keys(unknown.response.headers).sort());
    expect(known.response.body.message).toBe(unknown.response.body.message);
    expect(known.row.userId).toBeNull();
    expect(unknown.row.userId).toBeNull();
  });

  it('a forgotten password for an unknown address gets the same answer as a known one', async () => {
    const player = await makePlayer();
    const known = await send('post', '/forgot-password', { email: player.email });
    const unknown = await send('post', '/forgot-password', { email: `${uniqueName()}@test.com` });
    expect(unknown.response.status).toBe(known.response.status);
    expect(unknown.response.body).toEqual(known.response.body);
    expect(unknown.row).toMatchObject({ userId: null, statusCode: 200 });
  });

  it('an id the client sends is never taken for the player', async () => {
    const player = await makePlayer();
    const claim = { userId: player.id, affectedPlayer: player.id, user: { id: player.id } };
    const { row } = await send(
      'post',
      `/reset-password?userId=${player.id}`,
      { token: 'f'.repeat(64), newPassword, ...claim },
      { 'X-User-Id': player.id },
    );
    expect(row).toMatchObject({ userId: null, statusCode: 400, success: false });
  });
});

describe('audit log: only requests to real routes are recorded (Equoria-8lbew)', () => {
  /**
   * Sends each request to its address as written, then one to a mounted link: once that one has its
   * record, any record of the others is there too. Returns what was recorded and answered.
   */
  async function recorded(requests) {
    const userAgent = `${prefix}-${randomBytes(8).toString('hex')}`;
    cleanup.add(() => prisma.auditLog.deleteMany({ where: { userAgent } }), 'audit rows');
    const answers = [];
    for (const [method, url] of [...requests, ['get', '/api/v1/auth/verify-email?control=1']]) {
      const response = await request(app)[method](url).set({ Origin: origin, 'User-Agent': userAgent });
      answers.push(response.status);
    }
    const where = { userAgent };
    const deadline = Date.now() + 5000;
    while ((await prisma.auditLog.count({ where })) < 1 && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    await new Promise(resolve => setTimeout(resolve, 300));
    const rows = await prisma.auditLog.findMany({ where });
    return { answers: answers.slice(0, -1), rows };
  }

  /** Each link with a player whose own token it takes, and what shows that it did its work. */
  const links = {
    'auth/verify-email': async () => {
      const player = await makePlayer({ emailVerified: false, emailVerifiedAt: null });
      const { token } = await createVerificationToken(player.id, player.email);
      const done = async () => (await prisma.user.findUniqueOrThrow({ where: { id: player.id } })).emailVerified;
      return { player, token, done };
    },
    'auth/email-change/confirm': async () => {
      const player = await makePlayer();
      const requestedEmail = `${uniqueName()}@test.com`;
      const { rawToken } = await requestEmailChange({ userId: player.id, requestedEmail, password });
      const done = async () =>
        (await prisma.user.findUniqueOrThrow({ where: { id: player.id } })).email === requestedEmail;
      return { player, token: rawToken, done };
    },
  };
  const eachLink = Object.keys(links).flatMap(address => ['get', 'head'].map(method => [method, address]));

  it.each(eachLink)(
    '%s %s: an address where it is not mounted changes and records nothing',
    async (method, address) => {
      const { token, done } = await links[address]();
      const elsewhere = [
        `/${address}`,
        `/api/${address}`,
        `/v1/${address}`,
        `/api/v2/${address}`,
        `/api//v1/${address}`,
        `/api/v1//${address}`,
        `/api/v1/${address.replace('/', '///')}`,
        `/api/v1/${address}//`,
        `/api/v1/${address}%2F`,
        `/api/v1/${address.replace('-', '%2D')}`,
      ];
      const { answers, rows } = await recorded(
        elsewhere.map(url => [method, `${url}?token=${encodeURIComponent(token)}`]),
      );
      expect(answers).not.toContain(200);
      expect(await done()).toBe(false);
      expect(rows.map(row => row.path)).toEqual(['/api/v1/auth/verify-email']);
    },
  );

  it.each(
    eachLink.flatMap(([method, address]) =>
      [
        `/api/v1/${address}`,
        `/api/v1/${address}/`,
        `/API/V1/${address.toUpperCase()}`,
        `/api/v1/${address.replace('/', '//')}`,
        `/Api/v1/${address.replace('/', '//')}/`,
      ].map(url => [method, url, address]),
    ),
  )('%s %s: a link that did its work is recorded', async (method, url, address) => {
    const { player, token, done } = await links[address]();
    const { answers, rows } = await recorded([[method, `${url}?token=${encodeURIComponent(token)}`]]);
    expect(answers).toEqual([200]);
    expect(await done()).toBe(true);
    const own = rows.filter(row => row.userId === player.id);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ path: url, action: 'authentication', statusCode: 200, success: true });
  });

  it.each(eachLink)('%s %s: a refused link is recorded as refused', async (method, address) => {
    const url = `/api/v1/${address.replace('/', '//')}`;
    const { answers, rows } = await recorded([
      [method, url],
      [method, `${url}?token=nothing`],
    ]);
    expect(answers).toEqual([400, 400]);
    const own = rows.filter(row => row.path === url);
    expect(own.map(({ statusCode, success }) => ({ statusCode, success }))).toEqual([
      { statusCode: 400, success: false },
      { statusCode: 400, success: false },
    ]);
  });

  it('a link whose work broke down is recorded as a failure', async () => {
    const { player, token, done } = await links['auth/verify-email']();
    const url = '/api/v1/auth//verify-email';
    // Another change holds the player's row for longer than the link may wait for it.
    let release;
    const released = new Promise(resolve => {
      release = resolve;
    });
    let holding;
    const held = new Promise(resolve => {
      holding = resolve;
    });
    const holder = prisma.$transaction(
      async tx => {
        await tx.user.update({ where: { id: player.id }, data: { lastName: 'Held' } });
        holding();
        await released;
      },
      { timeout: 20000 },
    );
    await held;
    const timer = setTimeout(release, 7000);
    try {
      const { answers, rows } = await recorded([['get', `${url}?token=${encodeURIComponent(token)}`]]);
      expect(answers).toEqual([503]);
      expect(rows.filter(row => row.path === url)).toMatchObject([{ statusCode: 503, success: false }]);
    } finally {
      clearTimeout(timer);
      release();
      await holder;
    }
    expect(await done()).toBe(false);
  }, 30000);

  it('a change sent to an address outside the game routes leaves no record', async () => {
    const { answers, rows } = await recorded(
      ['/auth/login', '/api/auth/login', '/v1/bank/withdraw', '/api/v2/admin/users', '//api/v1/auth/login'].map(url => [
        'post',
        url,
      ]),
    );
    expect(answers).not.toContain(200);
    expect(rows.map(row => row.path)).toEqual(['/api/v1/auth/verify-email']);
  });

  it('a change stopped before its route is recorded, however its address is written', async () => {
    const urls = ['/api/v1/bank/withdraw', '/API/v1//bank/withdraw/', '/api/v1/auth//change-password'];
    const { answers, rows } = await recorded(urls.map(url => ['post', url]));
    expect(answers).toEqual([401, 401, 401]);
    const own = rows.filter(row => row.statusCode === 401);
    expect(own.map(row => row.path).sort()).toEqual([...urls].sort());
  });
});
