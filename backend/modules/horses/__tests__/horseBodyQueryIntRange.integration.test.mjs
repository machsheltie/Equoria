/**
 * Body and query ids stay inside the Postgres Int range (Equoria-16tb5).
 *
 * POST /horses/foals sireId/damId and GET /horses?breedId reached Prisma with
 * a value above 2147483647 and answered 500. Real DB, real Express app,
 * scoped fail-loud fixtures.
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
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import config from '../../../config/config.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const PREFIX = 'TestFixture-16tb5';
const maxInt = 2147483647;
const cleanup = createCleanupTracker();
let userId;
let horseId;
let token;
let csrf;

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
  csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
});

afterAll(() => cleanup.run(), 30000);

const list = qs =>
  request(app)
    .get(`/api/v1/horses${qs}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`);

const foal = body =>
  request(app)
    .post('/api/v1/horses/foals')
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);

describe('GET /horses?breedId respects the Postgres Int range (Equoria-16tb5)', () => {
  it.each(['2147483648', '99999999999999999999'])('breedId=%s answers 400, never 500', async value => {
    const res = await list(`?breedId=${value}`);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it.each(['abc', '0', '-1', '1.5'])('breedId=%s answers 400', async value => {
    const res = await list(`?breedId=${value}`);
    expect(res.status).toBe(400);
  });

  it('the largest Int breedId passes validation and lists nothing', async () => {
    const res = await list(`?breedId=${maxInt}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('an in-range breedId still filters the list', async () => {
    const horse = await prisma.horse.findUnique({ where: { id: horseId }, select: { breedId: true } });
    const res = await list(`?breedId=${horse.breedId}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map(h => h.id)).toContain(horseId);
  });

  it('no breedId still lists the stable', async () => {
    const res = await list('');
    expect(res.status).toBe(200);
    expect(res.body.data.map(h => h.id)).toContain(horseId);
  });
});

describe('POST /horses/foals sireId and damId respect the Postgres Int range (Equoria-16tb5)', () => {
  it.each([
    ['sireId', { sireId: maxInt + 1, damId: 1 }],
    ['damId', { sireId: 1, damId: maxInt + 1 }],
    ['sireId huge', { sireId: '99999999999999999999', damId: 1 }],
    ['damId huge', { sireId: 1, damId: '99999999999999999999' }],
  ])('%s above the Int ceiling answers 400, never 500', async (_label, body) => {
    const res = await foal(body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('the largest Int ids pass validation and answer a normal 404 (no such horse)', async () => {
    const res = await foal({ sireId: maxInt, damId: maxInt });
    expect(res.status).toBe(404);
  });

  it('in-range ids still pass validation (own horse as sire, missing dam -> 404)', async () => {
    const res = await foal({ sireId: horseId, damId: maxInt });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Dam not found');
  });
});
