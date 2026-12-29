/**
 * The Friends view on the leaderboards (Equoria-korit.3, owner ruling Q-DESK-883):
 * GET /api/v1/leaderboards/boards/:board?scope=friends ranks only the viewer and their
 * friends. Horse boards rank the horses the group owns now. The cached page is one
 * viewer's own, and a removal or a block counts on the next request.
 *
 * Real Express app, real auth, real Prisma, real database. The friends boards hold only
 * the group, so they are compared whole, whatever else the database holds.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { friendFixtures, placeRow, remove, setBlock } from '../../../__tests__/helpers/friendFixtures.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { disciplineWinsCategory } from '../../../utils/monthlyTotals.mjs';
import { gameMonthKey } from '../../../utils/gameTime.mjs';

const ORIGIN = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const RUN = randomBytes(6).toString('hex');
const showCount = 100;

const cleanup = createCleanupTracker();
const horseIds = [];
let f;
let showIds = [];

const boardUrl = (name, query = '') =>
  `/api/v1/leaderboards/boards/${name}?limit=100${name === 'discipline' ? '&discipline=Dressage' : ''}${query}`;

const get = (url, viewer) => request(app).get(url).set('Origin', ORIGIN).set('Authorization', `Bearer ${viewer.token}`);

/** The whole reply to `viewer`, which must be a 200. */
const reply = async (viewer, name, query = '') => {
  const res = await get(boardUrl(name, query), viewer);
  expect({ status: res.status, message: res.body.message }).toEqual({ status: 200 });
  // No browser or proxy may keep it: the server's own cache is the only one.
  expect(res.headers['cache-control']).toContain('no-store');
  return res.body.data;
};

const friendsReply = (viewer, name, query = '') => reply(viewer, name, `&scope=friends${query}`);

const ownersOf = data => data.entries.map(entry => entry.ownerId);

const horse = async (label, owner, figures = {}) => {
  const made = await createTestHorse({
    name: `TestFixture-FrBoard-${label}-${RUN}`,
    userId: owner.id,
  });
  horseIds.push(made.id);
  return prisma.horse.update({ where: { id: made.id }, data: figures });
};

const horsePointsBoard = async viewer =>
  (await friendsReply(viewer, 'horsePoints')).entries.map(entry => entry.horseId);

/** 100 shows entered by `entrant`, the first `wins` of them won, all Dressage. */
const results = (subject, entrant, wins) =>
  showIds.map((showId, i) => ({
    horseId: subject.id,
    entrantUserId: entrant.id,
    showId,
    showName: `TestFixture-FrBoard-show-${i}-${RUN}`,
    discipline: 'Dressage',
    placement: i < wins ? 1 : 2,
    prizeWon: 0,
    score: 100,
    runDate: new Date(),
  }));

