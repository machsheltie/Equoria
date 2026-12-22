/**
 * Real-DB, real-HTTP coverage for player email sign-in codes (Equoria-7gsqq).
 *
 * The email service's non-production capture sink is used as the delivery
 * boundary. No controller, service, Prisma client, or email module is mocked.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'PlayerPassword123!';
const prefix = `player-code-${crypto.randomBytes(5).toString('hex')}`;

let captureFile;
const createdUserIds = [];

function capturedFor(email) {
  if (!captureFile || !existsSync(captureFile)) {
    return [];
  }
  return readFileSync(captureFile, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .filter(entry => entry.kind === 'player-login-code' && entry.to === email);
}

function latestCode(email) {
  const entry = capturedFor(email).at(-1);
  if (!entry) {
    throw new Error(`No player login-code email captured for ${email}`);
  }
  return entry.preview.match(/\b(\d{6})\b/)[1];
}

async function makeUser({ role = 'user', emailVerified = true, emailLoginCodeEnabled = false } = {}) {
  const suffix = crypto.randomBytes(8).toString('hex');
  const email = `${prefix}-${suffix}@test.com`;
  const row = await prisma.user.create({
    data: {
      email,
      username: `${prefix}${suffix}`,
      password: await bcrypt.hash(PASSWORD, 1),
      firstName: 'Player',
      lastName: 'Fixture',
      role,
      settings: {},
      emailVerified,
      emailVerifiedAt: emailVerified ? new Date() : null,
      emailLoginCodeEnabled,
    },
  });
  createdUserIds.push(row.id);
  return row;
}

const login = (user, password = PASSWORD, headers = {}) =>
  request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).set(headers).send({ email: user.email, password });

const verify = (challengeToken, code, headers = {}) =>
  request(app).post('/api/v1/auth/login/verify-code').set('Origin', ORIGIN).set(headers).send({ challengeToken, code });

/** The password step for an opted-in player: the challenge and the code mailed for it. */
async function startSignIn(user, headers) {
  const response = await login(user, PASSWORD, headers);
  expect(response.status).toBe(202);
  return { challengeToken: response.body.data.challengeToken, code: latestCode(user.email) };
}

const sessionCookies = response =>
  (response.headers['set-cookie'] ?? []).filter(cookie => /^(accessToken|refreshToken)=/.test(cookie));

/** No session of any kind came out of this response. */
async function expectNoSession(user, response) {
  expect(sessionCookies(response)).toEqual([]);
  expect(await prisma.refreshToken.count({ where: { userId: user.id } })).toBe(0);
}

/** The newest captured link token of a kind (email-change, password-reset). */
function capturedLinkToken(kind) {
  const entry = readFileSync(captureFile, 'utf8')
    .trim()
    .split('\n')
    .map(line => JSON.parse(line))
    .filter(e => e.kind === kind)
    .at(-1);
  return new URL(entry.preview).searchParams.get('token');
}

async function authedPost(user, url, body) {
  const token = generateTestToken({ id: user.id, email: user.email, role: user.role });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(url)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

const codesOf = user => prisma.playerLoginCode.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } });

async function setEnabled(user, enabled) {
  const token = generateTestToken({ id: user.id, email: user.email, role: user.role });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return request(app)
    .patch('/api/v1/auth/security/email-login-code')
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send({ enabled });
}

beforeAll(() => {
  process.env.BCRYPT_SALT_ROUNDS = '1';
});

beforeEach(() => {
  captureFile = path.join(os.tmpdir(), `equoria-player-login-${crypto.randomBytes(8).toString('hex')}.jsonl`);
  process.env.EMAIL_CAPTURE_FILE = captureFile;
});

