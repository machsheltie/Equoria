/**
 * Owed weeks (Equoria-m1wpx slice 6; Equoria-k0vt8 under owner ruling Q-DESK-661).
 * Old contract: GET /api/v1/weekly-tasks listed the weeks an outage owes the player as
 * claimable (`owedWeeks`). Q-DESK-661: players never claim owed weeks, the nightly job grants
 * them, so the answer carries no list and no claimable flag. What stays pinned here: the rows
 * the job would grant (unclaimed, theme published), per player, and that a hand claim of an
 * owed week still pays once and never for an unpublished theme (review note N3). Real app, real auth, real CSRF,
 * real database, no mocks. Suite-owned far-future weeks (Mondays 2099-10-05 and 2099-10-12
 * under theme month 2099-10; 2099-11-02 under an unpublished month 2099-11).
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

const ORIGIN = 'http://localhost:3000';
const prefix = 'TestFixture-m1wpx-owed';
const publishedMonth = '2099-10';
const draftMonth = '2099-11';
const weekA = '2099-10-05';
const weekB = '2099-10-12';
const draftWeek = '2099-11-02';
const currentWeek = '2099-10-19';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const cleanup = createCleanupTracker();
const setIds = [];
const timeBackIds = [];
const players = {};
let draftTheme;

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

// The owed rows still waiting for the nightly job: unclaimed, theme published.
const listOwed = async player =>
  (
    await prisma.weeklyRewardOwed.findMany({
      where: { userId: player.user.id, claim: null, set: { theme: { status: 'published' } } },
      select: { set: { select: { weekKey: true } } },
    })
  )
    .map(row => ({ weekKey: row.set.weekKey }))
    .sort((a, b) => a.weekKey.localeCompare(b.weekKey));

const claim = (player, weekKey) => send('post', '/api/v1/weekly-tasks/claim', player).send({ weekKey });

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, publishedMonth);
  await removeLeftoverWeeklyFixtures(prisma, draftMonth);
  for (const label of ['owed', 'other', 'none']) {
    players[label] = await makePlayer(label);
  }
  const published = await prisma.seasonalTheme.create({
    data: { monthKey: publishedMonth, name: 'Lantern Walk', status: 'published', publishedAt: new Date() },
  });
  draftTheme = await prisma.seasonalTheme.create({
    data: { monthKey: draftMonth, name: 'Frost Fair', status: 'draft' },
  });
  cleanup.add(async () => {
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: publishedMonth });
    await prisma.seasonalTheme.deleteMany({ where: { monthKey: draftMonth } });
    await prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
  }, 'weeklyFixtures');
  // Runs after the fixtures: claims, owed rows and the time-back name the players.
  cleanup.add(
    () =>
      prisma.user.deleteMany({
        where: { id: { in: Object.values(players).map(player => player.user.id) } },
      }),
    'users',
  );
  const entries = [
    ['trainHorse', 1],
    ['shoeHorse', 1],
  ];
  for (const [key, themeId] of [
    [weekA, published.id],
    [weekB, published.id],
    [draftWeek, draftTheme.id],
  ]) {
    const set = await makeWeeklySet(prisma, {
      weekKey: key,
      themeId,
      unlockCount: 2,
      rewardItemId: 'dressage-saddle',
      entries,
    });
    setIds.push(set.id);
  }
  const timeBack = await prisma.timeBack.create({
    data: {
      windowStart: new Date('2099-09-20T12:00:00Z'),
      windowEnd: new Date('2099-10-03T12:00:00Z'),
      pauseSeconds: 0,
      appliedById: players.owed.user.id,
      summary: {},
    },
  });
  timeBackIds.push(timeBack.id);
  for (const setId of setIds) {
    for (const label of ['owed']) {
      await prisma.weeklyRewardOwed.create({
        data: { setId, userId: players[label].user.id, timeBackId: timeBack.id },
      });
    }
  }
  // The other player is owed one week only, to show the list is the player's own.
  await prisma.weeklyRewardOwed.create({
    data: { setId: setIds[0], userId: players.other.user.id, timeBackId: timeBack.id },
  });
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('owed weeks', () => {
  it('shows the player no owed list and no claimable flag', async () => {
    const res = await send('get', `/api/v1/weekly-tasks?weekKey=${currentWeek}`, players.owed);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('owedWeeks');
    expect(JSON.stringify(res.body)).not.toMatch(/claimable|"owed"|owedWeeks/);
    expect((await listOwed(players.owed)).map(week => week.weekKey)).toEqual([weekA, weekB]);
  });

  it('hides the week whose theme is not published', async () => {
    const owed = await listOwed(players.owed);
    expect(owed.map(week => week.weekKey)).not.toContain(draftWeek);
  });

  it('refuses to pay an owed week whose theme is not published, and grants nothing', async () => {
    const res = await claim(players.owed, draftWeek);
    expect(res.status).toBe(404);
    expect(res.body.data.code).toBe('notPublished');
    expect(await prisma.weeklyRewardClaim.count({ where: { userId: players.owed.user.id } })).toBe(0);
  });

  it('is the player’s own list: another player sees only their week, a stranger none', async () => {
    expect((await listOwed(players.other)).map(week => week.weekKey)).toEqual([weekA]);
    expect(await listOwed(players.none)).toEqual([]);
  });

  it('claims an owed week once through the claim route and then stops listing it', async () => {
    const first = await claim(players.owed, weekA);
    expect(first.status).toBe(200);
    expect(first.body.data.alreadyClaimed).toBe(false);
    const again = await claim(players.owed, weekA);
    expect(again.status).toBe(200);
    expect(again.body.data.alreadyClaimed).toBe(true);
    expect(await prisma.weeklyRewardClaim.count({ where: { userId: players.owed.user.id } })).toBe(1);
    expect((await listOwed(players.owed)).map(week => week.weekKey)).toEqual([weekB]);
    // Another player's owed week is untouched.
    expect((await listOwed(players.other)).map(week => week.weekKey)).toEqual([weekA]);
  });

  it('shows the draft week once its theme is published, and not again after it is unpublished', async () => {
    await prisma.seasonalTheme.update({
      where: { id: draftTheme.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    expect((await listOwed(players.owed)).map(week => week.weekKey)).toEqual([weekB, draftWeek]);
    await prisma.seasonalTheme.update({ where: { id: draftTheme.id }, data: { status: 'draft', publishedAt: null } });
    expect((await listOwed(players.owed)).map(week => week.weekKey)).toEqual([weekB]);
  });

  it('a claimed week whose theme is later unpublished stays claimed and is not listed', async () => {
    await prisma.seasonalTheme.update({
      where: { monthKey: publishedMonth },
      data: { status: 'draft', publishedAt: null },
    });
    expect(await listOwed(players.owed)).toEqual([]);
    const res = await claim(players.owed, weekA);
    expect(res.status).toBe(200);
    expect(res.body.data.alreadyClaimed).toBe(true);
    const blocked = await claim(players.owed, weekB);
    expect(blocked.status).toBe(404);
    expect(blocked.body.data.code).toBe('notPublished');
  });
});
