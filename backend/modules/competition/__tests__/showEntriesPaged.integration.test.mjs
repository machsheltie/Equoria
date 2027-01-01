/**
 * GET /api/v1/competition/show/:showId/entries page by page (Equoria-71g96).
 *
 * ?limit and ?cursor read the entered field a page at a time; `entryCount` stays the whole
 * field and `yourEntered` is how many of its entries the reader made. Without them the answer
 * is the whole field, as before. Real routes, real database.
 *
 * The pages run in the order of the entry ids, which are handed out under the show's lock. The
 * time of entry is a clock's reading and need not follow the order in which entries commit.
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
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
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
const barrierClient = createBarrierClient();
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

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 60000);

describe('a field of seven, four of them entered at the same moment', () => {
  let show;
  let entries;

  beforeEach(async () => {
    show = await makeShow();
    entries = [];
    // The times of entry are in another order than the entries themselves.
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

  const byTime = () => [5, 1, 2, 3, 4, 6, 0].map(i => entries[i].id);
  const byEntry = () => entries.map(({ id }) => id);

  it('without limit and cursor: the whole field as before, with yourEntered added', async () => {
    const body = await read(viewer, show.id);
    expect(Object.keys(body).sort()).toEqual(
      ['success', 'show', 'entryCount', 'daysRemaining', 'entries', 'yourEntered'].sort(),
    );
    expect(Object.keys(body.show).sort()).toEqual(
      ['id', 'name', 'discipline', 'entryFee', 'status', 'closeDate'].sort(),
    );
    expect(idsOf(body)).toEqual(byTime());
    expect(body.entryCount).toBe(7);
    expect(body.yourEntered).toBe(2);
    expect((await read(rival, show.id)).yourEntered).toBe(5);
  });

  it.each([1, 2, 3, 6, 7, 8])('pages of %i: every entry once, in the order they were entered', async limit => {
    const { ids, sizes } = await walk(viewer, show.id, limit);
    expect(ids).toEqual(byEntry());
    expect(sizes.slice(0, -1).every(size => size === limit)).toBe(true);
    expect(sizes).toHaveLength(Math.ceil(7 / limit));
  });

  it('each page carries the rows of the whole field, the full count and yourEntered', async () => {
    const whole = await read(viewer, show.id);
    const first = await read(viewer, show.id, '?limit=6');
    const { entries: rows, pageInfo, ...rest } = first;
    const { entries: wholeRows, ...wholeRest } = whole;
    const allRows = [...wholeRows].sort((a, b) => a.entryId - b.entryId);
    expect(rows).toEqual(allRows.slice(0, 6));
    expect(rest).toEqual(wholeRest);
    expect(pageInfo).toEqual({ nextCursor: expect.any(String), hasMore: true });

    // The last page holds none of the reader's horses.
    const last = await read(viewer, show.id, `?limit=4&cursor=${encodeURIComponent(pageInfo.nextCursor)}`);
    expect(last.entries).toEqual(allRows.slice(6));
    expect(last).toMatchObject({ entryCount: 7, yourEntered: 2, pageInfo: { nextCursor: null, hasMore: false } });
  });

  it('the cursor holds only what the last row of its page already shows', async () => {
    const { entries: rows, pageInfo } = await read(viewer, show.id, '?limit=2');
    const held = JSON.parse(
      Buffer.from(pageInfo.nextCursor.slice('entrants:c1:'.length), 'base64url').toString('utf8'),
    );
    expect(held).toEqual([show.id, rows[1].entryId]);
  });

  it('a cursor alone continues with the usual page size, and an empty one starts at the top', async () => {
    const { pageInfo } = await read(viewer, show.id, '?limit=2');
    const rest = await read(viewer, show.id, `?cursor=${encodeURIComponent(pageInfo.nextCursor)}`);
    expect(idsOf(rest)).toEqual(byEntry().slice(2));
    const top = await read(viewer, show.id, '?cursor=&limit=2');
    expect(idsOf(top)).toEqual(byEntry().slice(0, 2));
  });

  it('horses that enter or leave between two pages: nobody else is skipped or repeated', async () => {
    const [first, second, third, ...others] = byEntry();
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

  it('an entrant with an earlier time than the last one read comes on a later page', async () => {
    let late;
    const { ids } = await walk(viewer, show.id, 2, {
      afterFirstPage: async () => {
        late = (await enter(show, rival, 0)).entry.id;
      },
    });
    expect(ids).toEqual([...byEntry(), late]);
  });

  it('a horse sold after it entered stays the entry of the player who entered it', async () => {
    const buyer = await fx.makeUser(0, 'buyer');
    await prisma.horse.update({ where: { id: entries[5].horseId }, data: { userId: buyer.id } });
    for (const query of ['', '?limit=6']) {
      expect((await read(viewer, show.id, query)).yourEntered).toBe(2);
      const seen = await read(buyer, show.id, query);
      expect(seen.yourEntered).toBe(0);
      expect(seen.entries.find(({ entryId }) => entryId === entries[5].id).ownerId).toBe(viewer.id);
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
    expect(idsOf(body)).toEqual(byEntry().slice(0, size));
    expect(body.pageInfo.hasMore).toBe(size < 7);
    expect(body.entryCount).toBe(7);
  });

  // The app's own paging check answers this on every list, before the route.
  it('a negative limit: 400, like every other list', async () => {
    const res = await ask(viewer, show.id, '?limit=-3');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ success: false, message: 'Limit must be a positive integer' });
  });

  it.each([
    ['offset[toString]=1', 'Offset'],
    ['offset[a]=1', 'Offset'],
    ['offset[0][toString]=1', 'Offset'],
    ['page[toString]=1', 'Page'],
    ['limit[toString]=1', 'Limit'],
    ['limit[a]=1', 'Limit'],
  ])('%s is no number: 400, on this list and on another', async (query, name) => {
    const answers = [
      await ask(viewer, show.id, `?cursor=&${query}`),
      await request(app)
        .get(`/api/v1/clubs?${query}`)
        .set('Origin', 'http://localhost:3000')
        .set('Authorization', `Bearer ${generateTestToken({ id: viewer.id, email: viewer.email, role: 'user' })}`),
    ];
    for (const res of answers) {
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ success: false, message: expect.stringMatching(`^${name} must be`) });
    }
  });

  it('a limit sent twice counts as its first, and an offset or page changes nothing', async () => {
    for (const query of ['?limit=2&limit=3', '?limit=2&offset=4', '?limit=2&page=3', '?limit=2&offset=many']) {
      expect(idsOf(await read(viewer, show.id, query))).toEqual(byEntry().slice(0, 2));
    }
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
    const cursorParam = values => `cursor=${encodeURIComponent(`entrants:${encodeCursor(values)}`)}`;

    it.each([
      ['plain text', () => 'cursor=nonsense'],
      ['the prefix alone', () => 'cursor=entrants:c1:'],
      ['broken JSON', () => `cursor=entrants:c1:${Buffer.from('[1,').toString('base64url')}`],
      ['JSON that is no list', () => `cursor=entrants:c1:${Buffer.from('{"a":1}').toString('base64url')}`],
      ['the list of shows', () => cursorParam([at, 5])],
      ['text for the id', () => cursorParam([show.id, 'x'])],
      ['a fraction for the id', () => cursorParam([show.id, 1.5])],
      ['an id past the database', () => cursorParam([show.id, 2147483648])],
      ['a negative id', () => cursorParam([show.id, -1])],
      ['a time in front of the id', () => cursorParam([show.id, at, 5])],
      ['the show alone', () => cursorParam([show.id])],
      ['null values', () => cursorParam([null, null])],
      ['sent twice', () => `${cursorParam([show.id, 5])}&${cursorParam([show.id, 6])}`],
      ['an object', () => 'cursor[a]=1'],
    ])('%s: 400', async (_label, query) => {
      const res = await ask(viewer, show.id, `?limit=2&${query()}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body).not.toHaveProperty('entries');
    });

    it("the sale list's cursor by price, when the price is this show's number: 400", async () => {
      // The Horse Marketplace packs [price, horse id] in the same way (offerPriceOrder.mjs).
      const saleCursor = encodeURIComponent(encodeCursor([show.id, 2147483000]));
      expect(await ask(viewer, show.id, `?limit=2&cursor=${saleCursor}`)).toMatchObject({
        status: 400,
        body: { success: false, message: 'Invalid cursor' },
      });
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

it('the real entry: who starts first and is entered last is on a later page, and nobody is there twice', async () => {
  const { showId } = await fx.createFundedShow({ prize: 100, entryFee: 10 });
  const slow = await fx.makeEntrant(10);
  const second = await fx.makeEntrant(10);
  const third = await fx.makeEntrant(10);
  const entered = async entrant => {
    const res = await fx.enter(showId, entrant);
    expect(res.statusCode).toBe(201);
    return prisma.showEntry.findFirstOrThrow({ where: { showId, horseId: entrant.horse.id } });
  };

  // The real entry has begun and waits for its player's row; two others get in before it.
  const hold = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${slow.owner.id} FOR UPDATE`,
  );
  let slowEntry;
  let secondRow;
  let thirdRow;
  let first;
  try {
    slowEntry = entered(slow);
    await hold.waitForQueued(1);
    secondRow = await entered(second);
    thirdRow = await entered(third);
    first = await read(viewer, showId, '?limit=1');
  } finally {
    await hold.release();
    await Promise.allSettled([slowEntry]);
  }
  const slowRow = await slowEntry;
  expect(idsOf(first)).toEqual([secondRow.id]);

  const rest = await read(viewer, showId, `?limit=5&cursor=${encodeURIComponent(first.pageInfo.nextCursor)}`);
  expect(idsOf(rest)).toEqual([thirdRow.id, slowRow.id]);
  expect(rest.entryCount).toBe(3);

  // The entry is stamped as it is written, not when it began: the whole field has the same order.
  expect(idsOf(await read(viewer, showId))).toEqual([secondRow.id, thirdRow.id, slowRow.id]);
}, 60000);

it('two entries whose times and commits are in opposite order: nobody is skipped or there twice', async () => {
  const show = await makeShow();
  const [slow, second, third] = await Promise.all(
    [1, 2, 3].map(() =>
      createTestHorse(
        prisma,
        {
          name: `${prefix}-${uid()}`,
          sex: 'Mare',
          dateOfBirth: new Date('2019-01-01'),
          age: 7,
          userId: rival.id,
        },
        horseIds,
      ),
    ),
  );
  // Without a time of its own a row takes the column's default: the start of its transaction.
  const enterAtStart = async (tx, horse) => {
    await tx.$queryRaw`SELECT "id" FROM "shows" WHERE "id" = ${show.id} FOR NO KEY UPDATE`;
    const [row] = await tx.$queryRaw`
      INSERT INTO "show_entries" ("showId", "horseId", "userId")
      VALUES (${show.id}, ${horse.id}, ${rival.id}) RETURNING "id", "createdAt"`;
    return row;
  };

  let secondRow;
  let thirdRow;
  let first;
  const slowRow = await barrierClient.$transaction(
    async tx => {
      await tx.$queryRaw`SELECT 1 AS "began" FROM pg_sleep(0.02)`;
      secondRow = await prisma.$transaction(inner => enterAtStart(inner, second));
      thirdRow = await prisma.$transaction(inner => enterAtStart(inner, third));
      first = await read(viewer, show.id, '?limit=1');
      return enterAtStart(tx, slow);
    },
    { maxWait: 20000, timeout: 30000 },
  );
  expect(slowRow.createdAt.getTime()).toBeLessThan(secondRow.createdAt.getTime());
  expect(idsOf(first)).toEqual([secondRow.id]);

  const rest = await read(viewer, show.id, `?limit=5&cursor=${encodeURIComponent(first.pageInfo.nextCursor)}`);
  expect(idsOf(rest)).toEqual([thirdRow.id, slowRow.id]);
  expect(rest.entryCount).toBe(3);
  // The whole field goes by time of entry, as before.
  expect(idsOf(await read(viewer, show.id))).toEqual([slowRow.id, secondRow.id, thirdRow.id]);
}, 60000);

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
  expect(decodeCursor(nextCursor.slice('entrants:'.length), ['int', 'int'])).toHaveLength(2);
  expect((await read(rival, show.id, '?limit=1')).pageInfo.nextCursor).toBe(nextCursor);
});
