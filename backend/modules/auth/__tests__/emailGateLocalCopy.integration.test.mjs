/**
 * Equoria-8czo4 (owner ruling 2026-12-28): the copy of the game on the owner's
 * laptop does not ask for a confirmed email; every other copy still does.
 *
 * Real app, real database. The only thing that opens the gate is the server's own
 * NODE_ENV being exactly 'development' when the request arrives. Every other value,
 * a missing one, and anything a client can send leave the gate shut.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';

const origin = 'http://localhost:3000';
const password = 'LocalCopyPass123!';
const prefix = `localcopy${randomBytes(4).toString('hex')}`;
const startingNodeEnv = process.env.NODE_ENV;

const setNodeEnv = value => {
  if (value === undefined) {
    delete process.env.NODE_ENV;
  } else {
    process.env.NODE_ENV = value;
  }
};

/** Sends one request while the server's NODE_ENV has this value, then puts it back. */
const during = async (nodeEnv, send) => {
  setNodeEnv(nodeEnv);
  try {
    return await send();
  } finally {
    setNodeEnv(startingNodeEnv);
  }
};

const accessCookieFrom = res => {
  const match = [res.headers['set-cookie'] ?? []].flat().find(cookie => cookie.startsWith('accessToken='));
  return match ? match.split(';')[0] : null;
};

const everyOtherNodeEnv = [
  ['production', 'production'],
  ['test', 'test'],
  ['beta', 'beta'],
  ['beta-readiness', 'beta-readiness'],
  ['staging', 'staging'],
  ['Development (capital letter)', 'Development'],
  ['development with a space after it', 'development '],
  ['dev', 'dev'],
  ['empty', ''],
  ['missing', undefined],
];

