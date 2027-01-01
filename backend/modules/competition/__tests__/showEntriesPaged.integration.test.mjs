/**
 * GET /api/v1/competition/show/:showId/entries page by page (Equoria-71g96).
 *
 * ?limit and ?cursor read the entered field a page at a time; `entryCount` stays the whole
 * field and `yourEntered` is how many of its entries the reader made. Without them the answer
 * is the whole field, as before. Real routes, real database.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { walkPages } from '../../../__tests__/helpers/keysetWalk.mjs';
import { decodeCursor, encodeCursor } from '../../../utils/paginationHelper.mjs';
import * as queries from '../services/competitionRouteQueries.mjs';
import { createFundedShowFixtures } from './helpers/fundedShowFixtures.mjs';

const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-71g96-${uid()}`;
const discipline = 'Dressage';
const day = 24 * 60 * 60 * 1000;
const enteredFrom = Date.now() - day;
const fx = createFundedShowFixtures('TestFixture-71g96');
const cleanup = createCleanupTracker();
const showIds = [];
const horseIds = [];

let viewer;
let rival;

const ask = (user, showId, query = '') =>
  request(app)
    .get(`/api/v1/competition/show/${showId}/entries${query}`)
    .set('Origin', 'http://localhost:3000')
    .set('Authorization', `Bearer ${generateTestToken({ id: user.id, email: user.email, role: 'user' })}`);

async function read(user, showId, query) {
  const res = await ask(user, showId, query);
  expect(res.status).toBe(200);
  return res.body;
}

async function makeShow(state = {}) {
  const closes = new Date(Date.now() + 3 * day);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-show-${uid()}`,
      discipline,
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 0,
      status: 'open',
      closeDate: closes,
      runDate: closes,
      ...state,
    },
  });
  showIds.push(show.id);
  return show;
}

/** One new horse of this player's in the show, entered `minute` minutes into the window. */
async function enter(show, user, minute, figures = {}) {
  const horse = await createTestHorse(prisma, {
    name: `${prefix}-${uid()}`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId: user.id,
    ...figures,
  });
  horseIds.push(horse.id);
  const entry = await prisma.showEntry.create({
    data: {
      showId: show.id,
      horseId: horse.id,
      userId: user.id,
      createdAt: new Date(enteredFrom + minute * 60_000),
    },
  });
  return { horse, entry };
}

const idsOf = body => body.entries.map(entry => entry.entryId);

