/**
 * Equoria-90smo: GET /api/v1/horses reads each horse's newest result and its win count, not
 * every result the horse ever had.
 *
 * Real database, real app. The shared client handle is pointed (before the app loads) at a REAL
 * PrismaClient with query-event logging; the statements the list sends against
 * competition_results are then run again with their own parameters to count the rows each one
 * hands back. No mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

let observedClient = null;
const appClientHandle = new Proxy(
  {},
  {
    get(_target, prop) {
      if (!observedClient) {
        return prop === '$disconnect' ? async () => {} : undefined;
      }
      const value = Reflect.get(observedClient, prop);
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);
globalThis.__prisma = appClientHandle;

const { default: prisma, PrismaClient } = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);
let queryEvents = [];
observedClient.$on('query', event => queryEvents.push(event));

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');

const PREFIX = `TestFixture-90smo-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const showIds = [];
let seq = 0;

cleanup.add(() => prisma.competitionResult.deleteMany({ where: { horseId: { in: horseIds } } }), 'results');
cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

async function makePlayer() {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${seq}@example.com`,
      username: `${PREFIX}-${seq}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'History',
      lastName: 'Reads',
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const list = async () => {
    const res = await request(app).get('/api/v1/horses?limit=200').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    return new Map(res.body.data.map(horse => [horse.id, horse]));
  };
  return { ...user, list };
}

async function makeHorses(owner, count) {
  const template = await testHorseData(prisma, { name: PREFIX, sex: 'Mare', age: 8, userId: owner.id });
  const horses = await prisma.horse.createManyAndReturn({
    data: Array.from({ length: count }, () => ({ ...template, name: `${PREFIX}-horse-${(seq += 1)}` })),
    select: { id: true },
  });
  const ids = horses.map(h => h.id);
  horseIds.push(...ids);
  return ids;
}

const day = n => new Date(Date.UTC(2026, 0, n));

async function makeShows(count) {
  const shows = await prisma.show.createManyAndReturn({
    data: Array.from({ length: count }, () => ({
      name: `${PREFIX}-show-${(seq += 1)}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 100,
      runDate: day(1),
    })),
    select: { id: true, name: true },
  });
  showIds.push(...shows.map(s => s.id));
  return shows.sort((a, b) => a.id - b.id);
}

const resultRow = (horseId, show, extra) => ({
  horseId,
  showId: show.id,
  showName: show.name,
  discipline: 'Dressage',
  score: 50,
  placement: 2,
  ...extra,
});

/** A player with `herd` horses that each ran `history` shows, winning every other one. */
async function makeStable(herd, history) {
  const player = await makePlayer();
  const ids = await makeHorses(player, herd);
  const shows = await makeShows(history);
  await prisma.competitionResult.createMany({
    data: ids.flatMap(id =>
      shows.map((show, i) => resultRow(id, show, { placement: i % 2 === 0 ? 1 : 3, runDate: day(i + 1) })),
    ),
  });
  return { player, ids, shows };
}

/** The list once, with the statements it sent and the rows each result statement returned. */
async function measuredList(player) {
  queryEvents = [];
  const { result, statements } = await recorder.measure(() => player.list());
  // Signing in also stamps user_presence without waiting for it (stampLastActive in
  // middleware/auth.mjs), so that write can land inside or outside this window.
  const sent = new Set(statements.filter(sql => !sql.startsWith('INSERT INTO "public"."user_presence"')));
  const events = queryEvents.filter(e => sent.has(e.query));
  const rowsPerResultRead = [];
  for (const event of events.filter(e => e.query.includes('"competition_results"'))) {
    const rows = await observedClient.$queryRawUnsafe(event.query, ...JSON.parse(event.params));
    rowsPerResultRead.push(rows.length);
  }
  return { byId: result, statementCount: events.length, rowsPerResultRead: rowsPerResultRead.sort((a, b) => a - b) };
}

describe('GET /api/v1/horses result-history reads', () => {
  it('returns as many result rows for 20 shows a horse as for 1', async () => {
    const short = await makeStable(5, 1);
    const long = await makeStable(5, 20);

    const shortReads = await measuredList(short.player);
    const longReads = await measuredList(long.player);

    // One newest result and one win count per horse.
    expect(shortReads.rowsPerResultRead).toEqual([5, 5]);
    expect(longReads.rowsPerResultRead).toEqual([5, 5]);
    for (const id of long.ids) {
      expect(longReads.byId.get(id)).toMatchObject({
        firstPlaceWins: 10,
        hasChampionship: true,
        latestEvent: { showName: long.shows[19].name, placement: 3, date: day(20).toISOString() },
      });
    }
  }, 60_000);

  it('sends the same statements for 1 horse and for 100', async () => {
    const one = await makeStable(1, 20);
    const hundred = await makeStable(100, 20);

    const small = await measuredList(one.player);
    const large = await measuredList(hundred.player);

    expect(large.statementCount).toBe(small.statementCount);
    expect(small.rowsPerResultRead).toEqual([1, 1]);
    expect(large.rowsPerResultRead).toEqual([100, 100]);
  }, 60_000);

  it('answers for no results, no wins, several wins, no placing and a same-moment tie', async () => {
    const player = await makePlayer();
    const rival = await makePlayer();
    const [none, noWins, severalWins, unplaced, tied] = await makeHorses(player, 5);
    const [first, second, third] = await makeShows(3);
    await prisma.competitionResult.createMany({
      data: [
        resultRow(noWins, first, { placement: 2, runDate: day(1) }),
        resultRow(noWins, second, { placement: null, runDate: day(2) }),
        // Wins entered by an earlier owner stay with the horse.
        resultRow(severalWins, first, { placement: 1, runDate: day(3), entrantUserId: rival.id }),
        resultRow(severalWins, second, { placement: 1, runDate: day(1) }),
        resultRow(severalWins, third, { placement: 4, runDate: day(2) }),
        resultRow(unplaced, first, { placement: null, runDate: day(1) }),
        // Two results at one moment: the higher result id (the later row) is the latest.
        resultRow(tied, first, { placement: 1, runDate: day(5) }),
        resultRow(tied, second, { placement: 6, runDate: day(5) }),
      ],
    });

    const byId = await player.list();
    const answer = id => {
      const { latestEvent, firstPlaceWins, hasChampionship } = byId.get(id);
      return { latestEvent, firstPlaceWins, hasChampionship };
    };
    const event = (show, placement, n) => ({
      type: 'competition',
      showName: show.name,
      discipline: 'Dressage',
      placement,
      date: day(n).toISOString(),
    });

    expect(answer(none)).toEqual({ latestEvent: null, firstPlaceWins: 0, hasChampionship: false });
    expect(answer(noWins)).toEqual({ latestEvent: event(second, null, 2), firstPlaceWins: 0, hasChampionship: false });
    expect(answer(severalWins)).toEqual({ latestEvent: event(first, 1, 3), firstPlaceWins: 2, hasChampionship: true });
    expect(answer(unplaced)).toEqual({ latestEvent: event(first, null, 1), firstPlaceWins: 0, hasChampionship: false });
    expect(answer(tied)).toEqual({ latestEvent: event(second, 6, 5), firstPlaceWins: 1, hasChampionship: true });
  }, 60_000);
});
