/**
 * Owner ruling Q-DESK-540 A (2026-12-08, Equoria-tj2j9): keep the bond number, but
 * stop sending the per-grooming bond change in the activity data. A groom's hidden
 * like or dislike for a horse trait moves each grooming's bond by 6 or 4 instead of
 * 5, so the per-grooming change would let a player work out a like or dislike the
 * groom's stars have not revealed. Both foal activity reads drop it:
 * GET /api/v1/foals/:foalId/activities and GET /api/v1/foals/:foalId/development.
 * The stored FoalActivity row keeps it; the horse's bond number is still sent.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';

const cleanup = createCleanupTracker();
const tag = `tj2j9bond${randomBytes(4).toString('hex')}`;

let user;
let token;
let foal;

const get = path =>
  request(app).get(`/api/v1/foals/${path}`).set('Origin', ORIGIN).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  cleanup.add(() => prisma.foalActivity.deleteMany({ where: { foalId: foal.id } }), 'foalActivity');
  cleanup.add(() => prisma.foalDevelopment.deleteMany({ where: { foalId: foal.id } }), 'foalDevelopment');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: foal.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');

  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${tag}@test.com`,
      username: tag,
      password: 'irrelevantHash',
      firstName: 'Bond',
      lastName: 'Hidden',
      money: 5000,
    },
  });
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });

  foal = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-${tag}-Foal`,
      sex: 'Filly',
      dateOfBirth: gameCalendarDate(new Date(), -9),
      age: 1,
      bondScore: 31,
      userId: user.id,
    }),
  });

  // A grooming as groom care records it: +6, the daily 5 plus a hidden like.
  await prisma.foalActivity.create({
    data: {
      foalId: foal.id,
      day: 9,
      activityType: 'leading',
      outcome: 'good',
      bondingChange: 6,
      description: 'Leading with the groom',
      source: 'groomInteraction',
    },
  });
}, 30000);

afterAll(() => cleanup.run(), 30000);

describe('foal activity reads send no per-grooming bond change (Q-DESK-540 A)', () => {
  it('GET /activities lists the grooming without its bond change', async () => {
    const res = await get(`${foal.id}/activities`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      {
        id: expect.any(Number),
        day: 9,
        activityType: 'leading',
        activity: 'leading',
        outcome: 'good',
        description: 'Leading with the groom',
        createdAt: expect.any(String),
      },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('bondingChange');
  });

  it('GET /development keeps the bond number and lists the grooming without its bond change', async () => {
    const res = await get(`${foal.id}/development`);
    expect(res.status).toBe(200);
    expect(res.body.data.bondScore).toBe(31);
    expect(res.body.data.activityHistory).toEqual([
      {
        id: expect.any(Number),
        day: 9,
        activityType: 'leading',
        outcome: 'good',
        description: 'Leading with the groom',
        timestamp: expect.any(String),
      },
    ]);
    expect(JSON.stringify(res.body)).not.toContain('bondingChange');
  });

  it('the stored activity row still keeps the bond change', async () => {
    const stored = await prisma.foalActivity.findFirst({
      where: { foalId: foal.id },
      select: { bondingChange: true },
    });
    expect(stored).toEqual({ bondingChange: 6 });
  });
});
