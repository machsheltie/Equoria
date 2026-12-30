/**
 * @gameWideLock exclusive
 *
 * A sale and the leaderboards (Equoria-yaagy.2): the Friends answers show it at once, and one
 * reply of "My horses in the running" is from one moment even when a sale commits while it
 * is being read. A crowd that opens the lists or a board at once is all answered
 * (Equoria-yaagy.6). These cases hold the ranking on a lock of the results table, so this
 * file runs alone.
 *
 * Real Express app, real auth, real Prisma, real database.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow } from '../../../__tests__/helpers/friendFixtures.mjs';
import { clearAllCache, getCachedQuery, invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');

const cleanup = createCleanupTracker();
const horseIds = [];
let f;

const ask = (viewer, path) =>
  request(app)
    .get(`/api/v1/leaderboards/boards/${path}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`);

/** The reply to `viewer`, which must be a 200. */
const reply = async (viewer, path) => {
  const res = await ask(viewer, path);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  return res.body.data;
};
const mine = (viewer, query = '') => reply(viewer, `horseEarnings/myHorses?${query}`);
const friendsMine = viewer => mine(viewer, 'scope=friends');

const horse = async (label, owner, figures = {}) => {
  const made = await createTestHorse({ name: `TestFixture-Sale-${label}-${RUN}`, userId: owner.id, ...figures });
  horseIds.push(made.id);
  return made;
};
const change = (subject, data) => prisma.horse.update({ where: { id: subject.id }, data });

// The ranking statement begins so. Postgres shows only the first 1,024 bytes of a running
// statement, so a marker has to stand near its start.
const rankingStarts = '%WITH "gained" AS%';

/** Waits until a statement holding `marker` is queued behind this transaction's lock. */
const untilQueued = async (tx, marker) => {
  for (let tries = 0; tries < 400; tries++) {
    await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
    const [{ queued }] = await tx.$queryRaw`
      SELECT COUNT(*)::int AS "queued" FROM pg_stat_activity
      WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid)) AND query LIKE ${marker}`;
    if (queued > 0) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('the request never reached the ranking');
};

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  // Registers the players' own removal after the horses above.
  f = friendFixtures('sales', cleanup);
}, 60_000);

