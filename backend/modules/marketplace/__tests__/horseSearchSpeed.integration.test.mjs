/**
 * Equoria-aqxv4.4: the Sale Catalog search stays fast with 200,000 horses.
 *
 * A page past the middle is read from the other end and turned round, so no page skips more
 * than half of the horses. These cases check that it is the same page, and how many rows the
 * database is asked to skip. How long the reads take at 200,000 horses was measured on GitHub;
 * nothing here depends on the clock.
 *
 * Real database, scoped fixtures, a real PrismaClient with query events. No mocks.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma, { PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { studStatuses } from '../../../constants/schema.mjs';
import { horseSearchPage, parseHorseSearch } from '../services/horseSearchQuery.mjs';

const PREFIX = `TestFixture-aqxv44-${randomBytes(5).toString('hex')}`;
const allHorses = {};
const allOffers = { forSale: 'true', atStud: 'true' };
const ticks = { allHorses, allOffers, forSale: { forSale: 'true' }, atStud: { atStud: 'true' } };
const sorts = ['newest', 'youngest', 'priceAsc', 'priceDesc'];
const everySearch = Object.entries(ticks).flatMap(([name, ticked]) =>
  sorts.map(sort => [`${name}, ${sort}`, { ...ticked, sort }]),
);

const cleanup = createCleanupTracker();
const horseIds = [];
const userIds = [];
let observed;
let recorder;
let viewer;
let seller;

async function player(role) {
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${role}@example.com`,
      username: `${PREFIX}-${role}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Search',
      lastName: role,
      emailVerified: true,
    },
  });
  userIds.push(user.id);
  return user;
}

async function makeHorse(extra) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${PREFIX}-${horseIds.length}`,
      sex: 'Stallion',
      userId: seller.id,
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

/** One page of this file's own horses. */
const read = (query, { client = prisma, limit = 3, ...rest } = {}) =>
  horseSearchPage(parseHorseSearch({ name: PREFIX, limit: String(limit), ...query, ...rest }), viewer.id, {
    client,
  });
const idsOf = page => page.items.map(horse => horse.id);

/** The statement that reads the order of the horses, and picks the page out of it. */
const orderStatement = events =>
  events.find(({ query }) => /FROM\s+("public"\.)?"horses"/.test(query) && /OFFSET \$\d+\s*$/.test(query));

/** The plan of a recorded statement when the database may neither sort nor read the whole table. */
async function planWithoutSorting({ query, params }) {
  const values = JSON.parse(params);
  const statement = query.replace(/\$(\d+)/g, (_, n) => `'${String(values[n - 1]).replaceAll("'", "''")}'`);
  return prisma.$transaction(async tx => {
    await tx.$executeRawUnsafe('SET LOCAL enable_seqscan = off');
    await tx.$executeRawUnsafe('SET LOCAL enable_sort = off');
    const lines = await tx.$queryRawUnsafe(`EXPLAIN ${statement}`);
    return lines.map(line => line['QUERY PLAN']).join('\n');
  });
}

/** How many horses the statements of one page told the database to skip. */
function rowsSkipped(events) {
  return Number(/(\d+)\]$/.exec(orderStatement(events).params)[1]);
}

beforeAll(async () => {
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  cleanup.add(() => observed.$disconnect(), 'observed client');
  recorder = createQueryEventRecorder(observed);
  viewer = await player('viewer');
  seller = await player('seller');

  // Prices, fees, birth dates and creation dates repeat, and some prices and fees are missing:
  // the places where a reversed order goes wrong.
  const prices = [500, null, 200, 500, 500, null, 900, 200];
  const fees = [null, 300, 300, 0, null, 300, 700, 100];
  const made = [new Date('2026-03-01T12:00:00Z'), new Date('2026-05-01T12:00:00Z'), null];
  for (let i = 0; i < 26; i += 1) {
    const forSale = i % 3 !== 0;
    const atStud = i % 2 === 0;
    await makeHorse({
      forSale,
      salePrice: prices[i % 8],
      studStatus: atStud ? [studStatuses.public, studStatuses.private][(i / 2) % 2] : studStatuses.none,
      studFee: fees[(i * 3) % 8],
      dateOfBirth: birthDateForAge(4 + (i % 3)),
      age: 4 + (i % 3),
      createdAt: made[(i * 5) % 3],
    });
  }
}, 60_000);