const walk = (user, showId, limit, more = {}) =>
  walkPages({
    fetchPage: cursor => read(user, showId, `?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
    idsOf,
    pageInfoOf: body => body.pageInfo,
    ...more,
  });

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => fx.cleanup(), 'players');
  viewer = await fx.makeUser(0, 'viewer');
  rival = await fx.makeUser(0, 'rival');
}, 60000);

afterAll(() => cleanup.run(), 60000);

describe('a field of seven, four of them entered at the same moment', () => {
  let show;
  let entries;

  beforeEach(async () => {
    show = await makeShow();
    entries = [];
    // Stored out of order: the last one entered first.
    for (const [user, minute] of [
      [rival, 9],
      [viewer, 5],
      [rival, 5],
      [rival, 5],
      [rival, 5],
      [viewer, 1],
      [rival, 7],
    ]) {
      entries.push((await enter(show, user, minute)).entry);
    }
  });

  const inOrder = () => [5, 1, 2, 3, 4, 6, 0].map(i => entries[i].id);

  it('without limit and cursor: the whole field as before, with yourEntered added', async () => {
    const body = await read(viewer, show.id);
    expect(Object.keys(body).sort()).toEqual(
      ['success', 'show', 'entryCount', 'daysRemaining', 'entries', 'yourEntered'].sort(),
    );
    expect(Object.keys(body.show).sort()).toEqual(
      ['id', 'name', 'discipline', 'entryFee', 'status', 'closeDate'].sort(),
    );
    expect(idsOf(body)).toEqual(inOrder());
    expect(body.entryCount).toBe(7);
    expect(body.yourEntered).toBe(2);
    expect((await read(rival, show.id)).yourEntered).toBe(5);
  });

  it.each([1, 2, 3, 6, 7, 8])('pages of %i: every entry once, in the order of the whole field', async limit => {
    const { ids, sizes } = await walk(viewer, show.id, limit);
    expect(ids).toEqual(inOrder());
    expect(sizes.slice(0, -1).every(size => size === limit)).toBe(true);
    expect(sizes).toHaveLength(Math.ceil(7 / limit));
  });

  it('each page carries the rows of the whole field, the full count and yourEntered', async () => {
    const whole = await read(viewer, show.id);
    const first = await read(viewer, show.id, '?limit=3');
    const { entries: rows, pageInfo, ...rest } = first;
    const { entries: allRows, ...wholeRest } = whole;
    expect(rows).toEqual(allRows.slice(0, 3));
    expect(rest).toEqual(wholeRest);
    expect(pageInfo).toEqual({ nextCursor: expect.any(String), hasMore: true });

    // The last page holds none of the reader's horses.
    const last = await read(viewer, show.id, `?limit=4&cursor=${encodeURIComponent(pageInfo.nextCursor)}`);
    expect(last.entries).toEqual(allRows.slice(3));
    expect(last).toMatchObject({ entryCount: 7, yourEntered: 2, pageInfo: { nextCursor: null, hasMore: false } });
  });

  it('the cursor holds only what the last row of its page already shows', async () => {
    const { entries: rows, pageInfo } = await read(viewer, show.id, '?limit=2');
    const held = JSON.parse(Buffer.from(pageInfo.nextCursor.slice(3), 'base64url').toString('utf8'));
    expect(held).toEqual([show.id, rows[1].enteredAt, rows[1].entryId]);
  });

  it('a cursor alone continues with the usual page size, and an empty one starts at the top', async () => {
    const { pageInfo } = await read(viewer, show.id, '?limit=2');
    const rest = await read(viewer, show.id, `?cursor=${encodeURIComponent(pageInfo.nextCursor)}`);
    expect(idsOf(rest)).toEqual(inOrder().slice(2));
    const top = await read(viewer, show.id, '?cursor=&limit=2');
    expect(idsOf(top)).toEqual(inOrder().slice(0, 2));
  });

  it('horses that enter or leave between two pages: nobody else is skipped or repeated', async () => {
    const [first, second, third, ...others] = inOrder();
    let late;
    const { ids } = await walk(viewer, show.id, 2, {
      afterFirstPage: async () => {
        // The row the cursor was made from, and one not read yet.
        await prisma.showEntry.deleteMany({ where: { id: { in: [second, third] } } });
        late = (await enter(show, viewer, 60)).entry.id;
      },
    });
    expect(ids).toEqual([first, second, ...others, late]);
    expect(await read(viewer, show.id, '?limit=1')).toMatchObject({ entryCount: 6, yourEntered: 2 });
  });

  it('a horse sold after it entered stays the entry of the player who entered it', async () => {
    const buyer = await fx.makeUser(0, 'buyer');
    await prisma.horse.update({ where: { id: entries[5].horseId }, data: { userId: buyer.id } });
    for (const query of ['', '?limit=2']) {
      expect((await read(viewer, show.id, query)).yourEntered).toBe(2);
      const seen = await read(buyer, show.id, query);
      expect(seen.yourEntered).toBe(0);
      expect(seen.entries[0].ownerId).toBe(viewer.id);
    }
  });

  it.each([
    ['0', 20],
    ['many', 20],
    ['', 20],
    ['1e9', 1],
    ['2.9', 2],
  ])('limit=%s reads a page of up to %i', async (limit, size) => {
    const body = await read(viewer, show.id, `?limit=${limit}`);
    expect(idsOf(body)).toEqual(inOrder().slice(0, size));
    expect(body.pageInfo.hasMore).toBe(size < 7);
    expect(body.entryCount).toBe(7);
  });

  // The app's own paging check answers this on every list, before the route.
  it('a negative limit: 400, like every other list', async () => {
    const res = await ask(viewer, show.id, '?limit=-3');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Limit must be a positive integer' });
  });

  it('the database hands over one page of entries, not the whole field', async () => {
    const taken = [];
    const client = prisma.$extends({
      query: {
        showEntry: {
          findMany: async ({ args, query }) => {
            const rows = await query(args);
            taken.push(rows.length);
            return rows;
          },
        },
      },
    });
    const page = await queries.getShowEntriesPage(show.id, viewer.id, { limit: 2, cursor: null }, { client });
    expect(page.entries).toHaveLength(2);
    expect(page.entryCount).toBe(7);
    // One row more than the page tells whether another page follows.
    expect(taken).toEqual([3]);
  });

  it('a horse that leaves while a page is read: the page and its counts are of one moment', async () => {
    const client = prisma.$extends({
      query: {
        showEntry: {
          findMany: async ({ args, query }) => {
            const rows = await query(args);
            await prisma.showEntry.deleteMany({ where: { id: entries[1].id } });
            return rows;
          },
        },
      },
    });
    const page = await queries.getShowEntriesPage(show.id, viewer.id, { limit: 20, cursor: null }, { client });
    expect(page.entries).toHaveLength(7);
    expect(page).toMatchObject({ entryCount: 7, yourEntered: 2 });
    expect(await read(viewer, show.id, '?limit=20')).toMatchObject({ entryCount: 6, yourEntered: 1 });
  });

  describe('a cursor that is not one of this list', () => {
    const at = new Date(enteredFrom).toISOString();
    const cursorParam = values => `cursor=${encodeURIComponent(encodeCursor(values))}`;

    it.each([
      ['plain text', () => 'cursor=nonsense'],
      ['the prefix alone', () => 'cursor=c1:'],
      ['broken JSON', () => `cursor=c1:${Buffer.from('[1,').toString('base64url')}`],
      ['JSON that is no list', () => `cursor=c1:${Buffer.from('{"a":1}').toString('base64url')}`],
      ['the list of shows', () => cursorParam([at, 5])],
      ['text for the id', () => cursorParam([show.id, at, 'x'])],
      ['an id past the database', () => cursorParam([show.id, at, 2147483648])],
      ['a negative id', () => cursorParam([show.id, at, -1])],
      ['no date', () => cursorParam([show.id, 'yesterday', 5])],
      ['a date past the database', () => cursorParam([show.id, '+275760-09-13T00:00:00.000Z', 5])],
      ['a date before the database', () => cursorParam([show.id, '-271821-04-20T00:00:00.000Z', 5])],
      ['null values', () => cursorParam([null, null, null])],
      ['sent twice', () => `${cursorParam([show.id, at, 5])}&${cursorParam([show.id, at, 6])}`],
      ['an object', () => 'cursor[a]=1'],
    ])('%s: 400', async (_label, query) => {
      const res = await ask(viewer, show.id, `?limit=2&${query()}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body).not.toHaveProperty('entries');
    });

    it("another show's cursor: 400, though it reads well on its own show", async () => {
      const other = await makeShow();
      await enter(other, rival, 2);
      await enter(other, rival, 3);
      const { pageInfo } = await read(viewer, other.id, '?limit=1');
      const query = `?limit=1&cursor=${encodeURIComponent(pageInfo.nextCursor)}`;
      expect((await read(viewer, other.id, query)).entries).toHaveLength(1);
      expect(await ask(viewer, show.id, query)).toMatchObject({
        status: 400,
        body: { success: false, message: 'Invalid cursor' },
      });
    });
  });
});