beforeAll(async () => {
  cleanup.add(() => prisma.horseMonthlyTotal.deleteMany({ where: { horseId: { in: horseIds } } }), 'horse totals');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { horseId: { in: horseIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  // Registers the players' own removal after the rows above.
  f = friendFixtures('frBoard', cleanup);

  showIds = (
    await prisma.show.createManyAndReturn({
      data: Array.from({ length: showCount }, (_, i) => ({
        name: `TestFixture-FrBoard-show-${i}-${RUN}`,
        discipline: 'Dressage',
        runDate: new Date(),
        prize: 0,
        entryFee: 0,
        levelMin: 1,
        levelMax: 10,
      })),
      select: { id: true },
    })
  ).map(show => show.id);
  await invalidateCachePattern('leaderboard:*');
}, 120_000);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 120_000);

describe('every board ranks only the viewer and their friends', () => {
  const players = {};
  const horses = {};

  beforeAll(async () => {
    // A stranger ahead on nearly everything, the viewer (me) and two friends.
    const xp = { stranger: 900, me: 300, ann: 500, bea: 100 };
    for (const [key, value] of Object.entries(xp)) {
      players[key] = await f.player({ xp: value });
    }
    const { stranger, me, ann, bea } = players;
    await placeRow(me, ann, 'friends');
    await placeRow(bea, me, 'friends');

    // Current owner, then points and earnings. `sold` was Ann's and is the stranger's now;
    // `bought` was the stranger's and is Bea's now.
    const made = {
      strangers: [stranger, 900, 1000],
      mine: [me, 30, 300],
      anns: [ann, 50, 500],
      beas: [bea, 10, 50],
      sold: [stranger, 800, 800],
      bought: [bea, 40, 60],
    };
    for (const [key, [owner, horseXp, totalEarnings]] of Object.entries(made)) {
      horses[key] = await horse(key, owner, { horseXp, totalEarnings });
    }
    // Who entered each horse's 100 shows, and how many it won.
    const entries = {
      strangers: [stranger, 90],
      mine: [me, 50],
      anns: [ann, 40],
      beas: [bea, 30],
      sold: [ann, 80],
      bought: [stranger, 20],
    };
    await prisma.competitionResult.createMany({
      data: Object.entries(entries).flatMap(([key, [entrant, wins]]) => results(horses[key], entrant, wins)),
    });

    const month = gameMonthKey();
    // Monthly figures: a tenth of the Overall ones, so a monthly board that read the
    // Overall tables would be seen; wins and shows as above.
    const playerFigures = {
      stranger: [90, 100, 110, 200],
      me: [30, 30, 50, 100],
      ann: [50, 50, 120, 200],
      bea: [10, 11, 30, 100],
    };
    await prisma.playerMonthlyTotal.createMany({
      data: Object.entries(playerFigures).flatMap(([key, values]) =>
        ['xp', 'earnings', 'wins', 'shows'].map((category, i) => ({
          month,
          category,
          playerId: players[key].id,
          value: values[i],
        })),
      ),
    });
    await prisma.horseMonthlyTotal.createMany({
      data: Object.entries(made).flatMap(([key, [, points, earnings]]) => {
        const wins = entries[key][1];
        const values = {
          points: points / 10,
          earnings: earnings / 10,
          wins,
          shows: 100,
          [disciplineWinsCategory('Dressage')]: wins,
        };
        return Object.entries(values).map(([category, value]) => ({
          month,
          category,
          horseId: horses[key].id,
          value,
        }));
      }),
    });
    await invalidateCachePattern('leaderboard:*');
  }, 120_000);

  // [subject, primary stat] in order: Overall, then Monthly.
  const playerBoards = {
    playerXp: [
      [
        ['ann', 500],
        ['me', 300],
        ['bea', 100],
      ],
      [
        ['ann', 50],
        ['me', 30],
        ['bea', 10],
      ],
    ],
    playerEarnings: [
      [
        ['ann', 500],
        ['me', 300],
        ['bea', 110],
      ],
      [
        ['ann', 50],
        ['me', 30],
        ['bea', 11],
      ],
    ],
    // By who entered: Ann keeps the wins of the horse she sold.
    playerWins: Array(2).fill([
      ['ann', 120],
      ['me', 50],
      ['bea', 30],
    ]),
    playerWinPercentage: Array(2).fill([
      ['ann', 60],
      ['me', 50],
      ['bea', 30],
    ]),
  };
  // By who owns the horse now: Bea's bought horse is in, the one Ann sold is not.
  const winningHorses = [
    ['mine', 50],
    ['anns', 40],
    ['beas', 30],
    ['bought', 20],
  ];
  const horseBoards = {
    horsePoints: [
      [
        ['anns', 50],
        ['bought', 40],
        ['mine', 30],
        ['beas', 10],
      ],
      [
        ['anns', 5],
        ['bought', 4],
        ['mine', 3],
        ['beas', 1],
      ],
    ],
    horseEarnings: [
      [
        ['anns', 500],
        ['mine', 300],
        ['bought', 60],
        ['beas', 50],
      ],
      [
        ['anns', 50],
        ['mine', 30],
        ['bought', 6],
        ['beas', 5],
      ],
    ],
    horseWins: Array(2).fill(winningHorses),
    horseWinPercentage: Array(2).fill(winningHorses),
    discipline: Array(2).fill(winningHorses),
  };

  const cases = boards =>
    Object.entries(boards).flatMap(([name, [overall, monthly]]) => [
      [name, 'overall', overall],
      [name, 'monthly', monthly],
    ]);

  it.each(cases(playerBoards))('%s %s: the group alone, placed 1st to 3rd', async (name, period, expected) => {
    const data = await friendsReply(players.me, name, `&period=${period}`);
    expect(data.entries.map(e => [e.rank, e.ownerId, e.ownerName, e.primaryStat, e.isCurrentUser])).toEqual(
      expected.map(([key, stat], i) => [i + 1, players[key].id, players[key].username, stat, key === 'me']),
    );
    expect([data.totalEntries, data.totalPages, data.friendCount]).toEqual([3, 1, 2]);
  });

  it.each(cases(horseBoards))('%s %s: the horses the group owns now', async (name, period, expected) => {
    const data = await friendsReply(players.me, name, `&period=${period}`);
    const ownerOf = { mine: 'me', anns: 'ann', beas: 'bea', bought: 'bea' };
    expect(data.entries.map(e => [e.rank, e.horseId, e.ownerName, e.primaryStat, e.isCurrentUser])).toEqual(
      expected.map(([key, stat], i) => [i + 1, horses[key].id, players[ownerOf[key]].username, stat, key === 'mine']),
    );
    expect([data.totalEntries, data.friendCount]).toEqual([4, 2]);
  });

  it('pages within the group', async () => {
    // Its own address: boardUrl already asks for a limit, and two limits are not one.
    const url = '/api/v1/leaderboards/boards/playerXp?scope=friends&limit=1&page=2';
    const second = (await get(url, players.me)).body.data;
    expect(second.entries.map(e => [e.rank, e.ownerId])).toEqual([[2, players.me.id]]);
    expect([second.currentPage, second.totalPages, second.totalEntries]).toEqual([2, 3, 3]);
  });

  it('gives each viewer their own group', async () => {
    const { me, ann, bea } = players;
    expect(ownersOf(await friendsReply(me, 'playerXp'))).toEqual([ann.id, me.id, bea.id]);
    const annsView = await friendsReply(ann, 'playerXp');
    expect(annsView.entries.map(e => [e.ownerId, e.isCurrentUser])).toEqual([
      [ann.id, true],
      [me.id, false],
    ]);
    expect(annsView.friendCount).toBe(1);
  });

  it('leaves the Everyone board as it was, whichever view was asked first', async () => {
    const { me, stranger } = players;
    await invalidateCachePattern('leaderboard:*');
    const friendsFirst = await friendsReply(me, 'playerXp');
    const everyone = await reply(me, 'playerXp');
    expect(Object.keys(everyone).sort()).toEqual(['currentPage', 'entries', 'totalEntries', 'totalPages']);
    expect(ownersOf(everyone)).toContain(stranger.id);
    expect(await reply(me, 'playerXp', '&scope=everyone')).toEqual(everyone);
    expect(await friendsReply(me, 'playerXp')).toEqual(friendsFirst);
  });

  it('a repeated or nested fields or exclude is still no-store', async () => {
    // `reply` asserts the no-store on each.
    const { me } = players;
    const whole = await friendsReply(me, 'playerXp');
    expect(await friendsReply(me, 'playerXp', '&fields=entries&fields=friendCount')).toEqual({
      entries: whole.entries,
      friendCount: 2,
    });
    expect(await friendsReply(me, 'playerXp', '&exclude=entries&exclude=friendCount')).toEqual({
      currentPage: 1,
      totalPages: 1,
      totalEntries: 3,
    });
    expect(await friendsReply(me, 'playerXp', '&fields[a]=entries')).toEqual(whole);
    expect(await friendsReply(me, 'playerXp', '&exclude[a]=entries')).toEqual(whole);
  });

  it('refuses any other scope, and a friends view of the club board', async () => {
    const answerTo = async (name, query) => {
      const res = await get(boardUrl(name, query), players.me);
      return [res.status, res.body.message];
    };
    const unknown = [400, 'Scope must be one of: everyone, friends'];
    expect(await answerTo('playerXp', '&scope=club')).toEqual(unknown);
    expect(await answerTo('playerXp', '&scope=')).toEqual(unknown);
    expect(await answerTo('playerXp', '&scope=friends&scope=everyone')).toEqual(unknown);
    expect(await answerTo('playerXp', '&scope[]=friends')).toEqual(unknown);
    expect(await answerTo('playerXp', '&scope=Friends')).toEqual(unknown);
    expect(await answerTo('clubWins', '&scope=friends')).toEqual([400, 'The club board has no friends view']);
    const clubs = await reply(players.me, 'clubWins', '&scope=everyone');
    expect(clubs.yourClubs).toEqual([]);
  });
});

describe('a cached answer is one viewer’s, and the friends list counts as it is now', () => {
  it('two players with the very same friend list are never served each other’s board', async () => {
    const [xia, yan, zed] = [await f.player({ xp: 30 }), await f.player({ xp: 20 }), await f.player({ xp: 10 })];
    await placeRow(xia, zed, 'friends');
    await placeRow(yan, zed, 'friends');
    expect(ownersOf(await friendsReply(xia, 'playerXp'))).toEqual([xia.id, zed.id]);
    expect(ownersOf(await friendsReply(yan, 'playerXp'))).toEqual([yan.id, zed.id]);
    expect(ownersOf(await friendsReply(xia, 'playerXp'))).toEqual([xia.id, zed.id]);
  });

  it('a removed or blocked friend is gone on the next request, and a new one is there', async () => {
    const [me, cal, dee] = [await f.player({ xp: 30 }), await f.player({ xp: 20 }), await f.player({ xp: 10 })];
    const mine = await horse('removal-me', me, { horseXp: 3 });
    const cals = await horse('removal-cal', cal, { horseXp: 2 });
    const dees = await horse('removal-dee', dee, { horseXp: 1 });
    await placeRow(me, cal, 'friends');
    await placeRow(me, dee, 'friends');
    expect(await horsePointsBoard(me)).toEqual([mine.id, cals.id, dees.id]);
    expect(await horsePointsBoard(cal)).toEqual([mine.id, cals.id]);

    // I remove Cal: it shows to both of us.
    expect((await remove(me, cal)).status).toBe(200);
    expect(await horsePointsBoard(me)).toEqual([mine.id, dees.id]);
    expect(await friendsReply(cal, 'horsePoints')).toMatchObject({ entries: [], friendCount: 0 });

    // Muting is forum only (Q-DESK-489): Dee stays.
    expect((await setBlock(me, dee, 'mute')).status).toBe(200);
    expect(await horsePointsBoard(me)).toEqual([mine.id, dees.id]);

    // Dee blocks me: it shows to both of us.
    expect((await setBlock(dee, me)).status).toBe(200);
    expect(await friendsReply(me, 'horsePoints')).toMatchObject({ entries: [], friendCount: 0 });
    expect(await friendsReply(dee, 'horsePoints')).toMatchObject({ entries: [], friendCount: 0 });

    const eve = await f.player();
    const eves = await horse('removal-eve', eve, { horseXp: 9 });
    await placeRow(eve, me, 'friends');
    expect(await horsePointsBoard(me)).toEqual([eves.id, mine.id]);
  });

  it('a friend whose account is gone is gone from the board', async () => {
    const [me, cal, dee] = [await f.player({ xp: 30 }), await f.player({ xp: 20 }), await f.player({ xp: 10 })];
    await placeRow(me, cal, 'friends');
    await placeRow(me, dee, 'friends');
    expect(ownersOf(await friendsReply(me, 'playerXp'))).toEqual([me.id, cal.id, dee.id]);
    await prisma.user.delete({ where: { id: cal.id } });
    const after = await friendsReply(me, 'playerXp');
    expect([ownersOf(after), after.friendCount]).toEqual([[me.id, dee.id], 1]);
  });

  it('with no friends there is no board of one; a request is not a friendship', async () => {
    const me = await f.player({ xp: 40 });
    const empty = {
      entries: [],
      friendCount: 0,
      currentPage: 1,
      totalPages: 0,
      totalEntries: 0,
    };
    expect(await friendsReply(me, 'playerXp')).toEqual(empty);
    for (const status of ['pending', 'declined', 'withdrawn']) {
      await placeRow(me, await f.player({ xp: 50 }), status);
      await placeRow(await f.player({ xp: 50 }), me, status);
    }
    expect(await friendsReply(me, 'playerXp')).toEqual(empty);
  });

  it('ranks a full friends list of 100, and the viewer', async () => {
    const me = await f.player({ xp: 1000 });
    const friends = await f.fill(me, 100, 'friends');
    await prisma.user.updateMany({
      where: { id: { in: friends.map(friend => friend.id) } },
      data: { xp: 5 },
    });
    const first = await friendsReply(me, 'playerXp');
    expect([first.friendCount, first.totalEntries, first.totalPages]).toEqual([100, 101, 2]);
    expect(first.entries[0]).toMatchObject({ rank: 1, ownerId: me.id, primaryStat: 1000 });
    const last = await friendsReply(me, 'playerXp', '&page=2');
    expect(last.entries.map(e => e.rank)).toEqual([101]);
  }, 60_000);
});
