/**
 * Weekly Conformation Shows opened before Show.weeklyConformationSlot existed get
 * their place in the week from the migration (Equoria-f9wan).
 *
 * Runs the migration's own backfill statement against the real test database in a
 * transaction that is always rolled back, so it changes no other suite's rows. The
 * weeks of 2036 belong to this file.
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestUser, cleanupTestData } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';

const migrationSql = readFileSync(
  new URL(
    '../../../../packages/database/prisma/migrations/20261222600000_show_weekly_conformation_slot/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const backfillStart = migrationSql.indexOf('WITH "opened"');
const backfillSql = migrationSql.slice(backfillStart, migrationSql.indexOf(';', backfillStart));

const fixturePrefix = 'TestFixture-f9wanBackfill';
const tag = randomBytes(4).toString('hex');
const gameHeld = { hostUserId: null, createdByUserId: null, createdByClubId: null };
// Monday March 3, 2036, 00:12 Eastern. Clocks go forward on Sunday March 9.
const monday = new Date('2036-03-03T05:12:00.000Z');
const weekName = (number, weekOf = 'March 3, 2036') => `Conformation Show ${number}, week of ${weekOf}`;

class RollBack extends Error {}

async function makeShow(name, data = {}) {
  const openDate = data.openDate ?? monday;
  const closeDate = sameGameClockDaysLater(openDate, 7);
  const show = await prisma.show.create({
    data: {
      ...gameHeld,
      name,
      showType: 'conformation',
      discipline: 'Conformation',
      levelMin: 1,
      levelMax: 999,
      entryFee: 0,
      prize: 0,
      status: 'open',
      openDate,
      closeDate,
      runDate: closeDate,
      createdAt: openDate,
      ...data,
    },
  });
  return show.id;
}

/** The slot each show has once the backfill has run. */
async function slotsAfterBackfill(ids) {
  let rows;
  await expect(
    prisma.$transaction(async tx => {
      await tx.$executeRawUnsafe(backfillSql);
      rows = await tx.show.findMany({
        where: { id: { in: ids } },
        select: { id: true, weeklyConformationSlot: true },
      });
      throw new RollBack();
    }),
  ).rejects.toBeInstanceOf(RollBack);
  const slots = new Map(rows.map(row => [row.id, row.weeklyConformationSlot]));
  return ids.map(id => slots.get(id));
}

const deleteShows = () =>
  prisma.show.deleteMany({
    where: { openDate: { gte: new Date('2036-01-01T05:00:00.000Z'), lt: new Date('2037-01-01T05:00:00.000Z') } },
  });

beforeEach(deleteShows);

afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(deleteShows, 'shows of 2036');
  cleanup.add(() => cleanupTestData(), 'cleanupTestData');
  await cleanup.run();
}, 60000);

describe('the backfill of weekly Conformation Shows already opened', () => {
  it("marks the game's shows, whatever their status, and one that took the (2) name", async () => {
    const ids = [
      await makeShow(weekName('One'), { status: 'cancelled' }),
      await makeShow(`${weekName('Two')} (2)`, { status: 'completed' }),
      // Opened late on the week's last evening, already Monday in UTC.
      await makeShow(weekName('One', 'October 27, 2036'), { openDate: new Date('2036-11-03T04:12:00.000Z') }),
      // Staff time-back moved the close two days later.
      await makeShow(weekName('Two', 'October 27, 2036'), {
        openDate: new Date('2036-10-27T04:12:00.000Z'),
        closeDate: new Date('2036-11-05T05:12:00.000Z'),
      }),
    ];

    expect(await slotsAfterBackfill(ids)).toEqual(['2036-03-03/1', '2036-03-03/2', '2036-10-27/1', '2036-10-27/2']);
  });

  it("leaves a player's or a club's show of the same name alone, and still marks the game's", async () => {
    const { user } = await createTestUser({
      username: `${fixturePrefix}-host-${tag}`,
      email: `${fixturePrefix}-host-${tag}@example.com`,
    });
    const ids = [
      await makeShow(weekName('One'), { hostUserId: user.id, createdByUserId: user.id }),
      await makeShow(`${weekName('One')} (2)`),
      await makeShow(weekName('Two'), { createdByClubId: 2147483000 }),
      await makeShow(`${weekName('Two')} (2)`, { createdByUserId: user.id }),
    ];

    expect(await slotsAfterBackfill(ids)).toEqual([null, '2036-03-03/1', null, null]);
  });

  it('leaves alone a game-held show that only looks like a weekly one', async () => {
    const ids = [
      await makeShow(weekName('One'), { showType: 'parade' }),
      await makeShow(weekName('Two', 'March 10, 2036')), // Opened in another week than its name says.
      await makeShow(`${weekName('One')} (1)`), // An ending the job never gives.
      await makeShow(`${weekName('One')} Extra`),
      await makeShow(weekName('Two'), { closeDate: new Date('2036-03-05T05:12:00.000Z') }),
      await makeShow(weekName('One', 'February 31, 2036'), { closeDate: null }),
    ];

    expect(await slotsAfterBackfill(ids)).toEqual(ids.map(() => null));
  });

  it('gives a renamed show no place: the one opened in its stead has it', async () => {
    const renamed = await makeShow(`${fixturePrefix}-Spring Classic-${tag}`);
    const replacement = await makeShow(weekName('One'), { openDate: new Date('2036-03-03T06:12:00.000Z') });

    expect(await slotsAfterBackfill([renamed, replacement])).toEqual([null, '2036-03-03/1']);
  });

  it('does not fail when two shows claim one place: the older keeps it', async () => {
    const older = await makeShow(`${weekName('One')} (2)`);
    const newer = await makeShow(weekName('One'));

    expect(await slotsAfterBackfill([older, newer])).toEqual(['2036-03-03/1', null]);
  });
});
