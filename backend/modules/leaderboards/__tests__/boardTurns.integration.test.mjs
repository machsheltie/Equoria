/**
 * Turning a leaderboard by place (Equoria-yaagy.1):
 * GET /api/v1/leaderboards/boards/:board?from=<place>&take=<1 to 50> starts at any place
 * and always carries the champions, places 1 to 3. Turns are cut from cached blocks of 100
 * places. Without `from` the reply is the page it always was.
 *
 * Real Express app, real auth, real Prisma, real database. The Friends view holds only the
 * fixture players' horses, so its boards are compared whole.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow, remove } from '../../../__tests__/helpers/friendFixtures.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');
const picture = '/images/breeds/american_saddlebred/bloodbay.webp';

const cleanup = createCleanupTracker();
const horseIds = [];
const clubIds = [];
let f;

const ask = (viewer, query, board = 'horseEarnings') =>
  request(app)
    .get(`/api/v1/leaderboards/boards/${board}?${query}`)
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${viewer.token}`);

/** The reply to `viewer`, which must be a 200 that no browser or proxy may keep. */
const reply = async (viewer, query, board) => {
  const res = await ask(viewer, query, board);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  expect(res.headers['cache-control']).toContain('no-store');
  return res.body.data;
};
const friendsReply = (viewer, query, board) => reply(viewer, `scope=friends&${query}`, board);

const ranksOf = entries => entries.map(entry => entry.rank);
const horsesOf = entries => entries.map(entry => entry.horseId);
const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** `count` horses, best earner first, owned in turn by `owners`. */
const stable = async (label, owners, count) => {
  const made = [];
  for (let i = 0; i < count; i++) {
    const horse = await createTestHorse({
      name: `TestFixture-Turns-${label}-${i + 1}-${RUN}`,
      userId: owners[i % owners.length].id,
      totalEarnings: 1_000_000 - i * 10,
    });
    horseIds.push(horse.id);
    made.push(horse);
  }
  return made;
};
const earn = (horse, totalEarnings) => prisma.horse.update({ where: { id: horse.id }, data: { totalEarnings } });

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.club.deleteMany({ where: { id: { in: clubIds } } }), 'clubs');
  // Registers the players' own removal after the rows above; monthly totals go with them.
  f = friendFixtures('boardTurns', cleanup);
}, 60_000);

