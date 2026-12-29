/**
 * The Head Admin is reminded on the 20th when next month has no published theme
 * (Equoria-4m2ca.2; owner ruling Q-DESK-588 A, Head Admin only).
 *
 * The real hourly job sends the notice. It is sent on the 20th, 21st or 22nd Eastern,
 * once for a month. Real database, no mocks. The months of 2038 and January 2039 used
 * here belong to this file.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { runSeasonalThemeParades } from '../../../../services/jobs/seasonalThemeParadesJob.mjs';

const prefix = 'TestFixture-4m2ca2';
const themeName = `${prefix} Thaw Fair`;
const uid = () => randomBytes(5).toString('hex');
const trigger = 'testfixture_4m2ca2_refuse_reminder';
const monthKeys = ['2038-03', '2038-04', '2039-01'];
const userIds = [];

// 00:04 Eastern on Saturday March 20, 2038 (EDT, UTC-4).
const the20th = new Date('2038-03-20T04:04:00.000Z');
const at = iso => new Date(iso);
const run = now => runSeasonalThemeParades({ now });

async function makeUser(role) {
  const tag = uid();
  const user = await prisma.user.create({
    data: {
      username: `${prefix}-${tag}`.slice(0, 30),
      email: `${prefix}-${tag}@test.local`,
      password: 'irrelevant-hash',
      firstName: 'Theme',
      lastName: 'Reminder',
      money: 0,
      role,
    },
  });
  userIds.push(user.id);
  return user;
}

const makeTheme = (monthKey, data = {}) =>
  prisma.seasonalTheme.create({
    data: { monthKey, name: themeName, status: 'published', publishedAt: new Date(), ...data },
  });

const reminders = user =>
  prisma.notification.findMany({
    where: { userId: user.id, type: 'themeReminder' },
    orderBy: { createdAt: 'asc' },
  });
const monthsAsked = async user => (await reminders(user)).map(notice => notice.payload.monthKey);

async function dropTrigger() {
  await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${trigger} ON "Notification"`);
  await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${trigger}()`);
}

async function clearFixtures() {
  await dropTrigger();
  // Every Head Admin in the database is reminded, not only this file's.
  for (const monthKey of monthKeys) {
    await prisma.notification.deleteMany({
      where: { type: 'themeReminder', payload: { path: ['monthKey'], equals: monthKey } },
    });
  }
  await prisma.newsItem.deleteMany({ where: { title: { contains: prefix } } });
  await prisma.show.deleteMany({ where: { name: { contains: prefix } } });
  await prisma.seasonalTheme.deleteMany({ where: { name: { contains: prefix } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  userIds.length = 0;
}

beforeEach(clearFixtures);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearFixtures, 'trigger, notices, news, shows, themes and users');
  await cleanup.run();
}, 60000);

describe('next month has no published theme', () => {
  it('tells each Head Admin on the 20th when there is no theme at all', async () => {
    const first = await makeUser('owner');
    const second = await makeUser('owner');
    await run(the20th);
    for (const owner of [first, second]) {
      const sent = await reminders(owner);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ isRead: false, payload: { monthKey: '2038-04' } });
    }
  });

  it('counts a draft as not published', async () => {
    const owner = await makeUser('owner');
    await makeTheme('2038-04', { status: 'draft', publishedAt: null });
    await run(the20th);
    expect(await monthsAsked(owner)).toEqual(['2038-04']);
  });

  it('says nothing when the theme is published', async () => {
    const owner = await makeUser('owner');
    await makeTheme('2038-04');
    await run(the20th);
    expect(await reminders(owner)).toEqual([]);
  });

  it('asks once, whatever the hour or day, even after the notice was read', async () => {
    const owner = await makeUser('owner');
    await run(the20th);
    await run(at('2038-03-20T05:04:00.000Z'));
    await prisma.notification.updateMany({ where: { userId: owner.id }, data: { isRead: true } });
    await run(at('2038-03-21T04:04:00.000Z'));
    await run(at('2038-03-22T04:04:00.000Z'));
    expect(await monthsAsked(owner)).toEqual(['2038-04']);
  });

  it('asks again for the following month', async () => {
    const owner = await makeUser('owner');
    await run(at('2038-02-20T05:04:00.000Z'));
    await run(the20th);
    expect(await monthsAsked(owner)).toEqual(['2038-03', '2038-04']);
    await prisma.notification.deleteMany({ where: { userId: owner.id } });
  });

  it('asks about January on December 20', async () => {
    const owner = await makeUser('owner');
    await run(at('2038-12-20T05:04:00.000Z'));
    expect(await monthsAsked(owner)).toEqual(['2039-01']);
  });

  it('tells no Admin, moderator or player', async () => {
    const others = [await makeUser('admin'), await makeUser('moderator'), await makeUser('user')];
    await run(the20th);
    for (const other of others) {
      expect(await reminders(other)).toEqual([]);
    }
  });
});

describe('only the 20th, 21st and 22nd, by the Eastern clock', () => {
  it.each([
    // 23:04 Eastern on the 19th, already the 20th in UTC.
    ['late on the 19th', '2038-03-20T03:04:00.000Z'],
    ['the 23rd', '2038-03-23T04:04:00.000Z'],
  ])('sends nothing %s', async (_label, instant) => {
    const owner = await makeUser('owner');
    await run(at(instant));
    expect(await reminders(owner)).toEqual([]);
  });

  it('still sends late on the 22nd, when the earlier runs were missed', async () => {
    const owner = await makeUser('owner');
    // 23:04 Eastern on the 22nd, already the 23rd in UTC.
    await run(at('2038-03-23T03:04:00.000Z'));
    expect(await monthsAsked(owner)).toEqual(['2038-04']);
  });
});

describe('a reminder that fails', () => {
  it('holds back neither the Parades nor the News, and the run fails', async () => {
    const owner = await makeUser('owner');
    await makeTheme('2038-03', { paradeDisciplines: ['Dressage', 'Racing'], paradeEntryFee: 40 });
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION ${trigger}() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'theme reminder refused by the test'; END;
      $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${trigger} BEFORE INSERT ON "Notification"
      FOR EACH ROW WHEN (NEW.type = 'themeReminder')
      EXECUTE FUNCTION ${trigger}()`);

    // The message, not toThrow: the database client's error comes from outside the test's realm.
    await expect(run(the20th)).rejects.toMatchObject({
      message: expect.stringContaining('theme reminder refused by the test'),
    });
    expect(await reminders(owner)).toEqual([]);
    expect(await prisma.show.count({ where: { name: { startsWith: themeName } } })).toBe(2);
    expect(await prisma.newsItem.count({ where: { title: { contains: themeName } } })).toBe(1);

    await dropTrigger();
    await run(the20th);
    expect(await monthsAsked(owner)).toEqual(['2038-04']);
  }, 60_000);
});
