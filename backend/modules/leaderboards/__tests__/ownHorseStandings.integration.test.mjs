/**
 * "My horses in the running" (Equoria-yaagy.2):
 * GET /api/v1/leaderboards/boards/:board/myHorses gives the signed-in player's own horses
 * with their places on a horse board, and how far the horse one place higher is ahead.
 *
 * Every place is held against the board itself, GET /boards/:board, read turn by turn.
 * Real Express app, real auth, real Prisma, real database. The Friends view holds only the
 * fixture players' horses, so its places are also given as exact numbers.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow, remove } from '../../../__tests__/helpers/friendFixtures.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');
const jumping = encodeURIComponent('Show Jumping');

const cleanup = createCleanupTracker();
const horseIds = [];
const showIds = [];
let f;

const ask = (viewer, path) => {
  const call = request(app).get(`/api/v1/leaderboards/boards/${path}`).set('Origin', ORIGIN);
  return viewer ? call.set('Authorization', `Bearer ${viewer.token}`) : call;
};

/** The reply to `viewer`, which must be a 200 that no browser or proxy may keep. */
const reply = async (viewer, path) => {
  const res = await ask(viewer, path);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  expect(res.headers['cache-control']).toContain('no-store');
  return res.body.data;
};
const mine = (viewer, query = '', board = 'horseEarnings') => reply(viewer, `${board}/myHorses?${query}`);
const friendsMine = (viewer, query = '', board) => mine(viewer, `scope=friends&${query}`, board);

/** Every entry of a board, first to last, as its own page shows them. */
const wholeBoard = async (viewer, board, query) => {
  const all = [];
  for (;;) {
    const turn = await reply(viewer, `${board}?from=${all.length + 1}&take=50&${query}`);
    if (turn.entries.length === 0) {
      expect(all).toHaveLength(turn.totalEntries);
      return all;
    }
    all.push(...turn.entries);
  }
};

const shareOf = ({ secondaryStats: { wins, totalCompetitions } }) => wins / totalCompetitions;

/** What the list must be, worked out from the entries the board shows. */
const fromBoard = (entries, board) =>
  entries.flatMap(({ horseId, horseName, rank, primaryStat, secondaryStats, isCurrentUser }, i) => {
    if (!isCurrentUser) {
      return [];
    }
    const next = entries[i - 1];
    let difference = next && next.primaryStat - primaryStat;
    if (next && board === 'horseWinPercentage') {
      const exact = shareOf(next) - shareOf(entries[i]);
      difference = Math.round(exact * 1000) / 10;
      if (difference === 0 && exact > 0) {
        difference = 'less than 0.1';
      }
    }
    const ahead = next ? { horseId: next.horseId, horseName: next.horseName, difference } : null;
    return [{ horseId, horseName, rank, primaryStat, secondaryStats, ahead }];
  });

const horse = async (label, owner, figures = {}) => {
  const made = await createTestHorse({
    name: `TestFixture-Mine-${label}-${RUN}`,
    userId: owner.id,
    ...figures,
  });
  horseIds.push(made.id);
  return made;
};
const change = (subject, data) => prisma.horse.update({ where: { id: subject.id }, data });

const makeShows = async rows => {
  const shows = await prisma.show.createManyAndReturn({
    data: rows.map(([label, discipline, state = {}]) => ({
      name: `TestFixture-Mine-show-${label}-${RUN}`,
      discipline,
      runDate: new Date(),
      prize: 0,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
      ...state,
    })),
    select: { id: true, name: true, discipline: true },
  });
  showIds.push(...shows.map(show => show.id));
  return shows;
};
const resultRow = (show, subject, entrant, placement, fields = {}) => ({
  horseId: subject.id,
  entrantUserId: entrant.id,
  showId: show.id,
  showName: show.name,
  discipline: show.discipline,
  placement,
  prizeWon: 0,
  score: 100,
  runDate: new Date(),
  ...fields,
});
const monthly = (subject, values) =>
  prisma.horseMonthlyTotal.createMany({
    data: Object.entries(values).map(([category, value]) => ({
      month: gameMonthKey(),
      category,
      horseId: subject.id,
      value,
    })),
  });

beforeAll(async () => {
  // Results and monthly totals go with their horses.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  // Registers the players' own removal after the rows above.
  f = friendFixtures('ownHorses', cleanup);
}, 60_000);

