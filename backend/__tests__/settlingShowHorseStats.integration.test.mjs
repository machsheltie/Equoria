/**
 * A horse's stats on the public pages while one of its shows is still paying its placements
 * (Equoria-54vp8, Equoria-25kik).
 *
 * A show's results count once every placement is paid, then all together (owner ruling
 * Q-DESK-1053 A), and the stat point a top-three finish can bring is part of them. The visit
 * page, the leaderboard profile, the Marketplace search and shortlist and a show's entered
 * field all follow that; the horse's own owner sees it at once. Real settlement, real routes, real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../app.mjs';
import prisma, { Prisma } from '../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createTestHorse } from './helpers/createTestHorse.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { getHorseVisit } from '../app/queries/horseVisitQuery.mjs';
import { createFundedShowFixtures } from '../modules/competition/__tests__/helpers/fundedShowFixtures.mjs';
import { getShowEntriesWithHorseStats } from '../modules/competition/services/competitionRouteQueries.mjs';
import { executeClosedShows } from '../modules/competition/shows/showExecutionService.mjs';
import { clearStagedOrdering } from '../modules/competition/shows/showSettlementRecovery.mjs';
import { getHorseProfileForLeaderboard } from '../modules/leaderboards/services/leaderboardCompetitionQueries.mjs';
import { horseSearchPage, parseHorseSearch } from '../modules/marketplace/services/horseSearchQuery.mjs';

const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-54vp8s-${uid()}`;
const discipline = 'Dressage';
const intMax = 2147483647;
const stats = {
  precision: 98,
  strength: 21,
  speed: 22,
  agility: 23,
  intelligence: 24,
  stamina: 25,
  balance: 26,
  flexibility: 0,
  obedience: 0,
  focus: 27,
};
/** The stats a Marketplace search row carries. */
const searchStats = ({ speed, stamina, agility, precision, strength, intelligence }) => ({
  speed,
  stamina,
  agility,
  precision,
  strength,
  intelligence,
});

const fx = createFundedShowFixtures('TestFixture-54vp8s');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];

async function get(user, path) {
  const res = await request(app)
    .get(`/api/v1${path}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`);
  expect(res.status).toBe(200);
  return res.body;
}

const searchRow = async (user, horseId) => (await get(user, `/marketplace/search?horseId=${horseId}`)).data.horses[0];
/** The horse's row on this player's shortlist, starring it first if it is not on it. */
const shortlistRow = async (user, horseId) => {
  await prisma.horseShortlist.createMany({ data: [{ userId: user.id, horseId }], skipDuplicates: true });
  return (await get(user, '/marketplace/shortlist')).data.horses.find(horse => horse.id === horseId);
};
const fieldRow = async (user, showId, horseId) => {
  const { entries } = await get(user, `/competition/show/${showId}/entries`);
  const { level, topStats } = entries.find(e => e.horseId === horseId);
  return { level, topStats };
};

/** Every public page that shows this horse's stats, or its level worked out from them. */
async function publicPages(viewer, horseId, showId) {
  return {
    visit: (await get(viewer, `/horses/${horseId}/visit`)).data.stats,
    leaderboard: (await get(viewer, `/leaderboards/horse/${horseId}`)).data.stats,
    search: (await searchRow(viewer, horseId)).stats,
    shortlist: (await shortlistRow(viewer, horseId)).stats,
    field: await fieldRow(viewer, showId, horseId),
  };
}

const pagesWith = (shown, level) => ({
  visit: shown,
  leaderboard: shown,
  search: searchStats(shown),
  shortlist: searchStats(shown),
  field: {
    level,
    topStats: [
      { name: 'precision', value: shown.precision },
      { name: 'focus', value: shown.focus },
      { name: 'balance', value: shown.balance },
    ],
  },
});

async function makeHorse(userId, figures) {
  const horse = await createTestHorse(prisma, {
    name: `${prefix}-${uid()}`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId,
  });
  horseIds.push(horse.id);
  await prisma.horse.update({ where: { id: horse.id }, data: { ...stats, ...figures } });
  return horse;
}

async function makeShow(state = {}) {
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      discipline,
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 500,
      runDate: new Date(),
      ...state,
    },
  });
  showIds.push(show.id);
  return show;
}

const settling = (horse, status = 'completed') => ({
  status,
  stagedOrdering: [{ horseId: horse.id, userId: horse.userId, placement: 1 }],
});

const winIn = (show, horse, statGains) => ({
  showId: show.id,
  showName: show.name,
  horseId: horse.id,
  entrantUserId: horse.userId,
  discipline,
  score: 70,
  runDate: new Date(),
  placement: 1,
  prizeWon: 250,
  horsePointsAwarded: 10,
  statGains,
});

