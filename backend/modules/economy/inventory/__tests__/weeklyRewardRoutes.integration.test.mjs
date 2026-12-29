/**
 * Weekly task player routes (Equoria-m1wpx, slice 3): GET /api/v1/weekly-tasks and
 * POST /api/v1/weekly-tasks/claim through the real app, real auth, real CSRF, real
 * database. No mocks. Suite-owned far-future weeks (Monday 2099-08-03, theme month
 * 2099-08), removed by id, fail loud.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { recordWeeklyTaskProgressTx } from '../../../events/index.mjs';

const ORIGIN = 'http://localhost:3000';
const prefix = 'TestFixture-m1wpx-route';
const themeMonthKey = '2099-08';
const weekKey = '2099-08-03';
const emptyWeekKey = '2099-08-10';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const at = day => new Date(`2099-08-${String(day).padStart(2, '0')}T12:00:00-04:00`);

const cleanup = createCleanupTracker();
const setIds = [];
const players = {};

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makePlayer(label) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-m1wpx-route-${label}-${suffix}@test.com`,
      username: `${prefix}-${label}-${suffix}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Route',
      lastName: label,
      emailVerified: true,
      settings: {},
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${token}`] });
  return { user, token, csrf };
}

const send = (method, path, player) => {
  const pending = request(app)[method](path);
  return pending
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${player.token}`)
    .set('Cookie', player.csrf.cookieHeader)
    .set('X-CSRF-Token', player.csrf.csrfToken);
};

const doTask = (userId, event) => prisma.$transaction(tx => recordWeeklyTaskProgressTx(tx, { userId, ...event }));

const inventoryOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'Harvest Fair', status: 'published', publishedAt: new Date() },
  });
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  const set = await makeWeeklySet(prisma, {
    weekKey,
    themeId: theme.id,
    unlockCount: 2,
    rewardItemId: 'dressage-saddle',
    entries: [
      ['trainHorse', 1],
      ['shoeHorse', 1],
      ['enterShows', 2],
    ],
  });
  setIds.push(set.id);
  for (const label of ['done', 'half', 'other']) {
    players[label] = await makePlayer(label);
  }
  cleanup.add(
    () =>
      prisma.user.deleteMany({
        where: { id: { in: Object.values(players).map(player => player.user.id) } },
      }),
    'users',
  );
  await doTask(players.done.user.id, { kind: 'trainHorse', horseId: 9401, at: at(4) });
  await doTask(players.done.user.id, { kind: 'shoeHorse', horseId: 9401, at: at(5) });
  await doTask(players.half.user.id, { kind: 'trainHorse', horseId: 9402, at: at(4) });
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('weekly task routes: sign-in and validation', () => {
  it.each([
    ['get', '/api/v1/weekly-tasks'],
    ['post', '/api/v1/weekly-tasks/claim'],
  ])('%s %s without a token is refused', async (method, path) => {
    const pending = request(app)[method](path).set('Origin', ORIGIN);
    if (method !== 'get') {
      const csrf = await fetchCsrf(app, { origin: ORIGIN });
      pending.set('Cookie', csrf.cookieHeader).set('X-CSRF-Token', csrf.csrfToken);
    }
    const res = await pending.send({ weekKey });
    expect(res.status).toBe(401);
  });

  it('a claim without the CSRF token is refused', async () => {
    const res = await request(app)
      .post('/api/v1/weekly-tasks/claim')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${players.done.token}`)
      .send({ weekKey });
    expect(res.status).toBe(403);
  });

  it.each([
    [{}],
    [{ weekKey: 'tomorrow' }],
    [{ weekKey: '2099-08-04' }], // a Tuesday, not a week key
    [{ weekKey: 20990803 }],
  ])('a claim body %j is refused as invalid and grants nothing', async body => {
    const res = await send('post', '/api/v1/weekly-tasks/claim', players.done).send(body);
    expect(res.status).toBe(400);
    expect(await inventoryOf(players.done.user.id)).toHaveLength(0);
  });

  it('a bad weekKey query is refused', async () => {
    const res = await send('get', '/api/v1/weekly-tasks?weekKey=nope', players.done);
    expect(res.status).toBe(400);
  });
});

describe('GET /weekly-tasks', () => {
  it('shows the week with authored labels, progress and the reward, and no code names', async () => {
    const res = await send('get', `/api/v1/weekly-tasks?weekKey=${weekKey}`, players.half);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      available: true,
      weekKey,
      previousWeekKey: '2099-07-27',
    });
    const { week } = res.body.data;
    expect(week).toMatchObject({
      themeName: 'Harvest Fair',
      doneCount: 1,
      unlockCount: 2,
      unlocked: false,
      claimed: false,
      claimOpen: true,
      reward: { name: 'Dressage Saddle' },
    });
    expect(week.tasks.map(task => task.label)).toEqual([
      'Train a horse this week',
      'Have a horse shod',
      'Enter 2 shows',
    ]);
    expect(week.tasks.map(task => task.done)).toEqual([true, false, false]);
    expect(JSON.stringify(res.body)).not.toMatch(
      /trainHorse|shoeHorse|enterShows|dressage-saddle|"kind"|rewardItemId|userId|claimId/,
    );
  });

  it('answers a week with no tasks as unavailable, not an error', async () => {
    const res = await send('get', `/api/v1/weekly-tasks?weekKey=${emptyWeekKey}`, players.half);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ available: false, weekKey: emptyWeekKey, week: null });
  });

  it('defaults to the current week', async () => {
    const res = await send('get', '/api/v1/weekly-tasks', players.half);
    expect(res.status).toBe(200);
    expect(res.body.data.weekKey).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('shows only the asking player’s own progress', async () => {
    const res = await send('get', `/api/v1/weekly-tasks?weekKey=${weekKey}`, players.other);
    expect(res.body.data.week.doneCount).toBe(0);
  });
});

describe('POST /weekly-tasks/claim', () => {
  it('refuses with a plain message before the tasks are done and grants nothing', async () => {
    const res = await send('post', '/api/v1/weekly-tasks/claim', players.half).send({ weekKey });
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toMatch(/Finish more of this week/);
    expect(await inventoryOf(players.half.user.id)).toHaveLength(0);
  });

  it('refuses a week with no tasks', async () => {
    const res = await send('post', '/api/v1/weekly-tasks/claim', players.done).send({
      weekKey: emptyWeekKey,
    });
    expect(res.status).toBe(404);
  });

  it('claims once, and a retry answers the same without granting again', async () => {
    const first = await send('post', '/api/v1/weekly-tasks/claim', players.done).send({ weekKey });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ alreadyClaimed: false });
    expect(first.body.data.week).toMatchObject({ claimed: true, reward: { name: 'Dressage Saddle' } });
    expect(JSON.stringify(first.body)).not.toMatch(/dressage-saddle|claimId|originRef/);

    const second = await send('post', '/api/v1/weekly-tasks/claim', players.done).send({ weekKey });
    expect(second.status).toBe(200);
    expect(second.body.data.alreadyClaimed).toBe(true);

    const inventory = await inventoryOf(players.done.user.id);
    expect(inventory).toHaveLength(1);
    const claims = await prisma.weeklyRewardClaim.findMany({
      where: { userId: players.done.user.id },
    });
    expect(claims).toHaveLength(1);
    expect(inventory[0]).toMatchObject({ origin: 'weeklyReward', originRef: claims[0].id });

    const view = await send('get', `/api/v1/weekly-tasks?weekKey=${weekKey}`, players.done);
    expect(view.body.data.week.claimed).toBe(true);
  });

  it('a player cannot claim for another player: the body user is ignored', async () => {
    const res = await send('post', '/api/v1/weekly-tasks/claim', players.other).send({
      weekKey,
      userId: players.done.user.id,
    });
    expect(res.status).toBe(409);
    expect(await inventoryOf(players.other.user.id)).toHaveLength(0);
  });
});
