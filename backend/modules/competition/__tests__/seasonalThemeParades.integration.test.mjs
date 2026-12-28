/**
 * The game opens a month's event Parades by itself (Equoria-ni6lx; owner rulings
 * Q-DESK-968 B, 487, 524, 801).
 *
 * The Head Admin says how many, which disciplines and the fee when setting up the theme;
 * the game opens that set on the 1st of the month (Eastern) once the theme is published,
 * once per theme. This file replaces seasonalParadeAdminRoute.integration.test.mjs, whose
 * contract was option A of Q-DESK-968 (the Head Admin opens each Parade by hand through
 * POST /api/v1/admin/shows/event-parade). Stacey chose B, so that route is gone.
 *
 * Real Express app, real JWT, real CSRF, real staff check-in, real database. No mocks. The
 * job cases run in months of 2036, which belong to this file; the publication cases use the
 * real current month, because the routes read the real clock.
 *
 * The job also gives every theme show's winner the piece planned for it (Equoria-4m2ca.7).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import {
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { runSeasonalThemeParades } from '../../../services/jobs/seasonalThemeParadesJob.mjs';
import { allTackItems } from '../../economy/index.mjs';
import { weeklyTaskWeekKeysForMonth } from '../../events/index.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-ni6lx';
const uid = () => randomBytes(5).toString('hex');
const themesBase = '/api/v1/admin/weekly-tasks/themes';
const currentMonth = gameMonthKey(new Date());
const monthKey = '2036-01';
const planMonth = '2036-03';
// 00:04 Eastern on January 1, 2036 (EST, UTC-5): the month's first run.
const firstRun = new Date('2036-01-01T05:04:00.000Z');
const hoursLater = hours => new Date(firstRun.getTime() + hours * 3_600_000);
const saddle = allTackItems().find(item => item.category === 'saddle' && !item.comingSoon && !item.isCosmetic);

const userIds = [];
const barrierClient = createBarrierClient();

const paradesNamed = () => prisma.show.findMany({ where: { name: { startsWith: prefix } }, orderBy: { id: 'asc' } });
const themeRow = key => prisma.seasonalTheme.findUnique({ where: { monthKey: key } });
const run = now => runSeasonalThemeParades({ now });

/** Fail a run that does not end. Clearing the fixtures afterwards lets such a run finish. */
function within(ms, running) {
  let timer;
  const late = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`still running after ${ms} ms`)), ms);
  });
  return Promise.race([running, late]).finally(() => clearTimeout(timer));
}

async function clearFixtures() {
  await prisma.newsItem.deleteMany({ where: { title: { contains: prefix } } });
  await prisma.show.deleteMany({ where: { name: { startsWith: prefix } } });
  const mine = { name: { contains: prefix } }; // one fixture name has a leading space
  const sets = { set: { theme: mine } };
  await prisma.weeklyTask.deleteMany({ where: sets });
  await prisma.weeklyTaskSet.deleteMany({ where: { theme: mine } });
  await prisma.seasonalThemeItem.deleteMany({ where: { theme: mine } });
  await prisma.seasonalTheme.deleteMany({ where: mine });
}

async function makeTheme(data = {}) {
  return prisma.seasonalTheme.create({
    data: {
      monthKey,
      name: `${prefix} Frost Fair`,
      status: 'published',
      publishedAt: new Date(),
      paradeDisciplines: ['Dressage', 'Racing', 'Dressage'],
      paradeEntryFee: 40,
      ...data,
      ...(data.status === 'draft' ? { publishedAt: null } : {}),
      items: { create: [{ itemId: saddle.id }] },
    },
  });
}

beforeEach(clearFixtures);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearFixtures, 'shows and themes');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: { in: userIds } } }), 'staffActionLog');
  cleanup.add(() => deleteUsersInLockOrder(userIds), 'user');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 60000);

