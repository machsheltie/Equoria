/**
 * Horse id path parameter stays inside the Postgres Int range (Equoria-939jg).
 *
 * validateHorseId used to accept any positive integer, so an id above
 * 2147483647 reached Prisma, which rejected it, and the route answered 500.
 * Real DB, real Express app, scoped fail-loud fixtures.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import config from '../../../config/config.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const PREFIX = 'TestFixture-939jg';
const maxInt = 2147483647;
const cleanup = createCleanupTracker();
let userId;
let horseId;
let token;

beforeAll(async () => {
  cleanup.add(() => (horseId ? prisma.horse.deleteMany({ where: { id: horseId } }) : null), 'horse');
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
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${PREFIX}-horse-${tag}`,
      sex: 'Stallion',
      dateOfBirth: new Date('2018-04-01'),
      age: 8,
      userId,
      healthStatus: 'healthy',
    }),
  });
  horseId = horse.id;
});

afterAll(() => cleanup.run(), 30000);

const get = path =>
  request(app)
    .get(`/api/v1/horses/${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

describe('horse id path parameter respects the Postgres Int range (Equoria-939jg)', () => {
  const routes = ['pedigree', 'visit', 'offspring'];

  it.each(routes)('GET /horses/2147483648/%s answers 400, never 500', async route => {
    const res = await get(`${maxInt + 1}/${route}`);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each(routes)('GET /horses/99999999999999999999/%s answers 400, never 500', async route => {
    const res = await get(`99999999999999999999/${route}`);
    expect(res.status).toBe(400);
  });

  it.each(['0', '-1', '1.5', 'abc'])('still refuses id %s with 400', async badId => {
    const res = await get(`${badId}/pedigree`);
    expect(res.status).toBe(400);
  });

  it('the largest Int id passes validation and answers a normal 404 (no such horse)', async () => {
    expect((await get(`${maxInt}/pedigree`)).status).toBe(404);
    expect((await get(`${maxInt}/visit`)).status).toBe(404);
    expect((await get(`${maxInt}/offspring`)).status).toBe(404);
  });

  it.each(routes)('an in-range id still works on /%s', async route => {
    const res = await get(`${horseId}/${route}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
