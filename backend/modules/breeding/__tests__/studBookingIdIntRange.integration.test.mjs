/**
 * Stud booking sireId/damId stay inside the Postgres Int range (Equoria-6xoa0).
 *
 * The booking, request and request-list routes accepted any positive integer, so an
 * id above 2147483647 reached Prisma, which rejected it, and the route answered 500.
 * Real DB, real Express app, scoped fail-loud fixtures.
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

const PREFIX = 'TestFixture-6xoa0-stud';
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

const post = async (path, body) => {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(`/api/v1/studs/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
};

const list = query =>
  request(app)
    .get('/api/v1/studs/requests')
    .query({ role: 'outgoing', ...query })
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

describe('stud booking ids respect the Postgres Int range (Equoria-6xoa0)', () => {
  const routes = ['bookings', 'requests'];

  it.each(routes)('POST /studs/2147483648/%s answers 400, never 500', async route => {
    const res = await post(`${maxInt + 1}/${route}`, { damId: 1, expectedStudFee: 0 });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each(routes)('POST /studs/1/%s with damId 2147483648 answers 400, never 500', async route => {
    const res = await post(`1/${route}`, { damId: maxInt + 1, expectedStudFee: 0 });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each(routes)('POST /studs/1/%s with damId 99999999999999999999 answers 400', async route => {
    const res = await post(`1/${route}`, { damId: '99999999999999999999', expectedStudFee: 0 });
    expect(res.status).toBe(400);
  });

  it.each(['sireId', 'damId'])('GET /studs/requests?%s=2147483648 answers 400, never 500', async name => {
    const res = await list({ [name]: maxInt + 1 });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each(['0', '-1', 'abc'])('still refuses id %s with 400', async badId => {
    expect((await post(`${badId}/bookings`, { damId: 1, expectedStudFee: 0 })).status).toBe(400);
    expect((await post('1/bookings', { damId: badId, expectedStudFee: 0 })).status).toBe(400);
    expect((await list({ sireId: badId })).status).toBe(400);
    expect((await list({ damId: badId })).status).toBe(400);
  });

  it('the largest Int id passes validation and is answered by the route, not the validator', async () => {
    const booking = await post(`${maxInt}/bookings`, { damId: maxInt, expectedStudFee: 0 });
    expect(booking.status).toBe(404);
    const requestRes = await post(`${maxInt}/requests`, { damId: maxInt, expectedStudFee: 0 });
    expect(requestRes.status).toBe(404);
    const listed = await list({ sireId: maxInt, damId: maxInt });
    expect(listed.status).toBe(200);
  });
});
