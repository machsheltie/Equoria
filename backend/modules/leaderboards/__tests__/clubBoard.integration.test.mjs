/**
 * The club board: clubs ranked by their members' combined wins (Equoria-1dhvv,
 * owner ruling Q-DESK-883 B).
 *
 * A win is what the Player Wins board counts: placement 1 in a settled show,
 * credited to the player who entered the horse (q256). A club counts every win
 * of the players in it now, so its figure equals the sum of its members' Player
 * Wins rows.
 *
 * Real Express app, real auth, real join and leave routes, real database.
 * Fixtures are scoped (TestFixture-LBClubs-<run>) and removed by id, fail-loud.
 */

import { randomBytes } from 'node:crypto';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma, { Prisma, PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { createTestUser, createTestHorse } from '../../../tests/helpers/testAuth.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { invalidateCachePattern } from '../../../utils/cacheHelper.mjs';
import { addPlayerMonthlyTotals } from '../../../utils/monthlyTotals.mjs';
import { loadBoard, loadYourClubs } from '../services/boardService.mjs';

const ORIGIN = 'http://localhost:3000';
const RUN = randomBytes(6).toString('hex');
const everyone = { take: 100000, skip: 0 };

const cleanup = createCleanupTracker();
const users = {};
const tokens = {};
const horses = {};
const clubs = {};
const showIds = [];
let showNumber = 0;

const get = (path, viewer = 'u1') =>
  request(app).get(path).set('Origin', ORIGIN).set('Authorization', `Bearer ${tokens[viewer]}`);

async function clubWins(viewer = 'u1', query = '') {
  const res = await get(`/api/v1/leaderboards/boards/clubWins?limit=100${query}`, viewer);
  expect(res.status).toBe(200);
  return res.body.data;
}

/** `[[clubKey, wins]]` of this file's clubs, in board order. */
function ours(data) {
  const keys = new Map(Object.entries(clubs).map(([key, club]) => [club.id, key]));
  return data.entries.filter(e => keys.has(e.clubId)).map(e => [keys.get(e.clubId), e.primaryStat]);
}

const yourClub = (data, key) => data.yourClubs.find(c => c.clubId === clubs[key].id);

/** The same figure from the Player Wins board: the sum of these players' rows. */
async function playerWinsSum(keys, query = '') {
  const res = await get(`/api/v1/leaderboards/boards/playerWins?limit=100${query}`);
  expect(res.status).toBe(200);
  const ids = new Set(keys.map(key => users[key].id));
  return res.body.data.entries.filter(e => ids.has(e.ownerId)).reduce((sum, e) => sum + e.primaryStat, 0);
}

async function makeUser(key) {
  const created = await createTestUser({
    username: `LBC_${key}_${RUN}`,
    email: `lbc_${key}_${RUN}@test.com`,
  });
  users[key] = created.user;
  tokens[key] = created.token;
}

/** A club led by the first member; every key in `members` belongs to it. */
async function makeClub(key, members) {
  clubs[key] = await prisma.club.create({
    data: {
      name: `TestFixture-LBClubs-${key}-${RUN}`,
      type: 'discipline',
      category: 'Dressage',
      description: 'club board fixture',
      leaderId: users[members[0]].id,
      members: {
        create: members.map((member, i) => ({
          userId: users[member].id,
          role: i === 0 ? 'president' : 'member',
        })),
      },
    },
  });
  return clubs[key];
}

/** One result in a show of its own. */
async function addResult(entrant, horse, { placement = 1, show = {} } = {}) {
  showNumber += 1;
  const made = await prisma.show.create({
    data: {
      name: `TestFixture-LBClubs-show-${showNumber}-${RUN}`,
      discipline: 'Reining',
      runDate: new Date(),
      prize: 0,
      entryFee: 0,
      levelMin: 1,
      levelMax: 10,
      status: 'completed',
      ...show,
    },
  });
  showIds.push(made.id);
  await prisma.competitionResult.create({
    data: {
      horseId: horses[horse].id,
      entrantUserId: users[entrant].id,
      showId: made.id,
      showName: made.name,
      discipline: made.discipline,
      placement,
      prizeWon: 0,
      score: 100,
      runDate: new Date(),
    },
  });
  return made;
}

async function joinOrLeave(method, viewer, clubKey, action) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${tokens[viewer]}`] });
  const call = request(app)[method](`/api/v1/clubs/${clubs[clubKey].id}/${action}`);
  const res = await call
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${tokens[viewer]}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
  expect(res.status).toBeLessThan(300);
  await invalidateCachePattern('leaderboard:*');
}

beforeAll(async () => {
  const userIds = () => Object.values(users).map(u => u.id);
  cleanup.add(
    () => prisma.club.deleteMany({ where: { name: { startsWith: 'TestFixture-LBClubs-', endsWith: `-${RUN}` } } }),
    'clubs',
  );
  cleanup.add(() => prisma.playerMonthlyTotal.deleteMany({ where: { playerId: { in: userIds() } } }), 'totals');
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: Object.values(horses).map(h => h.id) } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'users');

  for (const key of ['u1', 'u2', 'u3', 'u4']) {
    await makeUser(key);
  }
  // h3 was entered by u3 and is u4's today.
  for (const [key, owner] of Object.entries({ h1: 'u1', h2: 'u2', h3: 'u4', h4: 'u4' })) {
    horses[key] = await createTestHorse({ name: `TestFixture-LBClubs-${key}-${RUN}`, userId: users[owner].id });
  }

  // u1: two ridden wins and a Conformation win, and a second place.
  await addResult('u1', 'h1');
  await addResult('u1', 'h1');
  await addResult('u1', 'h1', { show: { showType: 'conformation' } });
  await addResult('u1', 'h1', { placement: 2 });
  // u2: a Parade win, and a row that is not a placing.
  await addResult('u2', 'h2', { show: { showType: 'parade' } });
  await addResult('u2', 'h2', { placement: null });
  // u3: two wins on a horse since sold to u4.
  await addResult('u3', 'h3');
  await addResult('u3', 'h3');
  // u4: no win.
  await addResult('u4', 'h4', { placement: 2 });

  // This game month, and a month that is over.
  const now = new Date();
  const lastMonth = new Date(now.getTime() - 40 * 24 * 60 * 60 * 1000);
  await addPlayerMonthlyTotals(prisma, users.u1.id, { wins: 2, shows: 3 }, now);
  await addPlayerMonthlyTotals(prisma, users.u2.id, { wins: 5, shows: 5 }, now);
  await addPlayerMonthlyTotals(prisma, users.u3.id, { shows: 2 }, now);
  await addPlayerMonthlyTotals(prisma, users.u1.id, { wins: 50, shows: 50 }, lastMonth);
  await addPlayerMonthlyTotals(prisma, users.u3.id, { wins: 40, shows: 40 }, lastMonth);

  // Created in this order so beta.id < delta.id (the tie).
  await makeClub('alpha', ['u1', 'u2']);
  await makeClub('beta', ['u3']);
  await makeClub('gamma', ['u4']);
  await makeClub('delta', ['u3']);
}, 120000);

afterAll(async () => {
  await invalidateCachePattern('leaderboard:*');
  await cleanup.run();
}, 60000);

beforeEach(() => invalidateCachePattern('leaderboard:*'));

describe('the club board counts the wins of its current members', () => {
  it("adds its members' wins, Conformation and Parade among them, and no other placing", async () => {
    const data = await clubWins();
    expect(ours(data)).toEqual([
      ['alpha', 4],
      ['beta', 2],
      ['delta', 2],
    ]);
    const alpha = data.entries.find(e => e.clubId === clubs.alpha.id);
    expect(alpha).toEqual({
      rank: alpha.rank,
      clubId: clubs.alpha.id,
      clubName: clubs.alpha.name,
      clubCategory: 'Dressage',
      memberCount: 2,
      primaryStat: 4,
      secondaryStats: {},
      ownerId: null,
      ownerName: null,
      isCurrentUser: true,
    });
  });

  it("keeps a sold horse's win with the club of the player who entered it", async () => {
    const data = await clubWins('u4');
    // h3 is u4's horse; its wins are u3's, so beta has them and gamma (u4) has none.
    expect(ours(data).map(([key]) => key)).not.toContain('gamma');
    expect(ours(data)).toContainEqual(['beta', 2]);
  });

  it('adds earlier wins on joining, removes them on leaving, and counts them in both clubs', async () => {
    await makeClub('joined', ['u4']);
    try {
      expect(ours(await clubWins()).map(([key]) => key)).not.toContain('joined');
      await joinOrLeave('post', 'u1', 'joined', 'join');
      const after = ours(await clubWins());
      expect(after).toContainEqual(['joined', 3]);
      expect(after).toContainEqual(['alpha', 4]);
      await joinOrLeave('delete', 'u1', 'joined', 'leave');
      const left = await clubWins();
      expect(ours(left).map(([key]) => key)).not.toContain('joined');
      expect(yourClub(left, 'joined')).toBeUndefined();
    } finally {
      await prisma.club.delete({ where: { id: clubs.joined.id } });
      delete clubs.joined;
    }
  });

  it("equals the sum of its members' Player Wins, Overall and Monthly", async () => {
    expect(await playerWinsSum(['u1', 'u2'])).toBe(4);
    expect(ours(await clubWins())).toContainEqual(['alpha', 4]);
    // Monthly: last month's 50 and 40 are not counted, so beta and delta have no win.
    expect(await playerWinsSum(['u1', 'u2'], '&period=monthly')).toBe(7);
    expect(ours(await clubWins('u1', '&period=monthly'))).toEqual([['alpha', 7]]);
    expect(yourClub(await clubWins('u3', '&period=monthly'), 'beta')).toEqual({
      clubId: clubs.beta.id,
      clubName: clubs.beta.name,
      rank: null,
      wins: 0,
    });
  });

  it('leaves out a win in a show that is still paying its placements', async () => {
    const show = await addResult('u2', 'h2', { show: { stagedOrdering: [{ horseId: horses.h2.id }] } });
    try {
      const data = await clubWins();
      expect(ours(data)).toContainEqual(['alpha', 4]);
      expect(yourClub(data, 'alpha').wins).toBe(4);
      await prisma.show.update({ where: { id: show.id }, data: { stagedOrdering: Prisma.DbNull } });
      await invalidateCachePattern('leaderboard:*');
      expect(ours(await clubWins())).toContainEqual(['alpha', 5]);
    } finally {
      await prisma.competitionResult.deleteMany({ where: { showId: show.id } });
    }
  });
});

describe("places, and the viewer's own clubs", () => {
  it('gives a tie to the lower club id and lists no club without a win', async () => {
    const data = await clubWins('u4');
    const ranks = Object.fromEntries(data.entries.map(e => [e.clubId, e.rank]));
    expect(ranks[clubs.delta.id]).toBe(ranks[clubs.beta.id] + 1);
    expect(ranks[clubs.gamma.id]).toBeUndefined();
    expect(data.yourClubs).toEqual([{ clubId: clubs.gamma.id, clubName: clubs.gamma.name, rank: null, wins: 0 }]);
  });

  it("gives the viewer's places on the whole board when the clubs are off the page", async () => {
    const whole = await clubWins('u3');
    const rankOf = key => whole.entries.find(e => e.clubId === clubs[key].id).rank;
    const res = await get('/api/v1/leaderboards/boards/clubWins?limit=1&page=1', 'u3');
    expect(res.body.data.entries).toHaveLength(1);
    expect(res.body.data.entries[0].clubId).not.toBe(clubs.beta.id);
    expect(res.body.data.yourClubs).toEqual([
      { clubId: clubs.beta.id, clubName: clubs.beta.name, rank: rankOf('beta'), wins: 2 },
      { clubId: clubs.delta.id, clubName: clubs.delta.name, rank: rankOf('delta'), wins: 2 },
    ]);
  });

  it('names placed clubs before clubs with no win', async () => {
    await makeClub('quiet', ['u4']);
    await makeClub('busy', ['u4', 'u1']);
    try {
      const data = await clubWins('u4');
      expect(data.yourClubs.map(c => c.clubId)).toEqual([clubs.busy.id, clubs.gamma.id, clubs.quiet.id]);
    } finally {
      await prisma.club.deleteMany({ where: { id: { in: [clubs.quiet.id, clubs.busy.id] } } });
      delete clubs.quiet;
      delete clubs.busy;
    }
  });

  it('gives each viewer their own clubs from a warm cache', async () => {
    const first = await clubWins('u1');
    const second = await clubWins('u3');
    const third = await clubWins('u1');
    const marked = data => {
      const mine = new Set(Object.values(clubs).map(c => c.id));
      return data.entries.filter(e => e.isCurrentUser && mine.has(e.clubId)).map(e => e.clubId);
    };
    expect(first.yourClubs.map(c => c.clubId)).toEqual([clubs.alpha.id]);
    expect(second.yourClubs.map(c => c.clubId)).toEqual([clubs.beta.id, clubs.delta.id]);
    expect(third.yourClubs).toEqual(first.yourClubs);
    expect(marked(first)).toEqual([clubs.alpha.id]);
    expect(marked(second)).toEqual([clubs.beta.id, clubs.delta.id]);
    expect(marked(third)).toEqual([clubs.alpha.id]);
  });

  it("leaves the other boards' replies as they were", async () => {
    const res = await get('/api/v1/leaderboards/boards/playerWins?limit=100');
    expect(res.body.data).not.toHaveProperty('yourClubs');
  });

  it('requires a signed-in player', async () => {
    const anon = await request(app).get('/api/v1/leaderboards/boards/clubWins').set('Origin', ORIGIN);
    expect(anon.status).toBe(401);
  });
});

describe('reads', () => {
  let observed;
  let recorder;

  beforeAll(() => {
    observed = new PrismaClient({
      datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
      log: [{ emit: 'event', level: 'query' }],
      errorFormat: 'minimal',
    });
    recorder = createQueryEventRecorder(observed);
  });

  afterAll(async () => {
    await observed.$disconnect();
  });

  it('are as many for ten clubs as for one', async () => {
    await makeUser('u5');
    await makeClub('first', ['u5', 'u1']);
    const read = () =>
      recorder.measure(async () => ({
        page: await loadBoard('clubWins', 'overall', everyone, { client: observed }),
        yours: await loadYourClubs(users.u5.id, 'overall', { client: observed }),
      }));
    const one = await read();
    for (let i = 0; i < 9; i += 1) {
      await makeClub(`more${i}`, ['u5', 'u1', 'u2']);
    }
    const ten = await read();
    expect(one.result.yours).toHaveLength(1);
    expect(ten.result.yours).toHaveLength(10);
    expect(ten.result.page.total).toBe(one.result.page.total + 9);
    expect(ten.statements).toHaveLength(one.statements.length);
  });
});
