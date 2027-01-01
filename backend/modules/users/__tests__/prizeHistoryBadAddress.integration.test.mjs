/**
 * Prize History refuses a bad address (Equoria-0y450). A doubled value got past
 * the checks or answered 500, a negative limit gave the oldest results, and a
 * huge offset reached the database.
 *
 * Real app, real auth, real Prisma against equoria_test; cleanup is registered
 * before seeding and scoped to the ids created here.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';

const origin = 'http://localhost:3000';
const rand = () => randomBytes(6).toString('hex');
const seededResults = 101;

describe('Prize History refuses a bad address (Equoria-0y450)', () => {
  const cleanup = createCleanupTracker();
  const showIds = [];
  const horseIds = [];
  const userIds = [];

  // A show's results go with it.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  let player;
  let token;

  const get = query =>
    request(app)
      .get(`/api/v1/users/${player.id}/prize-history${query}`)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    player = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `0y450-${rand()}@test.com`,
        username: `p0y450${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'Bad',
        lastName: 'Address',
        money: 5000,
      },
    });
    userIds.push(player.id);
    token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const horse = await createTestHorse(
      prisma,
      {
        name: `TestFixture-0y450-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
        healthStatus: 'Excellent',
        userId: player.id,
      },
      horseIds,
    );
    const runDate = new Date(Date.now() - 60 * 60 * 1000);
    const shows = await prisma.show.createManyAndReturn({
      data: Array.from({ length: seededResults }, () => ({
        name: `TestFixture-0y450-show-${rand()}`,
        discipline: 'Dressage',
        levelMin: 1,
        levelMax: 999,
        entryFee: 100,
        prize: 1000,
        runDate,
        status: 'completed',
        openDate: runDate,
        closeDate: runDate,
      })),
      select: { id: true, name: true },
    });
    showIds.push(...shows.map(show => show.id));
    await prisma.competitionResult.createMany({
      data: shows.map(show => ({
        horseId: horse.id,
        showId: show.id,
        entrantUserId: player.id,
        score: 80,
        placement: 1,
        discipline: 'Dressage',
        runDate,
        showName: show.name,
        prizeWon: 10,
      })),
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it.each([
    ['a doubled dateRange', '?dateRange=7days&dateRange=30days'],
    ['a doubled horseId', '?horseId=1&horseId=2'],
    ['a doubled discipline', '?discipline=Dressage&discipline=Racing'],
    ['a doubled sortBy', '?sortBy=date&sortBy=prize'],
    ['a doubled sortDirection', '?sortDirection=asc&sortDirection=desc'],
    ['a doubled limit', '?limit=5&limit=6'],
    ['a doubled offset', '?offset=0&offset=1'],
    ['a discipline with a zero byte', '?discipline=%00'],
    ['a negative limit', '?limit=-5'],
    ['a limit of nothing', '?limit=0'],
    ['a limit that is no number', '?limit=x'],
    ['a negative offset', '?offset=-1'],
    ['an offset that is no number', '?offset=x'],
    ['an offset too large for the database', '?offset=99999999999999999999'],
    ['an offset just past the last allowed', '?offset=2147483648'],
  ])('answers 400 to %s', async (_label, query) => {
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('still gives at most 100 rows to a larger limit', async () => {
    const res = await get('?limit=500');
    expect(res.status).toBe(200);
    expect(res.body.data.prizeHistory).toHaveLength(100);
    expect(res.body.data.pagination).toMatchObject({ total: seededResults, limit: 100 });
  });

  it('gives the defaults to an empty limit and offset', async () => {
    const res = await get('?limit=&offset=');
    expect(res.status).toBe(200);
    expect(res.body.data.prizeHistory).toHaveLength(20);
    expect(res.body.data.pagination).toMatchObject({ limit: 20, offset: 0 });
  });

  it('answers the last allowed offset with an empty page', async () => {
    const res = await get('?offset=2147483647');
    expect(res.status).toBe(200);
    expect(res.body.data.prizeHistory).toEqual([]);
  });
});