beforeEach(() => invalidateCachePattern('leaderboard:*'));

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('a board of 20 horses', () => {
  let me;
  let ann;
  let horses;

  beforeAll(async () => {
    [me, ann] = [await f.player(), await f.player()];
    await placeRow(me, ann, 'friends');
    horses = await stable('small', [me, ann], 20);
    await prisma.horse.update({ where: { id: horses[4].id }, data: { imageUrl: picture } });
    await prisma.horse.update({ where: { id: horses[5].id }, data: { imageUrl: null, breedId: null } });
  }, 120_000);

  it('from=4&take=11 gives places 4 to 14, the champions and the total', async () => {
    const data = await friendsReply(me, 'from=4&take=11');
    expect(Object.keys(data).sort()).toEqual(['champions', 'entries', 'friendCount', 'from', 'totalEntries']);
    expect([data.from, data.totalEntries, data.friendCount]).toEqual([4, 20, 1]);
    expect(ranksOf(data.champions)).toEqual([1, 2, 3]);
    expect(horsesOf(data.champions)).toEqual(horses.slice(0, 3).map(h => h.id));
    expect(ranksOf(data.entries)).toEqual(range(4, 14));
    expect(horsesOf(data.entries)).toEqual(horses.slice(3, 14).map(h => h.id));
    // Mine are the odd places, Ann's the even ones, on the stand as in the rows.
    for (const entry of [...data.champions, ...data.entries]) {
      expect([entry.rank, entry.isCurrentUser]).toEqual([entry.rank, entry.rank % 2 === 1]);
    }
  });

  it('a horse carries its picture and breed, and nothing else of the horse', async () => {
    const { champions, entries } = await friendsReply(me, 'from=4&take=11');
    for (const entry of [...champions, ...entries]) {
      expect(Object.keys(entry).sort()).toEqual([
        'breedName',
        'horseId',
        'horseName',
        'imageUrl',
        'isCurrentUser',
        'ownerId',
        'ownerName',
        'primaryStat',
        'rank',
        'secondaryStats',
      ]);
    }
    expect(champions[0]).toMatchObject({ breedName: 'Thoroughbred', imageUrl: '/images/samplehorse.JPG' });
    expect(entries[1]).toMatchObject({ rank: 5, breedName: 'Thoroughbred', imageUrl: picture });
    expect(entries[2]).toMatchObject({ rank: 6, breedName: null, imageUrl: null });
  });

  it('turns on to the last place, then to an empty list with the true total', async () => {
    const { champions } = await friendsReply(me, 'from=4&take=11');
    const last = await friendsReply(me, 'from=15&take=11');
    expect(ranksOf(last.entries)).toEqual(range(15, 20));
    expect(last.champions).toEqual(champions);
    for (const from of [21, 101, 5000, Number.MAX_SAFE_INTEGER]) {
      expect(await friendsReply(me, `from=${from}&take=11`)).toEqual({
        champions,
        from,
        entries: [],
        totalEntries: 20,
        friendCount: 1,
      });
    }
  });

  it('from=1 starts with the champions; without take a turn is up to 50 places', async () => {
    const data = await friendsReply(me, 'from=1');
    expect(ranksOf(data.entries)).toEqual(range(1, 20));
    expect(data.entries.slice(0, 3)).toEqual(data.champions);
  });

  it.each([
    'from=0',
    'from=-1',
    'from=1.5',
    'from=1e3',
    'from=four',
    'from=',
    'from=%204',
    'from=99999999999999999999',
    'from=4&from=5',
    'from[a]=4',
    'from=4&take=0',
    'from=4&take=51',
    'from=4&take=2.5',
    'from=4&take=',
    'from=4&take=5&take=6',
  ])('refuses %s', async query => {
    const res = await ask(me, query);
    expect([res.status, res.body.success]).toEqual([400, false]);
  });

  it('without from the page is what it was, take or not', async () => {
    const page = await friendsReply(me, 'limit=6&page=2');
    expect(Object.keys(page).sort()).toEqual(['currentPage', 'entries', 'friendCount', 'totalEntries', 'totalPages']);
    expect([page.currentPage, page.totalPages, page.totalEntries]).toEqual([2, 4, 20]);
    expect(ranksOf(page.entries)).toEqual(range(7, 12));
    expect(await friendsReply(me, 'limit=6&page=2&take=3')).toEqual(page);
    expect((await friendsReply(me, 'from=7&take=6')).entries).toEqual(page.entries);
  });

  it('the whole-game board turns like its own page, and Monthly is not Overall', async () => {
    const page = await reply(me, 'limit=14');
    const turn = await reply(me, 'from=4&take=11');
    expect(Object.keys(turn).sort()).toEqual(['champions', 'entries', 'from', 'totalEntries']);
    expect(turn.champions).toEqual(page.entries.slice(0, 3));
    expect(turn.entries).toEqual(page.entries.slice(3));
    expect(turn.totalEntries).toBe(page.totalEntries);
    expect(await friendsReply(me, 'from=4&take=11&period=monthly')).toEqual({
      champions: [],
      from: 4,
      entries: [],
      totalEntries: 0,
      friendCount: 1,
    });
  });

  it('every turn of a block is one moment, read once', async () => {
    const before = await friendsReply(me, 'from=4&take=11');
    await earn(horses[19], 2_000_000);
    try {
      const next = await friendsReply(me, 'from=15&take=11');
      expect(next.champions).toEqual(before.champions);
      expect(horsesOf(next.entries)).toEqual(horses.slice(14).map(h => h.id));
      await invalidateCachePattern('leaderboard:*');
      expect((await friendsReply(me, 'from=15&take=11')).champions[0].horseId).toBe(horses[19].id);
    } finally {
      await earn(horses[19], 1_000_000 - 190);
    }
  });
});

