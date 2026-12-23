/**
 * A password change replaces only the password it checked (Equoria-9b1qy).
 *
 * The change compares the current password first and writes the new one a
 * moment later. When an emailed reset finishes in between, the password that
 * was checked is no longer the account's, so the change is refused exactly like
 * a wrong current password and the reset's password stands.
 *
 * Real database, real HTTP, nothing mocked. The test holds the player's User
 * row and each request is sent only once the one before it is queued on that
 * row (raceUnderLock), so the order each case names is the order that happens.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../helpers/failLoudCleanup.mjs';
import {
  createUserFactory,
  preparePost,
  raceUnderLock,
  startEmailCapture,
  stopEmailCapture,
} from '../../../modules/staff/__tests__/helpers/staffFixtures.mjs';

const ORIGIN = 'http://localhost:3000';
const oldPassword = 'PlayerPassword123!';
const resetPassword = 'RescuedPass9!x';
const changedPassword = 'ChangedPass7!y';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('changereset');
const originalSaltRounds = process.env.BCRYPT_SALT_ROUNDS;
let passwordHash;

beforeAll(async () => {
  process.env.BCRYPT_SALT_ROUNDS = '4';
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');
  passwordHash = await bcrypt.hash(oldPassword, 4);
}, 30_000);

afterAll(async () => {
  if (originalSaltRounds === undefined) {
    delete process.env.BCRYPT_SALT_ROUNDS;
  } else {
    process.env.BCRYPT_SALT_ROUNDS = originalSaltRounds;
  }
  await cleanup.run();
}, 30_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const post = (url, body) => request(app).post(url).set('Origin', ORIGIN).send(body);
const holdUser = user => tx => tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;

async function prepareReset(user) {
  expect((await post('/api/v1/auth/forgot-password', { email: user.email })).status).toBe(200);
  const mail = readFileSync(process.env.EMAIL_CAPTURE_FILE, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
    .findLast(entry => entry.kind === 'password-reset');
  const token = new URL(mail.preview).searchParams.get('token');
  return () => post('/api/v1/auth/reset-password', { token, newPassword: resetPassword });
}
const prepareChange = user =>
  preparePost('/api/v1/auth/change-password', user, { oldPassword, newPassword: changedPassword });

/** Which of the three passwords sign the player in now. */
async function passwordsThatSignIn(user) {
  const working = [];
  for (const [name, password] of Object.entries({ oldPassword, resetPassword, changedPassword })) {
    if ((await post('/api/v1/auth/login', { email: user.email, password })).status === 200) {
      working.push(name);
    }
  }
  return working;
}

describe('a password change and an emailed reset at the same moment', () => {
  it('refuses the change when the reset finished first, and keeps the reset password', async () => {
    const user = await makeUser('user', { password: passwordHash });
    const reset = await prepareReset(user);
    const change = await prepareChange(user);

    const [resetDone, changeDone] = await raceUnderLock(holdUser(user), [reset, change]);

    expect({ reset: resetDone.status, change: changeDone.status, body: changeDone.body }).toEqual({
      reset: 200,
      change: 400,
      body: { success: false, message: 'Current password is incorrect', code: 'currentPasswordIncorrect' },
    });
    expect(await passwordsThatSignIn(user)).toEqual(['resetPassword']);
  }, 60_000);

  it('lets the reset replace a change that finished first', async () => {
    const user = await makeUser('user', { password: passwordHash });
    const reset = await prepareReset(user);
    const change = await prepareChange(user);

    const [changeDone, resetDone] = await raceUnderLock(holdUser(user), [change, reset]);

    expect({ change: changeDone.status, reset: resetDone.status }).toEqual({ change: 200, reset: 200 });
    expect(await passwordsThatSignIn(user)).toEqual(['resetPassword']);
  }, 60_000);
});

describe('an ordinary password change', () => {
  it('replaces the password', async () => {
    const user = await makeUser('user', { password: passwordHash });
    const change = await prepareChange(user);

    expect((await change()).status).toBe(200);
    expect(await passwordsThatSignIn(user)).toEqual(['changedPassword']);
  }, 30_000);
});