beforeAll(() => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => fx.cleanup(), 'shows run by the game');
});

afterAll(() => cleanup.run(), 60000);

describe('a show the game runs, whose payout stops part of the way', () => {
  it('raises a stat on the public pages when its last placement is paid, and for the owner at once', async () => {
    const { showId, entrants } = await fx.buildClosedShow({ prize: 1000, entryFee: 100, entrantCount: 3 });
    for (const { horse } of entrants) {
      await prisma.horse.update({ where: { id: horse.id }, data: stats });
    }
    const [stuck, ...paid] = entrants;
    const visitor = await fx.makeUser(0, 'visitor');
    const read = () => Promise.all(paid.map(({ horse }) => publicPages(visitor, horse.id, showId)));
    /** The game's own run, every stat roll won: null when it finished, or what stopped it. */
    const run = () =>
      executeClosedShows({ body: { showIds: [showId] } }, null, { statGainRng: () => 0 }).then(
        () => null,
        error => error,
      );
    // One point of precision takes the score from 49 to 50, which is the next level.
    const before = paid.map(() => pagesWith(stats, 1));
    const raised = { ...stats, precision: stats.precision + 1 };
    expect(await read()).toEqual(before);

    // One horse's winnings cannot take a prize, so its own payout really fails.
    await prisma.horse.update({ where: { id: stuck.horse.id }, data: { totalEarnings: intMax } });
    expect(await run()).not.toBeNull();
    const results = await prisma.competitionResult.findMany({ where: { showId } });
    expect(results.map(r => r.statGains)).toEqual(paid.map(() => ({ stat: 'precision', gain: 1 })));
    expect(await read()).toEqual(before);

    const [{ owner, horse }] = paid;
    expect((await get(owner, `/horses/${horse.id}`)).data).toMatchObject(raised);
    expect((await searchRow(owner, horse.id)).stats).toEqual(searchStats(raised));
    // A horse its owner starred before buying it stays on the list, shown as the owner sees it.
    expect((await shortlistRow(owner, horse.id)).stats).toEqual(searchStats(raised));
    expect(await fieldRow(owner, showId, horse.id)).toEqual(pagesWith(raised, 2).field);
    expect(await fieldRow(owner, showId, paid[1].horse.id)).toEqual(before[1].field);

    // Held for staff: still nothing.
    await prisma.show.update({ where: { id: showId }, data: { status: 'quarantined' } });
    expect(await read()).toEqual(before);

    // The cause is fixed and the next run finishes the show; a run after that adds nothing.
    await prisma.horse.update({ where: { id: stuck.horse.id }, data: { totalEarnings: 0 } });
    await prisma.show.update({
      where: { id: showId },
      data: { status: 'completed', executedAt: new Date(Date.now() - 60 * 60 * 1000) },
    });
    for (let i = 0; i < 2; i += 1) {
      expect(await run()).toBeNull();
      expect(await read()).toEqual(paid.map(() => pagesWith(raised, 2)));
    }
  }, 120000);
});

describe('a horse with several shows', () => {
  it.each([['completed'], ['quarantined']])(
    'status %s: each stat rises by exactly what the settled shows gave',
    async status => {
      const owner = await fx.makeUser(0, 'owner');
      const visitor = await fx.makeUser(0, 'visitor');
      const horse = await makeHorse(owner.id, { precision: 101, focus: 28 });
      const untouched = await makeHorse(owner.id, {});
      const first = await makeShow(settling(horse, status));
      const second = await makeShow(settling(horse, status));
      const third = await makeShow(settling(horse, status));
      const noGain = await makeShow(settling(horse, status));
      const settled = await makeShow({ status: 'completed' });
      const precision = { stat: 'precision', gain: 1 };
      await prisma.competitionResult.createMany({
        data: [
          winIn(first, horse, precision),
          winIn(second, horse, precision),
          winIn(third, horse, { stat: 'focus', gain: 1 }),
          winIn(noGain, horse, Prisma.DbNull),
          winIn(settled, horse, precision),
        ],
      });
      await prisma.showEntry.createMany({
        data: [horse, untouched].map(h => ({ showId: settled.id, horseId: h.id, userId: owner.id, feePaid: 0 })),
      });
      const read = () => publicPages(visitor, horse.id, settled.id);

      expect(await read()).toEqual(pagesWith({ ...stats, precision: 99 }, 2));
      expect(await publicPages(visitor, untouched.id, settled.id)).toEqual(pagesWith(stats, 1));
      await clearStagedOrdering(first.id);
      expect(await read()).toEqual(pagesWith({ ...stats, precision: 100 }, 2));
      await clearStagedOrdering(third.id);
      expect(await read()).toEqual(pagesWith({ ...stats, precision: 100, focus: 28 }, 2));
      await clearStagedOrdering(noGain.id);
      await clearStagedOrdering(second.id);
      expect(await read()).toEqual(pagesWith({ ...stats, precision: 101, focus: 28 }, 2));
    },
    60000,
  );
});