describe('the game opens the set on the 1st of the month (Q-DESK-968 B)', () => {
  it('opens nothing before 00:00 Eastern on the 1st, then the whole set with the theme fee', async () => {
    await makeTheme();
    // 23:04 Eastern on December 31, already January 1 in UTC.
    await run(new Date('2036-01-01T04:04:00.000Z'));
    expect(await paradesNamed()).toEqual([]);

    await run(firstRun);
    const parades = await paradesNamed();
    expect(parades.map(show => show.name)).toEqual([
      `${prefix} Frost Fair Dressage Parade, January 2036`,
      `${prefix} Frost Fair Racing Parade, January 2036`,
      `${prefix} Frost Fair Dressage Parade, January 2036 (2)`,
    ]);
    expect(parades.map(show => show.discipline)).toEqual(['Dressage', 'Racing', 'Dressage']);
    for (const show of parades) {
      expect(show).toMatchObject({
        showType: 'parade',
        entryFee: 40,
        prize: 0,
        prizeEscrow: 0,
        feeEscrow: 0,
        levelMin: 1,
        levelMax: 999,
        status: 'open',
        hostUserId: null,
        createdByUserId: null,
        createdByClubId: null,
        openDate: firstRun,
        closeDate: hoursLater(7 * 24),
        runDate: hoursLater(7 * 24),
      });
    }
    expect((await themeRow(monthKey)).paradesOpenedAt).toEqual(firstRun);
  });

  it('opens the set once: later runs add none, even after a Parade is renamed, cancelled or gone', async () => {
    await makeTheme();
    await run(firstRun);
    const [first, second, third] = await paradesNamed();
    await prisma.show.update({ where: { id: first.id }, data: { name: `${prefix}-renamed-${uid()}` } });
    await prisma.show.update({ where: { id: second.id }, data: { status: 'cancelled' } });
    await prisma.show.delete({ where: { id: third.id } });

    for (const hours of [1, 2, 24, 24 * 20]) {
      expect((await run(hoursLater(hours))).opened).toEqual([]);
    }
    expect((await paradesNamed()).map(show => show.id)).toEqual([first.id, second.id]);
  });

  it('opens one set when several runs start together', async () => {
    await makeTheme();
    const results = await Promise.all(Array.from({ length: 5 }, () => run(firstRun)));
    expect(results.flatMap(result => result.opened)).toHaveLength(3);
    expect(await paradesNamed()).toHaveLength(3);
  });

  it('a run waits for one already opening the set, then opens nothing', async () => {
    await makeTheme();
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$executeRaw`UPDATE "SeasonalTheme" SET "paradesOpenedAt" = ${firstRun} WHERE "monthKey" = ${monthKey}`,
    );
    const second = run(firstRun);
    try {
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
    } finally {
      await barrier.release();
    }
    expect((await second).opened).toEqual([]);
    expect(await paradesNamed()).toEqual([]);
  });

  it('opens nothing for a draft, and opens the set once that theme is published', async () => {
    const theme = await makeTheme({ status: 'draft' });
    await run(firstRun);
    expect(await paradesNamed()).toEqual([]);
    expect((await themeRow(monthKey)).paradesOpenedAt).toBeNull();

    await prisma.seasonalTheme.update({
      where: { id: theme.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    const published = hoursLater(24 * 9);
    await run(published);
    const parades = await paradesNamed();
    expect(parades).toHaveLength(3);
    expect(parades[0].openDate).toEqual(published);
  });

  it('opens none for a theme with no Parades set, and none for a month that is over', async () => {
    await makeTheme({ paradeDisciplines: [], paradeEntryFee: null });
    await run(firstRun);
    expect((await themeRow(monthKey)).paradesOpenedAt).toBeNull();
    await prisma.seasonalTheme.update({
      where: { monthKey },
      data: { paradeDisciplines: ['Dressage'], paradeEntryFee: 0 },
    });
    // 00:04 Eastern on February 1.
    await run(new Date('2036-02-01T05:04:00.000Z'));
    expect(await paradesNamed()).toEqual([]);
  });

  it('a show already holding the name costs the month no Parade', async () => {
    await makeTheme({ paradeDisciplines: ['Racing'] });
    const taken = `${prefix} Frost Fair Racing Parade, January 2036`;
    await prisma.show.create({
      data: { name: taken, discipline: 'Racing', levelMin: 1, levelMax: 999, entryFee: 0, prize: 0, runDate: firstRun },
    });
    await run(firstRun);
    expect((await paradesNamed()).map(show => show.name)).toEqual([taken, `${taken} (2)`]);
  });

  // Equoria-iov18: the name read used LIKE, where a backslash is an escape, so the taken
  // name was never seen and the insert was retried for ever. % and _ are LIKE characters too.
  it.each([
    ['a backslash', 'Moon\\Light'],
    ['% and _', '100%_ Fair'],
  ])(
    'a taken name is found when the theme name holds %s',
    async (_label, words) => {
      await makeTheme({ name: `${prefix} ${words}`, paradeDisciplines: ['Racing', 'Racing'] });
      const taken = `${prefix} ${words} Racing Parade, January 2036`;
      await prisma.show.create({
        data: {
          name: taken,
          discipline: 'Racing',
          levelMin: 1,
          levelMax: 999,
          entryFee: 0,
          prize: 0,
          runDate: firstRun,
        },
      });
      await within(10_000, run(firstRun));
      expect((await paradesNamed()).map(show => show.name)).toEqual([taken, `${taken} (2)`, `${taken} (3)`]);
      expect((await themeRow(monthKey)).paradesOpenedAt).toEqual(firstRun);
    },
    30_000,
  );

  // saveTheme trims the name, so only a row written another way has a leading space. The
  // show is stored trimmed, so the read never sees it: it stands for any clash the read
  // cannot see, which must fail rather than retry for ever.
  it('gives up, opening nothing, when a clash cannot be read', async () => {
    await makeTheme({ name: ` ${prefix} Frost Fair`, paradeDisciplines: ['Racing'] });
    await prisma.show.create({
      data: {
        name: `${prefix} Frost Fair Racing Parade, January 2036`,
        discipline: 'Racing',
        levelMin: 1,
        levelMax: 999,
        entryFee: 0,
        prize: 0,
        runDate: firstRun,
      },
    });
    await expect(within(10_000, run(firstRun))).rejects.toMatchObject({ code: 'P2002' });
    expect(await paradesNamed()).toHaveLength(1);
    expect((await themeRow(monthKey)).paradesOpenedAt).toBeNull();
  }, 30_000);

  it('opens all of the set or none of it, and a later run opens it whole', async () => {
    await makeTheme({ paradeDisciplines: ['Dressage', 'noSuchDiscipline'] });
    await expect(run(firstRun)).rejects.toMatchObject({ code: 'invalidEventParade' });
    expect(await paradesNamed()).toEqual([]);
    expect((await themeRow(monthKey)).paradesOpenedAt).toBeNull();

    await prisma.seasonalTheme.update({ where: { monthKey }, data: { paradeDisciplines: ['Dressage', 'Racing'] } });
    await run(hoursLater(1));
    expect(await paradesNamed()).toHaveLength(2);
  });

  it('the database refuses a set with no fee: the game has no default', async () => {
    await expect(makeTheme({ paradeEntryFee: null })).rejects.toMatchObject({
      message: expect.stringContaining('SeasonalTheme_paradeEntryFee_check'),
    });
    expect(await themeRow(monthKey)).toBeNull();
  });
});

describe('the Head Admin sets the Parades with the theme (Q-DESK-524, Q-DESK-968 B)', () => {
  const accounts = {};

  async function makeAccount(role) {
    const tag = uid();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${prefix}-${role}-${tag}`.slice(0, 30),
        email: `${prefix}-${role}-${tag}@test.local`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Parade',
        lastName: role,
        role,
        money: 0,
        settings: {},
      },
    });
    userIds.push(user.id);
    const token = generateTestToken({ id: user.id, email: user.email, role });
    return { token, device: await checkedInDeviceCookie(user.id) };
  }

  async function send(method, path, body, account = accounts.owner) {
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${account.token}`, account.device] });
    const call = request(app)[method](path);
    return call
      .set('Authorization', `Bearer ${account.token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  }

  const save = (key, parades, account) =>
    send(
      'put',
      `${themesBase}/${key}`,
      { name: `${prefix} Frost Fair`, itemIds: [saddle.id], ...(parades === undefined ? {} : { parades }) },
      account,
    );

  beforeAll(async () => {
    expect(await themeRow(currentMonth)).toBeNull();
    for (const role of ['admin', 'owner']) {
      accounts[role] = await makeAccount(role);
    }
  }, 60000);

  it('stores the set, keeps it when a save leaves it out, and clears it when asked', async () => {
    const saved = await save(planMonth, { disciplines: ['Racing', 'Dressage'], entryFee: 0 });
    expect(saved.status).toBe(200);
    const stored = { disciplines: ['Racing', 'Dressage'], entryFee: 0, openedAt: null };
    expect(saved.body.data.parades).toEqual(stored);
    expect((await save(planMonth)).body.data.parades).toEqual(stored);

    const published = await send('post', `${themesBase}/${planMonth}/publish`, {});
    expect(published.body.data.parades).toEqual(stored);
    expect(await paradesNamed()).toEqual([]);

    // Published but not opened yet: still hers to change.
    const cleared = await save(planMonth, { disciplines: [], entryFee: null });
    expect(cleared.body.data.parades).toEqual({ disciplines: [], entryFee: null, openedAt: null });
  });

  it.each([
    ['no fee', { disciplines: ['Dressage'] }],
    ['a fee over 100,000', { disciplines: ['Dressage'], entryFee: 100_001 }],
    ['a fee below 0', { disciplines: ['Dressage'], entryFee: -1 }],
    ['a part fee', { disciplines: ['Dressage'], entryFee: 1.5 }],
    ['an unknown discipline', { disciplines: ['Moon Walking'], entryFee: 5 }],
    ['no list', { entryFee: 5 }],
    ['a bare list', ['Dressage']],
    ['null', null],
  ])('refuses %s and writes nothing', async (_label, parades) => {
    const res = await save(planMonth, parades);
    expect(res.status).toBe(400);
    expect(await themeRow(planMonth)).toBeNull();
  });

  it('refuses an admin', async () => {
    expect((await save(planMonth, { disciplines: ['Dressage'], entryFee: 5 }, accounts.admin)).status).toBe(403);
    expect(await themeRow(planMonth)).toBeNull();
  });

  it('publishing after the 1st opens the set at once, and an opened set can no longer change', async () => {
    await makeTheme({ monthKey: currentMonth, status: 'draft', paradeDisciplines: [], paradeEntryFee: null });
    const drafted = await save(currentMonth, { disciplines: ['Dressage', 'Racing'], entryFee: 75 });
    expect(drafted.status).toBe(200);
    expect(await paradesNamed()).toEqual([]);

    const published = await send('post', `${themesBase}/${currentMonth}/publish`, {});
    expect(published.status).toBe(200);
    expect(published.body.data.parades.openedAt).not.toBeNull();
    const parades = await paradesNamed();
    expect(parades.map(show => [show.discipline, show.entryFee])).toEqual([
      ['Dressage', 75],
      ['Racing', 75],
    ]);

    const changed = await save(currentMonth, { disciplines: ['Dressage'], entryFee: 10 });
    expect(changed.status).toBe(409);
    expect(changed.body.data.code).toBe('paradesOpened');
    // The rest of the theme can still be saved, with or without the same set.
    expect((await save(currentMonth)).status).toBe(200);
    expect((await save(currentMonth, { disciplines: ['Dressage', 'Racing'], entryFee: 75 })).status).toBe(200);
    await runSeasonalThemeParades();
    expect(await paradesNamed()).toHaveLength(2);
  });

  it('publishing with the weeks after the 1st opens the set at once', async () => {
    await makeTheme({ monthKey: currentMonth, status: 'draft', paradeDisciplines: ['Racing', 'Dressage'] });
    const weeks = weeklyTaskWeekKeysForMonth(currentMonth).map(weekKey => ({ weekKey, rewardItemId: saddle.id }));

    const published = await send('post', `${themesBase}/${currentMonth}/publish-with-weeks`, { weeks });
    expect(published.status).toBe(200);
    expect(published.body.data.parades.openedAt).not.toBeNull();
    expect((await paradesNamed()).map(show => [show.discipline, show.entryFee])).toEqual([
      ['Racing', 40],
      ['Dressage', 40],
    ]);
  });

  it('a set added to this month after its theme was published opens when it is saved', async () => {
    await makeTheme({ monthKey: currentMonth, paradeDisciplines: [], paradeEntryFee: null });
    const saved = await save(currentMonth, { disciplines: ['Racing'], entryFee: 20 });
    expect(saved.status).toBe(200);
    expect(saved.body.data.parades.openedAt).not.toBeNull();
    expect(await paradesNamed()).toHaveLength(1);
  });

  it('there is no longer a route that opens one Parade by hand', async () => {
    await makeTheme({ monthKey: currentMonth, paradeDisciplines: [], paradeEntryFee: null });
    const res = await send('post', '/api/v1/admin/shows/event-parade', {
      name: `${prefix}-byhand`,
      discipline: 'Dressage',
      entryFee: 5,
    });
    expect(res.status).toBe(404);
    expect(await paradesNamed()).toEqual([]);
  });
});
