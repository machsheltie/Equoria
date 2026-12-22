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

const login = (user, password = PASSWORD) =>
  request(app).post('/api/v1/auth/login').set('Origin', ORIGIN).send({ email: user.email, password });

const verify = (challengeToken, code) =>
  request(app).post('/api/v1/auth/login/verify-code').set('Origin', ORIGIN).send({ challengeToken, code });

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