beforeEach(() => invalidateCachePattern('leaderboard:*'));

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('a sale', () => {
  it('a horse a friend sells to a stranger is gone from my places at once, a bought one is there', async () => {
    const [kim, lee, stranger] = [await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    const lees = await horse('lees', lee, { totalEarnings: 300 });
    await horse('kims', kim, { totalEarnings: 200 });
    const outsiders = await horse('outsiders', stranger, { totalEarnings: 500 });
    const standing = async () => (await friendsMine(kim)).horses.map(h => [h.rank, h.ahead && h.ahead.horseId]);
    expect(await standing()).toEqual([[2, lees.id]]);
    await change(lees, { userId: stranger.id });
    expect(await standing()).toEqual([[1, null]]);
    await change(outsiders, { userId: lee.id });
    expect(await standing()).toEqual([[2, outsiders.id]]);
  });

  it('the Friends board, page and turn, shows a sale at once and a horse’s new owner', async () => {
    const [kim, lee, max, stranger] = [await f.player(), await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    await placeRow(kim, max, 'friends');
    const lees = await horse('boardLees', lee, { totalEarnings: 300 });
    const kims = await horse('boardKims', kim, { totalEarnings: 200 });
    const rows = async query =>
      (await reply(kim, `horseEarnings?scope=friends${query}`)).entries.map(e => [e.horseId, e.ownerName]);
    const expectBoard = async expected =>
      expect([await rows(''), await rows('&from=1&take=5')]).toEqual([expected, expected]);

    await expectBoard([
      [lees.id, lee.username],
      [kims.id, kim.username],
    ]);
    await change(lees, { userId: max.id });
    await expectBoard([
      [lees.id, max.username],
      [kims.id, kim.username],
    ]);
    await change(lees, { userId: stranger.id });
    await expectBoard([[kims.id, kim.username]]);
    await change(lees, { userId: lee.id });
    await expectBoard([
      [lees.id, lee.username],
      [kims.id, kim.username],
    ]);
  });

  it.each([
    ['the whole game', ''],
    ['friends', 'scope=friends'],
  ])('%s: a sale committing while the list is read leaves it all from one moment', async (_name, query) => {
    const [kim, lee, stranger] = [await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    const going = await horse('going', kim, { totalEarnings: 300 });
    await horse('staying', kim, { totalEarnings: 100 });
    await horse('between', lee, { totalEarnings: 200 });
    const before = await mine(kim, query);
    expect(before.horses).toHaveLength(2);
    await invalidateCachePattern('leaderboard:*');

    // The ranking is held on a lock of the results table, after the request has read who
    // owns what and before it reads the places; the sale commits there.
    const { answer } = await prisma.$transaction(
      async tx => {
        await tx.$executeRawUnsafe('LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE');
        // Settled into a value, so a failed reply waits to be read below.
        const pending = mine(kim, query).then(
          data => ({ data }),
          error => ({ error }),
        );
        await untilQueued(tx, rankingStarts);
        await tx.horse.update({ where: { id: going.id }, data: { userId: stranger.id, totalEarnings: 9_000_000 } });
        return { answer: pending };
      },
      { timeout: 30_000 },
    );

    expect(await answer).toEqual({ data: before });
    const after = await mine(kim, query);
    expect(after.horses.map(h => h.horseId)).not.toContain(going.id);
    expect([after.total, after.notRanked]).toEqual([1, 0]);
  });

  it('has every Friends player board counted again, also those that go by who entered', async () => {
    const [kim, lee, stranger] = [await f.player({ xp: 40 }), await f.player({ xp: 30 }), await f.player()];
    await placeRow(kim, lee, 'friends');
    const going = await horse('kept', lee, { totalEarnings: 300 });
    const month = gameMonthKey();
    const counted = { month, playerId: lee.id };
    await prisma.playerMonthlyTotal.createMany({
      data: [
        { ...counted, category: 'wins', value: 5 },
        { ...counted, category: 'shows', value: 100 },
        { ...counted, category: 'earnings', value: 70 },
      ],
    });
    const lees = async path => {
      const { entries } = await reply(kim, `${path}&scope=friends`);
      return entries.find(entry => entry.ownerId === lee.id)?.primaryStat;
    };
    const boards = [
      ['playerXp?period=overall', 30, 35],
      ['playerWins?period=monthly', 5, 15],
      ['playerWinPercentage?period=monthly', 5, 13.6],
      ['playerEarnings?period=monthly', 70, 80],
    ];
    const read = () => Promise.all(boards.map(([path]) => lees(path)));
    const before = boards.map(([, value]) => value);
    expect(await read()).toEqual(before);
    expect(await lees('playerEarnings?period=overall')).toBe(300);

    // Every figure moves. The kept answers stand until the sale.
    await prisma.user.update({ where: { id: lee.id }, data: { xp: 35 } });
    await prisma.playerMonthlyTotal.updateMany({ where: counted, data: { value: { increment: 10 } } });
    expect(await read()).toEqual(before);
    await change(going, { userId: stranger.id });
    expect(await read()).toEqual(boards.map(([, , after]) => after));
    expect(await lees('playerEarnings?period=overall')).toBeUndefined();
  });

  // A result that names no entrant counts for the player who owns its horse.
  it('counts overall Friends wins again when a horse is sold, whether or not its result names an entrant', async () => {
    const [kim, lee, max] = [await f.player(), await f.player(), await f.player()];
    await placeRow(kim, lee, 'friends');
    await placeRow(kim, max, 'friends');
    const [entered, unnamed] = [await horse('entered', lee), await horse('unnamed', lee)];
    const late = await horse('late', kim);
    const show = await prisma.show.create({
      data: {
        name: `TestFixture-Sales-show-${RUN}`,
        discipline: 'Dressage',
        runDate: new Date(),
        prize: 0,
        entryFee: 0,
        levelMin: 1,
        levelMax: 10,
      },
    });
    const win = (subject, entrantUserId) => ({
      horseId: subject.id,
      entrantUserId,
      showId: show.id,
      showName: show.name,
      discipline: show.discipline,
      placement: 1,
      score: 100,
      runDate: show.runDate,
    });
    const wins = async () =>
      (await reply(kim, 'playerWins?scope=friends')).entries.map(entry => [entry.ownerId, entry.primaryStat]);
    try {
      await prisma.competitionResult.createMany({ data: [win(entered, lee.id), win(unnamed, null)] });
      expect(await wins()).toEqual([[lee.id, 2]]);
      // One more win: the kept answer stands until the sale.
      await prisma.competitionResult.create({ data: win(late, lee.id) });
      expect(await wins()).toEqual([[lee.id, 2]]);
      await change(entered, { userId: max.id });
      expect(await wins()).toEqual([[lee.id, 3]]);
      await change(unnamed, { userId: max.id });
      expect(await wins()).toEqual([
        [lee.id, 2],
        [max.id, 1],
      ]);
    } finally {
      await prisma.competitionResult.deleteMany({ where: { showId: show.id } });
      await prisma.show.delete({ where: { id: show.id } });
    }
  });
});

describe('a crowd at once', () => {
  /** While `work` runs, no ranking takes less than `ms`, as with hundreds of thousands of horses. */
  const withSlowRankings = async (ms, work) => {
    const client = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
    const state = { done: false };
    const holdOnce = held =>
      client.$transaction(
        async tx => {
          await tx.$executeRawUnsafe('LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE');
          held();
          await tx.$executeRawUnsafe(`SELECT pg_sleep(${ms / 1000})`);
        },
        { timeout: 30_000, maxWait: 30_000 },
      );
    let holding;
    await new Promise((resolve, reject) => {
      holding = (async () => {
        while (!state.done) {
          await holdOnce(resolve);
        }
      })();
      holding.catch(reject);
    });
    try {
      return await work();
    } finally {
      state.done = true;
      await holding;
      await client.$disconnect();
    }
  };

  const crowdOf = async size => {
    const players = [];
    for (let i = 0; i < size; i++) {
      players.push(await f.player());
    }
    return players;
  };

  it('60 lists opened at once are all answered, each with its own horse', async () => {
    const players = await crowdOf(60);
    const horses = [];
    for (const [i, player] of players.entries()) {
      horses.push(await horse(`crowd${i}`, player, { totalEarnings: 5000 - i }));
    }
    const answers = await withSlowRankings(700, () =>
      Promise.all(players.map(player => ask(player, 'horseEarnings/myHorses'))),
    );
    const refused = answers.filter(res => res.status !== 200).map(res => [res.status, res.body.message]);
    expect(refused).toEqual([]);
    expect(answers.map(res => res.body.data.horses.map(h => [h.horseId, h.primaryStat]))).toEqual(
      horses.map((made, i) => [[made.id, 5000 - i]]),
    );
    // Each place is the one the player gets alone.
    await invalidateCachePattern('leaderboard:*');
    for (const i of [0, 31, 59]) {
      expect(answers[i].body.data).toEqual(await mine(players[i]));
    }
  }, 120_000);

  it('60 players who open one board at once are all answered', async () => {
    const players = await crowdOf(60);
    const first = await horse('first', players[0], { totalEarnings: 2_000_000_000 });
    const answers = await withSlowRankings(700, () =>
      Promise.all(players.map(player => ask(player, 'horseEarnings?from=1&take=11'))),
    );
    expect(answers.filter(res => res.status !== 200).map(res => [res.status, res.body.message])).toEqual([]);
    expect(answers.map(({ body }) => [body.data.champions[0].horseId, body.data.champions[0].isCurrentUser])).toEqual(
      players.map((_, i) => [first.id, i === 0]),
    );
  }, 120_000);

  it('60 players who open the club board at once are all told their own clubs', async () => {
    const players = await crowdOf(60);
    const clubs = await prisma.club.createManyAndReturn({
      data: [0, 1].map(i => ({
        name: `TestFixture-Sale-club-${i}-${RUN}`,
        type: 'discipline',
        category: 'Dressage',
        description: 'x',
      })),
    });
    try {
      // The last player is in no club, the one before in both.
      const clubsOf = players.map((_, i) => (i === 59 ? [] : i === 58 ? clubs : [clubs[i % 2]]));
      await prisma.clubMembership.createMany({
        data: players.flatMap(({ id: userId }, i) => clubsOf[i].map(({ id: clubId }) => ({ userId, clubId }))),
      });
      const answers = await withSlowRankings(700, () =>
        Promise.all(players.map(player => ask(player, 'clubWins?from=1&take=11'))),
      );
      expect(answers.filter(res => res.status !== 200).map(res => [res.status, res.body.message])).toEqual([]);
      expect(answers.map(({ body }) => body.data.yourClubs)).toEqual(
        clubsOf.map(own => own.map(({ id, name }) => ({ clubId: id, clubName: name, rank: null, wins: 0 }))),
      );
    } finally {
      await prisma.club.deleteMany({ where: { id: { in: clubs.map(({ id }) => id) } } });
    }
  }, 120_000);

  it('a list asked for while another is being ranked has the sale made in between', async () => {
    const [kim, buyer] = await crowdOf(2);
    const sold = await horse('between', kim, { totalEarnings: 300 });
    const [kims, buyers] = await prisma
      .$transaction(
        async tx => {
          await tx.$executeRawUnsafe('LOCK TABLE "competition_results" IN ACCESS EXCLUSIVE MODE');
          const first = ask(kim, 'horseEarnings/myHorses').then(res => res);
          await untilQueued(tx, rankingStarts);
          await change(sold, { userId: buyer.id });
          const second = ask(buyer, 'horseEarnings/myHorses').then(res => res);
          await new Promise(resolve => setTimeout(resolve, 300));
          return [first, second];
        },
        { timeout: 30_000 },
      )
      .then(pending => Promise.all(pending));
    expect(kims.body.data.horses.map(h => h.horseId)).toEqual([sold.id]);
    expect(buyers.body.data.horses.map(h => h.horseId)).toEqual([sold.id]);
    expect(await mine(kim)).toEqual({ horses: [], total: 0, notRanked: 0 });
  });

  it('the lists of many players push no board out of the cache', async () => {
    const kim = await f.player();
    const leader = await horse('leader', kim, { totalEarnings: 2_000_000_000 });
    const top = async () => (await reply(kim, 'horseEarnings?from=1&take=1')).entries[0].primaryStat;
    await clearAllCache();
    expect(await top()).toBe(2_000_000_000);
    // The shared cache holds 1,000 answers and drops the oldest first, here the board.
    await Promise.all(
      Array.from({ length: 999 }, (_, i) => getCachedQuery(`leaderboard:filler:${i}`, async () => i, 300)),
    );
    await mine(kim);
    await change(leader, { totalEarnings: 1_999_999_999 });
    expect(await top()).toBe(2_000_000_000);
  });
});
