/**
 * One page of the shows list, and of a horse's show list, comes from one view of the shows
 * (Equoria-54vp8): which shows match, the status each is given and the total agree, even
 * when a show finishes settling while the page is being read. Both lists wait for a free
 * database connection rather than fail when every one is busy. Real database.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createTestHorse } from '../../../__tests__/helpers/createTestHorse.mjs';
import { getHorseShowResults } from '../services/competitionResultRecord.mjs';
import { browseShowsWhere, listBrowseShows } from '../services/playerShowView.mjs';
import { clearStagedOrdering } from '../shows/showSettlementRecovery.mjs';

const prefix = `TestFixture-54vp8v-${randomBytes(5).toString('hex')}`;
const cleanup = createCleanupTracker();
const showIds = [];
const page = { skip: 0, take: 20 };
let owner;
let horse;

/** A show whose placements are still being paid, in a discipline of its own. */
async function makeSettlingShow(label) {
  const closeDate = new Date(Date.now() - 60 * 60 * 1000);
  const show = await prisma.show.create({
    data: {
      name: `${prefix}-${label}`,
      discipline: `${prefix}-${label}`,
      levelMin: 1,
      levelMax: 5,
      entryFee: 0,
      prize: 100,
      runDate: closeDate,
      closeDate,
      status: 'completed',
      executedAt: closeDate,
      stagedOrdering: [{ horseId: 987654321, placement: 1 }],
    },
  });
  showIds.push(show.id);
  return show;
}

/**
 * The real client with one hook: when the page of shows has been read, `write` commits
 * on another connection before any later read starts. The count waits for it, so the
 * order is the same on every run. Every statement still runs on the real database.
 */
function clientWithWriteAfterPageRead(write) {
  let pageRead;
  const written = new Promise((resolve, reject) => {
    pageRead = () => write().then(resolve, reject);
  });
  return prisma.$extends({
    query: {
      show: {
        async findMany({ args, query }) {
          const rows = await query(args);
          await pageRead();
          return rows;
        },
        async count({ args, query }) {
          await written;
          return query(args);
        },
      },
    },
  });
}

beforeAll(async () => {
  cleanup.add(() => prisma.competitionResult.deleteMany({ where: { showId: { in: showIds } } }), 'results');
  cleanup.add(() => prisma.showEntry.deleteMany({ where: { showId: { in: showIds } } }), 'entries');
  cleanup.add(() => prisma.show.deleteMany({ where: { id: { in: showIds } } }), 'shows');
  owner = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}@test.com`,
      username: prefix.slice(-20),
      password: 'irrelevant-hash',
      firstName: 'One',
      lastName: 'View',
    },
  });
  horse = await createTestHorse(prisma, {
    name: `${prefix}-horse`,
    sex: 'Mare',
    dateOfBirth: new Date('2019-01-01'),
    age: 7,
    userId: owner.id,
  });
  cleanup.add(() => prisma.horse.delete({ where: { id: horse.id } }), 'horse');
  cleanup.add(() => prisma.user.delete({ where: { id: owner.id } }), 'user');
}, 60000);

afterAll(() => cleanup.run(), 30000);

describe('a show finishes settling while a page of the list is read', () => {
  it.each([['closed'], ['']])('status=%j: the page, each status and the total agree', async status => {
    const show = await makeSettlingShow(`settles-${status || 'all'}`);
    const where = browseShowsWhere({ status, discipline: show.discipline });
    const client = clientWithWriteAfterPageRead(() => clearStagedOrdering(show.id));

    const during = await listBrowseShows(where, page, { client });

    expect(during.shows.map(({ id, status: sent }) => [id, sent])).toEqual([[show.id, 'closed']]);
    expect(during.total).toBe(1);

    // The change is committed: the next read sees it in every part.
    const after = await listBrowseShows(where, page);
    expect(after.shows.map(({ id, status: sent }) => [id, sent])).toEqual(status ? [] : [[show.id, 'completed']]);
    expect(after.total).toBe(status ? 0 : 1);
  });
});

describe("a horse's last placement is paid while its show list is read", () => {
  it.each([
    ['a visitor', {}],
    ['its owner', { includeUnsettled: true }],
  ])('%s sees the show as still running, never as finished without its result', async (_label, options) => {
    const show = await makeSettlingShow(`paid-${_label.replaceAll(' ', '-')}`);
    await prisma.showEntry.create({ data: { showId: show.id, horseId: horse.id, userId: owner.id, feePaid: 0 } });
    let paid = false;
    // Once the horse's results have been read, the placement and the end of the show commit
    // on another connection before the last read starts.
    const client = prisma.$extends({
      query: {
        competitionResult: {
          async findMany({ args, query }) {
            const rows = await query(args);
            await prisma.competitionResult.create({
              data: {
                horseId: horse.id,
                showId: show.id,
                entrantUserId: owner.id,
                score: 71.5,
                placement: 2,
                discipline: show.discipline,
                runDate: show.runDate,
                showName: show.name,
                prizeWon: 30,
              },
            });
            await clearStagedOrdering(show.id);
            paid = true;
            return rows;
          },
        },
      },
    });
    const rowFor = ({ rows }) => rows.find(row => row.showId === show.id);

    const during = await getHorseShowResults(horse.id, page, { ...options, client });
    expect(paid).toBe(true);
    expect(rowFor(during)).toMatchObject({ status: 'running', placement: null, winnings: null });

    const after = await getHorseShowResults(horse.id, page, options);
    expect(rowFor(after)).toMatchObject({ status: 'completed', placement: 2, winnings: 30 });
  });
});

describe('every database connection is busy for a few seconds', () => {
  it('both lists wait their turn and answer', async () => {
    const url = new URL(buildDatabaseUrl(process.env.DATABASE_URL));
    const poolSize = Number(url.searchParams.get('connection_limit'));
    expect(poolSize).toBeGreaterThan(0);

    const started = Date.now();
    // $executeRaw is lazy: it is sent when it is awaited, so start each one here.
    const busy = Array.from({ length: poolSize }, async () => prisma.$executeRaw`SELECT pg_sleep(4)`);
    await new Promise(resolve => {
      setTimeout(resolve, 300);
    });
    const lists = await Promise.allSettled([
      listBrowseShows(browseShowsWhere({ status: 'closed', discipline: `${prefix}-none` }), page),
      getHorseShowResults(horse.id, page),
    ]);
    const waited = Date.now() - started;
    await Promise.all(busy);

    expect(lists.map(list => list.reason?.code ?? list.status)).toEqual(['fulfilled', 'fulfilled']);
    // They really did wait for a connection, past Prisma's own 2 second limit.
    expect(waited).toBeGreaterThan(3000);
  }, 30000);
});
