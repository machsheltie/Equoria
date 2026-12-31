/**
 * Equoria-y82j8: GET /api/v1/seasonal-coming-up (owner ruling Q-DESK-906 A), the Seasonal
 * Events page's "Coming up" strip. Real app, auth and database, no mocks. The dated cases run
 * in December 2100 and January 2101, which belong to this file: January 1, 2101 is a Saturday
 * in the week of Monday, December 27, 2100, and Eastern is UTC-5.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { gameDateKey } from '../utils/gameTime.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createEventParade } from '../modules/competition/shows/eventParadeService.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { makeWeeklySet, removeLeftoverWeeklyFixtures } from './helpers/weeklyTaskFixtures.mjs';
import { getSeasonalComingUp } from '../app/queries/seasonalComingUpQuery.mjs';

const origin = 'http://localhost:3000';
const prefix = 'TestFixture-y82j8';
const december = '2100-12';
const january = '2101-01';
const weekKey = '2100-12-27';
const eastern = (date, time = '12:00:00') => new Date(`${date}T${time}-05:00`);
const cleanup = createCleanupTracker();
let player;

const comingUp = now => getSeasonalComingUp(player.id, { now });

async function clearFixtures() {
  await prisma.show.deleteMany({ where: { name: { startsWith: prefix } } });
  await removeLeftoverWeeklyFixtures(prisma, december);
  await removeLeftoverWeeklyFixtures(prisma, january);
}

const makeTheme = (monthKey, name, status = 'published') =>
  prisma.seasonalTheme.create({
    data: { monthKey, name, status, publishedAt: status === 'published' ? new Date() : null },
  });

const makeWeek = themeId =>
  makeWeeklySet(prisma, {
    weekKey,
    themeId,
    unlockCount: 1,
    rewardItemId: 'dressage-saddle',
    entries: [['trainHorse', 1]],
  });

/** A game-run Parade, unless `extra` says whose it is. */
const makeParade = (runDate, extra = {}) =>
  prisma.show.create({
    data: {
      name: `${prefix}-${randomBytes(5).toString('hex')}`,
      discipline: 'Dressage',
      showType: 'parade',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 0,
      status: 'open',
      runDate,
      closeDate: runDate,
      ...extra,
    },
  });

beforeAll(async () => {
  const suffix = randomBytes(6).toString('hex');
  player = await prisma.user.create({
    data: {
      email: `testfixture-y82j8-${suffix}@test.com`,
      username: `${prefix}-${suffix}`,
      password: '$2b$12$fixtureHashXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX',
      firstName: 'Coming',
      lastName: 'Up',
      emailVerified: true,
    },
  });
  cleanup.add(clearFixtures, 'shows, themes and weeks');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: player.id } }), 'user');
});

beforeEach(clearFixtures);
afterAll(() => cleanup.run(), 60_000);

describe("the month's theme", () => {
  it('is named with the last day of its month once published, and not while a draft', async () => {
    const theme = await makeTheme(january, 'Winter Court', 'draft');
    const now = eastern('2101-01-10');
    expect(await comingUp(now)).toMatchObject({ themeName: null, themeEndsOn: null });

    await prisma.seasonalTheme.update({
      where: { id: theme.id },
      data: { status: 'published', publishedAt: new Date() },
    });
    expect(await comingUp(now)).toMatchObject({
      today: '2101-01-10',
      themeName: 'Winter Court',
      themeEndsOn: '2101-01-31',
    });
  });

  it('changes at midnight Eastern, not at midnight UTC', async () => {
    await makeTheme(december, 'Winter Lights');
    await makeTheme(january, 'Winter Court');
    expect(await comingUp(eastern('2100-12-31', '23:59:59'))).toMatchObject({
      today: '2100-12-31',
      themeName: 'Winter Lights',
      themeEndsOn: '2100-12-31',
    });
    expect(await comingUp(eastern('2101-01-01', '00:00:00'))).toMatchObject({
      today: '2101-01-01',
      themeName: 'Winter Court',
      themeEndsOn: '2101-01-31',
    });
  });
});

describe('the end of the week', () => {
  it("is December's Sunday on January 1, beside January's theme", async () => {
    await makeWeek((await makeTheme(december, 'Winter Lights')).id);
    await makeTheme(january, 'Winter Court');
    expect(await comingUp(eastern('2101-01-01'))).toMatchObject({
      themeName: 'Winter Court',
      weekEndsOn: '2101-01-02',
    });
  });

  it('is said until midnight Eastern on Sunday, and not for a week without tasks', async () => {
    await makeWeek((await makeTheme(december, 'Winter Lights')).id);
    expect(await comingUp(eastern('2101-01-02', '23:59:59'))).toMatchObject({
      today: '2101-01-02',
      weekEndsOn: '2101-01-02',
    });
    expect((await comingUp(eastern('2101-01-03', '00:00:00'))).weekEndsOn).toBeNull();
  });

  it('is not said for tasks whose theme is still a draft', async () => {
    await makeWeek((await makeTheme(december, 'Winter Lights', 'draft')).id);
    expect((await comingUp(eastern('2100-12-29'))).weekEndsOn).toBeNull();
  });
});

