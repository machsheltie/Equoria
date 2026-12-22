/**
 * What a player is sent about a show (Equoria-54vp8). GET /api/v1/shows and the two
 * create answers send a named list of fields and nothing else, and a show that is
 * still being settled reads as closed. Real routes, real database.
 *
 * The key lists below are exact on purpose: a new Show column that reaches a player
 * must fail here until someone decides it may.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { releaseShowEscrow } from '../../../__tests__/helpers/releaseShowEscrow.mjs';

const origin = 'http://localhost:3000';
const uid = () => randomBytes(5).toString('hex');
const prefix = `TestFixture-54vp8-${uid()}`;
// The list filters on the stored text, so a discipline of its own keeps these shows apart.
const discipline = `${prefix}-discipline`;
const privateMarker = `private-${uid()}`;

const listedKeys = [
  'closeDate',
  'description',
  'discipline',
  'entryCount',
  'entryFee',
  'id',
  'levelMax',
  'levelMin',
  'name',
  'openDate',
  'prize',
  'runDate',
  'showType',
  'status',
];
const createdKeys = [
  'closeDate',
  'createdByClubId',
  'createdByUserId',
  'description',
  'discipline',
  'entryFee',
  'id',
  'levelMax',
  'levelMin',
  'name',
  'openDate',
  'prize',
  'runDate',
  'showType',
  'status',
];

const stagedOrdering = [
  {
    horseId: 987654321,
    userId: privateMarker,
    horseName: privateMarker,
    score: 91.25,
    placement: 1,
    luck: 7.125,
    scoreInputs: { note: privateMarker },
  },
];

const cleanup = createCleanupTracker();
const shows = {};
let host;
let player;
let club;

const makeUser = async () => {
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `showlist-${uid()}@test.com`,
      username: `sl${uid()}`,
      password: 'irrelevant-hash',
      firstName: 'Show',
      lastName: 'List',
      money: 5000,
    },
  });
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { ...user, token };
};

const list = query =>
  request(app).get('/api/v1/shows').query(query).set('Authorization', `Bearer ${player.token}`).set('Origin', origin);

const post = async (user, path, body) => {
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${user.token}`] });
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${user.token}`)
    .set('Origin', origin)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
};

const idsOf = res => res.body.data.shows.map(show => show.id);
const sorted = ids => [...ids].sort((a, b) => a - b);

beforeAll(async () => {
  host = await makeUser();
  player = await makeUser();
  club = await prisma.club.create({
    data: {
      name: `${prefix}-club`,
      type: 'discipline',
      category: 'Dressage',
      description: 'show list test club',
      leaderId: host.id,
      treasuryBalance: 5000,
    },
  });
  await prisma.clubMembership.create({ data: { clubId: club.id, userId: host.id, role: 'president' } });
  const horse = await createTestHorse(prisma, {
    name: `${prefix}-horse`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId: host.id,
  });

  cleanup.add(async () => {
    const own = { OR: [{ createdByUserId: host.id }, { createdByClubId: club.id }] };
    const created = await prisma.show.findMany({
      where: { ...own, NOT: { discipline } },
      select: { id: true },
    });
    await releaseShowEscrow(created.map(show => show.id));
    await prisma.showEntry.deleteMany({ where: { horseId: horse.id } });
    await prisma.show.deleteMany({ where: own });
  }, 'shows');
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.clubMembership.deleteMany({ where: { clubId: club.id } }), 'membership');
  cleanup.add(() => prisma.club.delete({ where: { id: club.id } }), 'club');
  cleanup.add(
    () => prisma.userTransaction.deleteMany({ where: { userId: { in: [host.id, player.id] } } }),
    'userTransaction',
  );
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [host.id, player.id] } } }), 'users');

  // Close dates one hour apart, in this order, so the list's order is known.
  const states = [
    ['settled', { status: 'completed', executedAt: new Date() }],
    ['partlyPaid', { status: 'completed', executedAt: new Date(), stagedOrdering }],
    ['quarantined', { status: 'quarantined', stagedOrdering }],
    ['executing', { status: 'executing', claimedAt: new Date(), stagedOrdering }],
    ['closed', { status: 'closed', stagedOrdering }],
    ['open', { status: 'open' }],
    ['cancelled', { status: 'cancelled' }],
  ];
  const start = Date.now() + 60 * 60 * 1000;
  for (const [index, [key, state]] of states.entries()) {
    const closeDate = new Date(start + index * 60 * 60 * 1000);
    shows[key] = await prisma.show.create({
      data: {
        name: `${prefix}-show${index}`,
        discipline,
        levelMin: 1,
        levelMax: 5,
        entryFee: 10,
        prize: 100,
        runDate: closeDate,
        openDate: new Date(),
        closeDate,
        createdByUserId: host.id,
        prizeEscrow: 4321,
        feeEscrow: 1234,
        executionAttempts: 2,
        ...state,
      },
    });
  }
  await prisma.showEntry.create({
    data: { showId: shows.open.id, horseId: horse.id, userId: host.id, feePaid: 10 },
  });
}, 60000);

afterAll(() => cleanup.run(), 30000);

describe('GET /api/v1/shows sends a named list of fields only', () => {
  it.each([['closed'], ['completed'], ['open'], ['']])(
    'status=%s: every show has exactly the listed fields',
    async status => {
      const res = await list({ status, discipline });
      expect(res.status).toBe(200);
      expect(res.body.data.shows.length).toBeGreaterThan(0);
      for (const show of res.body.data.shows) {
        expect(Object.keys(show).sort()).toEqual(listedKeys);
      }
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(privateMarker);
      expect(text).not.toMatch(/stagedOrdering|luck|scoreInputs|Escrow|executionAttempts|claimedAt/);
      expect(text).not.toMatch(/quarantined|executing/);
    },
  );

  it('keeps the values of the fields it sends, with the real entry count', async () => {
    const res = await list({ discipline });
    expect(res.body.data.shows).toEqual([
      {
        id: shows.open.id,
        name: shows.open.name,
        description: null,
        discipline,
        showType: 'ridden',
        status: 'open',
        levelMin: 1,
        levelMax: 5,
        entryFee: 10,
        prize: 100,
        runDate: shows.open.runDate.toISOString(),
        openDate: shows.open.openDate.toISOString(),
        closeDate: shows.open.closeDate.toISOString(),
        entryCount: 1,
      },
    ]);
  });
});

describe('a show that is still being settled reads as closed', () => {
  it('status=closed lists closed, held back, running and partly paid shows, all as closed', async () => {
    const res = await list({ status: 'closed', discipline });
    expect(idsOf(res)).toEqual([shows.partlyPaid.id, shows.quarantined.id, shows.executing.id, shows.closed.id]);
    expect(res.body.data.shows.every(show => show.status === 'closed')).toBe(true);
    expect(res.body.data.pagination).toEqual({ page: 1, limit: 20, total: 4, totalPages: 1 });
  });

  it('status=completed lists only the show whose placements are all paid', async () => {
    const res = await list({ status: 'completed', discipline });
    expect(idsOf(res)).toEqual([shows.settled.id]);
    expect(res.body.data.shows[0].status).toBe('completed');
    expect(res.body.data.pagination.total).toBe(1);
  });

  it('an empty status lists every show but the cancelled one, soonest close first', async () => {
    const res = await list({ status: '', discipline });
    expect(res.body.data.shows.map(({ id, status }) => [id, status])).toEqual([
      [shows.settled.id, 'completed'],
      [shows.partlyPaid.id, 'closed'],
      [shows.quarantined.id, 'closed'],
      [shows.executing.id, 'closed'],
      [shows.closed.id, 'closed'],
      [shows.open.id, 'open'],
    ]);
  });

  it('pages through the closed shows without losing or repeating one', async () => {
    const pages = [];
    for (const page of [1, 2]) {
      const res = await list({ status: 'closed', discipline, limit: 3, page });
      expect(res.body.data.pagination).toEqual({ page, limit: 3, total: 4, totalPages: 2 });
      pages.push(...idsOf(res));
    }
    expect(sorted(pages)).toEqual(
      sorted([shows.partlyPaid.id, shows.quarantined.id, shows.executing.id, shows.closed.id]),
    );
  });

  it('status=cancelled still answers with an empty list', async () => {
    const res = await list({ status: 'cancelled', discipline });
    expect(res.status).toBe(200);
    expect(res.body.data.shows).toEqual([]);
  });
});

describe('a filter a player may not use is refused', () => {
  it.each([['quarantined'], ['executing']])(
    'status=%s, an internal status, answers 400 and names only the public ones',
    async status => {
      const res = await list({ status, discipline });
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        success: false,
        code: 'invalidShowStatus',
        message: 'Status must be one of: open, closed, completed',
      });
    },
  );

  it.each([['banana'], ['Open'], ['toString']])('status=%s, no show status at all, sends no show', async status => {
    const res = await list({ status, discipline });
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ success: false, code: 'internalError' });
    expect(res.body.data).toBeUndefined();
  });

  it.each([
    ['status[not]=open', 'invalidShowStatus'],
    ['status=open&status=closed', 'invalidShowStatus'],
    ['discipline[contains]=a', 'invalidShowDiscipline'],
    ['discipline=Dressage&discipline=Racing', 'invalidShowDiscipline'],
  ])('?%s answers 400', async (query, code) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ success: false, code });
  });
});

describe('the create answers send a named list of fields only', () => {
  it('POST /api/v1/shows/create', async () => {
    const res = await post(host, '/api/v1/shows/create', {
      name: `${prefix}-hosted`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 10,
    });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data.show).sort()).toEqual(createdKeys);
    expect(res.body.data.show).toMatchObject({ prize: 100, status: 'open', createdByUserId: host.id });
  });

  it('POST /api/v1/shows/club', async () => {
    const res = await post(host, '/api/v1/shows/club', {
      clubId: club.id,
      name: `${prefix}-parade`,
      discipline: 'Dressage',
      level: 1,
      entryFee: 0,
      showType: 'parade',
    });
    expect(res.status).toBe(201);
    expect(Object.keys(res.body.data.show).sort()).toEqual(createdKeys);
    expect(res.body.data.show).toMatchObject({ showType: 'parade', createdByClubId: club.id });
  });
});
