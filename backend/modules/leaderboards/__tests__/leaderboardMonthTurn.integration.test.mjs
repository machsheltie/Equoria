/**
 * The game month is part of what a leaderboard answer is kept under (Equoria-yaagy.4, from the
 * blind review of Equoria-yaagy.2): at midnight Eastern on the 1st the monthly boards and the
 * own-horses list show the new month, however lately last month's was asked.
 *
 * Real Express app, real auth, real Prisma, real database. Only the clock is set.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow } from '../../../__tests__/helpers/friendFixtures.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');

// 23:59 on 31 January and 00:01 on 1 February, Eastern: two minutes apart, well inside the
// 300 seconds an answer is kept. No other suite writes totals for these months.
const lastMinute = new Date('2031-02-01T04:59:00.000Z');
const firstMinute = new Date('2031-02-01T05:01:00.000Z');

const allButDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

const cleanup = createCleanupTracker();
const horseIds = [];
let f;

const reply = async (viewer, path) => {
  const res = await request(app)
    .get(`/api/v1/leaderboards/boards/${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  return res.body.data;
};

/** The viewer's own places and the first three of the monthly earnings board, in one view. */
const monthlyView = async (viewer, scope) => {
  const mine = await reply(viewer, `horseEarnings/myHorses?period=monthly${scope}`);
  const board = await reply(viewer, `horseEarnings?from=1&take=3&period=monthly${scope}`);
  return {
    mine: mine.horses.map(h => [h.horseId, h.rank, h.primaryStat]),
    board: board.champions.map(h => [h.horseId, h.primaryStat]),
  };
};

const horse = async (label, owner) => {
  const made = await createTestHorse({
    name: `TestFixture-MonthTurn-${label}-${RUN}`,
    userId: owner.id,
  });
  horseIds.push(made.id);
  return made;
};

const earnings = (month, subject, value) => ({
  month,
  category: 'earnings',
  horseId: subject.id,
  value,
});

beforeAll(async () => {
  // Monthly totals go with their horses.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  // Registers the players' own removal after the rows above.
  f = friendFixtures('monthTurn', cleanup);
  await invalidateCachePattern('leaderboard:*');
}, 60_000);

afterEach(() => {
  jest.useRealTimers();
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('the turn of the game month', () => {
  it('shows the new month at once, though last month’s answer is still kept', async () => {
    // The players sign in by this clock too, so their tokens are good on both sides.
    jest.useFakeTimers({ now: lastMinute, doNotFake: allButDate });
    const [me, friend] = [await f.player(), await f.player()];
    await placeRow(me, friend, 'friends');
    const mine = await horse('mine', me);
    const theirs = await horse('theirs', friend);
    await prisma.horseMonthlyTotal.createMany({
      data: [
        earnings('2031-01', mine, 10),
        earnings('2031-01', theirs, 20),
        earnings('2031-02', mine, 200),
        earnings('2031-02', theirs, 100),
      ],
    });

    const views = ['', '&scope=friends'];
    const january = {
      mine: [[mine.id, 2, 10]],
      board: [
        [theirs.id, 20],
        [mine.id, 10],
      ],
    };
    for (const scope of views) {
      expect(await monthlyView(me, scope)).toEqual(january);
    }

    // The answers are kept: a January total that grows now does not show yet.
    await prisma.horseMonthlyTotal.updateMany({
      where: { month: '2031-01', horseId: mine.id },
      data: { value: 30 },
    });
    for (const scope of views) {
      expect(await monthlyView(me, scope)).toEqual(january);
    }

    jest.setSystemTime(firstMinute);
    for (const scope of views) {
      expect(await monthlyView(me, scope)).toEqual({
        mine: [[mine.id, 1, 200]],
        board: [
          [mine.id, 200],
          [theirs.id, 100],
        ],
      });
    }
  }, 60_000);
});
