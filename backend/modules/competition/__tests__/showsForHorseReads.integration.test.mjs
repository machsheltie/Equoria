/**
 * The Arena's questions about one horse, and the entry summary, cost the same number of database
 * statements however many shows are open and however many horses the player has (Equoria-r29zc).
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
const { getEntrySummary } = await import('../services/entrySummary.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { createTestHorse, cleanupTestHorses } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { competitionDateOfBirth, giveEligibleRider } = await import('../../../__tests__/helpers/eligibleCompetitor.mjs');

const { registryChampionshipColumns } = await import('./helpers/prestigeRankFixtures.mjs');

const dayMs = 24 * 60 * 60 * 1000;
const tag = randomBytes(4).toString('hex');
const horseIds = [];
const riderIds = [];
const cleanup = createCleanupTracker();
let player;
let horse;

// Every stat at 1000 makes level 16 in every discipline, so some of the first 15 shows take it.
const stats = Object.fromEntries(
  'speed stamina agility balance precision intelligence strength flexibility obedience focus'
    .split(' ')
    .map(name => [name, 1000]),
);

async function addHorse() {
  const made = await createTestHorse(
    prisma,
    {
      name: `TestFixture-r29zc-reads-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      dateOfBirth: competitionDateOfBirth(),
      age: 7,
      userId: player.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      ...stats,
    },
    horseIds,
  );
  await giveEligibleRider(prisma, { horseId: made.id, userId: player.id }, riderIds);
  return made;
}

/** The entry summary, and how many rows the database sent the server for it. */
async function summaryRows() {
  let rowCount = 0;
  const db = observedClient.$extends({
    query: {
      async $allOperations({ args, query }) {
        const rows = await query(args);
        rowCount += Array.isArray(rows) ? rows.length : 1;
        return rows;
      },
    },
  });
  const { horses } = await getEntrySummary({ userId: player.id, db });
  return { horses, rowCount };
}

/**
 * A page's answer, and how many rows the database sent the app for it. Rows of the models in
 * `uncounted` are left out.
 */
async function pageRows(path, uncounted = []) {
  const plainClient = observedClient;
  let rowCount = 0;
  // The app reaches its client through the handle above, so for this call it uses the counting one.
  observedClient = plainClient.$extends({
    query: {
      async $allOperations({ model, args, query }) {
        const rows = await query(args);
        if (!uncounted.includes(model)) {
          rowCount += Array.isArray(rows) ? rows.length : 1;
        }
        return rows;
      },
    },
  });
  try {
    const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
    const res = await request(app)
      .get(path)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    return { data: res.body.data, rowCount };
  } finally {
    observedClient = plainClient;
  }
}

/** addShows, with the shows running: their entries are active and the shows take no more. */
async function addRunningShows(name, count) {
  await addShows(name, count);
  await prisma.show.updateMany({
    where: { name: { startsWith: `r29zcReads ${tag} ${name} ` } },
    data: { status: 'executing' },
  });
}