describe("the show moves on while a horse's figures are read", () => {
  const readers = [
    [
      'visit page',
      async (horse, show, options) => {
        const { stats: shown, showRecord } = await getHorseVisit(horse.id, 'nobody', options);
        return { precision: shown.precision, points: showRecord.points, wins: showRecord.wins };
      },
      { precision: 98, points: 100, wins: 0 },
      { precision: 99, points: 110, wins: 1 },
    ],
    [
      'leaderboard profile',
      async (horse, show, options) => {
        const profile = await getHorseProfileForLeaderboard(horse.id, options);
        return { precision: profile.precision, results: profile.competitionResults.length };
      },
      { precision: 98, results: 0 },
      { precision: 99, results: 1 },
    ],
    [
      'Marketplace search',
      async (horse, show, options) => {
        const { items } = await horseSearchPage(parseHorseSearch({ horseId: String(horse.id) }), 'nobody', options);
        return items.map(h => h.precision);
      },
      [98],
      [99],
    ],
    [
      'entered field',
      async (horse, show, options) =>
        (await getShowEntriesWithHorseStats(show.id, 'nobody', options)).map(e => e.horse.precision),
      [98],
      [99],
    ],
  ];

  async function fixture() {
    const owner = await fx.makeUser(0, 'owner');
    const horse = await makeHorse(owner.id, { horseXp: 100 });
    const show = await makeShow(settling(horse));
    await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 } });
    const pay = () =>
      prisma.$transaction([
        prisma.competitionResult.create({ data: winIn(show, horse, { stat: 'precision', gain: 1 }) }),
        prisma.horse.update({
          where: { id: horse.id },
          data: { precision: { increment: 1 }, horseXp: { increment: 10 } },
        }),
      ]);
    return { horse, show, pay };
  }

  /** The real client with one hook: `step` commits on another connection after the first read. */
  function clientWith(step) {
    let steps = 0;
    const thenStep = async ({ args, query }) => {
      const rows = await query(args);
      steps += 1;
      if (steps === 1) {
        await step();
      }
      return rows;
    };
    return prisma.$extends({
      query: { horse: { findUnique: thenStep, findMany: thenStep }, showEntry: { findMany: thenStep } },
    });
  }

  it.each(readers)('a placement is paid: the %s has none of it', async (label, read, figures) => {
    const { horse, show, pay } = await fixture();
    expect(await read(horse, show, { client: clientWith(pay) })).toEqual(figures);
    expect(await prisma.competitionResult.count({ where: { showId: show.id } })).toBe(1);
    expect(await read(horse, show, {})).toEqual(figures);
  });

  it.each(readers)('the show settles: the %s has none of it, then all', async (label, read, figures, settled) => {
    const { horse, show, pay } = await fixture();
    await pay();
    const client = clientWith(() => clearStagedOrdering(show.id));
    expect(await read(horse, show, { client })).toEqual(figures);
    expect(await read(horse, show, {})).toEqual(settled);
  });
});

describe('a result written in the older form, its stat gain held as a string', () => {
  it.each([['completed'], ['quarantined']])(
    'status %s: the gain stays off the public pages until the show settles',
    async status => {
      const owner = await fx.makeUser(0, 'owner');
      const visitor = await fx.makeUser(0, 'visitor');
      const horse = await makeHorse(owner.id, { precision: 99 });
      const show = await makeShow(settling(horse, status));
      // Strings that name no stat gain, on shows of their own: they take nothing off.
      const unreadable = await makeShow(settling(horse, status));
      const ribbon = await makeShow(settling(horse, status));
      await prisma.competitionResult.createMany({
        data: [
          winIn(show, horse, JSON.stringify({ stat: 'precision', gain: 1 })),
          winIn(unreadable, horse, '{not json'),
          winIn(ribbon, horse, JSON.stringify({ ribbon: 'Blue', titlePoints: 10 })),
        ],
      });
      await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 } });
      const read = () => publicPages(visitor, horse.id, show.id);

      expect(await read()).toEqual(pagesWith(stats, 1));
      expect((await searchRow(owner, horse.id)).stats).toEqual(searchStats({ ...stats, precision: 99 }));

      await clearStagedOrdering(show.id);
      expect(await read()).toEqual(pagesWith({ ...stats, precision: 99 }, 2));
    },
    60000,
  );
});