describe('a board of more than one block', () => {
  let cat;
  let dan;
  let eve;
  let horses;
  let dans;

  beforeAll(async () => {
    [cat, dan, eve] = [await f.player(), await f.player(), await f.player()];
    await placeRow(cat, dan, 'friends');
    await placeRow(eve, dan, 'friends');
    horses = await stable('large', [cat, dan], 112);
    dans = horses.filter((_, i) => i % 2 === 1);
  }, 120_000);

  it('a turn across two blocks has every place once', async () => {
    const data = await friendsReply(cat, 'from=95&take=11');
    expect(ranksOf(data.entries)).toEqual(range(95, 105));
    expect(horsesOf(data.entries)).toEqual(horses.slice(94, 105).map(h => h.id));
    expect(horsesOf(data.champions)).toEqual(horses.slice(0, 3).map(h => h.id));
    expect(data.totalEntries).toBe(112);
    const last = await friendsReply(cat, 'from=106&take=11');
    expect(ranksOf(last.entries)).toEqual(range(106, 112));
    expect(last.champions).toEqual(data.champions);
  });

  it('a horse that moved between the reads of two blocks is shown once', async () => {
    // Places 101 to 112 are read and kept; then place 101 takes the lead and 103 climbs to 98.
    await friendsReply(cat, 'limit=100&page=2');
    const [leader, climber] = [horses[100], horses[102]];
    await earn(leader, 2_000_000);
    await earn(climber, 1_000_000 - 955);
    try {
      const across = await friendsReply(cat, 'from=95&take=11');
      expect(across.champions[0].horseId).toBe(leader.id);
      expect(across.entries.find(e => e.horseId === climber.id).rank).toBe(98);
      expect(ranksOf(across.entries)).toEqual([95, 96, 97, 98, 99, 100, 102, 104, 105]);
      const shown = horsesOf([...across.champions, ...across.entries]);
      expect(new Set(shown).size).toBe(shown.length);
      // Also when the rows come from the second block alone.
      const second = await friendsReply(cat, 'from=101&take=11');
      expect(horsesOf(second.entries)).not.toContain(leader.id);
      expect(second.champions[0].horseId).toBe(leader.id);
    } finally {
      await earn(leader, 1_000_000 - 1000);
      await earn(climber, 1_000_000 - 1020);
    }
  });

  it('a Friends turn is one viewer’s own in every block, and a removal counts at once', async () => {
    const cats = await friendsReply(cat, 'from=101&take=11');
    expect(ranksOf(cats.entries)).toEqual(range(101, 111));
    // Eve has the very same friend list, and no horse.
    const eves = await friendsReply(eve, 'from=101&take=11');
    expect(horsesOf(eves.champions)).toEqual(dans.slice(0, 3).map(h => h.id));
    expect([eves.entries, eves.totalEntries]).toEqual([[], 56]);
    expect(await friendsReply(cat, 'from=101&take=11')).toEqual(cats);

    expect((await remove(cat, dan)).status).toBe(200);
    const alone = { champions: [], from: 101, entries: [], totalEntries: 0, friendCount: 0 };
    expect(await friendsReply(cat, 'from=101&take=11')).toEqual(alone);
    expect(await friendsReply(cat, 'from=1&take=11')).toEqual({ ...alone, from: 1 });
  });
});

describe('the club board', () => {
  it('has champions too, names no player, and marks the viewer’s club', async () => {
    const [xia, yan] = [await f.player(), await f.player()];
    const month = gameMonthKey();
    const clubs = [];
    for (const [i, leader] of [xia, yan].entries()) {
      const club = await prisma.club.create({
        data: {
          name: `TestFixture-Turns-club-${i}-${RUN}`,
          type: 'discipline',
          category: 'Dressage',
          description: 'board turns fixture',
          leaderId: leader.id,
          members: { create: [{ userId: leader.id, role: 'president' }] },
        },
      });
      clubIds.push(club.id);
      clubs.push(club);
      // Far more wins than any other fixture, so these are places 1 and 2.
      await prisma.playerMonthlyTotal.createMany({
        data: ['wins', 'shows'].map(category => ({
          month,
          category,
          playerId: leader.id,
          value: 20_000_000 - i * 1_000_000,
        })),
      });
    }

    const data = await reply(yan, 'from=2&take=1&period=monthly', 'clubWins');
    expect(Object.keys(data).sort()).toEqual(['champions', 'entries', 'from', 'totalEntries', 'yourClubs']);
    expect(data.champions.slice(0, 2).map(e => [e.rank, e.clubId, e.isCurrentUser])).toEqual([
      [1, clubs[0].id, false],
      [2, clubs[1].id, true],
    ]);
    expect(data.entries).toEqual([data.champions[1]]);
    expect(data.champions[0]).toEqual({
      rank: 1,
      ownerId: null,
      ownerName: null,
      primaryStat: 20_000_000,
      secondaryStats: {},
      clubId: clubs[0].id,
      clubName: clubs[0].name,
      clubCategory: 'Dressage',
      memberCount: 1,
      isCurrentUser: false,
    });
    expect(data.yourClubs).toEqual([{ clubId: clubs[1].id, clubName: clubs[1].name, rank: 2, wins: 19_000_000 }]);
  });
});
