/**
 * Store purchase breedId stays inside the Postgres Int range (Equoria-6xoa0).
 *
 * buyStoreHorse accepted any positive breedId, so a value above 2147483647 reached
 * Prisma, which rejected it, and the route answered 500. Real DB, real Express app,
 * scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import config from '../../../config/config.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';

const PREFIX = 'TestFixture-6xoa0-store';
const maxInt = 2147483647;
const cleanup = createCleanupTracker();
let userId;
let token;

beforeAll(async () => {
  cleanup.add(() => (userId ? prisma.user.deleteMany({ where: { id: userId } }) : null), 'user');

  const tag = randomBytes(4).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${PREFIX}-${tag}`,
      email: `${PREFIX}-${tag}@example.com`,
      password: await bcrypt.hash('TestPassword123!', 1),
      firstName: 'Int',
      lastName: 'Range',
      money: 0,
    },
  });
  userId = user.id;
  token = jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '1h' });
});

afterAll(() => cleanup.run(), 30000);

const buy = async body => {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post('/api/v1/marketplace/store/buy')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
};

describe('store buy breedId respects the Postgres Int range (Equoria-6xoa0)', () => {
  it('breedId 2147483648 answers 400, never 500', async () => {
    const res = await buy({ breedId: maxInt + 1, sex: 'Mare' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('breedId 99999999999999999999 answers 400, never 500', async () => {
    const res = await buy({ breedId: '99999999999999999999', sex: 'Mare' });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each([0, -1, 'abc'])('still refuses breedId %s with 400', async badId => {
    const res = await buy({ breedId: badId, sex: 'Mare' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Valid breedId is required');
  });

  it('the largest Int breedId passes validation and answers a normal 404 (no such breed)', async () => {
    const res = await buy({ breedId: maxInt, sex: 'Mare' });
    expect(res.status).toBe(404);
  });
});
