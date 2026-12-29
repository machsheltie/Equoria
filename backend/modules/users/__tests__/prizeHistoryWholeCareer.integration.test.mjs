/**
 * Prize History reaches a player's whole career (Equoria-qwq3t). The page showed
 * only the newest 20 results, worked its totals out from those 20, and its three
 * filters did nothing: the route ignored them.
 *
 * Real app, real auth, real Prisma against equoria_test; cleanup is registered
 * before seeding and scoped to the ids created here.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse, cleanupTestHorses } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { getUserPrizeHistory } from '../services/userPrizeHistoryService.mjs';

const origin = 'http://localhost:3000';
const rand = () => randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;
const pageSize = 20;

describe('Prize History over a whole career (Equoria-qwq3t)', () => {
  const cleanup = createCleanupTracker();
  const showIds = [];
  const horseIds = [];
  const userIds = [];

  // A show's results go with it.
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  let player;
  let token;
  let newerHorse;
  let olderHorse;
  /** Every seeded result, newest first (run date, then id). */
  let career;

  const get = async (path, query = {}) => {
    const res = await request(app)
      .get(`/api/v1/users/${player.id}/${path}`)
      .query(query)
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`);
    return res;
  };
  const history = async query => {
    const res = await get('prize-history', query);
    expect(res.status).toBe(200);
    return res.body.data;
  };
  const ids = data => data.prizeHistory.map(row => row.competitionResultId);

  async function makeUser(label) {
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `qwq3t-${label}-${rand()}@test.com`,
        username: `qwq3t${label}${rand()}`,
        password: 'irrelevant-hash',
        firstName: 'Whole',
        lastName: 'Career',
        money: 5000,
      },
    });
    userIds.push(user.id);
    return user;
  }

  const makeHorse = (name, userId) =>
    createTestHorse(
      prisma,
      {
        name: `TestFixture-qwq3t-${name}-${rand()}`,
        sex: 'Mare',
        age: 6,
        dateOfBirth: gameCalendarDate(new Date(), -6 * 365),
        healthStatus: 'Excellent',
        userId,
      },
      horseIds,
    );

  async function makeResult({
    horse,
    entrantUserId,
    discipline,
    daysAgo,
    runDate = new Date(seededAt - daysAgo * dayMs),
    placement,
    prizeWon,
  }) {
    const name = `TestFixture-qwq3t-show-${rand()}`;
    const show = await prisma.show.create({
      data: {
        name,
        discipline,
        levelMin: 1,
        levelMax: 999,
        entryFee: 100,
        prize: 1000,
        runDate,
        status: 'completed',
        openDate: new Date(runDate.getTime() - 7 * dayMs),
        closeDate: runDate,
      },
    });
    showIds.push(show.id);
    return prisma.competitionResult.create({
      data: {
        horseId: horse.id,
        showId: show.id,
        entrantUserId,
        score: 80,
        placement,
        discipline,
        runDate,
        showName: name,
        prizeWon,
      },
    });
  }

  const seededAt = Date.now() - 60 * 60 * 1000;

  beforeAll(async () => {
    player = await makeUser('player');
    const other = await makeUser('other');
    token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    newerHorse = await makeHorse('newer', player.id);
    olderHorse = await makeHorse('older', player.id);

    const seeded = [];
    // 22 recent results. The first 12 share one run date, so only the id orders them.
    for (let i = 0; i < 22; i += 1) {
      seeded.push(
        await makeResult({
          horse: newerHorse,
          entrantUserId: player.id,
          discipline: 'Dressage',
          daysAgo: i < 12 ? 2 : i,
          placement: i === 0 ? 1 : i === 1 ? null : 5,
          prizeWon: i === 0 ? 500 : 10,
        }),
      );
    }
    // 3 old results, all wins, on another horse in another discipline.
    for (const daysAgo of [60, 200, 201]) {
      seeded.push(
        await makeResult({
          horse: olderHorse,
          entrantUserId: player.id,
          discipline: 'Racing',
          daysAgo,
          placement: 1,
          prizeWon: 1000 + daysAgo,
        }),
      );
    }
    career = [...seeded].sort((a, b) => b.runDate - a.runDate || b.id - a.id);

    // Another player's result, which no answer below may contain or count.
    const otherHorse = await makeHorse('other', other.id);
    await makeResult({
      horse: otherHorse,
      entrantUserId: other.id,
      discipline: 'Reining',
      daysAgo: 1,
      placement: 1,
      prizeWon: 9999,
    });
  }, 60000);

  afterAll(() => cleanup.run(), 60000);

  it('reaches every result by offset, in order and none twice', async () => {
    const first = await history({ limit: pageSize, offset: 0 });
    const second = await history({ limit: pageSize, offset: pageSize });

    expect(first.pagination).toMatchObject({ total: 25, hasMore: true });
    expect(second.pagination).toMatchObject({ total: 25, hasMore: false });
    expect([...ids(first), ...ids(second)]).toEqual(career.map(result => result.id));
  });

  it('sums up the whole career on every page and under every filter, as Profile does', async () => {
    const stats = (await get('competition-stats')).body;
    const progress = (await get('progress')).body.data;
    expect(stats).toMatchObject({ totalCompetitions: 25, totalWins: 4, winRate: 16 });

    for (const query of [{}, { offset: pageSize }, { discipline: 'Racing' }, { dateRange: '7days' }]) {
      const { summary } = await history(query);
      expect(summary).toEqual({
        totalCompetitions: stats.totalCompetitions,
        totalWins: stats.totalWins,
        winRate: stats.winRate,
        totalPrizeMoney: stats.totalPrizeMoney,
      });
      expect(summary.winRate).toBe(progress.winRate);
    }
    expect(stats.totalPrizeMoney).toBe(500 + 21 * 10 + 1060 + 1200 + 1201);
  });

  it('filters by horse, by discipline and by date, and pages the filtered list', async () => {
    const oldIds = career.filter(result => result.horseId === olderHorse.id).map(result => result.id);

    const byHorse = await history({ horseId: olderHorse.id });
    expect(ids(byHorse)).toEqual(oldIds);
    expect(byHorse.pagination.total).toBe(3);

    const byDiscipline = await history({ discipline: 'Racing', limit: 2, offset: 2 });
    expect(ids(byDiscipline)).toEqual(oldIds.slice(2));
    expect(byDiscipline.pagination).toMatchObject({ total: 3, hasMore: false });

    const within = days => career.filter(result => result.runDate >= new Date(Date.now() - days * dayMs)).length;
    for (const [dateRange, days] of [
      ['7days', 7],
      ['30days', 30],
      ['90days', 90],
    ]) {
      expect((await history({ dateRange })).pagination.total).toBe(within(days));
    }
    expect(within(7)).toBe(12);
    expect(within(30)).toBe(22);
    expect(within(90)).toBe(23);
    expect((await history({ dateRange: 'all' })).pagination.total).toBe(25);

    const together = await history({ horseId: olderHorse.id, discipline: 'Dressage' });
    expect(together.pagination.total).toBe(0);
    expect(together.prizeHistory).toEqual([]);
  });

  it('lists the horses and disciplines of the whole career, whatever the filter', async () => {
    for (const query of [{}, { discipline: 'Dressage' }]) {
      const { filterOptions } = await history(query);
      expect(filterOptions).toEqual({
        horses: [
          { id: newerHorse.id, name: newerHorse.name },
          { id: olderHorse.id, name: olderHorse.name },
        ],
        disciplines: ['Dressage', 'Racing'],
      });
    }
  });

  it('sorts the whole career, not one page of it', async () => {
    const oldestFirst = await history({ sortBy: 'date', sortDirection: 'asc', limit: 3 });
    expect(ids(oldestFirst)).toEqual(
      career
        .slice(-3)
        .reverse()
        .map(result => result.id),
    );

    const richest = await history({ sortBy: 'prize', sortDirection: 'desc', limit: 4 });
    expect(richest.prizeHistory.map(row => row.prizeMoney)).toEqual([1201, 1200, 1060, 500]);

    const best = await history({ sortBy: 'placement', sortDirection: 'asc', limit: 100 });
    expect(best.prizeHistory.slice(0, 4).map(row => row.placement)).toEqual([1, 1, 1, 1]);
    // A result with no placing comes last in either direction.
    expect(best.prizeHistory.at(-1).placement).toBeNull();
    const worst = await history({ sortBy: 'placement', sortDirection: 'desc', limit: 100 });
    expect(worst.prizeHistory[0].placement).toBe(5);
    expect(worst.prizeHistory.at(-1).placement).toBeNull();
  });

  describe('"Last 7, 30 and 90 Days" are Eastern game days, today included', () => {
    /** A new player with one result at each time; the results' ids in that order. */
    async function playerWithResultsAt(label, runDates) {
      const user = await makeUser(label);
      const horse = await makeHorse(label, user.id);
      const resultIds = [];
      for (const runDate of runDates) {
        const result = await makeResult({
          horse,
          entrantUserId: user.id,
          discipline: 'Dressage',
          runDate,
          placement: 2,
          prizeWon: 10,
        });
        resultIds.push(result.id);
      }
      return { user, resultIds };
    }
    const justBefore = date => new Date(date.getTime() - 1);

    it('the route starts each range at midnight Eastern', async () => {
      const today = gameDayIndex(new Date());
      for (const days of [7, 30, 90]) {
        const firstMoment = startOfGameDayIndex(today - (days - 1));
        const { user, resultIds } = await playerWithResultsAt(`d${days}`, [justBefore(firstMoment), firstMoment]);
        const userToken = generateTestToken({ id: user.id, email: user.email, role: 'user' });
        const res = await request(app)
          .get(`/api/v1/users/${user.id}/prize-history`)
          .query({ dateRange: `${days}days` })
          .set('Origin', origin)
          .set('Authorization', `Bearer ${userToken}`);
        expect(res.status).toBe(200);
        expect(ids(res.body.data)).toEqual([resultIds[1]]);
      }
    }, 60000);

    // Midnight Eastern is 04:00 UTC in summer time and 05:00 UTC in winter time.
    it.each([
      {
        change: 'autumn',
        now: '2026-11-04T07:00:00Z',
        starts: ['2026-10-29T04:00:00Z', '2026-10-06T04:00:00Z', '2026-08-07T04:00:00Z'],
      },
      {
        change: 'spring',
        now: '2026-03-10T14:00:00Z',
        starts: ['2026-03-04T05:00:00Z', '2026-02-09T05:00:00Z', '2025-12-11T05:00:00Z'],
      },
    ])(
      'counts whole days across the $change clock change',
      async ({ change, now, starts }) => {
        // Newest first: the first moment of each range, then the moment before it.
        const { user, resultIds } = await playerWithResultsAt(
          change,
          starts.flatMap(start => [new Date(start), justBefore(new Date(start))]),
        );

        for (const [index, dateRange] of ['7days', '30days', '90days'].entries()) {
          const { results } = await getUserPrizeHistory(user.id, {
            limit: pageSize,
            offset: 0,
            dateRange,
            now: new Date(now),
          });
          expect(results.map(result => result.id)).toEqual(resultIds.slice(0, index * 2 + 1));
        }
      },
      60000,
    );

    it('keeps every row all day, so pages read hours apart skip and repeat nothing', async () => {
      // The seven days that end on 16 November begin on the 10th. Counted back in
      // hours, the two results of the 9th are listed at midnight and gone by evening.
      const { user, resultIds } = await playerWithResultsAt('paging', [
        new Date('2026-11-09T08:00:00Z'), // 3 AM Eastern
        new Date('2026-11-09T17:00:00Z'), // noon
        new Date('2026-11-10T05:00:00Z'), // midnight
        new Date('2026-11-10T08:00:00Z'), // 3 AM
        new Date('2026-11-10T17:00:00Z'), // noon
        new Date('2026-11-11T04:59:59.999Z'), // that day's last moment
        new Date('2026-11-16T05:00:00Z'),
      ]);
      const read = [];
      for (const [page, now] of [
        '2026-11-16T05:00:00Z', // midnight Eastern
        '2026-11-16T14:00:00Z', // 9 AM
        '2026-11-17T04:59:59.999Z', // that day's last moment
      ].entries()) {
        const { total, results } = await getUserPrizeHistory(user.id, {
          limit: 2,
          offset: page * 2,
          dateRange: '7days',
          sortDirection: 'asc',
          now: new Date(now),
        });
        expect(total).toBe(5);
        read.push(...results.map(result => result.id));
      }
      expect(read).toEqual(resultIds.slice(2));
    }, 60000);
  });

  it('refuses a filter or sort it does not know', async () => {
    for (const query of [
      { dateRange: 'custom' },
      { horseId: 'NaN' },
      { horseId: 2147483648 },
      { sortBy: 'score' },
      { sortDirection: 'sideways' },
    ]) {
      expect((await get('prize-history', query)).status).toBe(400);
    }
  });
});
