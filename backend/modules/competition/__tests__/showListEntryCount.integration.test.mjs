/**
 * The three show lists count the entries of the shows they list, and of no others
 * (Equoria-yuey7, Equoria-rpbnq): GET /api/v1/competition, GET /api/v1/shows and
 * GET /api/v1/competition/major-events. Every statement that reads show entries names the listed
 * shows, and a list sends the same number of statements however many shows are on it.
 *
 * The real app and database. The app's database client is a real one that also reports its
 * statements: the client module adopts a `globalThis.__prisma` handle installed before it loads.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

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

const { default: app } = await import('../../../app.mjs');
const { listShowsPaginated } = await import('../services/competitionRouteQueries.mjs');
const { browseShowsWhere, listBrowseShows } = await import('../services/playerShowView.mjs');
const { getMajorEvents } = await import('../services/majorEventsView.mjs');
const { withEntryCounts } = await import('../services/showEntryCounts.mjs');
const { majorEventClasses } = await import('../rules/competitionRewards.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { createTestHorse, cleanupTestHorses } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { competitionDateOfBirth } = await import('../../../__tests__/helpers/eligibleCompetitor.mjs');
const { majorEventColumns } = await import('./helpers/prestigeRankFixtures.mjs');

const tag = randomBytes(5).toString('hex');
const prefix = `TestFixture-yuey7-${tag}`;
const origin = 'http://localhost:3000';
const dayMs = 24 * 60 * 60 * 1000;
// Suites share a database, so these shows must not push another file's off a first page.
// GET /competition reads by runDate: competitionListView (1990), majorEventsList and
// teamShowGroundwork (2001) must stay ahead of these, and these ahead of ordinary shows.
// GET /shows and the Home suggestion read by closeDate: ownerShowCancel and majorEventEntry
// expect shows that close within days, so these close after them.
const runDate = new Date('2005-01-01T12:00:00.000Z');
const closeDate = new Date(Date.now() + 400 * dayMs);
const entryCounts = [0, 1, 3];

const showIds = [];
const horseIds = [];
const cleanup = createCleanupTracker();
let player;
let horses;

async function makeShows(count, { discipline = 'Dressage', major = false, entries = [] } = {}) {
  const made = [];
  for (let i = 0; i < count; i += 1) {
    const show = await prisma.show.create({
      data: {
        name: `${prefix}-show-${randomBytes(4).toString('hex')}`,
        showType: 'ridden',
        discipline,
        entryFee: 250,
        prize: 100,
        levelMin: 1,
        levelMax: 999,
        status: 'open',
        openDate: new Date(Date.now() - dayMs),
        closeDate,
        runDate,
        ...(major ? majorEventColumns({ eventClass: 'qualifier', showType: 'ridden', discipline: 'Dressage' }) : {}),
      },
    });
    showIds.push(show.id);
    made.push(show);
    const entered = horses.slice(0, entries[i] ?? 0);
    if (entered.length > 0) {
      await prisma.showEntry.createMany({
        data: entered.map(horse => ({ showId: show.id, horseId: horse.id, userId: player.id })),
      });
    }
  }
  return made;
}

const get = path =>
  request(app)
    .get(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${generateTestToken({ id: player.id, email: player.email, role: 'user' })}`);

const entryReads = events => events.filter(({ query }) => query.includes('"show_entries"'));

/** The show ids each statement that read show entries names; every one must name some. */
function showIdsNamedByEntryReads(events) {
  const reads = entryReads(events);
  expect(reads.length).toBeGreaterThan(0);
  return reads.map(({ query, params }) => {
    expect(query).toMatch(/"showId" IN \(/);
    return JSON.parse(params).filter(value => Number.isInteger(value) && value > 0);
  });
}

/** Every statement that read show entries names listed shows, and between them all of them. */
function expectEntryReadsLimitedTo(events, listedIds) {
  for (const named of showIdsNamedByEntryReads(events)) {
    expect(named.sort((a, b) => a - b)).toEqual([...listedIds].sort((a, b) => a - b));
  }
}

const iso = date => date.toISOString();

beforeAll(async () => {
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  cleanup.add(() => cleanupTestHorses(prisma, horseIds), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: [player?.id].filter(Boolean) } } }), 'user');
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}@test.local`,
      username: `yuey7${tag}`,
      password: 'irrelevant-hash',
      firstName: 'List',
      lastName: 'Counter',
    },
  });
  horses = [];
  for (let i = 0; i < Math.max(...entryCounts); i += 1) {
    horses.push(
      await createTestHorse(
        prisma,
        {
          name: `${prefix}-horse-${i}`,
          sex: 'Mare',
          dateOfBirth: competitionDateOfBirth(),
          age: 7,
          userId: player.id,
        },
        horseIds,
      ),
    );
  }
}, 60000);

afterAll(async () => {
  await cleanup.run();
  await observedClient.$disconnect();
}, 60000);

describe('shows with none, one and three entries', () => {
  let shows;
  beforeAll(async () => {
    shows = await makeShows(3, { discipline: `${prefix}-answers`, entries: entryCounts });
  }, 30000);

  it('GET /api/v1/competition sends each show with its own count', async () => {
    const res = await get('/api/v1/competition?limit=100&page=1');
    expect(res.status).toBe(200);
    const listed = shows.map(show => res.body.data.find(({ id }) => id === show.id));
    expect(listed).toEqual(
      shows.map((show, i) => ({
        id: show.id,
        name: show.name,
        discipline: show.discipline,
        showType: 'ridden',
        status: 'open',
        levelMin: 1,
        levelMax: 999,
        entryFee: 250,
        prizePool: 100,
        date: iso(runDate),
        runDate: iso(runDate),
        openDate: iso(show.openDate),
        closeDate: iso(closeDate),
        hostUserId: null,
        currentEntries: entryCounts[i],
      })),
    );
  });

  it('GET /api/v1/shows sends each show with its own count', async () => {
    const res = await get(`/api/v1/shows?limit=50&discipline=${prefix}-answers`);
    expect(res.status).toBe(200);
    const byId = [...res.body.data.shows].sort((a, b) => a.id - b.id);
    expect(byId).toEqual(
      shows.map((show, i) => ({
        id: show.id,
        name: show.name,
        description: null,
        discipline: show.discipline,
        showType: 'ridden',
        status: 'open',
        levelMin: 1,
        levelMax: 999,
        entryFee: 250,
        prize: 100,
        runDate: iso(runDate),
        openDate: iso(show.openDate),
        closeDate: iso(closeDate),
        entryCount: entryCounts[i],
      })),
    );
  });

  it('GET /api/v1/competition reads only the entries of the page it sends', async () => {
    const ids = shows.map(({ id }) => id);
    const { events } = await recorder.measure(() =>
      listShowsPaginated({ where: { id: { in: ids } }, skip: 0, limit: 2, readMore: async () => new Map() }),
    );
    // A page of two of the three: the third show's entries are not read.
    expectEntryReadsLimitedTo(events, ids.slice(0, 2));
  });

  it('GET /api/v1/shows reads only the entries of the shows it lists', async () => {
    const where = browseShowsWhere({ status: 'open', discipline: `${prefix}-answers` });
    const { events } = await recorder.measure(() => listBrowseShows(where, { skip: 0, take: 50 }));
    expectEntryReadsLimitedTo(
      events,
      shows.map(({ id }) => id),
    );
  });
});

describe('an empty list', () => {
  it('reads no show entries', async () => {
    const { result, events } = await recorder.measure(() => withEntryCounts([], observedClient));
    expect(result).toEqual([]);
    expect(entryReads(events)).toEqual([]);
  });
});

describe('the number of statements, for 1, 20 and 100 shows', () => {
  it.each([
    [
      'GET /api/v1/competition',
      ids => listShowsPaginated({ where: { id: { in: ids } }, skip: 0, limit: 100, readMore: async () => new Map() }),
    ],
    [
      'GET /api/v1/shows',
      (ids, discipline) => listBrowseShows(browseShowsWhere({ status: 'open', discipline }), { skip: 0, take: 100 }),
    ],
  ])(
    '%s sends the same',
    async (label, read) => {
      const sent = [];
      for (const size of [1, 20, 100]) {
        const discipline = `${prefix}-${label}-${size}`;
        const made = await makeShows(size, { discipline, entries: [1] });
        const ids = made.map(({ id }) => id);
        const { result, statements } = await recorder.measure(() => read(ids, discipline));
        expect(result.shows).toHaveLength(size);
        sent.push(statements.length);
      }
      expect(sent).toEqual([sent[0], sent[0], sent[0]]);
    },
    120000,
  );
});

describe('the major events', () => {
  const eventsOf = answer =>
    new Map(
      answer.weeks
        .flatMap(week => week.lines)
        .flatMap(line => line.events)
        .map(event => [event.showId, event]),
    );

  it('send each show its own count, read only the listed entries, in as many statements for 1, 20 and 100', async () => {
    const made = [];
    const sent = [];
    for (const size of [1, 20, 100]) {
      made.push(...(await makeShows(size - made.length, { major: true, entries: made.length ? [] : [3] })));
      if (size === 20) {
        // One with none (the next one made above) and one with one entry.
        await prisma.showEntry.create({
          data: { showId: made[2].id, horseId: horses[0].id, userId: player.id },
        });
      }
      const { result, statements, events } = await recorder.measure(() => getMajorEvents({ userId: player.id }));
      const listed = eventsOf(result);
      expect(made.filter(({ id }) => listed.has(id))).toHaveLength(size);
      expect(listed.get(made[0].id).entries).toBe(3);
      if (size > 1) {
        expect(listed.get(made[1].id).entries).toBe(0);
        expect(listed.get(made[2].id).entries).toBe(1);
      }
      // The view also reads shows it then leaves off, and other suites' major events: each read
      // names every listed show, and no show that is not a major event.
      for (const named of showIdsNamedByEntryReads(events)) {
        expect(named).toEqual(expect.arrayContaining([...listed.keys()]));
        const others = await prisma.show.count({
          where: {
            id: { in: named },
            OR: [{ prestigeEventClass: null }, { prestigeEventClass: { notIn: [...majorEventClasses] } }],
          },
        });
        expect(others).toBe(0);
      }
      sent.push(statements.length);
    }
    expect(sent).toEqual([sent[0], sent[0], sent[0]]);
  }, 120000);
});