afterEach(() => {
  delete process.env.EMAIL_CAPTURE_FILE;
  if (captureFile && existsSync(captureFile)) {
    unlinkSync(captureFile);
  }
  captureFile = null;
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await prisma.conductBlock.deleteMany({ where: { sourceUserId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
});

describe('player email sign-in codes (Equoria-7gsqq)', () => {
  it('keeps the ordinary password login unchanged when the setting is off', async () => {
    const user = await makeUser();

    const response = await login(user);

    expect(response.status).toBe(200);
    expect(response.body.data.user.emailLoginCodeEnabled).toBe(false);
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringMatching(/^accessToken=/), expect.stringMatching(/^refreshToken=/)]),
    );
    expect(capturedFor(user.email)).toHaveLength(0);
  });

  it('returns a challenge without opening a session for an opted-in player', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });

    const response = await login(user);

    expect(response.status).toBe(202);
    expect(response.body).toMatchObject({
      success: true,
      data: { codeRequired: true, challengeToken: expect.any(String) },
    });
    expect(response.headers['set-cookie'] ?? []).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^accessToken=/), expect.stringMatching(/^refreshToken=/)]),
    );
    expect(capturedFor(user.email)).toHaveLength(1);
    expect(latestCode(user.email)).toMatch(/^\d{6}$/);
  });

  it('opens a session only after a valid emailed code and consumes it once', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const challenge = await login(user);
    const challengeToken = challenge.body.data.challengeToken;

    const verified = await verify(challengeToken, latestCode(user.email));

    expect(verified.status).toBe(200);
    expect(verified.body.data.user.email).toBe(user.email);
    expect(verified.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringMatching(/^accessToken=/), expect.stringMatching(/^refreshToken=/)]),
    );
    expect((await verify(challengeToken, latestCode(user.email))).status).toBe(400);
  });

  it('retires the older challenge when a newer password login issues a code', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const first = await login(user);
    const firstCode = latestCode(user.email);
    const second = await login(user);
    const secondToken = second.body.data.challengeToken;
    const secondCode = latestCode(user.email);

    expect(first.body.data.challengeToken).not.toBe(secondToken);
    expect((await verify(first.body.data.challengeToken, firstCode)).status).toBe(400);
    expect((await verify(secondToken, secondCode)).status).toBe(200);
  });

  it('burns a challenge after five wrong guesses and rejects the right code after that', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const challenge = await login(user);
    const code = latestCode(user.email);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await verify(challenge.body.data.challengeToken, '000000')).status).toBe(400);
    }
    expect((await verify(challenge.body.data.challengeToken, code)).status).toBe(400);
  });

  it('refuses an expired challenge with the same invalid-code response', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const challenge = await login(user);
    await prisma.$executeRaw`UPDATE "player_login_codes" SET "expiresAt" = NOW() - INTERVAL '1 second' WHERE "userId" = ${user.id}`;

    const response = await verify(challenge.body.data.challengeToken, latestCode(user.email));

    expect(response.status).toBe(400);
    expect(response.body.message).toBe('That code is not valid. Request a new one if it has expired.');
  });

  it('limits a player to three code issuances in fifteen minutes', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });

    expect((await login(user)).status).toBe(202);
    expect((await login(user)).status).toBe(202);
    expect((await login(user)).status).toBe(202);
    const fourth = await login(user);

    expect(fourth.status).toBe(429);
    expect(capturedFor(user.email)).toHaveLength(3);
  });

  it('requires a verified email to enable the setting and protects the mutation with CSRF', async () => {
    const user = await makeUser({ emailVerified: false });

    const noCsrf = await request(app)
      .patch('/api/v1/auth/security/email-login-code')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: user.role })}`)
      .send({ enabled: true });
    expect(noCsrf.status).toBe(403);

    const refused = await setEnabled(user, true);
    expect(refused.status).toBe(409);
    expect(refused.body.message).toMatch(/verify your email/i);
    expect((await prisma.user.findUnique({ where: { id: user.id } })).emailLoginCodeEnabled).toBe(false);
  });

  it('allows a signed-in player to enable and disable the setting', async () => {
    const user = await makeUser();

    const enabled = await setEnabled(user, true);
    expect(enabled.status).toBe(200);
    expect(enabled.body.data.emailLoginCodeEnabled).toBe(true);

    const disabled = await setEnabled(user, false);
    expect(disabled.status).toBe(200);
    expect(disabled.body.data.emailLoginCodeEnabled).toBe(false);
  });

  it('leaves staff password login unchanged even if the new player field is true', async () => {
    const staff = await makeUser({ role: 'moderator', emailLoginCodeEnabled: true });

    const response = await login(staff);

    expect(response.status).toBe(200);
    expect(response.body.data.user.role).toBe('moderator');
    expect(capturedFor(staff.email)).toHaveLength(0);
  });
});

describe('a pending code dies with the security state it was issued under', () => {
  const newPassword = 'RescuedPass9!x';

  async function expectDead(user, { challengeToken, code }) {
    expect((await codesOf(user)).map(row => row.retiredAt === null)).toEqual([false]);
    const response = await verify(challengeToken, code);
    expect(response.status).toBe(400);
    await expectNoSession(user, response);
  }

  it('refuses a code issued before a password change', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const pending = await startSignIn(user);

    const changed = await authedPost(user, '/api/v1/auth/change-password', { oldPassword: PASSWORD, newPassword });
    expect(changed.status).toBe(200);

    await expectDead(user, pending);
  });

  it('refuses a code issued before a password reset', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const pending = await startSignIn(user);

    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .set('Origin', ORIGIN)
      .send({ email: user.email });
    expect(forgot.status).toBe(200);
    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .set('Origin', ORIGIN)
      .send({ token: capturedLinkToken('password-reset'), newPassword });
    expect(reset.status).toBe(200);

    await expectDead(user, pending);
  });

  it('refuses a code mailed to the old address once an email change is confirmed', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const pending = await startSignIn(user);

    const email = `${prefix}-new-${crypto.randomBytes(6).toString('hex')}@test.com`;
    const staged = await authedPost(user, '/api/v1/auth/email-change/request', { email, password: PASSWORD });
    expect(staged.status).toBe(200);
    const confirmed = await request(app)
      .get(`/api/v1/auth/email-change/confirm?token=${encodeURIComponent(capturedLinkToken('email-change'))}`)
      .set('Origin', ORIGIN);
    expect(confirmed.status).toBe(200);

    await expectDead(user, pending);
  });

  it('refuses a code older than the last password change even when its row was never retired', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const { challengeToken, code } = await startSignIn(user);
    await prisma.user.update({ where: { id: user.id }, data: { passwordChangedAt: new Date() } });

    const response = await verify(challengeToken, code);

    expect(response.status).toBe(400);
    await expectNoSession(user, response);
  });
});

describe('bans are checked again when the code is entered', () => {
  const octet = () => crypto.randomInt(1, 254);
  const deviceToken = () => crypto.randomBytes(32).toString('hex');
  const sha256 = value => crypto.createHash('sha256').update(value).digest('hex');
  const block = (user, kind, value) =>
    prisma.conductBlock.create({
      data: { kind, value, reason: 'fixture', issuedById: user.id, issuedByRole: 'owner', sourceUserId: user.id },
    });
  const conduct = (user, data) =>
    prisma.conductRecord.create({
      data: { userId: user.id, reason: 'fixture', issuedById: user.id, issuedByRole: 'owner', ...data },
    });

  /** Verify answers exactly what a fresh password login answers, and opens nothing. */
  async function expectSameRefusalAsLogin(user, { challengeToken, code }, headers, refusalCode) {
    const verified = await verify(challengeToken, code, headers);
    const passwordLogin = await login(user, PASSWORD, headers);
    expect(verified.status).toBe(403);
    expect(verified.body.code).toBe(refusalCode);
    expect({ status: verified.status, body: verified.body }).toEqual({
      status: passwordLogin.status,
      body: passwordLogin.body,
    });
    await expectNoSession(user, verified);
    expect((await codesOf(user))[0].usedAt).toBeNull();
  }

  it('refuses a device banned after the password step', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const device = deviceToken();
    const headers = { Cookie: `equoriaDevice=${device}` };
    const pending = await startSignIn(user, headers);
    await block(user, 'device', sha256(device));

    await expectSameRefusalAsLogin(user, pending, headers, 'accessBlocked');
  });

  it('refuses an address banned after the password step', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const ip = `203.0.${octet()}.${octet()}`;
    const headers = { 'X-Forwarded-For': ip };
    const pending = await startSignIn(user, headers);
    await block(user, 'ip', ip);

    await expectSameRefusalAsLogin(user, pending, headers, 'accessBlocked');
  });

  it('refuses an account banned after the password step', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const pending = await startSignIn(user);
    await conduct(user, { kind: 'ban' });

    await expectSameRefusalAsLogin(user, pending, {}, 'accountBanned');
  });

  it('refuses an account frozen after the password step, with the day it ends', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const pending = await startSignIn(user);
    const endsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await conduct(user, { kind: 'freeze', freezeDays: 1, endsAt });

    await expectSameRefusalAsLogin(user, pending, {}, 'accountFrozen');
  });

  it('records the browser that finishes the sign-in, not only the one that began it', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const device = deviceToken();
    const { challengeToken, code } = await startSignIn(user);

    const verified = await verify(challengeToken, code, { Cookie: `equoriaDevice=${device}` });

    expect(verified.status).toBe(200);
    expect(await prisma.loginSighting.count({ where: { userId: user.id, deviceHash: sha256(device) } })).toBe(1);
  });
});

describe('the refusal says whether trying again can help', () => {
  it('names a wrong guess, and a code that can no longer be used', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const { challengeToken, code } = await startSignIn(user);
    const wrong = code === '000000' ? '111111' : '000000';

    const answers = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      answers.push((await verify(challengeToken, wrong)).body.code);
    }
    // The fifth wrong guess is the last one the code allows.
    expect(answers).toEqual([...Array(4).fill('loginCodeInvalid'), 'loginCodeExpired']);
    expect((await verify(challengeToken, code)).body.code).toBe('loginCodeExpired');
  });

  it('names an expired code', async () => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const { challengeToken, code } = await startSignIn(user);
    await prisma.playerLoginCode.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    expect((await verify(challengeToken, code)).body.code).toBe('loginCodeExpired');
  });

  it('gives an unknown challenge the same answer as an expired one', async () => {
    const response = await verify('no-such-challenge', '123456');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('loginCodeExpired');
  });
});

describe('the audit trail keeps no sign-in secrets', () => {
  async function auditRowFor(userAgent) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const row = await prisma.auditLog.findFirst({ where: { userAgent } });
      if (row) {
        return row;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('No audit row was written for the code step');
  }

  it.each([true, false])('masks the code and the challenge (correct code: %s)', async correct => {
    const user = await makeUser({ emailLoginCodeEnabled: true });
    const { challengeToken, code } = await startSignIn(user);
    const sent = correct ? code : String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    const userAgent = `audit-${crypto.randomBytes(8).toString('hex')}`;

    expect((await verify(challengeToken, sent, { 'User-Agent': userAgent })).status).toBe(correct ? 200 : 400);

    const row = await auditRowFor(userAgent);
    expect(row.metadata.body).toEqual({ challengeToken: '[REDACTED]', code: '[REDACTED]' });
    expect(JSON.stringify(row.metadata)).not.toContain(challengeToken);
    await prisma.auditLog.delete({ where: { id: row.id } });
  });
});
