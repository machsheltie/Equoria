/**
 * The riders-for-hire list: experienced riders first, filters, paging
 * (Equoria-cs5sh.6; shared pool design section 8, owner ruling Q-DESK-873 B).
 *
 * The order is Expert down to Rookie (by the level's rank, never its spelling), then most
 * recently available, then id, so an experienced rider cannot fall off the first page.
 *
 * Real DB, real list, let go and discovery routes.
 *
 * Other files share the one pool and may add to it while this one runs, so counts and whole
 * walks are read in one database snapshot, and requests are compared on this file's riders
 * or on a filter nobody else fills.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { staffLevels, staffLevelStars } from '../../../constants/staffLevels.mjs';
import { recordStaffShowsTx } from '../../../services/staffGrowthService.mjs';
import { getTraitDefinition } from '../../traits/index.mjs';
import { listFreeAgentRiders, riderFreeAgentWhere } from '../services/riderFreeAgentPool.mjs';
import { createRiderPayFixtures, letGo } from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderPoolList');
afterAll(() => cleanup.run(), 30000);

const rowKeys = [
  'bio',
  'firstName',
  'growth',
  'id',
  'lastName',
  'name',
  'personality',
  'personalityLabel',
  'starLevel',
  'weeklyRate',
];
const hiddenWords = /retire|schedule|startAge|careerWeeks|hiredAt|hiredDate|freeAgentSince/i;

/** A rider waiting in the pool since `since`. */
const poolRider = (starLevel, since, data = {}) =>
  makeRider(null, {
    starLevel,
    personality: 'daring',
    freeAgentSince: new Date(`${since}T12:00:00.000Z`),
    ...data,
  });

const list = async (player, query = '') =>
  await request(app).get(`/api/v1/riders/free-agents${query}`).set('Authorization', `Bearer ${player.token}`);

/** Every page of the list, `limit` at a time, as one array. */
async function everyPage(player, { filter = '', limit = 100 } = {}) {
  const riders = [];
  for (let offset = 0; ; offset += limit) {
    const res = await list(player, `?limit=${limit}&offset=${offset}${filter}`);
    expect(res.status).toBe(200);
    const { total, pagination } = res.body.data;
    // A server that never moves on fails here instead of looping.
    expect(offset).toBeLessThanOrEqual(total);
    expect(pagination).toEqual({ total, limit, offset, hasMore: offset + limit < total });
    riders.push(...res.body.data.riders);
    if (!pagination.hasMore) {
      return { riders, total };
    }
    expect(res.body.data.riders).toHaveLength(limit);
  }
}

/** `read` against one unchanging view of the database. */
const inOneSnapshot = read => prisma.$transaction(read, { isolationLevel: 'RepeatableRead', timeout: 30000 });

/** Every page the list service gives for `options`, `limit` at a time. */
async function everyServicePage(tx, { limit = 100, ...options } = {}) {
  const riders = [];
  for (let skip = 0; ; skip += limit) {
    const page = await listFreeAgentRiders(tx, { ...options, limit, skip });
    riders.push(...page.riders);
    if (skip + limit >= page.total) {
      return { riders, total: page.total };
    }
    expect(page.riders).toHaveLength(limit);
  }
}

const idsOf = rows => rows.map(row => row.id);
/** The ids of `rows` that are among `own`, in list order. */
const ownOrder = (rows, own) => idsOf(rows).filter(id => idsOf(own).includes(id));