beforeEach(() => invalidateCachePattern('leaderboard:*'));

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('twelve horses of two friends, three of them mine', () => {
  let me;
  let ann;
  let eve;
  let horses;
  const earnings = i => 100_000 - i * 1000 - i * i;

  beforeAll(async () => {
    [me, ann, eve] = [await f.player(), await f.player(), await f.player()];
    const stranger = await f.player();
    await placeRow(me, ann, 'friends');
    await placeRow(eve, ann, 'friends');

    const shows = await makeShows(Array.from({ length: 112 }, (_, i) => [i, i < 60 ? 'Dressage' : 'Show Jumping']));

    // Mine are places 1, 5 and 9 by earnings. The other figures put the twelve in other
    // orders, some of them level by wins, and one horse of mine has no Dressage win.
    horses = [];
    for (let i = 0; i < 12; i++) {
      const owner = i % 4 === 0 ? me : ann;
      const dressageWins = (i * 5) % 12;
      const jumpingWins = 12 + Math.floor(((i * 7) % 12) / 2) - dressageWins + (i % 2);
      const made = await horse(`h${i}`, owner, {
        totalEarnings: earnings(i),
        horseXp: 500 + ((i * 5) % 12) * 7,
      });
      horses.push(made);
      const won = s => s < dressageWins || (s >= 60 && s < 60 + jumpingWins);
      await prisma.competitionResult.createMany({
        data: shows.slice(0, 100 + i).map((show, s) => resultRow(show, made, owner, won(s) ? 1 : 2)),
      });
      const m = (i * 5 + 3) % 12;
      await monthly(made, {
        points: 10 + m * 3,
        earnings: 900 + ((i * 7) % 12) * 11,
        wins: 20 + Math.floor(m / 2),
        shows: 100 + m,
        [disciplineWinsCategory('Dressage')]: 1 + Math.floor(m / 3),
        [disciplineWinsCategory('Show Jumping')]: 1 + ((i * 7) % 12),
      });
    }
    // A stranger's horse ahead of all, and a horse of mine that has done nothing.
    const leader = await horse('leader', stranger, { totalEarnings: 2_000_000, horseXp: 90_000 });
    await monthly(leader, { points: 9000, earnings: 90_000 });
    await horse('novice', me);
  }, 120_000);

  it('places 1, 5 and 9 of 12, each with the horse ahead and the difference', async () => {
    const stood = (i, ahead) => ({
      horseId: horses[i].id,
      horseName: horses[i].name,
      rank: i + 1,
      primaryStat: earnings(i),
      secondaryStats: {},
      ahead,
    });
    const behind = i => ({
      horseId: horses[i - 1].id,
      horseName: horses[i - 1].name,
      difference: earnings(i - 1) - earnings(i),
    });
    const data = await friendsMine(me);
    // The whole reply: nothing else of my horses, and no owner of the horse ahead.
    expect(data).toEqual({
      horses: [stood(0, null), stood(4, behind(4)), stood(8, behind(8))],
      total: 3,
      notRanked: 1,
    });
    expect(data.horses).toEqual(fromBoard(await wholeBoard(me, 'horseEarnings', 'scope=friends'), 'horseEarnings'));
  });

  const boards = [
    ['horsePoints', ''],
    ['horseEarnings', ''],
    ['horseWins', ''],
    ['horseWinPercentage', ''],
    ['discipline', '&discipline=Dressage'],
    ['discipline', `&discipline=${jumping}`],
  ];
  const variants = boards.flatMap(([board, discipline]) =>
    ['overall', 'monthly'].flatMap(period =>
      ['everyone', 'friends'].map(scope => [board, `period=${period}&scope=${scope}${discipline}`]),
    ),
  );

  it.each(variants)('%s %s: every place is the board’s own', async (board, query) => {
    const expected = fromBoard(await wholeBoard(me, board, query), board);
    const noDressageWin = query.includes('overall') && query.includes('discipline=Dressage');
    expect(expected).toHaveLength(noDressageWin ? 2 : 3);
    expect(await mine(me, query, board)).toEqual({
      horses: expected,
      total: expected.length,
      notRanked: 4 - expected.length,
    });
  });

  it('a Friends place counts the group alone, an Everyone place the whole game', async () => {
    expect((await friendsMine(me)).horses[0]).toMatchObject({ rank: 1, ahead: null });
    const [first] = (await mine(me)).horses;
    expect(first.horseId).toBe(horses[0].id);
    expect(first.rank).toBeGreaterThan(1);
    expect(first.ahead).not.toBeNull();
  });

  it('two viewers with the same friend list are never served each other’s horses', async () => {
    // Behind Ann's best two, and level with the second, which has the lower id.
    const eves = await horse('eves', eve, { totalEarnings: earnings(2) });
    const mines = await friendsMine(me);
    const seen = await friendsMine(eve);
    expect(seen.horses.map(h => [h.horseId, h.rank, h.ahead])).toEqual([
      [eves.id, 3, { horseId: horses[2].id, horseName: horses[2].name, difference: 0 }],
    ]);
    expect([seen.total, seen.notRanked]).toEqual([1, 0]);
    expect(await friendsMine(me)).toEqual(mines);
    // No parameter names another player.
    expect(await friendsMine(eve, `userId=${me.id}&playerId=${me.id}&ownerId=${me.id}`)).toEqual(seen);

    // The same horses and the same friends on both sides of a sale, so only the player's
    // name tells the two cached answers apart (Codex yaagy.2-r1).
    const [seller, buyer, friend] = [await f.player(), await f.player(), await f.player()];
    await placeRow(seller, friend, 'friends');
    await placeRow(buyer, friend, 'friends');
    const moving = await horse('moving', seller, { totalEarnings: 10 });
    const views = ['', 'scope=friends'];
    for (const view of views) {
      expect((await mine(seller, view)).horses.map(h => [h.horseId, h.primaryStat])).toEqual([[moving.id, 10]]);
    }
    await change(moving, { userId: buyer.id, totalEarnings: 20 });
    for (const view of views) {
      expect((await mine(buyer, view)).horses.map(h => [h.horseId, h.primaryStat])).toEqual([[moving.id, 20]]);
      expect(await mine(seller, view)).toEqual({ horses: [], total: 0, notRanked: 0 });
    }
  });

  it('a player with no horse, and one whose horses are not on the board', async () => {
    const [none, some] = [await f.player(), await f.player()];
    await horse('idle', some);
    expect(await mine(none)).toEqual({ horses: [], total: 0, notRanked: 0 });
    expect(await mine(some)).toEqual({ horses: [], total: 0, notRanked: 1 });
  });

  it('a removal counts at once, and with no friend there is no board of one', async () => {
    const [xia, yan, zed] = [await f.player(), await f.player(), await f.player()];
    await placeRow(xia, yan, 'friends');
    await placeRow(xia, zed, 'friends');
    const xias = await horse('xias', xia, { totalEarnings: 100 });
    await horse('yans', yan, { totalEarnings: 300 });
    const zeds = await horse('zeds', zed, { totalEarnings: 200 });
    const placed = async () => (await friendsMine(xia)).horses.map(h => [h.horseId, h.rank, h.ahead]);
    const behindZeds = { horseId: zeds.id, horseName: zeds.name, difference: 100 };
    expect(await placed()).toEqual([[xias.id, 3, behindZeds]]);
    expect((await remove(xia, yan)).status).toBe(200);
    expect(await placed()).toEqual([[xias.id, 2, behindZeds]]);
    expect((await remove(xia, zed)).status).toBe(200);
    expect(await friendsMine(xia)).toEqual({ horses: [], total: 0, notRanked: 1 });
    // The whole game still has the other two ahead.
    const [whole] = (await mine(xia)).horses;
    expect(whole.rank).toBeGreaterThan(2);
  });

  it('is kept for a while, but a sold horse leaves and a bought one comes at once', async () => {
    const before = await friendsMine(me);
    await change(horses[8], { totalEarnings: 5_000_000 });
    try {
      expect(await friendsMine(me)).toEqual(before);
      await change(horses[4], { userId: ann.id });
      await change(horses[5], { userId: me.id });
      const after = await friendsMine(me);
      expect(after.horses.map(h => [h.horseId, h.rank])).toEqual([
        [horses[8].id, 1],
        [horses[0].id, 2],
        [horses[5].id, 7],
      ]);
      expect([after.total, after.notRanked]).toEqual([3, 1]);
    } finally {
      await change(horses[4], { userId: me.id });
      await change(horses[5], { userId: ann.id });
      await change(horses[8], { totalEarnings: earnings(8) });
    }
  });

  it('a show still paying its placements is not counted until it has paid them all', async () => {
    const wins = () => friendsMine(me, 'period=monthly', 'horseWins');
    const before = [await friendsMine(me), await wins()];
    const subject = horses[8];
    const thisMonth = { month: gameMonthKey(), horseId: subject.id, category: { in: ['wins', 'shows'] } };
    const [show] = await makeShows([['paying', 'Dressage', { stagedOrdering: [], status: 'quarantined' }]]);
    // The first placement is paid: its result is written and the stored figures have grown.
    await prisma.competitionResult.create({
      data: resultRow(show, subject, me, 1, { prizeWon: 50_000, horsePointsAwarded: 30 }),
    });
    await change(subject, { totalEarnings: earnings(8) + 50_000 });
    await prisma.horseMonthlyTotal.updateMany({ where: thisMonth, data: { value: { increment: 1 } } });
    try {
      await invalidateCachePattern('leaderboard:*');
      expect([await friendsMine(me), await wins()]).toEqual(before);

      await prisma.show.update({
        where: { id: show.id },
        data: { stagedOrdering: Prisma.DbNull, status: 'completed' },
      });
      await invalidateCachePattern('leaderboard:*');
      expect((await friendsMine(me)).horses[0]).toMatchObject({
        horseId: subject.id,
        rank: 1,
        primaryStat: earnings(8) + 50_000,
      });
      const winsOf = list => list.horses.find(h => h.horseId === subject.id).primaryStat;
      expect(winsOf(await wins())).toBe(winsOf(before[1]) + 1);
    } finally {
      await prisma.competitionResult.deleteMany({ where: { showId: show.id } });
      await change(subject, { totalEarnings: earnings(8) });
      await prisma.horseMonthlyTotal.updateMany({ where: thisMonth, data: { value: { decrement: 1 } } });
    }
  });

  it.each([
    [400, 'playerXp'],
    [400, 'playerEarnings'],
    [400, 'playerWins'],
    [400, 'playerWinPercentage'],
    [400, 'clubWins'],
    [404, 'horseSpeed'],
    [404, 'constructor'],
  ])('answers %i for the board %s', async (status, board) => {
    const res = await ask(me, `${board}/myHorses`);
    expect([res.status, res.body.success]).toEqual([status, false]);
    // The game's own refusal, not the answer to an address that does not exist.
    expect(res.body.message).toBe(status === 404 ? 'Unknown leaderboard' : 'This leaderboard does not rank horses');
  });

  it.each([
    'horseEarnings/myHorses?period=weekly',
    'horseEarnings/myHorses?scope=club',
    'horseEarnings/myHorses?scope=friends&scope=everyone',
    'horseEarnings/myHorses?take=0',
    'horseEarnings/myHorses?take=31',
    'horseEarnings/myHorses?take=2.5',
    'horseEarnings/myHorses?take=',
    'horseEarnings/myHorses?take=3&take=4',
    'horseEarnings/myHorses?skip=-1',
    'horseEarnings/myHorses?skip=1.5',
    'horseEarnings/myHorses?skip=',
    'horseEarnings/myHorses?skip=three',
    'horseEarnings/myHorses?skip=99999999999999999999',
    'horseEarnings/myHorses?skip[a]=1',
    'discipline/myHorses',
    'discipline/myHorses?discipline=Knitting',
  ])('refuses %s', async path => {
    const res = await ask(me, path);
    expect([res.status, res.body.success]).toEqual([400, false]);
  });

  it('needs a signed-in player', async () => {
    expect((await ask(null, 'horseEarnings/myHorses')).status).toBe(401);
  });
});

