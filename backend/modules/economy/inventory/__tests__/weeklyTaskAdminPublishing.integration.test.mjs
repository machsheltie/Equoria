/**
 * Weekly task publishing for the Head Admin (Equoria-m1wpx, slice 5): the owner-only admin
 * routes under /api/v1/admin/weekly-tasks, and what a player then sees and can claim.
 *
 * Real Express app, real JWT, real CSRF, real emailed staff check-in cookie, real
 * equoria_test database. No mocks. Suite-owned far-future months (2099-09 and 2099-10,
 * Mondays 2099-09-07, 2099-09-14, 2099-10-05) and removed by id; the started-week case
 * uses a real past Monday (2020-06-01) and writes nothing.
 */
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { recordWeeklyTaskProgressTx } from '../../../events/index.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';

const ORIGIN = 'http://localhost:3000';
const publishedMonth = '2099-09';
const draftMonth = '2099-10';
const weekA = '2099-09-07';
const weekB = '2099-09-14';
const draftWeek = '2099-10-05';
const pastWeek = '2020-06-01';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const base = '/api/v1/admin/weekly-tasks';

const scoring = allTackItems().filter(item => !item.comingSoon && !item.isCosmetic);
const pieceOne = scoring.find(item => item.category === 'saddle');
const pieceTwo = scoring.find(item => item.category === 'bridle');
const parade = allTackItems().find(item => item.id === 'snowflake-parade-tack');

const cleanup = createCleanupTracker();
const accounts = {};
const setIds = [];
let draftThemeId;

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

let counter = 0;
async function makeAccount(role) {
  counter += 1;
  const tag = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-m1wpx-admin-${role}-${tag}@example.com`,
      username: `TestFixture-w5-${tag}${role[0]}${counter}`.slice(0, 30),
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Weekly',
      lastName: role,
      role,
      settings: {},
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role });
  const device = role === 'user' ? null : await checkedInDeviceCookie(user.id);
  return { user, token, device };
}

async function send(method, path, account, body) {
  const extraCookies = [`accessToken=${account.token}`, ...(account.device ? [account.device] : [])];
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies });
  const call = request(app)[method](path);
  const pending = call
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${account.token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  return body === undefined ? pending : pending.send(body);
}

const asOwner = (method, path, body) => send(method, path, accounts.owner, body);
const logCount = () =>
  prisma.staffActionLog.count({
    where: { actorId: accounts.owner.user.id, capability: 'seasonal.schedule' },
  });
const inventoryOf = async userId =>
  (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings?.inventory ?? [];

beforeAll(async () => {
  expect(pieceOne && pieceTwo && parade).toBeTruthy();
  await removeLeftoverWeeklyFixtures(prisma, publishedMonth);
  await removeLeftoverWeeklyFixtures(prisma, draftMonth);
  for (const role of ['user', 'moderator', 'admin', 'owner']) {
    accounts[role] = await makeAccount(role);
  }
  accounts.player = await makeAccount('user');
  const ids = Object.values(accounts).map(account => account.user.id);
  cleanup.add(async () => {
    await prisma.staffActionLog.deleteMany({ where: { actorId: { in: ids } } });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: publishedMonth });
    await removeWeeklyFixtures(prisma, { setIds, themeMonthKey: draftMonth });
    await deleteUsersInLockOrder(ids);
  }, 'weekly admin fixtures');
  const draft = await prisma.seasonalTheme.create({
    data: { monthKey: draftMonth, name: 'Draft Fair' },
  });
  draftThemeId = draft.id;
  await prisma.seasonalThemeItem.create({ data: { themeId: draftThemeId, itemId: pieceOne.id } });
}, 60000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('weekly task publishing: only the Head Admin', () => {
  it.each(['user', 'moderator', 'admin'])('%s is refused every route and nothing is written', async role => {
    const before = await prisma.seasonalTheme.count({ where: { monthKey: publishedMonth } });
    const calls = [
      send('get', `${base}/themes/${publishedMonth}`, accounts[role]),
      send('put', `${base}/themes/${publishedMonth}`, accounts[role], {
        name: 'Nope',
        itemIds: [pieceOne.id],
      }),
      send('post', `${base}/themes/${publishedMonth}/publish`, accounts[role], {}),
      send('get', `${base}/weeks/${weekA}`, accounts[role]),
      send('put', `${base}/weeks/${weekA}`, accounts[role], { rewardItemId: pieceOne.id }),
    ];
    for (const res of await Promise.all(calls)) {
      expect([401, 403, 404]).toContain(res.status);
    }
    expect(await prisma.seasonalTheme.count({ where: { monthKey: publishedMonth } })).toBe(before);
  });

  it('a write without the CSRF token is refused', async () => {
    const res = await request(app)
      .put(`${base}/themes/${publishedMonth}`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${accounts.owner.token}`)
      .set('Cookie', accounts.owner.device)
      .send({ name: 'No csrf', itemIds: [pieceOne.id] });
    expect(res.status).toBe(403);
  });
});