describe('the order of the riders for hire (Equoria-cs5sh.6)', () => {
  it('lists an Expert let go long ago before every Rookie: by level rank, then most recent, then id', async () => {
    const player = await makePlayer();
    const rookieNew = await poolRider('rookie', '2026-12-01');
    const rookieFirst = await poolRider('rookie', '2026-02-01');
    const rookieSecond = await poolRider('rookie', '2026-02-01');
    const novice = await poolRider('novice', '2026-03-01');
    const intermediate = await poolRider('intermediate', '2026-03-01');
    const advanced = await poolRider('advanced', '2026-03-01');
    const expertOld = await poolRider('expert', '2026-01-05');
    const expected = [expertOld, advanced, intermediate, novice, rookieNew, rookieFirst, rookieSecond];

    const { riders } = await everyPage(player);

    expect(ownOrder(riders, expected)).toEqual(idsOf(expected));
    const ranks = riders.map(row => staffLevelStars(row.starLevel));
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a));
    const lastExpert = riders.map(row => row.starLevel).lastIndexOf('expert');
    const firstRookie = riders.findIndex(row => row.starLevel === 'rookie');
    expect(lastExpert).toBeLessThan(firstRookie);
  }, 60000);
});

describe('filtering the riders for hire by level and personality', () => {
  it('lists and counts only the riders asked for: each filter, and both together', async () => {
    const player = await makePlayer();
    const own = [];
    for (const starLevel of ['expert', 'rookie']) {
      for (const personality of ['methodical', 'daring']) {
        own.push(await poolRider(starLevel, '2026-04-01', { personality }));
      }
    }
    const filters = [
      { level: 'expert' },
      { level: 'rookie' },
      { personality: 'methodical' },
      { level: 'expert', personality: 'methodical' },
      { level: 'rookie', personality: 'daring' },
    ];

    for (const { level, personality } of filters) {
      const matches = row => (!level || row.starLevel === level) && (!personality || row.personality === personality);
      const filter = (level ? `&level=${level}` : '') + (personality ? `&personality=${personality}` : '');

      // What a player is sent.
      const sent = await everyPage(player, { filter });
      expect(sent.riders.filter(row => !matches(row))).toEqual([]);
      expect(ownOrder(sent.riders, own).sort()).toEqual(idsOf(own.filter(matches)).sort());

      // The total counts the filtered list, not the whole pool.
      await inOneSnapshot(async tx => {
        const { riders, total } = await everyServicePage(tx, { level, personality });
        expect(total).toBe(riders.length);
        expect(total).toBe(
          await tx.rider.count({
            where: {
              ...riderFreeAgentWhere,
              ...(level && { starLevel: level }),
              ...(personality && { personality }),
            },
          }),
        );
      });
    }
  }, 60000);

  it('answers 400 to a filter word it does not know', async () => {
    const player = await makePlayer();

    for (const query of [
      'level=legendary',
      'level=Expert',
      'level=',
      'level=expert&level=rookie',
      'level[not]=rookie',
      'personality=calm',
      'personality=',
      'personality=daring&personality=methodical',
      'personality[not]=daring',
    ]) {
      const res = await list(player, `?${query}`);
      expect({ query, status: res.status }).toEqual({ query, status: 400 });
      expect(res.body.success).toBe(false);
    }
  }, 60000);
});

describe('paging the riders for hire', () => {
  it('covers every rider once, in the one order, across the levels', async () => {
    const own = [];
    for (const starLevel of staffLevels) {
      own.push(await poolRider(starLevel, '2026-05-01'), await poolRider(starLevel, '2026-05-02'));
    }

    await inOneSnapshot(async tx => {
      const whole = await everyServicePage(tx);
      const paged = await everyServicePage(tx, { limit: 3 });

      expect(idsOf(paged.riders)).toEqual(idsOf(whole.riders));
      expect(new Set(idsOf(paged.riders)).size).toBe(paged.riders.length);
      expect(paged.total).toBe(paged.riders.length);
      expect(idsOf(paged.riders)).toEqual(expect.arrayContaining(idsOf(own)));
    });
  }, 60000);

  it('reads limit and offset, and the older page number, from the request', async () => {
    const player = await makePlayer();
    // Experts of one personality: other files do not add these while this one reads.
    const filter = '&level=expert&personality=competitive';
    for (const day of ['01', '02', '03', '04', '05']) {
      await poolRider('expert', `2026-08-${day}`, { personality: 'competitive' });
    }

    const whole = await everyPage(player, { filter });
    const paged = await everyPage(player, { filter, limit: 2 });
    expect(whole.total).toBeGreaterThanOrEqual(5);
    expect(idsOf(paged.riders)).toEqual(idsOf(whole.riders));

    const byPage = await list(player, `?limit=2&page=2${filter}`);
    expect(idsOf(byPage.body.data.riders)).toEqual(idsOf(whole.riders).slice(2, 4));

    const past = await list(player, `?limit=2&offset=${whole.total}${filter}`);
    expect(past.body.data.riders).toEqual([]);
    expect(past.body.data.total).toBe(whole.total);
    expect(past.body.data.pagination.hasMore).toBe(false);
  }, 60000);
});