it('a huge limit reads 100 entries at most, and the next page the rest', async () => {
  const show = await makeShow();
  const horses = [];
  for (let i = 0; i < 101; i += 1) {
    const horse = await createTestHorse(prisma, {
      name: `${prefix}-${uid()}`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-01-01'),
      age: 7,
      userId: rival.id,
    });
    horseIds.push(horse.id);
    horses.push(horse);
  }
  await prisma.showEntry.createMany({
    data: horses.map(horse => ({ showId: show.id, horseId: horse.id, userId: rival.id })),
  });
  const { sizes, ids } = await walk(viewer, show.id, 999999999999);
  expect(sizes).toEqual([100, 1]);
  expect(new Set(ids).size).toBe(101);
  const whole = await read(viewer, show.id);
  expect(idsOf(whole)).toEqual(ids);
  expect(whole.entryCount).toBe(101);
}, 120000);

it('an empty field: no entries, no next page, both counts 0', async () => {
  const show = await makeShow();
  expect(await read(viewer, show.id, '?limit=5')).toMatchObject({
    entries: [],
    entryCount: 0,
    yourEntered: 0,
    pageInfo: { nextCursor: null, hasMore: false },
  });
});

it('a banned entrant and blocks both ways: on the pages and in the counts as in the whole field', async () => {
  const [banned, blocked, blocker] = await Promise.all(['banned', 'blocked', 'blocker'].map(r => fx.makeUser(0, r)));
  await prisma.conductRecord.create({
    data: { userId: banned.id, kind: 'ban', reason: 'fixture', issuedById: banned.id, issuedByRole: 'owner' },
  });
  await prisma.playerBlock.createMany({
    data: [
      { blockerId: viewer.id, blockedId: blocked.id, kind: 'block' },
      { blockerId: blocker.id, blockedId: viewer.id, kind: 'block' },
    ],
  });
  const show = await makeShow();
  const entered = [];
  for (const [minute, user] of [banned, blocked, blocker, viewer].entries()) {
    entered.push((await enter(show, user, minute)).entry.id);
  }
  expect(idsOf(await read(viewer, show.id))).toEqual(entered);
  expect((await walk(viewer, show.id, 1)).ids).toEqual(entered);
  expect(await read(viewer, show.id, '?limit=1')).toMatchObject({ entryCount: 4, yourEntered: 1 });
});