describe('email gate on the local development copy', () => {
  const cleanup = createCleanupTracker();
  const emails = [];
  const ownedUserIds = async () =>
    (await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } })).map(u => u.id);

  let player;
  let accessCookie;

  const makeAccount = async (fields = {}) => {
    const tag = `${prefix}${emails.length}`;
    const email = `${tag}@example.com`;
    emails.push(email);
    return prisma.user.create({
      data: {
        username: tag,
        email,
        password: await bcrypt.hash(password, 1),
        firstName: 'Local',
        lastName: 'Copy',
        role: 'user',
        settings: {},
        emailVerified: false,
        ...fields,
      },
    });
  };

  const login = user =>
    request(app).post('/api/v1/auth/login').set('Origin', origin).send({ email: user.email, password });

  const register = () => {
    const tag = `${prefix}${emails.length}`;
    const email = `${tag}@example.com`;
    emails.push(email);
    return request(app).post('/api/v1/auth/register').set('Origin', origin).send({
      username: tag,
      email,
      password,
      firstName: 'Local',
      lastName: 'Copy',
      dateOfBirth: '1990-01-01',
    });
  };

  const get = (url, cookie = accessCookie) => request(app).get(url).set('Origin', origin).set('Cookie', cookie);

  const csrfFor = cookie => fetchCsrf(app, { origin, extraCookies: cookie });

  const post = (url, csrf, body = {}, cookie = accessCookie) =>
    request(app)
      .post(url)
      .set('Origin', origin)
      .set('Cookie', [cookie, ...csrf.cookieHeader])
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);

  const expectRefused = res => {
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('emailNotVerified');
  };

  beforeAll(async () => {
    const mine = async () => ({ where: { userId: { in: await ownedUserIds() } } });
    cleanup.add(async () => prisma.emailVerificationToken.deleteMany(await mine()), 'emailVerificationToken');
    cleanup.add(async () => prisma.refreshToken.deleteMany(await mine()), 'refreshToken');
    cleanup.add(async () => prisma.horse.deleteMany(await mine()), 'horse');
    cleanup.add(async () => deleteUsersInLockOrder(await ownedUserIds()), 'user');

    player = await makeAccount();
    const signedIn = await login(player);
    expect(signedIn.status).toBe(200);
    accessCookie = accessCookieFrom(signedIn);
    expect(accessCookie).toBeTruthy();
  });

  afterEach(() => {
    expect(process.env.NODE_ENV).toBe(startingNodeEnv);
  });

  afterAll(async () => {
    await cleanup.run();
  });

  it('lets an unconfirmed account sign in and play when NODE_ENV is development', async () => {
    const user = await makeAccount();
    const signedIn = await during('development', () => login(user));
    expect(signedIn.status).toBe(200);
    expect(signedIn.body.data.user).toMatchObject({ emailVerified: false, emailCheckSkipped: true });
    const cookie = accessCookieFrom(signedIn);

    const read = await during('development', () => get('/api/v1/horses', cookie));
    expect(read.status).toBe(200);

    const csrf = await csrfFor(cookie);
    const action = await during('development', () => post('/api/v1/auth/advance-onboarding', csrf, {}, cookie));
    expect(action.status).toBe(200);

    // The stored address stays unconfirmed, so another copy of the server still asks.
    const stored = await prisma.user.findUnique({ where: { id: user.id } });
    expect(stored.emailVerified).toBe(false);
    expect(stored.emailVerifiedAt).toBeNull();
    expectRefused(await get('/api/v1/horses', cookie));
  });

  it.each(everyOtherNodeEnv)('still refuses an unconfirmed account when NODE_ENV is %s', async (_name, nodeEnv) => {
    // A request let through a moment ago must not leave the gate open.
    expect((await during('development', () => get('/api/v1/horses'))).status).toBe(200);

    expectRefused(await during(nodeEnv, () => get('/api/v1/horses')));
    const csrf = await csrfFor(accessCookie);
    expectRefused(await during(nodeEnv, () => post('/api/v1/auth/advance-onboarding', csrf)));

    const profile = await during(nodeEnv, () => get('/api/v1/auth/profile'));
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.emailVerified).toBe(false);
    expect(profile.body.data.user).not.toHaveProperty('emailCheckSkipped');
  });

  it.each([
    ['test', 'test'],
    ['production', 'production'],
  ])('ignores a client that claims development when NODE_ENV is %s', async (_name, nodeEnv) => {
    const claims = { NODE_ENV: 'development', nodeEnv: 'development', emailCheckSkipped: true, emailVerified: true };
    const claimHeaders = {
      NODE_ENV: 'development',
      'Node-Env': 'development',
      'X-Node-Env': 'development',
      'X-Email-Check-Skipped': 'true',
    };

    expectRefused(await during(nodeEnv, () => get('/api/v1/horses').set(claimHeaders)));
    expectRefused(
      await during(nodeEnv, () =>
        get('/api/v1/horses?NODE_ENV=development&nodeEnv=development&emailCheckSkipped=true'),
      ),
    );
    expectRefused(
      await during(nodeEnv, () =>
        get('/api/v1/horses', `${accessCookie}; NODE_ENV=development; emailCheckSkipped=true`),
      ),
    );
    const csrf = await csrfFor(accessCookie);
    expectRefused(await during(nodeEnv, () => post('/api/v1/auth/advance-onboarding', csrf, claims)));
  });

  it('says so in the profile only when NODE_ENV is development', async () => {
    const local = await during('development', () => get('/api/v1/auth/profile'));
    expect(local.status).toBe(200);
    expect(local.body.data.user).toMatchObject({ emailVerified: false, emailCheckSkipped: true });

    const elsewhere = await login(player);
    expect(elsewhere.status).toBe(200);
    expect(elsewhere.body.data.user).not.toHaveProperty('emailCheckSkipped');
  });

  it('says so in both sign-up answers only when NODE_ENV is development', async () => {
    const local = await during('development', register);
    expect(local.status).toBe(201);
    expect(local.body.data).toMatchObject({
      sessionIssued: true,
      user: { emailVerified: false, emailCheckSkipped: true },
    });

    const elsewhere = await register();
    expect(elsewhere.status).toBe(201);
    expect(elsewhere.body.data.user).not.toHaveProperty('emailCheckSkipped');

    // The answer for an account whose session could not be opened (Equoria-nqky1).
    const savedSecret = process.env.JWT_REFRESH_SECRET;
    const registerWithoutSession = async () => {
      delete process.env.JWT_REFRESH_SECRET;
      try {
        return await register();
      } finally {
        process.env.JWT_REFRESH_SECRET = savedSecret;
      }
    };
    const localNoSession = await during('development', registerWithoutSession);
    expect(localNoSession.status).toBe(201);
    expect(localNoSession.body.data).toMatchObject({
      sessionIssued: false,
      user: { emailVerified: false, emailCheckSkipped: true },
    });
    const elsewhereNoSession = await registerWithoutSession();
    expect(elsewhereNoSession.body.data.sessionIssued).toBe(false);
    expect(elsewhereNoSession.body.data.user).not.toHaveProperty('emailCheckSkipped');
  });

  it('says so after an emailed sign-in code only when NODE_ENV is development', async () => {
    const captureFile = path.join(os.tmpdir(), `equoria-local-copy-${randomBytes(8).toString('hex')}.jsonl`);
    process.env.EMAIL_CAPTURE_FILE = captureFile;
    try {
      const signInWithCode = async nodeEnv => {
        const user = await makeAccount({
          emailVerified: true,
          emailVerifiedAt: new Date(),
          emailLoginCodeEnabled: true,
        });
        const challenge = await login(user);
        expect(challenge.status).toBe(202);
        const letter = readFileSync(captureFile, 'utf8')
          .trim()
          .split('\n')
          .map(line => JSON.parse(line))
          .filter(entry => entry.kind === 'player-login-code' && entry.to === user.email)
          .at(-1);
        const code = letter.preview.match(/\b(\d{6})\b/)[1];
        return during(nodeEnv, () =>
          request(app)
            .post('/api/v1/auth/login/verify-code')
            .set('Origin', origin)
            .send({ challengeToken: challenge.body.data.challengeToken, code }),
        );
      };

      const local = await signInWithCode('development');
      expect(local.status).toBe(200);
      expect(local.body.data.user.emailCheckSkipped).toBe(true);

      const elsewhere = await signInWithCode('test');
      expect(elsewhere.status).toBe(200);
      expect(elsewhere.body.data.user).not.toHaveProperty('emailCheckSkipped');
    } finally {
      delete process.env.EMAIL_CAPTURE_FILE;
      if (existsSync(captureFile)) {
        unlinkSync(captureFile);
      }
    }
  });

  it('opens nothing else on the local copy: staff tools still need a confirmed, checked-in admin', async () => {
    const admin = await makeAccount({ role: 'admin' });
    const signedIn = await login(admin);
    const cookie = accessCookieFrom(signedIn);
    const refused = await during('development', () => get('/api/v1/admin/foals/development', cookie));
    expect(refused.status).toBe(403);

    const signedOut = await during('development', () => request(app).get('/api/v1/horses').set('Origin', origin));
    expect(signedOut.status).toBe(401);
  });
});
