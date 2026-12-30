/**
 * @gameWideLock exclusive
 *
 * A monthly board asked for in December and read in January (Equoria-yaagy.6): the answer is
 * December's, and so is what is kept under December's key. The request really waits behind a
 * table lock while the month ends; only Date is set by hand.
 *
 * Real Express app, real auth, real Prisma, real database.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow } from '../../../__tests__/helpers/friendFixtures.mjs';
import { createBarrierClient } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;

const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
const clubIds = [];
cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
const f = friendFixtures('monthEnd', cleanup);

// Years ahead, so these two months hold no totals but the ones written here.
const newYear = () => new Date(`${new Date().getUTCFullYear() + 7}-01-01T05:00:00Z`);
const nearNewYear = body => nearMidnight(barrierClient, body, newYear);

const ask = (viewer, path) =>
  request(app)
    .get(`/api/v1/leaderboards/boards/${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`);

/** What the reply holds, which must be a 200. */
const dataOf = res => {
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  return res.body.data;
};

/** Monthly totals of `[player, December's value, January's value]`. */
const totals = ({ beforeMidnight, afterMidnight }, category, rows) =>
  prisma.playerMonthlyTotal.createMany({
    data: rows.flatMap(([{ id: playerId }, december, january]) => [
      { month: gameMonthKey(beforeMidnight), category, playerId, value: december },
      { month: gameMonthKey(afterMidnight), category, playerId, value: january },
    ]),
  });

const lockResults = tx => tx.$executeRaw`LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE`;
const lockFriendships = tx => tx.$executeRaw`LOCK TABLE "friendships" IN ACCESS EXCLUSIVE MODE`;

afterEach(async () => {
  await invalidateCachePattern('leaderboard:*');
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await cleanup.run();
  await barrierClient.$disconnect();
}, 120_000);

describe('a December request that is still waiting when January begins', () => {
  it(
    'gives December on a Friends board, and the next request January',
    nearNewYear(async night => {
      const [kim, lee] = [await f.player(), await f.player()];
      await placeRow(kim, lee, 'friends');
      await totals(night, 'xp', [[lee, 11, 22]]);
      const path = 'playerXp?period=monthly&scope=friends';
      const xp = res => dataOf(res).entries.map(entry => [entry.ownerId, entry.primaryStat]);

      // The friend list is read before the ranking, so the request waits there.
      expect(xp(await night.waitPastMidnight(lockFriendships, () => ask(kim, path)))).toEqual([[lee.id, 11]]);
      expect(xp(await ask(kim, path))).toEqual([[lee.id, 22]]);
    }),
  );

  it(
    'gives December in every block of a turn of the Everyone board, and the next request January',
    nearNewYear(async night => {
      const kim = await f.player();
      const crowd = await f.crowd(101);
      await totals(
        night,
        'xp',
        crowd.map((player, i) => [player, 1000 - i, 6000 - i]),
      );
      const path = 'playerXp?period=monthly&from=101&take=1';
      const xp = res => {
        const { champions, entries } = dataOf(res);
        return [champions[0].primaryStat, entries.map(entry => [entry.rank, entry.primaryStat])];
      };

      // Places 1 to 100 are being ranked while the year ends; place 101 is read after them.
      expect(xp(await night.waitPastMidnight(lockResults, () => ask(kim, path)))).toEqual([1000, [[101, 900]]]);
      expect(xp(await ask(kim, path))).toEqual([6000, [[101, 5900]]]);
    }),
  );

  it(
    'gives December for the club board and for the viewer’s own clubs, and the next request January',
    nearNewYear(async night => {
      const kim = await f.player();
      const club = await prisma.club.create({
        data: {
          name: `TestFixture-MonthEnd-club-${randomBytes(6).toString('hex')}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'x',
          members: { create: [{ userId: kim.id }] },
        },
      });
      clubIds.push(club.id);
      await totals(night, 'shows', [[kim, 10, 10]]);
      await totals(night, 'wins', [[kim, 3, 8]]);
      const path = 'clubWins?period=monthly';
      const wins = res => {
        const { entries, yourClubs } = dataOf(res);
        return [entries.map(entry => [entry.clubId, entry.primaryStat]), yourClubs.map(own => [own.clubId, own.wins])];
      };

      // The board is read first and waits; the viewer's clubs are read after it.
      expect(wins(await night.waitPastMidnight(lockResults, () => ask(kim, path)))).toEqual([
        [[club.id, 3]],
        [[club.id, 3]],
      ]);
      expect(wins(await ask(kim, path))).toEqual([[[club.id, 8]], [[club.id, 8]]]);
    }),
  );
});