describe('what the riders for hire list shows', () => {
  it('shows two players the same list', async () => {
    const [first, second] = [await makePlayer(), await makePlayer()];
    const own = [
      await poolRider('advanced', '2026-06-01'),
      await poolRider('novice', '2026-06-02'),
      await poolRider('advanced', '2026-06-03'),
    ];
    const ownRows = async player => (await everyPage(player)).riders.filter(row => idsOf(own).includes(row.id));

    const seen = await ownRows(first);

    expect(idsOf(seen)).toEqual([own[2].id, own[0].id, own[1].id]);
    expect(await ownRows(second)).toEqual(seen);
  }, 60000);

  it('shows a rider’s revealed items to a player who never owned them, and unrevealed ones to nobody', async () => {
    const [owner, stranger] = [await makePlayer(), await makePlayer()];
    const rider = await makeRider(owner, { personality: 'intuitive', starLevel: 'rookie' });
    // 200 shows: Intermediate, 6 of the 12 items revealed (q279).
    await prisma.$transaction(tx => recordStaffShowsTx(tx, 'rider', rider.id, 200));
    expect((await letGo(owner, rider)).status).toBe(200);

    const { items } = await prisma.riderGrowthProfile.findUnique({ where: { riderId: rider.id } });
    const revealed = items.filter(item => item.revealed);
    expect(revealed).toHaveLength(6);
    const breeds = await prisma.breed.findMany({
      where: { id: { in: revealed.filter(i => i.kind === 'breed').map(i => i.value) } },
      select: { id: true, name: true },
    });
    const breedNames = new Map(breeds.map(breed => [breed.id, breed.name]));
    const labels = revealed
      .map(item => {
        if (item.kind === 'trait') {
          return getTraitDefinition(item.value).label;
        }
        return item.kind === 'breed' ? breedNames.get(item.value) : item.value;
      })
      .sort();

    for (const player of [stranger, owner]) {
      const { riders } = await everyPage(player, { filter: '&level=intermediate' });
      const listed = riders.find(row => row.id === rider.id);
      expect(listed.growth.revealedCount).toBe(6);
      // Exactly the revealed labels: none missing, and no unrevealed one besides.
      expect(listed.growth.categories.flatMap(category => category.revealed.map(r => r.label)).sort()).toEqual(labels);
    }
  }, 60000);

  it('says nothing of a rider’s age, first hire or time in the pool', async () => {
    const player = await makePlayer();
    const rider = await poolRider('expert', '2026-07-01', {
      startAge: 24,
      careerWeeks: 90,
      hiredAt: new Date('2026-02-01T12:00:00.000Z'),
    });
    await prisma.riderRetirementSchedule.create({
      data: { riderId: rider.id, retirementAge: 57 },
    });

    const { riders } = await everyPage(player, { filter: '&level=expert' });

    for (const row of riders) {
      expect(rowKeys).toEqual(expect.arrayContaining(Object.keys(row)));
    }
    const listed = riders.find(row => row.id === rider.id);
    expect(Object.keys(listed).sort()).toEqual(rowKeys);
    expect(JSON.stringify(listed)).not.toMatch(hiddenWords);
    expect(JSON.stringify(listed)).not.toMatch(/2026-0[27]-01/);
  }, 60000);
});