/** `count` more open shows, over every level and four disciplines; every fifth one is entered. */
async function addShows(name, count) {
  const closeDate = new Date(Date.now() + 5 * dayMs);
  const disciplines = ['Dressage', 'Racing', 'Show Jumping', 'Gaited'];
  await prisma.show.createMany({
    data: Array.from({ length: count }, (_, index) => ({
      name: `r29zcReads ${tag} ${name} ${index}`,
      discipline: disciplines[index % 4],
      levelMin: 1 + (index % 20),
      levelMax: index % 3 === 0 ? 20 : 1 + (index % 20),
      entryFee: 0,
      prize: 0,
      runDate: closeDate,
      closeDate,
      openDate: new Date(Date.now() - 60_000),
      status: 'open',
    })),
  });
  const added = await prisma.show.findMany({
    where: { name: { startsWith: `r29zcReads ${tag} ${name} ` } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  await prisma.showEntry.createMany({
    data: added
      .filter((_, index) => index % 5 === 0)
      .map(({ id }) => ({ showId: id, horseId: horse.id, userId: player.id, feePaid: 0 })),
  });
}

async function measure(path, base = '/api/v1/competition') {
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const { result, statements } = await recorder.measure(async () => {
    const res = await request(app)
      .get(`${base}${path}`)
      .set('Origin', 'http://localhost:3000')
      .set('Authorization', `Bearer ${token}`);
    return res;
  });
  expect(result.status).toBe(200);
  return { body: result.body, statements: statements.length };
}

beforeAll(async () => {
  cleanup.add(() => observedClient.$disconnect(), 'observed client');
  const ownShows = { name: { startsWith: `r29zcReads ${tag} ` } };
  cleanup.add(async () => {
    await prisma.showEntry.deleteMany({ where: { show: ownShows } });
    await prisma.show.deleteMany({ where: ownShows });
    await prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } });
    await prisma.rider.deleteMany({ where: { id: { in: riderIds } } });
    await cleanupTestHorses(prisma, horseIds);
    await prisma.user.deleteMany({ where: { id: player.id } });
  }, 'fixtures');
  const name = `r29zcReads${tag}`;
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${name}@test.local`,
      username: name,
      password: 'irrelevant-hash',
      firstName: 'Arena',
      lastName: 'Reader',
      money: 0,
    },
  });
  horse = await addHorse();
}, 60_000);

afterAll(() => cleanup.run(), 60_000);

describe('statements of the Arena questions', () => {
  it('stay the same with many more shows and horses', async () => {
    const search = `q=${encodeURIComponent(`r29zcReads ${tag}`)}&limit=100&yourEntries=true`;
    const paths = {
      everyShow: () => `?${search}&forHorseId=${horse.id}`,
      enterable: () => `?${search}&forHorseId=${horse.id}&eligibleOnly=true`,
      summary: () => '/entry-summary',
    };
    const readAll = async () => {
      const answers = {};
      for (const [key, path] of Object.entries(paths)) {
        answers[key] = await measure(path());
      }
      return answers;
    };

    // Every kind of show and answer is there from the start: an empty read can cost fewer statements.
    await addShows('few', 15);
    await readAll();
    const few = await readAll();
    await addShows('many', 400);
    await addHorse();
    await addHorse();
    const many = await readAll();

    expect(few.everyShow.body.pagination.totalRecords).toBe(15);
    expect(many.everyShow.body.pagination.totalRecords).toBe(415);
    // Shows 6, 9 and 12: not entered, not Gaited, and open to level 16.
    expect(few.enterable.body.pagination.totalRecords).toBe(3);
    expect(many.enterable.body.pagination.totalRecords).toBeGreaterThan(few.enterable.body.pagination.totalRecords);
    expect(many.summary.body.data.horses).toHaveLength(3);

    for (const key of Object.keys(paths)) {
      expect(few[key].statements).toBeGreaterThan(0);
      expect([key, many[key].statements]).toEqual([key, few[key].statements]);
    }
  }, 60_000);

  it('stay the same with Registry Championships of many more breeds (Equoria-2xni0.6)', async () => {
    const breeds = await prisma.breed.findMany({ select: { id: true }, orderBy: { id: 'asc' }, take: 62 });
    const closeDate = new Date(Date.now() + 5 * dayMs);
    const open = (name, own) =>
      prisma.show.createMany({
        data: own.map(({ id }) => ({
          name: `r29zcReads ${tag} ${name} ${id}`,
          showType: 'conformation',
          discipline: 'Conformation',
          levelMin: 1,
          levelMax: 999,
          entryFee: 250,
          prize: 0,
          runDate: closeDate,
          closeDate,
          openDate: new Date(Date.now() - 60_000),
          status: 'open',
          ...registryChampionshipColumns(id),
        })),
      });
    const search = `?q=${encodeURIComponent(`r29zcReads ${tag} registry`)}&limit=100&forHorseId=${horse.id}`;
    const readAll = async () => [
      await measure(search),
      await measure(`${search}&eligibleOnly=true`),
      await measure('', '/api/v1/next-actions'),
    ];

    await open('registryFew', breeds.slice(0, 2));
    await readAll();
    const few = await readAll();
    await open('registryMany', breeds.slice(2));
    const many = await readAll();

    expect([few[0], many[0]].map(({ body }) => body.pagination.totalRecords)).toEqual([2, 62]);
    for (const { yourHorse } of many[0].body.data) {
      expect(['registryBreedRequired', 'prestigeRankRequired']).toContain(yourHorse.code);
    }
    expect(few[0].statements).toBeGreaterThan(0);
    expect(many.map(({ statements }) => statements)).toEqual(few.map(({ statements }) => statements));
  }, 60_000);

  it('reads no more rows for the entry summary when its horses hold many more entries', async () => {
    // Every fifth show is entered, so the first hundred already hold each of the four disciplines.
    await addShows('rowsFew', 100);
    const few = await summaryRows();
    await addShows('rowsMany', 400);
    const many = await summaryRows();

    const openEntries = ({ horses }) => horses.find(({ horseId }) => horseId === horse.id).openEntries;
    expect(openEntries(many)).toBe(openEntries(few) + 80);
    expect(many.rowCount).toBe(few.rowCount);
  }, 60_000);

  it.each([
    ['entryOptions', ({ id }) => `/api/v1/competition/show/${id}/entry-options`],
    ['nextActions', () => '/api/v1/next-actions'],
  ])(
    'reads no more rows for %s when its horses hold many more entries (Equoria-z3xhx)',
    async (page, pathFor) => {
      const closeDate = new Date(Date.now() + 5 * dayMs);
      const fifthType = await prisma.show.create({
        data: {
          name: `r29zcReads ${tag} ${page} fifth type`,
          discipline: 'Polo',
          levelMin: 1,
          levelMax: 999,
          entryFee: 0,
          prize: 0,
          runDate: closeDate,
          closeDate,
          openDate: new Date(Date.now() - 60_000),
          status: 'open',
        },
      });
      // Every fifth show is entered, so the first hundred already hold each of the four disciplines.
      await addRunningShows(`${page}Few`, 100);
      const path = pathFor(fifthType);
      // Home reads every open show, and other suites open and close shows in the same database:
      // its show rows are not counted, and its show suggestion is not compared.
      const uncounted = page === 'nextActions' ? ['Show'] : [];
      const owned = data => (page === 'nextActions' ? data.actions.filter(({ type }) => type !== 'compete') : data);
      await pageRows(path, uncounted);
      const few = await pageRows(path, uncounted);
      await addRunningShows(`${page}Many`, 400);
      const many = await pageRows(path, uncounted);

      expect(owned(many.data)).toEqual(owned(few.data));
      if (page === 'entryOptions') {
        // The horse's types are still all there: they are why it is refused a fifth.
        const { code, reason } = many.data.horses.find(({ horseId }) => horseId === horse.id);
        expect(code).toBe('disciplineTypeLimit');
        expect(reason).toContain('Dressage, Gaited, Racing, Show Jumping');
      }
      expect(few.rowCount).toBeGreaterThan(0);
      expect(many.rowCount).toBe(few.rowCount);
    },
    60_000,
  );
});