describe('the Parade nights', () => {
  it('are the next two different Eastern days of the Parades the game opens', async () => {
    await makeTheme(january, 'Winter Court');
    // The game's own maker: each runs 7 days after it opens.
    for (const [index, opened] of [
      eastern('2101-01-01', '00:04:00'),
      eastern('2101-01-01', '09:00:00'),
      eastern('2101-01-05', '23:30:00'), // the 13th by UTC
      eastern('2101-01-09'),
    ].entries()) {
      await createEventParade(
        { name: `${prefix} Parade ${index}`, discipline: 'Dressage', entryFee: 40 },
        { now: opened },
      );
    }
    expect((await comingUp(eastern('2101-01-02'))).showDays).toEqual(['2101-01-08', '2101-01-12']);
  });

  it('follow the run date when it alone was moved', async () => {
    await makeParade(eastern('2101-01-10'), { closeDate: eastern('2101-01-08') });
    expect((await comingUp(eastern('2101-01-02'))).showDays).toEqual(['2101-01-10']);
  });

  it('keep a night until midnight Eastern', async () => {
    await makeParade(eastern('2101-01-08', '00:04:00'));
    expect((await comingUp(eastern('2101-01-08', '23:59:59'))).showDays).toEqual(['2101-01-08']);
    expect((await comingUp(eastern('2101-01-09', '00:00:00'))).showDays).toEqual([]);
  });

  it("leave out players' and clubs' Parades, other shows, and Parades no longer open", async () => {
    await makeParade(eastern('2101-01-08'), { createdByClubId: 1 });
    await makeParade(eastern('2101-01-08'), { createdByUserId: player.id });
    await makeParade(eastern('2101-01-08'), { hostUserId: player.id });
    await makeParade(eastern('2101-01-08'), { showType: 'ridden' });
    await makeParade(eastern('2101-01-08'), { status: 'cancelled' });
    await makeParade(eastern('2101-01-08'), { status: 'completed' });
    expect((await comingUp(eastern('2101-01-02'))).showDays).toEqual([]);
  });
});

describe("the month's material (Equoria-hmm14.4, Q-DESK-981 A)", () => {
  const openedIn = (opened, extra = {}) =>
    makeParade(new Date(opened.getTime() + 7 * 24 * 60 * 60 * 1000), { openDate: opened, ...extra });

  it("is the month's own while a Parade opened this month takes entries, and not after", async () => {
    await openedIn(eastern('2101-01-01', '00:04:00'));
    expect((await comingUp(eastern('2101-01-08', '00:03:59'))).materialName).toBe('Starlight Silver');
    expect((await comingUp(eastern('2101-01-08', '00:04:00'))).materialName).toBeNull();
  });

  it('is the one the theme chose instead', async () => {
    const { id } = await makeTheme(january, 'Winter Court');
    await prisma.seasonalTheme.update({ where: { id }, data: { craftingMaterial: 'amberBeads' } });
    await openedIn(eastern('2101-01-01'));
    expect((await comingUp(eastern('2101-01-02'))).materialName).toBe('Amber Beads');
  });

  it("is not said for last month's Parade, which gives last month's material", async () => {
    await makeTheme(january, 'Winter Court');
    await openedIn(eastern('2100-12-31', '23:59:59'));
    expect((await comingUp(eastern('2101-01-02'))).materialName).toBeNull();
  });

  it('is not said when only shows that give none are open', async () => {
    const opened = eastern('2101-01-01');
    await openedIn(opened, { createdByClubId: 1 });
    await openedIn(opened, { createdByUserId: player.id });
    await openedIn(opened, { showType: 'ridden' });
    await openedIn(opened, { status: 'cancelled' });
    expect((await comingUp(eastern('2101-01-02'))).materialName).toBeNull();
  });
});

describe('GET /api/v1/seasonal-coming-up', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get('/api/v1/seasonal-coming-up').set('Origin', origin);
    expect(res.status).toBe(401);
  });

  it('answers with names and dates only, on the Eastern date of the moment', async () => {
    const before = gameDateKey(new Date());
    const res = await request(app)
      .get('/api/v1/seasonal-coming-up')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email, role: 'user' })}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(Object.keys(res.body.data).sort()).toEqual([
      'crafts', // Q-DESK-587
      'materialName', // Equoria-hmm14.4
      'nextShowDay', // Q-DESK-906 A
      'showDays',
      'themeEndsOn',
      'themeName',
      'today',
      'weekEndsOn',
    ]);
    expect([before, gameDateKey(new Date())]).toContain(res.body.data.today);
  });
});