afterAll(async () => {
  await cleanup.run();
}, 60_000);

describe('Sale Catalog pages past the middle (Equoria-aqxv4.4)', () => {
  it.each(everySearch)('reads the same pages from the back as from the front: %s', async (_name, query) => {
    const front = idsOf(await read(query, { limit: 100 }));
    const lastPage = Math.ceil(front.length / 3);
    expect(lastPage).toBeGreaterThan(3);

    for (let page = 1; page <= lastPage; page += 1) {
      const { result, events } = await recorder.measure(() => read(query, { client: observed, page: String(page) }));
      expect([page, idsOf(result)]).toEqual([page, front.slice((page - 1) * 3, page * 3)]);
      expect(result.total).toBe(front.length);
      expect(result.pageInfo.hasMore).toBe(page < lastPage);
      // Never more than half of the horses; none for the last page.
      expect(rowsSkipped(events)).toBeLessThanOrEqual(page === lastPage ? 0 : front.length / 2);
      if (page < lastPage) {
        const next = await read(query, { cursor: result.pageInfo.nextCursor });
        expect([page, idsOf(next)]).toEqual([page, front.slice(page * 3, (page + 1) * 3)]);
      }
    }
  });

  it('reads the order by its own columns, not by whole horses', async () => {
    for (const [name, query] of everySearch) {
      const { events } = await recorder.measure(() => read(query, { client: observed, page: '2' }));
      const columns = /^\s*SELECT([\s\S]*?)FROM/.exec(orderStatement(events).query)[1];
      expect([name, columns]).toEqual([name, expect.not.stringMatching(/"phenotype"|"name"/)]);
    }
  });

  it('finds the newest horses by an index, from either end', async () => {
    for (const [name, ticked] of Object.entries(ticks)) {
      const query = { ...ticked, sort: 'newest' };
      const lastPage = String(Math.ceil((await read(query)).total / 3));
      for (const [page, scan] of [
        ['1', 'Index Scan'],
        [lastPage, 'Index Scan Backward'],
      ]) {
        const { events } = await recorder.measure(() => read(query, { client: observed, page }));
        const plan = await planWithoutSorting(orderStatement(events));
        expect([name, page, plan]).toEqual([
          name,
          page,
          expect.stringContaining(`${scan} using "horses_createdAt_id_idx"`),
        ]);
        expect(plan).not.toContain('Sort Key');
      }
    }
  });

  it('sends as many statements for the last page as for the first', async () => {
    for (const [, query] of everySearch) {
      const statementsFor = async page =>
        (await recorder.measure(() => read(query, { client: observed, limit: 5, page }))).statements.length;
      expect(await statementsFor('1')).toBeGreaterThan(0);
      expect(await statementsFor('2')).toBe(await statementsFor('1'));
    }
  });

  it('answers a page after the last with no horses and the true total', async () => {
    for (const [, query] of everySearch) {
      const first = await read(query);
      const far = await read(query, { page: '2147483647' });
      expect(far).toEqual({ items: [], total: first.total, pageInfo: { nextCursor: null, hasMore: false } });
    }
  });

  it('counts and reads one moment: a horse made between the two does not move the last page', async () => {
    const query = { ...allHorses, sort: 'newest' };
    const front = idsOf(await read(query, { limit: 100 }));
    const lastPage = Math.ceil(front.length / 3);
    let added;
    const interrupted = prisma.$extends({
      query: {
        horse: {
          async count({ args, query: count }) {
            const answer = await count(args);
            added = await makeHorse({ createdAt: new Date('2020-01-01T00:00:00Z') });
            return answer;
          },
        },
      },
    });

    const last = await read(query, { client: interrupted, page: String(lastPage) });

    expect(added).toBeDefined();
    expect(last.total).toBe(front.length);
    expect(idsOf(last)).toEqual(front.slice((lastPage - 1) * 3));
    const after = await read(query, { limit: 100 });
    expect(after.total).toBe(front.length + 1);
  });
});
