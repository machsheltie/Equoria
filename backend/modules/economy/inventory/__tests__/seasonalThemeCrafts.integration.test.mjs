/**
 * Monthly crafts (Equoria-4m2ca.4). Owner rulings: seasonal crafts are dated News announcements
 * (a week before, on the day, and when they close) with no game rules (Q-DESK-587); only the
 * Head Admin schedules seasonal content; News speaks on Eastern days (2026-10-23).
 *
 * The real admin routes and service save the crafts, and the real hourly job posts the News.
 * Real database, no mocks. The months of 2041 and 2042 used here belong to this file.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { checkedInDeviceCookie } from '../../../../tests/helpers/staffDeviceFixture.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { startOfGameDayIndex } from '../../../../utils/gameTime.mjs';
import { runSeasonalThemeParades } from '../../../../services/jobs/seasonalThemeParadesJob.mjs';
import { listPublishedNews } from '../../../news/services/newsFeedService.mjs';
import { allTackItems } from '../../tackShop/services/tackInventory.mjs';
import { publishTheme, saveTheme } from '../services/weeklyTaskPublishing.mjs';

const ORIGIN = 'http://localhost:3000';
const base = '/api/v1/admin/weekly-tasks';
const prefix = 'TestFixture-4m2ca4';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const piece = allTackItems().find(item => item.id === 'dressage-saddle');

const cleanup = createCleanupTracker();
const accounts = {};

/** Noon Eastern (13:00 in summer) on a calendar day. */
const noon = day => new Date(`${day}T17:00:00Z`);
/** 00:00 Eastern on a calendar day. */
const startOfDay = day => startOfGameDayIndex(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

const craft = (startsOn, endsOn, extra = {}) => ({
  name: `${prefix} Snowflake Browband`,
  details: 'Crochet it in white and silver.',
  startsOn,
  endsOn,
  ...extra,
});
/** A stored craft as a save sends it back, with its id. */
const sent = ({ id, name, details, startsOn, endsOn }, extra = {}) => ({
  id,
  name,
  details,
  startsOn,
  endsOn,
  ...extra,
});

async function makeAccount(role) {
  const tag = randomBytes(5).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `testfixture-4m2ca4-${role}-${tag}@example.com`,
      username: `TestFixture-c4-${tag}${role[0]}`.slice(0, 30),
      password: 'irrelevant-not-a-login-test',
      firstName: 'Craft',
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

const themeBody = (extra = {}) => ({ name: `${prefix} Winter Court`, itemIds: [piece.id], ...extra });
const put = (monthKey, extra) => send('put', `${base}/themes/${monthKey}`, accounts.owner, themeBody(extra));
const read = monthKey => send('get', `${base}/themes/${monthKey}`, accounts.owner);

const actor = () => ({ id: accounts.owner.user.id, role: 'owner' });
/** The service the route calls, with the clock the case needs. */
const saveAt = (day, monthKey, extra = {}) =>
  saveTheme({ actor: actor(), monthKey, ...themeBody(extra), now: noon(day) });

const storedCrafts = monthKey =>
  prisma.seasonalCraft.findMany({
    where: { theme: { monthKey } },
    orderBy: [{ startsOn: 'asc' }, { id: 'asc' }],
  });
const themeRow = monthKey => prisma.seasonalTheme.findUnique({ where: { monthKey } });

/** Save a theme with these crafts before its month, publish it, and give back the stored crafts. */
async function publishedMonth(monthKey, crafts) {
  await saveAt('2040-12-01', monthKey, { crafts });
  await publishTheme({ actor: actor(), monthKey });
  return storedCrafts(monthKey);
}

const craftNews = () =>
  prisma.newsItem.findMany({
    where: { postType: 'seasonalCraft', title: { contains: prefix } },
    orderBy: [{ publishAt: 'asc' }, { id: 'asc' }],
  });
const titles = async () => (await craftNews()).map(item => item.title);
const run = now => runSeasonalThemeParades({ now });

async function clearFixtures() {
  await prisma.newsItem.deleteMany({
    where: { postType: 'seasonalCraft', title: { contains: prefix } },
  });
  const mine = { theme: { name: { startsWith: prefix } } };
  await prisma.seasonalCraft.deleteMany({ where: mine });
  await prisma.seasonalThemeItem.deleteMany({ where: mine });
  await prisma.seasonalTheme.deleteMany({ where: { name: { startsWith: prefix } } });
}

beforeAll(async () => {
  expect(piece).toBeTruthy();
  await clearFixtures();
  for (const role of ['user', 'moderator', 'admin', 'owner']) {
    accounts[role] = await makeAccount(role);
  }
  const ids = Object.values(accounts).map(account => account.user.id);
  cleanup.add(async () => {
    await clearFixtures();
    await prisma.staffActionLog.deleteMany({ where: { actorId: { in: ids } } });
    await deleteUsersInLockOrder(ids);
  }, 'craft fixtures');
}, 60000);

beforeEach(clearFixtures);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await prisma.$disconnect();
  }
}, 60000);