describe('the win % difference', () => {
  it('is in points to one decimal, 0 when level, and never 0 when it is not', async () => {
    const [xia, yan] = [await f.player(), await f.player()];
    await placeRow(xia, yan, 'friends');
    // Wins and shows this month, best first.
    const records = [
      ['yans-a', yan, 7000, 10_000],
      ['xias-b', xia, 6880, 10_000], // 1.2 points behind
      ['xias-c', xia, 6878, 10_000], // 0.02 behind: both read 68.8
      ['yans-d', yan, 100, 200],
      ['xias-e', xia, 5000, 10_000], // level, from another record
    ];
    const made = [];
    for (const [label, owner, wins, shows] of records) {
      const subject = await horse(label, owner);
      await monthly(subject, { wins, shows });
      made.push(subject);
    }
    const { horses } = await friendsMine(xia, 'period=monthly', 'horseWinPercentage');
    expect(horses.map(h => [h.rank, h.primaryStat, h.ahead.horseId, h.ahead.difference])).toEqual([
      [2, 68.8, made[0].id, 1.2],
      [3, 68.8, made[1].id, 'less than 0.1'],
      [5, 50, made[3].id, 0],
    ]);
    expect(horses[0].secondaryStats).toEqual({ wins: 6880, totalCompetitions: 10_000, winRate: 68.8 });
  });

  // 70 of 100 leads 77 of 112 by exactly 1.25 points; subtracted as fractions it is a hair less.
  it('rounds a half up, worked from the wins and shows', async () => {
    const [xia, yan] = [await f.player(), await f.player()];
    await placeRow(xia, yan, 'friends');
    const leader = await horse('halfLead', yan);
    await monthly(leader, { wins: 70, shows: 100 });
    await monthly(await horse('halfBehind', xia), { wins: 77, shows: 112 });
    const { horses } = await friendsMine(xia, 'period=monthly', 'horseWinPercentage');
    expect(horses.map(h => h.ahead)).toEqual([{ horseId: leader.id, horseName: leader.name, difference: 1.3 }]);
  });
});