it('a cancelled show stays not found, by the page too', async () => {
  const show = await makeShow({ status: 'cancelled' });
  expect((await ask(viewer, show.id, '?limit=5')).status).toBe(404);
});

it('a stat point of a show still paying out is on no page but its owner’s', async () => {
  const show = await makeShow();
  const { horse } = await enter(show, rival, 1);
  // Above every other stat, so it is the first of the three shown.
  await prisma.horse.update({ where: { id: horse.id }, data: { precision: 999 } });
  await enter(show, viewer, 2);
  const paying = await makeShow({
    status: 'completed',
    stagedOrdering: [{ horseId: horse.id, userId: rival.id, placement: 1 }],
  });
  await prisma.competitionResult.create({
    data: {
      showId: paying.id,
      showName: paying.name,
      horseId: horse.id,
      entrantUserId: rival.id,
      discipline,
      score: 70,
      runDate: new Date(),
      placement: 1,
      prizeWon: 0,
      horsePointsAwarded: 10,
      statGains: { stat: 'precision', gain: 1 },
    },
  });

  const shown = async user => (await read(user, show.id, '?limit=1')).entries[0];
  expect(await shown(viewer)).toMatchObject({
    horseId: horse.id,
    topStats: [{ name: 'precision', value: 998 }, {}, {}],
  });
  expect((await shown(rival)).topStats[0]).toEqual({ name: 'precision', value: 999 });
  expect(await shown(viewer)).toEqual((await read(viewer, show.id)).entries[0]);
  expect(Object.keys(await shown(viewer)).sort()).toEqual(
    ['entryId', 'enteredAt', 'horseId', 'name', 'breed', 'level', 'ownerId', 'ownerName', 'topStats'].sort(),
  );

  const { nextCursor } = (await read(viewer, show.id, '?limit=1')).pageInfo;
  expect(decodeCursor(nextCursor, ['int', 'date', 'int'])).toHaveLength(3);
  expect((await read(rival, show.id, '?limit=1')).pageInfo.nextCursor).toBe(nextCursor);
});