describe('weekly task publishing: a theme', () => {
  it.each([
    ['a bad month', 'soon', { name: 'x', itemIds: [pieceOne.id] }, 400],
    ['no name', publishedMonth, { itemIds: [pieceOne.id] }, 400],
    ['an extra field', publishedMonth, { name: 'x', itemIds: [], status: 'published' }, 400],
    ['a repeated piece', publishedMonth, { name: 'x', itemIds: [pieceOne.id, pieceOne.id] }, 400],
    ['an unknown piece', publishedMonth, { name: 'x', itemIds: ['noSuchTack'] }, 422],
    ['a piece that does not score yet', publishedMonth, { name: 'x', itemIds: [parade.id] }, 422],
    ['a month that is over', '2020-06', { name: 'x', itemIds: [pieceOne.id] }, 409],
  ])('refuses %s and writes nothing', async (_label, month, body, status) => {
    const logs = await logCount();
    const res = await asOwner('put', `${base}/themes/${month}`, body);
    expect(res.status).toBe(status);
    expect(res.body.success).toBe(false);
    expect(await prisma.seasonalTheme.count({ where: { monthKey: { in: [publishedMonth, '2020-06'] } } })).toBe(0);
    expect(await logCount()).toBe(logs);
  });

  it('a week cannot be scheduled before its theme exists or is published', async () => {
    const none = await asOwner('put', `${base}/weeks/${weekA}`, { rewardItemId: pieceOne.id });
    expect(none.status).toBe(404);
    expect(none.body.data.code).toBe('noTheme');
    const draft = await asOwner('put', `${base}/weeks/${draftWeek}`, { rewardItemId: pieceOne.id });
    expect(draft.status).toBe(409);
    expect(draft.body.data.code).toBe('themeNotPublished');
    expect(await prisma.weeklyTaskSet.count({ where: { weekKey: { in: [weekA, draftWeek] } } })).toBe(0);
  });

  it('saves a draft, refuses to publish it empty, then publishes it and logs each write', async () => {
    const logs = await logCount();
    const saved = await asOwner('put', `${base}/themes/${publishedMonth}`, {
      name: 'Harvest Moon',
      story: 'A long evening at the fair.',
      itemIds: [],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.status).toBe('draft');
    const empty = await asOwner('post', `${base}/themes/${publishedMonth}/publish`, {});
    expect(empty.status).toBe(422);
    expect(empty.body.data.code).toBe('themeNoItems');

    const withPieces = await asOwner('put', `${base}/themes/${publishedMonth}`, {
      name: 'Harvest Moon',
      itemIds: [pieceOne.id, pieceTwo.id],
    });
    expect(withPieces.status).toBe(200);
    expect(withPieces.body.data.items.map(item => item.itemId).sort()).toEqual([pieceOne.id, pieceTwo.id].sort());

    const published = await asOwner('post', `${base}/themes/${publishedMonth}/publish`, {});
    expect(published.status).toBe(200);
    expect(published.body.data.status).toBe('published');
    const again = await asOwner('post', `${base}/themes/${publishedMonth}/publish`, {});
    expect(again.status).toBe(409);

    const entries = await prisma.staffActionLog.findMany({
      where: { actorId: accounts.owner.user.id, capability: 'seasonal.schedule' },
      orderBy: { id: 'asc' },
    });
    expect(entries.length - logs).toBe(3);
    expect(entries.at(-1)).toMatchObject({
      actorRole: 'owner',
      targetType: 'seasonalTheme',
      targetId: publishedMonth,
      outcome: 'succeeded',
    });
    expect(entries.at(-1).before.status).toBe('draft');
    expect(entries.at(-1).after.status).toBe('published');
    const row = await prisma.seasonalTheme.findUnique({ where: { monthKey: publishedMonth } });
    expect(row.publishedById).toBe(accounts.owner.user.id);
  });

  it('a name-only edit keeps the story; sending null clears it', async () => {
    const edit = body => asOwner('put', `${base}/themes/${draftMonth}`, { itemIds: [pieceOne.id], ...body });
    expect((await edit({ name: 'Draft Fair', story: 'Lanterns on the green.' })).status).toBe(200);
    const renamed = await edit({ name: 'Draft Fair Revised' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.data.name).toBe('Draft Fair Revised');
    expect(renamed.body.data.story).toBe('Lanterns on the green.');
    const cleared = await edit({ name: 'Draft Fair Revised', story: null });
    expect(cleared.body.data.story).toBeNull();
  });
});

describe('weekly task publishing: a week', () => {
  const task = (kind, target) => ({ kind, target });
  const goodTasks = [
    task('groomDays', 5),
    task('trainHorse', 1),
    task('enterShows', 3),
    task('shoeHorse', 1),
    task('breedMare', 1),
  ];

  it.each([
    ['a date that is not a Monday', '2099-09-08', { rewardItemId: pieceOne.id }, 400],
    ['an extra field', weekA, { rewardItemId: pieceOne.id, unlockCount: 1 }, 400],
    ['no reward', weekA, {}, 400],
    ['a reward that is not tack', weekA, { rewardItemId: 'noSuchTack' }, 422],
    ['a reward that does not score', weekA, { rewardItemId: parade.id }, 422],
    [
      'a reward outside the theme',
      weekA,
      { rewardItemId: scoring.find(i => i.id !== pieceOne.id && i.id !== pieceTwo.id).id },
      422,
    ],
    ['four tasks', weekA, { rewardItemId: pieceOne.id, tasks: goodTasks.slice(0, 4) }, 422],
    [
      'a repeated kind',
      weekA,
      { rewardItemId: pieceOne.id, tasks: [...goodTasks.slice(0, 4), task('groomDays', 2)] },
      422,
    ],
    [
      'an unknown kind',
      weekA,
      { rewardItemId: pieceOne.id, tasks: [...goodTasks.slice(0, 4), task('mucking', 1)] },
      422,
    ],
    [
      'a target past the ruled size',
      weekA,
      { rewardItemId: pieceOne.id, tasks: [task('groomDays', 99), ...goodTasks.slice(1)] },
      422,
    ],
    [
      'a list the baseline stable cannot finish four of',
      weekA,
      {
        rewardItemId: pieceOne.id,
        tasks: [
          task('groomDays', 5),
          task('breedMare', 1),
          task('hostShow', 1),
          task('colorGeneticsTest', 1),
          task('topThreeFinish', 1),
        ],
      },
      422,
    ],
  ])('refuses %s and writes nothing', async (_label, week, body, status) => {
    const logs = await logCount();
    const res = await asOwner('put', `${base}/weeks/${week}`, body);
    expect(res.status).toBe(status);
    expect(await prisma.weeklyTaskSet.count({ where: { weekKey: weekA } })).toBe(0);
    expect(await logCount()).toBe(logs);
  });

  it('refuses a week that has already started, even for a new set', async () => {
    const res = await asOwner('put', `${base}/weeks/${pastWeek}`, { rewardItemId: pieceOne.id });
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('weekStarted');
    expect(await prisma.weeklyTaskSet.count({ where: { weekKey: pastWeek } })).toBe(0);
  });

  it('shows the game its suggestion, and publishes the suggestion when no tasks are given', async () => {
    const view = await asOwner('get', `${base}/weeks/${weekA}`);
    expect(view.status).toBe(200);
    expect(view.body.data.set).toBeNull();
    expect(view.body.data.started).toBe(false);
    expect(view.body.data.suggestion.tasks).toHaveLength(5);

    const res = await asOwner('put', `${base}/weeks/${weekA}`, { rewardItemId: pieceOne.id });
    expect(res.status).toBe(200);
    expect(res.body.data.tasks.map(t => ({ kind: t.kind, target: t.target }))).toEqual(
      view.body.data.suggestion.tasks.map(t => ({ kind: t.kind, target: t.target })),
    );
    expect(res.body.data.unlockCount).toBe(4);
    const set = await prisma.weeklyTaskSet.findUnique({ where: { weekKey: weekA } });
    setIds.push(set.id);
    // The reward can be claimed until the end of the following week.
    expect(set.claimClosesAt.getTime() - new Date('2099-09-07T04:00:00Z').getTime()).toBe(14 * 86400000);
    expect(set.themeId).toBeTruthy();
  });

  it('a player then sees the week, with authored labels only', async () => {
    const res = await send('get', `/api/v1/weekly-tasks?weekKey=${weekA}`, accounts.player);
    expect(res.status).toBe(200);
    expect(res.body.data.available).toBe(true);
    expect(res.body.data.week.themeName).toBe('Harvest Moon');
    expect(res.body.data.week.tasks).toHaveLength(5);
    expect(res.body.data.week.reward.name).toBe(pieceOne.name);
    expect(JSON.stringify(res.body)).not.toMatch(new RegExp(`groomDays|trainHorse|${pieceOne.id}`));
  });

  it('replaces the tasks and reward before the week starts, and logs the change', async () => {
    const logs = await logCount();
    const res = await asOwner('put', `${base}/weeks/${weekA}`, {
      rewardItemId: pieceTwo.id,
      tasks: goodTasks,
    });
    expect(res.status).toBe(200);
    expect(res.body.data.reward.itemId).toBe(pieceTwo.id);
    expect(res.body.data.tasks.map(t => t.kind)).toEqual(goodTasks.map(t => t.kind));
    expect(await prisma.weeklyTaskSet.count({ where: { weekKey: weekA } })).toBe(1);
    expect(await prisma.weeklyTask.count({ where: { setId: setIds[0] } })).toBe(5);
    expect(await logCount()).toBe(logs + 1);
    const last = await prisma.staffActionLog.findFirst({
      where: { actorId: accounts.owner.user.id, targetType: 'weeklyTaskSet' },
      orderBy: { id: 'desc' },
    });
    expect(last.before.reward.itemId).toBe(pieceOne.id);
    expect(last.after.reward.itemId).toBe(pieceTwo.id);
  });

  it('a theme cannot drop a piece a week rewards', async () => {
    const res = await asOwner('put', `${base}/themes/${publishedMonth}`, {
      name: 'Harvest Moon',
      itemIds: [pieceOne.id],
    });
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('themeItemInUse');
  });

  it('refuses to change a week once a player has progress, and leaves it as it was', async () => {
    const second = await asOwner('put', `${base}/weeks/${weekB}`, { rewardItemId: pieceOne.id });
    expect(second.status).toBe(200);
    setIds.push((await prisma.weeklyTaskSet.findUnique({ where: { weekKey: weekB } })).id);

    await prisma.$transaction(tx =>
      recordWeeklyTaskProgressTx(tx, {
        userId: accounts.player.user.id,
        kind: 'trainHorse',
        horseId: 9601,
        at: new Date('2099-09-15T12:00:00-04:00'),
      }),
    );
    const logs = await logCount();
    const res = await asOwner('put', `${base}/weeks/${weekB}`, {
      rewardItemId: pieceTwo.id,
      tasks: goodTasks,
    });
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('weekInUse');
    const set = await prisma.weeklyTaskSet.findUnique({
      where: { weekKey: weekB },
      include: { tasks: true },
    });
    expect(set.rewardItemId).toBe(pieceOne.id);
    expect(set.tasks).toHaveLength(5);
    expect(await logCount()).toBe(logs);
  });
});

describe('weekly task publishing: the choices the admin screen offers', () => {
  it('lists every allowed task kind with wording and only the pieces a theme may use', async () => {
    const res = await asOwner('get', `${base}/options`);
    expect(res.status).toBe(200);
    const { taskKinds, pieces } = res.body.data;
    expect(taskKinds.length).toBeGreaterThanOrEqual(8);
    for (const kind of taskKinds) {
      expect(kind.labels).toHaveLength(kind.maxTarget);
      expect(kind.labels.every(label => typeof label === 'string' && label.length > 0)).toBe(true);
    }
    const ids = pieces.map(piece => piece.itemId);
    expect(ids).toContain(pieceOne.id);
    expect(ids).not.toContain(parade.id);
    const refused = await send('get', `${base}/options`, accounts.admin);
    expect([401, 403, 404]).toContain(refused.status);
  });
});

describe('weekly reward claim: only a published reward', () => {
  it('a week under an unpublished theme is not shown and cannot be claimed, then can once published', async () => {
    const set = await makeWeeklySet(prisma, {
      weekKey: draftWeek,
      themeId: draftThemeId,
      unlockCount: 1,
      rewardItemId: pieceOne.id,
      entries: [
        ['trainHorse', 1],
        ['shoeHorse', 1],
      ],
    });
    setIds.push(set.id);
    await prisma.$transaction(tx =>
      recordWeeklyTaskProgressTx(tx, {
        userId: accounts.player.user.id,
        kind: 'trainHorse',
        horseId: 9602,
        at: new Date('2099-10-06T12:00:00-04:00'),
      }),
    );

    const seen = await send('get', `/api/v1/weekly-tasks?weekKey=${draftWeek}`, accounts.player);
    expect(seen.status).toBe(200);
    expect(seen.body.data.available).toBe(false);
    const refused = await send('post', '/api/v1/weekly-tasks/claim', accounts.player, {
      weekKey: draftWeek,
    });
    expect(refused.status).toBe(404);
    expect(refused.body.data.code).toBe('notPublished');
    expect(await prisma.weeklyRewardClaim.count({ where: { setId: set.id } })).toBe(0);
    expect(await inventoryOf(accounts.player.user.id)).toHaveLength(0);

    await prisma.seasonalTheme.update({
      where: { id: draftThemeId },
      data: { status: 'published', publishedAt: new Date() },
    });
    const claimed = await send('post', '/api/v1/weekly-tasks/claim', accounts.player, {
      weekKey: draftWeek,
    });
    expect(claimed.status).toBe(200);
    expect(await inventoryOf(accounts.player.user.id)).toHaveLength(1);
  });

  it('a reward piece that is not in the catalogue is refused and grants nothing', async () => {
    const week = '2099-10-12';
    const set = await makeWeeklySet(prisma, {
      weekKey: week,
      themeId: draftThemeId,
      unlockCount: 1,
      rewardItemId: 'noSuchTack',
      entries: [['trainHorse', 1]],
    });
    setIds.push(set.id);
    await prisma.$transaction(tx =>
      recordWeeklyTaskProgressTx(tx, {
        userId: accounts.player.user.id,
        kind: 'trainHorse',
        horseId: 9603,
        at: new Date('2099-10-13T12:00:00-04:00'),
      }),
    );
    const res = await send('post', '/api/v1/weekly-tasks/claim', accounts.player, { weekKey: week });
    expect(res.status).toBe(404);
    expect(res.body.data.code).toBe('notPublished');
    expect(await prisma.weeklyRewardClaim.count({ where: { setId: set.id } })).toBe(0);
  });
});