describe('a board of more than one block', () => {
  let cat;
  let horses;

  // Places 98 to 103 are level, across the edge of the board's blocks at 100.
  const earningsAt = place => {
    if (place < 98) {
      return 1_000_000 - place * 1000;
    }
    return place <= 103 ? 500_000 : 400_000 - place;
  };

  beforeAll(async () => {
    cat = await f.player();
    const dan = await f.player();
    await placeRow(cat, dan, 'friends');
    // Cat owns 40 of the 112: places 1 to 37, then 100, 101 and 112.
    horses = [];
    for (let place = 1; place <= 112; place++) {
      const owner = place <= 37 || [100, 101, 112].includes(place) ? cat : dan;
      horses.push(await horse(`large${place}`, owner, { totalEarnings: earningsAt(place) }));
    }
  }, 120_000);

  it('level horses at places 100 and 101 stand as the board has them', async () => {
    const { horses: last } = await friendsMine(cat, 'skip=37');
    const behind = (place, difference) => ({
      horseId: horses[place - 2].id,
      horseName: horses[place - 2].name,
      difference,
    });
    expect(last.map(h => [h.horseId, h.rank, h.primaryStat, h.ahead])).toEqual([
      [horses[99].id, 100, 500_000, behind(100, 0)],
      [horses[100].id, 101, 500_000, behind(101, 0)],
      [horses[111].id, 112, 399_888, behind(112, 1)],
    ]);
    // The last places of one block and the first of the next, as the board gives them.
    const across = await reply(cat, 'horseEarnings?scope=friends&from=98&take=6');
    expect(across.entries.map(e => [e.rank, e.horseId])).toEqual(horses.slice(97, 103).map((h, i) => [98 + i, h.id]));
    for (const scope of ['friends', 'everyone']) {
      const entries = await wholeBoard(cat, 'horseEarnings', `scope=${scope}`);
      expect((await mine(cat, `scope=${scope}&skip=37`)).horses).toEqual(fromBoard(entries, 'horseEarnings').slice(37));
    }
  });

  it('three at a time by default, thirty at most, best place first', async () => {
    const ranksOf = async query => {
      const { horses: shown, total, notRanked } = await friendsMine(cat, query);
      expect([total, notRanked]).toEqual([40, 0]);
      return shown.map(h => h.rank);
    };
    const range = (first, last) => Array.from({ length: last - first + 1 }, (_, i) => first + i);
    expect(await ranksOf('')).toEqual([1, 2, 3]);
    expect(await ranksOf('skip=3')).toEqual([4, 5, 6]);
    expect(await ranksOf('take=30')).toEqual(range(1, 30));
    expect(await ranksOf('take=30&skip=30')).toEqual([...range(31, 37), 100, 101, 112]);
    expect(await ranksOf('skip=39')).toEqual([112]);
    expect(await ranksOf('skip=40')).toEqual([]);
    expect(await ranksOf(`skip=${Number.MAX_SAFE_INTEGER}`)).toEqual([]);
  });

  it('every turn of the list comes from one ranking', async () => {
    expect((await friendsMine(cat)).horses.map(h => h.rank)).toEqual([1, 2, 3]);
    await change(horses[111], { totalEarnings: 3_000_000 });
    try {
      expect((await friendsMine(cat, 'skip=39')).horses.map(h => h.rank)).toEqual([112]);
      await invalidateCachePattern('leaderboard:*');
      expect((await friendsMine(cat)).horses[0].horseId).toBe(horses[111].id);
    } finally {
      await change(horses[111], { totalEarnings: earningsAt(112) });
    }
  });
});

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
        await untilQueued(tx, '%"aheadId"%');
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
});
