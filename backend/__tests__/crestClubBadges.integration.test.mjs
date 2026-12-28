/**
 * Club crests by club id, and the club that held a show (Equoria-0npnn.2; owner ruling Q-DESK-914).
 * Real database, real auth, real routes. The statement counts use a real Prisma client with
 * query-event logging (no mocks).
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { URLSearchParams } from 'node:url';
import request from 'supertest';

import app from '../app.mjs';
import prisma, { PrismaClient } from '../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../packages/database/dbPoolConfig.mjs';
import { generateTestToken } from '../tests/helpers/authHelper.mjs';
import { createQueryEventRecorder } from './helpers/queryEventRecorder.mjs';
import { schemaRows } from './helpers/schemaRows.mjs';
import { crestTestCatalog, testCrest } from '../modules/users/__tests__/fixtures/crestTestCatalog.mjs';
import { getPublicClubCrests } from '../app/queries/crestClubBadgesQuery.mjs';
import { getShowHostClub } from '../app/queries/crestResultBadgesQuery.mjs';

const origin = 'http://localhost:3000';
const memoryGuardBytes = 1.5 * 1024 * 1024 * 1024;
const unknownId = 2_000_000_000;
const rows = schemaRows('TestFixture-0npnn2');
let president;
let token;
let withCrest;
let withoutCrest;
let clubShow;
let observed;
let recorder;

const storeCrest = (club, crest) =>
  prisma.club.update({ where: { id: club.id }, data: { crest }, select: { id: true } });
const get = path =>
  request(app).get(`/api/v1/crest-badges${path}`).set('Origin', origin).set('Authorization', `Bearer ${token}`);
const hostClubOf = async show => {
  const res = await get(`/show/${show.id}`);
  expect(res.status).toBe(200);
  expect(Object.keys(res.body.data).sort()).toEqual(['crests', 'hostClub']);
  return res.body.data.hostClub;
};
const numbers = count => Array.from({ length: count }, (_unused, index) => unknownId + index);

beforeAll(async () => {
  president = await rows.player();
  token = generateTestToken({ id: president.id, email: president.email, role: 'user' });
  withCrest = await rows.club(president.id);
  withoutCrest = await rows.club(president.id);
  // Keys the public view never names ride in storage: they must not come out.
  await storeCrest(withCrest, { ...testCrest(), grantRef: 'secret-ref', userId: 'secret-id' });
  clubShow = await rows.show({ createdByClubId: withCrest.id });
  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);
}, 60_000);

afterEach(() => {
  expect(process.memoryUsage().rss).toBeLessThan(memoryGuardBytes);
});

afterAll(async () => {
  try {
    await observed?.$disconnect();
  } finally {
    await rows.cleanUp();
  }
}, 60_000);

describe('GET /crest-badges/clubs', () => {
  it('needs a signed-in player', async () => {
    const res = await request(app).get(`/api/v1/crest-badges/clubs?clubIds=${withCrest.id}`).set('Origin', origin);
    expect(res.status).toBe(401);
  });

  it('answers every unique club: its crest, or null for no crest and for no such club', async () => {
    const res = await get(`/clubs?clubIds=${[withCrest.id, withoutCrest.id, unknownId, withCrest.id].join(',')}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      crests: { [withCrest.id]: testCrest(), [withoutCrest.id]: null, [unknownId]: null },
    });
  });

  it('accepts one hundred of the longest ids, with every comma encoded', async () => {
    const query = new URLSearchParams({ clubIds: numbers(100).join(',') }).toString();
    expect(query).toContain('%2C');
    const res = await get(`/clubs?${query}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data.crests)).toHaveLength(100);
  });

  it.each([
    ['one hundred and one ids', `?clubIds=${numbers(101).join(',')}`, 'badgeTooManyClubs'],
    ['one hundred and one short ids', `?clubIds=${Array(101).fill(1).join(',')}`, 'badgeTooManyClubs'],
    ['a raw query over 8,192 characters', `?clubIds=${'1'.repeat(8200)}`, 'badgeQueryTooLong'],
    ['a repeated key', '?clubIds=1&clubIds=2', 'badgeQueryShape'],
    ['an array key', '?clubIds[]=1', 'badgeQueryShape'],
    ['an object key', '?clubIds[x]=1', 'badgeQueryShape'],
    ['a second key', '?clubIds=1&extra=1', 'badgeQueryShape'],
    ['the other list', '?userIds=1', 'badgeQueryShape'],
    ['no key', '', 'badgeQueryShape'],
    ['an empty value', '?clubIds=', 'badgeClubInvalid'],
    ['an empty entry', '?clubIds=1,,2', 'badgeClubInvalid'],
    ['a trailing comma', '?clubIds=1,', 'badgeClubInvalid'],
    ['a word', '?clubIds=1,abc', 'badgeClubInvalid'],
    ['zero', '?clubIds=0', 'badgeClubInvalid'],
    ['a negative id', '?clubIds=-1', 'badgeClubInvalid'],
    ['a decimal', '?clubIds=1.5', 'badgeClubInvalid'],
    ['a leading zero', '?clubIds=01', 'badgeClubInvalid'],
    ['an id past the Postgres Int range', '?clubIds=2147483648', 'badgeClubInvalid'],
  ])('refuses %s with 400', async (_what, query, code) => {
    const res = await get(`/clubs${query}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(code);
    expect(res.body.message).not.toMatch(/player/i);
    expect(res.body.data).toBeUndefined();
  });

  it('runs one statement for 1 club and for 100, and none for none', async () => {
    const measure = ids => recorder.measure(() => getPublicClubCrests(ids, { client: observed }));
    const one = await measure([withCrest.id]);
    const hundred = await measure([withCrest.id, withoutCrest.id, ...numbers(98)]);
    const none = await measure([]);

    expect([one, hundred, none].map(({ statements }) => statements.length)).toEqual([1, 1, 0]);
    expect(Object.keys(hundred.result)).toHaveLength(100);
    expect(hundred.result[withCrest.id]).toEqual(testCrest());
  });

  it('draws a retired part the club still holds', async () => {
    const holding = await rows.club(president.id);
    await storeCrest(holding, { ...testCrest(), emblem: 'temb04' });
    const crests = await getPublicClubCrests([holding.id], { catalog: crestTestCatalog });
    expect(crests[holding.id].retired).toEqual({ emblem: { label: 'Test option' } });
  });
});

describe('GET /crest-badges/show/:showId, the club that held the show', () => {
  it('names the club with its crest, and nothing else', async () => {
    expect(await hostClubOf(clubShow)).toEqual({ clubName: withCrest.name, crest: testCrest() });
  });

  it('names a club that has no crest', async () => {
    const show = await rows.show({ createdByClubId: withoutCrest.id });
    expect(await hostClubOf(show)).toEqual({ clubName: withoutCrest.name, crest: null });
  });

  it('names the club while the placements are still being paid, when the entrants still show nothing', async () => {
    const show = await rows.show({ createdByClubId: withCrest.id, stagedOrdering: [{ horseId: 1 }] });
    const res = await get(`/show/${show.id}`);
    expect(res.body.data).toEqual({ crests: {}, hostClub: { clubName: withCrest.name, crest: testCrest() } });
  });

  it.each([
    ['a show a player made', () => rows.show({ createdByUserId: president.id })],
    ['a show nobody made', () => rows.show()],
    ['a cancelled club show', () => rows.show({ createdByClubId: withCrest.id, status: 'cancelled' })],
    ['a show whose club is gone', () => rows.show({ createdByClubId: unknownId })],
    ['a show that does not exist', () => ({ id: unknownId })],
  ])('answers null for %s', async (_what, make) => {
    expect(await hostClubOf(await make())).toBeNull();
  });

  it('shows the crest the club has now beside an old result', async () => {
    const club = await rows.club(president.id);
    const show = await rows.show({ createdByClubId: club.id });
    await storeCrest(club, testCrest());
    expect((await hostClubOf(show)).crest).toEqual(testCrest());
    const next = { ...testCrest(), shape: 'tshap2' };
    await storeCrest(club, next);
    expect((await hostClubOf(show)).crest).toEqual(next);
  });

  it('runs two statements, the same for 1 result and for 30', async () => {
    const horses = [];
    for (let index = 0; index < 30; index += 1) {
      horses.push(await rows.horse({ userId: president.id }));
    }
    const counts = [];
    for (const results of [1, 30]) {
      const show = await rows.show({ createdByClubId: withCrest.id });
      await prisma.competitionResult.createMany({
        data: horses.slice(0, results).map((horse, index) => ({
          horseId: horse.id,
          showId: show.id,
          score: 90 - index,
          placement: index + 1,
          discipline: 'Dressage',
          runDate: new Date('2026-12-20T12:00:00Z'),
          showName: 'club show',
          prizeWon: 0,
          entrantUserId: president.id,
        })),
      });
      const { result, statements } = await recorder.measure(() => getShowHostClub(show.id, { client: observed }));
      expect(result.clubName).toBe(withCrest.name);
      counts.push(statements.length);
    }
    expect(counts).toEqual([2, 2]);
  }, 60_000);
});
