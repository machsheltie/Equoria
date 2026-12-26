/**
 * News says when the monthly event Parades open, are about to close, and close
 * (Equoria-4m2ca.1; owner ruling 2026-10-23 on Equoria-4m2ca: News posts when
 * something opens, the day before and when it closes, for seasonal shows only).
 *
 * The real hourly job opens the sets and posts; the real News feed reads them back. Real
 * database, no mocks. The months of 2037 used here belong to this file.
 *
 * The job also gives every theme show's winner the piece planned for it (Equoria-4m2ca.7).
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { runSeasonalThemeParades } from '../../../services/jobs/seasonalThemeParadesJob.mjs';
import { listPublishedNews } from '../../news/services/newsFeedService.mjs';
import { openThemeParades } from '../index.mjs';

const prefix = 'TestFixture-4m2ca';
const uid = () => randomBytes(5).toString('hex');
const themeName = `${prefix} Winter Court`;

// 00:04 Eastern on Thursday January 1, 2037 (EST, UTC-5): the month's first run. The set
// opened then closes at 00:04 Eastern on Thursday January 8.
const openedAt = new Date('2037-01-01T05:04:00.000Z');
const closesAt = new Date('2037-01-08T05:04:00.000Z');
const at = iso => new Date(iso);
const run = now => runSeasonalThemeParades({ now });

const userIds = [];
const clubIds = [];

const seasonalNews = () =>
  prisma.newsItem.findMany({
    where: { title: { contains: prefix } },
    orderBy: [{ publishAt: 'asc' }, { id: 'asc' }],
  });
const titles = async () => (await seasonalNews()).map(item => item.title);

async function clearFixtures() {
  await prisma.newsItem.deleteMany({ where: { title: { contains: prefix } } });
  // Contains, not starts with: one theme here is named "The ...", and so are its Parades.
  await prisma.show.deleteMany({ where: { name: { contains: prefix } } });
  await prisma.seasonalTheme.deleteMany({ where: { name: { contains: prefix } } });
}

async function makeTheme({ monthKey = '2037-01', ...data } = {}) {
  return prisma.seasonalTheme.create({
    data: {
      monthKey,
      name: themeName,
      status: 'published',
      publishedAt: new Date(),
      paradeDisciplines: ['Dressage', 'Racing', 'Dressage'],
      paradeEntryFee: 40,
      ...data,
    },
  });
}

async function makeUser() {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Parade',
      lastName: 'News',
      money: 0,
    },
  });
  userIds.push(user.id);
  return user;
}

beforeEach(clearFixtures);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearFixtures, 'news, shows and themes');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'club');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'user');
  await cleanup.run();
}, 60000);

describe('the open post', () => {
  it('posts one for the whole set, linking to the Parades and listed under Ahead', async () => {
    await makeTheme();
    await run(openedAt);

    const posts = await seasonalNews();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      postType: 'seasonalCompetitionOpen',
      title: `The ${themeName} Parades are open`,
      body: 'Enter by Wednesday, January 7.',
      linkPath: '/competitions?tab=parades',
      publishAt: openedAt,
    });

    const feed = await listPublishedNews({ now: openedAt });
    const ahead = feed.ahead.find(item => item.id === posts[0].id);
    expect(ahead).toMatchObject({ lastGameDate: '2037-01-07' });
  });

  it('speaks of one Parade as one, without doubling a "The" in the theme name', async () => {
    await makeTheme({ name: `The ${prefix} Winter Court`, paradeDisciplines: ['Racing'] });
    await run(openedAt);
    expect(await titles()).toEqual([`The ${themeName} Parade is open`]);
  });

  it('is still posted when the first run to see the set is the next day', async () => {
    await makeTheme();
    await openThemeParades({ now: openedAt });
    await run(at('2037-01-02T05:04:00.000Z'));
    expect(await titles()).toEqual([`The ${themeName} Parades are open`]);
  });
});

describe('the last call', () => {
  it('says "tonight" on the last day of a set that closes just after midnight', async () => {
    await makeTheme();
    await run(openedAt);
    // 23:04 Eastern on Tuesday January 6.
    await run(at('2037-01-07T04:04:00.000Z'));
    expect(await titles()).toHaveLength(1);

    // 00:04 Eastern on Wednesday January 7.
    await run(at('2037-01-07T05:04:00.000Z'));
    const posts = await seasonalNews();
    expect(posts).toHaveLength(2);
    expect(posts[1]).toMatchObject({
      postType: 'seasonalCompetitionClose',
      title: `Last call for the ${themeName} Parades`,
      body: 'Entries close tonight.',
      linkPath: '/competitions?tab=parades',
      endsAt: null,
    });
  });

  it('says "tomorrow" the day before a set that closes in the afternoon', async () => {
    await makeTheme();
    // Published at 3 pm Eastern on Saturday January 10, so it closes at 3 pm on the 17th.
    await run(at('2037-01-10T20:00:00.000Z'));
    expect((await seasonalNews())[0].body).toBe('Enter by Saturday, January 17.');
    await run(at('2037-01-16T04:04:00.000Z'));
    expect(await titles()).toHaveLength(1);

    await run(at('2037-01-16T05:04:00.000Z'));
    expect((await seasonalNews())[1]).toMatchObject({
      title: `Last call for the ${themeName} Parades`,
      body: 'Entries close tomorrow.',
    });
  });

  it('says "today" when it could only be posted on the closing day itself', async () => {
    await makeTheme();
    await run(at('2037-01-10T20:00:00.000Z'));
    // 10:04 Eastern on January 17, five hours before the close; the 16th was missed.
    await run(at('2037-01-17T15:04:00.000Z'));
    expect((await seasonalNews())[1].body).toBe('Entries close today.');
  });
});

describe('the closed post', () => {
  it('posts once when the entries have closed', async () => {
    await makeTheme();
    await run(openedAt);
    await run(at('2037-01-07T05:04:00.000Z'));
    await run(at('2037-01-08T06:04:00.000Z'));
    await run(at('2037-01-08T07:04:00.000Z'));
    await run(at('2037-01-09T06:04:00.000Z'));

    const posts = await seasonalNews();
    expect(posts.map(item => item.title)).toEqual([
      `The ${themeName} Parades are open`,
      `Last call for the ${themeName} Parades`,
      `Entries are closed for the ${themeName} Parades`,
    ]);
    expect(posts[2]).toMatchObject({
      postType: 'seasonalCompetitionClose',
      body: 'Results follow once every placing is settled.',
      endsAt: null,
    });
  });

  it('alone is posted late after the News missed the whole week, and only within two days', async () => {
    await makeTheme();
    await openThemeParades({ now: openedAt });
    // Three game days after the close: too old to announce.
    await run(at('2037-01-11T05:04:00.000Z'));
    expect(await titles()).toEqual([]);

    // Two game days after the close.
    await run(at('2037-01-10T05:04:00.000Z'));
    expect(await titles()).toEqual([`Entries are closed for the ${themeName} Parades`]);
  });

  it('is posted for a set whose shows have already run', async () => {
    await makeTheme();
    await openThemeParades({ now: openedAt });
    await prisma.show.updateMany({
      where: { name: { startsWith: prefix } },
      data: { status: 'completed' },
    });
    await run(at('2037-01-08T06:04:00.000Z'));
    expect(await titles()).toEqual([`Entries are closed for the ${themeName} Parades`]);
  });
});

describe('each notice is posted exactly once', () => {
  it('through repeated runs and runs that start together', async () => {
    await makeTheme();
    for (const now of [openedAt, at('2037-01-07T05:04:00.000Z'), closesAt]) {
      await Promise.all(Array.from({ length: 4 }, () => run(now)));
      await run(now);
    }
    expect(await titles()).toEqual([
      `The ${themeName} Parades are open`,
      `Last call for the ${themeName} Parades`,
      `Entries are closed for the ${themeName} Parades`,
    ]);
  });
});

describe('what posts nothing', () => {
  it("a player's show, a club Parade and a weekly Conformation Show", async () => {
    // The set reads as opened at the very instant these shows did, and has none of its own.
    await makeTheme({ paradesOpenedAt: openedAt });
    const user = await makeUser();
    const club = await prisma.club.create({
      data: {
        name: `${prefix}-${uid()}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'seasonal news test club',
        leaderId: user.id,
      },
    });
    clubIds.push(club.id);
    const show = (label, data) =>
      prisma.show.create({
        data: {
          name: `${prefix} ${label}`,
          discipline: 'Dressage',
          entryFee: 0,
          levelMin: 1,
          levelMax: 999,
          prize: 0,
          status: 'open',
          openDate: openedAt,
          closeDate: closesAt,
          runDate: closesAt,
          ...data,
        },
      });
    await show('player ridden show', { showType: 'ridden', createdByUserId: user.id });
    await show('player parade', { showType: 'parade', createdByUserId: user.id });
    await show('club parade', {
      showType: 'parade',
      createdByClubId: club.id,
      createdByUserId: user.id,
    });
    await show('weekly conformation', { showType: 'conformation' });

    for (const now of [openedAt, at('2037-01-07T05:04:00.000Z'), closesAt]) {
      await run(now);
    }
    expect(await titles()).toEqual([]);
  });

  it('a set that was cancelled gets no reminder and no closing post', async () => {
    await makeTheme();
    await run(openedAt);
    await prisma.show.updateMany({
      where: { name: { startsWith: prefix } },
      data: { status: 'cancelled' },
    });
    await run(at('2037-01-07T05:04:00.000Z'));
    await run(at('2037-01-08T06:04:00.000Z'));
    expect(await titles()).toEqual([`The ${themeName} Parades are open`]);
  });
});

describe('a week in which the clocks change names the right day', () => {
  it('in November, when the set closes late on the evening of the seventh day', async () => {
    await makeTheme({ monthKey: '2037-11' });
    // 00:04 Eastern (EDT) on Sunday November 1; seven days later is 23:04 EST on the 7th.
    await run(at('2037-11-01T04:04:00.000Z'));
    expect((await seasonalNews())[0].body).toBe('Enter by Saturday, November 7.');
    await run(at('2037-11-07T04:04:00.000Z'));
    expect(await titles()).toHaveLength(1);

    // 00:04 Eastern on Saturday November 7.
    await run(at('2037-11-07T05:04:00.000Z'));
    expect((await seasonalNews())[1].body).toBe('Entries close tonight.');
    const feed = await listPublishedNews({ now: at('2037-11-07T05:04:00.000Z') });
    expect(feed.ahead.find(item => item.title === `The ${themeName} Parades are open`)).toMatchObject({
      lastGameDate: '2037-11-07',
    });
  });

  it('in March, when the set closes an hour further past midnight', async () => {
    await makeTheme({ monthKey: '2037-03' });
    // 00:04 EST on Thursday March 5; seven days later is 01:04 EDT on the 12th.
    await run(at('2037-03-05T05:04:00.000Z'));
    expect((await seasonalNews())[0].body).toBe('Enter by Wednesday, March 11.');
    await run(at('2037-03-11T04:04:00.000Z'));
    expect((await seasonalNews())[1].body).toBe('Entries close tonight.');
  });
});

// Equoria-4m2ca.13: Time Back moves the closing date of open shows only, after the set opened.
const threeTitles = [
  `The ${themeName} Parades are open`,
  `Last call for the ${themeName} Parades`,
  `Entries are closed for the ${themeName} Parades`,
];

async function moveOpenParades(days) {
  const moved = new Date(closesAt.getTime() + days * 24 * 60 * 60 * 1000);
  await prisma.show.updateMany({
    where: { name: { contains: prefix }, status: 'open' },
    data: { closeDate: moved, runDate: moved },
  });
}

async function runEach(...instants) {
  for (const instant of instants) {
    await run(at(instant));
  }
}

describe('closing dates moved after the set opened', () => {
  it('with one Parade cancelled, follows the ones still open', async () => {
    await makeTheme();
    await run(openedAt);
    const first = await prisma.show.findFirst({ where: { name: { contains: prefix } } });
    await prisma.show.update({ where: { id: first.id }, data: { status: 'cancelled' } });
    await moveOpenParades(2);

    // The old last day of entry and the old close: nothing is due.
    await runEach('2037-01-07T05:04:00.000Z', '2037-01-08T06:04:00.000Z');
    expect(await titles()).toEqual(threeTitles.slice(0, 1));

    await runEach('2037-01-09T05:04:00.000Z');
    expect(await titles()).toEqual(threeTitles.slice(0, 2));
    expect((await seasonalNews())[1].body).toBe('Entries close tonight.');

    await runEach('2037-01-10T06:04:00.000Z', '2037-01-11T06:04:00.000Z');
    expect(await titles()).toEqual(threeTitles);
  });

  it('by five days, still gets its last call and its closed post', async () => {
    await makeTheme();
    await run(openedAt);
    await moveOpenParades(5);

    await runEach('2037-01-07T05:04:00.000Z', '2037-01-08T06:04:00.000Z');
    expect(await titles()).toEqual(threeTitles.slice(0, 1));

    await runEach('2037-01-12T05:04:00.000Z', '2037-01-13T06:04:00.000Z', '2037-01-14T06:04:00.000Z');
    expect(await titles()).toEqual(threeTitles);
    expect((await seasonalNews())[1].body).toBe('Entries close tonight.');
  });

  it('by one day soon after opening, does not announce the opening a second time', async () => {
    await makeTheme();
    await run(openedAt);
    await moveOpenParades(1);

    await runEach('2037-01-02T05:04:00.000Z');
    expect(await titles()).toEqual(threeTitles.slice(0, 1));

    await runEach('2037-01-08T05:04:00.000Z', '2037-01-09T06:04:00.000Z');
    expect(await titles()).toEqual(threeTitles);
  });
});

describe("a failed opening of the new month's Parades", () => {
  it('still posts what a set that is open is due, and the run fails', async () => {
    await makeTheme();
    // Opened on January 28, so it closes at 00:04 Eastern on February 4.
    await run(at('2037-01-28T05:04:00.000Z'));
    await makeTheme({
      monthKey: '2037-02',
      name: `${prefix} Thaw`,
      paradeDisciplines: ['Not A Discipline'],
    });

    await expect(run(at('2037-02-03T05:04:00.000Z'))).rejects.toThrow('Invalid discipline');
    expect(await titles()).toEqual(threeTitles.slice(0, 2));
  });
});