describe('monthly crafts: saving', () => {
  it('saves a theme with a craft, reads it back with its id and logs one entry', async () => {
    const logs = () =>
      prisma.staffActionLog.findMany({
        where: { actorId: accounts.owner.user.id, targetId: '2041-01' },
        orderBy: { id: 'asc' },
      });
    const before = (await logs()).length;

    const saved = await put('2041-01', { crafts: [craft('2041-01-07', '2041-01-25')] });
    expect(saved.status).toBe(200);
    expect(saved.body.data.crafts).toEqual([{ id: expect.any(Number), ...craft('2041-01-07', '2041-01-25') }]);

    const [stored] = await storedCrafts('2041-01');
    const view = await read('2041-01');
    expect(view.body.data.crafts).toEqual([{ id: stored.id, ...craft('2041-01-07', '2041-01-25'), announced: false }]);
    const entries = await logs();
    expect(entries).toHaveLength(before + 1);
    expect(entries.at(-1).after.crafts).toEqual([{ id: stored.id, ...craft('2041-01-07', '2041-01-25') }]);
  });

  it('keeps the id of an edited craft, removes one left out and leaves an omitted list alone', async () => {
    await put('2041-01', {
      crafts: [craft('2041-01-07', '2041-01-25'), craft('2041-01-09', '2041-01-09', { name: `${prefix} Halter` })],
    });
    const [first] = await storedCrafts('2041-01');

    const edited = await put('2041-01', {
      crafts: [
        sent(first, { name: `${prefix} Silver Browband`, endsOn: '2041-01-30' }),
        craft('2041-01-12', '2041-01-13', { name: `${prefix} Blanket` }),
      ],
    });
    expect(edited.status).toBe(200);
    const after = await storedCrafts('2041-01');
    expect(after.map(row => row.name)).toEqual([`${prefix} Silver Browband`, `${prefix} Blanket`]);
    expect(after[0]).toMatchObject({ id: first.id, endsOn: '2041-01-30' });

    const omitted = await put('2041-01', { story: 'A long evening.' });
    expect(omitted.status).toBe(200);
    expect(omitted.body.data.crafts).toHaveLength(2);
    expect(await storedCrafts('2041-01')).toEqual(after);

    const emptied = await put('2041-01', { crafts: [] });
    expect(emptied.status).toBe(200);
    expect(await storedCrafts('2041-01')).toEqual([]);
  });

  it.each([
    ['something that is not a list', {}, 400, undefined],
    ['an entry that is not a craft', ['Browband'], 400, 'themeCrafts'],
    ['more than twenty', Array(21).fill(craft('2041-02-04', '2041-02-05')), 400, 'themeCrafts'],
    ['a blank name', [craft('2041-02-04', '2041-02-05', { name: '  ' })], 400, 'craftName'],
    ['a long name', [craft('2041-02-04', '2041-02-05', { name: 'n'.repeat(121) })], 400, 'craftName'],
    ['no details', [craft('2041-02-04', '2041-02-05', { details: '' })], 400, 'craftDetails'],
    ['long details', [craft('2041-02-04', '2041-02-05', { details: 'd'.repeat(4001) })], 400, 'craftDetails'],
    ['an id that is not a number', [craft('2041-02-04', '2041-02-05', { id: '7' })], 400, 'themeCrafts'],
    ['a day not on the calendar', [craft('2041-02-31', '2041-03-05')], 422, 'craftDay'],
    ['a last day not on the calendar', [craft('2041-02-04', '2041-02-30')], 422, 'craftDay'],
    ['no last day', [craft('2041-02-04', undefined)], 422, 'craftDay'],
    ['no days at all', [craft(undefined, undefined)], 422, 'craftDay'],
    ['a first day outside the month', [craft('2041-03-01', '2041-03-05')], 422, 'craftMonth'],
    ['an end before its start', [craft('2041-02-04', '2041-02-03')], 422, 'craftOrder'],
    ['more than 92 days', [craft('2041-02-01', '2041-05-04')], 422, 'craftTooLong'],
  ])('refuses %s and writes nothing', async (_label, crafts, status, code) => {
    await put('2041-02', { crafts: [] });
    const res = await put('2041-02', { story: 'Changed', crafts });
    expect(res.status).toBe(status);
    expect(res.body.data?.code).toBe(code);
    expect(await storedCrafts('2041-02')).toEqual([]);
    expect((await themeRow('2041-02')).story).toBeNull();
  });

  it('refuses a new theme with a bad craft and makes no theme', async () => {
    const res = await put('2041-02', { crafts: [craft('2041-02-31', '2041-03-05')] });
    expect(res.body.data.code).toBe('craftDay');
    expect(await themeRow('2041-02')).toBeNull();
  });

  it('takes a craft of exactly 92 days', async () => {
    const res = await put('2041-02', { crafts: [craft('2041-02-01', '2041-05-03')] });
    expect(res.status).toBe(200);
  });

  it('refuses a craft of another theme, and the same craft listed twice', async () => {
    await put('2041-01', { crafts: [craft('2041-01-07', '2041-01-25')] });
    await put('2041-02', { crafts: [craft('2041-02-04', '2041-02-05')] });
    const [other] = await storedCrafts('2041-01');
    const [own] = await storedCrafts('2041-02');

    const foreign = await put('2041-02', {
      story: 'Changed',
      crafts: [sent(own), sent(other, { startsOn: '2041-02-06', endsOn: '2041-02-07' })],
    });
    expect(foreign.status).toBe(409);
    expect(foreign.body.data.code).toBe('craftUnknown');

    const twice = await put('2041-02', { story: 'Changed', crafts: [sent(own), sent(own)] });
    expect(twice.body.data.code).toBe('themeCrafts');

    const onNewTheme = await put('2041-03', { crafts: [sent(other)] });
    expect(onNewTheme.body.data.code).toBe('craftUnknown');

    expect(await storedCrafts('2041-01')).toEqual([other]);
    expect(await storedCrafts('2041-02')).toEqual([own]);
    expect((await themeRow('2041-02')).story).toBeNull();
    expect(await themeRow('2041-03')).toBeNull();
  });

  it('judges a craft’s days only when they are new or changed', async () => {
    await saveAt('2041-03-01', '2041-04', { crafts: [craft('2041-04-05', '2041-04-20')] });
    const [running] = await storedCrafts('2041-04');
    const renamed = sent(running, { name: `${prefix} Running Browband` });

    // April 10: the first craft has started.
    await saveAt('2041-04-10', '2041-04', {
      crafts: [renamed, craft('2041-04-10', '2041-04-22', { name: `${prefix} Today` })],
    });
    const [, today] = await storedCrafts('2041-04');
    await saveAt('2041-04-10', '2041-04', {
      crafts: [{ ...renamed, endsOn: '2041-04-28' }, sent(today)],
    });
    expect((await storedCrafts('2041-04'))[0]).toMatchObject({
      name: `${prefix} Running Browband`,
      startsOn: '2041-04-05',
      endsOn: '2041-04-28',
    });

    const stored = await storedCrafts('2041-04');
    for (const crafts of [
      [sent(stored[0]), sent(stored[1]), craft('2041-04-09', '2041-04-22')],
      [sent(stored[0], { startsOn: '2041-04-08' }), sent(stored[1])],
    ]) {
      await expect(saveAt('2041-04-10', '2041-04', { crafts })).rejects.toMatchObject({
        status: 422,
        code: 'craftPast',
      });
    }
    expect(await storedCrafts('2041-04')).toEqual(stored);
  });

  it('moves and removes a craft News never announced, even after its first day in a draft', async () => {
    await saveAt('2041-03-01', '2041-04', {
      crafts: [craft('2041-04-05', '2041-04-20'), craft('2041-04-06', '2041-04-07')],
    });
    const [first] = await storedCrafts('2041-04');

    await saveAt('2041-04-15', '2041-04', {
      crafts: [sent(first, { startsOn: '2041-04-18', endsOn: '2041-04-19' })],
    });
    expect(await storedCrafts('2041-04')).toEqual([
      expect.objectContaining({ id: first.id, startsOn: '2041-04-18', endsOn: '2041-04-19' }),
    ]);
  });

  it('refuses a new or changed last day that has passed (Equoria-4m2ca.14)', async () => {
    const past = {
      status: 422,
      code: 'craftPast',
      message: 'A craft’s last day cannot be a day that has passed.',
    };
    // Running on April 10, and News has said nothing of it.
    const [running] = await publishedMonth('2041-04', [craft('2041-04-05', '2041-04-20')]);
    const endingOn = endsOn => ({ crafts: [sent(running, { endsOn })] });

    await expect(saveAt('2041-04-10', '2041-04', endingOn('2041-04-09'))).rejects.toMatchObject(past);
    expect(await storedCrafts('2041-04')).toEqual([running]);

    // It has finished: its last day cannot move to another day that has passed either.
    await expect(saveAt('2041-04-25', '2041-04', endingOn('2041-04-22'))).rejects.toMatchObject(past);
    expect(await storedCrafts('2041-04')).toEqual([running]);
  });

  it('takes a last day of today, and renames a finished craft (Equoria-4m2ca.14)', async () => {
    const [running] = await publishedMonth('2041-04', [craft('2041-04-05', '2041-04-20')]);

    await saveAt('2041-04-10', '2041-04', { crafts: [sent(running, { endsOn: '2041-04-10' })] });
    const [ended] = await storedCrafts('2041-04');
    expect(ended).toMatchObject({ id: running.id, endsOn: '2041-04-10' });

    // Its old days are sent back unchanged, so they do not block the save.
    await saveAt('2041-04-25', '2041-04', {
      crafts: [sent(ended, { name: `${prefix} Finished Browband` })],
    });
    expect(await storedCrafts('2041-04')).toEqual([{ ...ended, name: `${prefix} Finished Browband` }]);
  });

  it.each(['user', 'moderator', 'admin'])('%s cannot save crafts', async role => {
    const res = await send(
      'put',
      `${base}/themes/2041-01`,
      accounts[role],
      themeBody({ crafts: [craft('2041-01-07', '2041-01-25')] }),
    );
    expect([401, 403, 404]).toContain(res.status);
    expect(await themeRow('2041-01')).toBeNull();
  });

  it('refuses a save of crafts without the CSRF token', async () => {
    const res = await request(app)
      .put(`${base}/themes/2041-01`)
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${accounts.owner.token}`)
      .set('Cookie', accounts.owner.device)
      .send(themeBody({ crafts: [craft('2041-01-07', '2041-01-25')] }));
    expect(res.status).toBe(403);
    expect(await themeRow('2041-01')).toBeNull();
  });
});

describe('monthly crafts: a craft News has announced', () => {
  const locked = async (monthKey, crafts) => {
    const res = await put(monthKey, { story: 'Changed', crafts });
    expect(res.status).toBe(409);
    expect(res.body.data.code).toBe('craftAnnounced');
  };

  it.each([
    ['the "coming up" post', '2041-05-07'],
    ['the start post alone', '2041-05-14'],
  ])('keeps its days and stays after %s', async (_label, postDay) => {
    const [stored] = await publishedMonth('2041-05', [craft('2041-05-14', '2041-05-20')]);
    await run(noon(postDay));
    expect(await craftNews()).toHaveLength(1);
    expect((await read('2041-05')).body.data.crafts[0].announced).toBe(true);

    await locked('2041-05', [sent(stored, { startsOn: '2041-05-15' })]);
    await locked('2041-05', [sent(stored, { endsOn: '2041-05-21' })]);
    await locked('2041-05', []);
    expect(await storedCrafts('2041-05')).toEqual([stored]);
    expect((await themeRow('2041-05')).story).toBeNull();

    const renamed = await put('2041-05', {
      crafts: [sent(stored, { name: `${prefix} New Name`, details: 'In gold.' })],
    });
    expect(renamed.status).toBe(200);
    expect(await storedCrafts('2041-05')).toEqual([{ ...stored, name: `${prefix} New Name`, details: 'In gold.' }]);
    const omitted = await put('2041-05', { story: 'A story' });
    expect(omitted.status).toBe(200);
  });

  it('keeps its days and stays when "has finished" is all News said (Equoria-4m2ca.14)', async () => {
    const [stored] = await publishedMonth('2041-05', [craft('2041-05-14', '2041-05-20')]);
    // News missed the craft and speaks first on the day after its last.
    await run(noon('2041-05-21'));
    expect((await craftNews()).map(item => item.sourceKey)).toEqual([`seasonalCraft:end:${stored.id}:2041-05-20`]);
    expect((await read('2041-05')).body.data.crafts[0].announced).toBe(true);

    await locked('2041-05', [sent(stored, { startsOn: '2041-05-15' })]);
    await locked('2041-05', [sent(stored, { endsOn: '2041-05-28' })]);
    await locked('2041-05', []);
    expect(await storedCrafts('2041-05')).toEqual([stored]);
  });
});

describe('monthly crafts: the News', () => {
  it('posts a week before, on the first day and the day after the last, each once', async () => {
    const [stored] = await publishedMonth('2041-06', [craft('2041-06-12', '2041-06-18')]);
    const name = `${prefix} Snowflake Browband`;

    await run(noon('2041-06-04'));
    expect(await craftNews()).toEqual([]);
    await run(noon('2041-06-05'));
    await run(noon('2041-06-05'));
    await run(noon('2041-06-06'));
    expect(await craftNews()).toEqual([
      expect.objectContaining({
        sourceKey: `seasonalCraft:soon:${stored.id}:2041-06-12`,
        title: `Coming up: ${name}`,
        body: 'It starts Wednesday, June 12.',
        linkPath: null,
        endsAt: null,
      }),
    ]);

    await run(noon('2041-06-12'));
    await run(noon('2041-06-12'));
    const start = (await craftNews())[1];
    expect(start).toMatchObject({
      sourceKey: `seasonalCraft:start:${stored.id}:2041-06-12`,
      title: `Starting today: ${name}`,
      body: 'Crochet it in white and silver.\nRuns until Tuesday, June 18.',
      linkPath: null,
      endsAt: startOfDay('2041-06-19'),
    });
    const feed = await listPublishedNews({ now: noon('2041-06-12') });
    expect(feed.ahead.map(item => item.id)).toContain(start.id);

    await run(noon('2041-06-18'));
    expect(await craftNews()).toHaveLength(2);
    await run(noon('2041-06-19'));
    await run(noon('2041-06-19'));
    const posts = await craftNews();
    expect(posts).toHaveLength(3);
    expect(posts[2]).toMatchObject({
      sourceKey: `seasonalCraft:end:${stored.id}:2041-06-18`,
      title: `${name} has finished`,
      body: 'Thank you to everyone who joined in.',
      linkPath: null,
      endsAt: null,
    });
  });

  it('posts "coming up" only on its own day, never late', async () => {
    await publishedMonth('2041-07', [craft('2041-07-10', '2041-07-12')]);
    await run(noon('2041-07-02'));
    await run(noon('2041-07-04'));
    await run(noon('2041-07-07'));
    expect(await craftNews()).toEqual([]);
    await run(noon('2041-07-03'));
    expect(await titles()).toEqual([`Coming up: ${prefix} Snowflake Browband`]);
  });

  it('announces a January 5 craft on December 29', async () => {
    await publishedMonth('2042-01', [craft('2042-01-05', '2042-01-09')]);
    await run(noon('2041-12-29'));
    expect((await craftNews()).map(item => item.body)).toEqual(['It starts Sunday, January 5.']);
  });

  it('posts nothing for a draft theme', async () => {
    await saveAt('2040-12-01', '2041-07', { crafts: [craft('2041-07-10', '2041-07-12')] });
    for (const day of ['2041-07-03', '2041-07-10', '2041-07-13']) {
      await run(noon(day));
    }
    expect(await craftNews()).toEqual([]);
  });

  it.each([
    ['one day late', '2041-08-08', [`Under way: ${prefix} Snowflake Browband`]],
    ['two days late', '2041-08-09', [`Under way: ${prefix} Snowflake Browband`]],
    ['three days late', '2041-08-10', []],
  ])('words a start post %s truly', async (_label, day, expected) => {
    await publishedMonth('2041-08', [craft('2041-08-07', '2041-08-25')]);
    await run(noon(day));
    expect(await titles()).toEqual(expected);
  });

  it.each([
    ['two days late', '2041-08-13', [`${prefix} Snowflake Browband has finished`]],
    ['three days late', '2041-08-14', []],
  ])('posts "finished" no more than %s', async (_label, day, expected) => {
    await publishedMonth('2041-08', [craft('2041-08-07', '2041-08-10')]);
    await run(noon(day));
    expect(await titles()).toEqual(expected);
  });

  it.each([
    ['the publishing day', '2041-08-12', [`Under way: ${prefix} Snowflake Browband`]],
    ['two days after it', '2041-08-14', [`Under way: ${prefix} Snowflake Browband`]],
    ['three days after it', '2041-08-15', []],
  ])('counts a late start from publishing mid-craft: %s', async (_label, day, expected) => {
    await publishedMonth('2041-08', [craft('2041-08-07', '2041-08-25')]);
    await prisma.seasonalTheme.update({
      where: { monthKey: '2041-08' },
      data: { publishedAt: noon('2041-08-12') },
    });
    await run(noon(day));
    expect(await titles()).toEqual(expected);
  });

  it('says nothing of a craft that had ended before the theme was published', async () => {
    await publishedMonth('2041-08', [craft('2041-08-07', '2041-08-10')]);
    await prisma.seasonalTheme.update({
      where: { monthKey: '2041-08' },
      data: { publishedAt: noon('2041-08-11') },
    });
    await run(noon('2041-08-11'));
    await run(noon('2041-08-12'));
    expect(await craftNews()).toEqual([]);
  });

  it('words a one-day craft "Today only." and posts no start once its day has passed', async () => {
    await publishedMonth('2041-09', [
      craft('2041-09-11', '2041-09-11'),
      craft('2041-09-11', '2041-09-11', { name: `${prefix} Halter` }),
    ]);
    await run(noon('2041-09-11'));
    expect((await craftNews()).map(item => item.body)).toEqual([
      'Crochet it in white and silver.\nToday only.',
      'Crochet it in white and silver.\nToday only.',
    ]);
    await prisma.newsItem.deleteMany({
      where: { postType: 'seasonalCraft', title: { contains: prefix } },
    });
    await run(noon('2041-09-12'));
    expect(await titles()).toEqual([`${prefix} Snowflake Browband has finished`, `${prefix} Halter has finished`]);
  });

  it('keeps to Eastern days through the week the clocks change', async () => {
    await publishedMonth('2041-03', [craft('2041-03-14', '2041-03-20')]);
    // 23:04 Eastern on March 6, then 00:04 on March 7 (still winter time).
    await run(new Date('2041-03-07T04:04:00Z'));
    expect(await craftNews()).toEqual([]);
    await run(new Date('2041-03-07T05:04:00Z'));
    expect(await craftNews()).toHaveLength(1);
    // 00:04 Eastern on March 14 (summer time).
    await run(new Date('2041-03-14T04:04:00Z'));
    expect((await craftNews())[1]).toMatchObject({
      title: `Starting today: ${prefix} Snowflake Browband`,
      endsAt: new Date('2041-03-21T04:00:00Z'),
    });
  });
});
