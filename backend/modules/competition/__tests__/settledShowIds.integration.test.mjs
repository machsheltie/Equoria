/**
 * Equoria-e31ko.2: getSettledShowIds, the read behind the crest badges beside show results
 * (design draft CR-13). A show is settled when it is `completed` AND holds no staged
 * placements. Real equoria_test database; a real Prisma client that records statements.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma, { PrismaClient } from '../../../../packages/database/prismaClient.mjs';
import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createQueryEventRecorder } from '../../../__tests__/helpers/queryEventRecorder.mjs';
import { getSettledShowIds, settledShowIdsLimit } from '../index.mjs';

const cleanup = createCleanupTracker();
const tag = randomBytes(4).toString('hex');
let observed;
let recorder;
const shows = {};

async function makeShow(label, extra) {
  const show = await prisma.show.create({
    data: {
      name: `TestFixture-settled-${label}-${tag}`,
      discipline: 'Dressage',
      levelMin: 1,
      levelMax: 10,
      entryFee: 0,
      prize: 0,
      runDate: new Date('2091-05-01T10:00:00Z'),
      ...extra,
    },
  });
  cleanup.add(() => prisma.show.delete({ where: { id: show.id } }), `show ${label}`);
  return show.id;
}

beforeAll(async () => {
  shows.settled = await makeShow('settled', { status: 'completed' });
  shows.conformation = await makeShow('conformation', { status: 'completed', showType: 'conformation' });
  shows.stillPaying = await makeShow('paying', { status: 'completed', stagedOrdering: [{ horseId: 1 }] });
  shows.open = await makeShow('open', { status: 'open' });
  shows.quarantined = await makeShow('quarantined', { status: 'quarantined', stagedOrdering: [{ horseId: 1 }] });
  observed = new PrismaClient({
    datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
    log: [{ emit: 'event', level: 'query' }],
    errorFormat: 'minimal',
  });
  recorder = createQueryEventRecorder(observed);
}, 30_000);

afterAll(async () => {
  await observed.$disconnect();
  await cleanup.run();
}, 30_000);

describe('getSettledShowIds', () => {
  it('names only the completed shows with no staged placements', async () => {
    const all = Object.values(shows);
    const settled = await getSettledShowIds(all);
    expect(settled).toEqual([shows.settled, shows.conformation].sort((a, b) => a - b));
  });

  it('counts a show once however often it is named, and ignores ids that name no show', async () => {
    expect(await getSettledShowIds([shows.settled, shows.settled, 2_000_000_000])).toEqual([shows.settled]);
  });

  it('answers an empty list with [] and runs no statement at all, however many settled shows exist', async () => {
    const { result, statements } = await recorder.measure(() => getSettledShowIds([], { client: observed }));
    expect(result).toEqual([]);
    expect(statements).toHaveLength(0);
  });

  it('is one statement, carrying the id list, for one id and for one hundred', async () => {
    const one = await recorder.measure(() => getSettledShowIds([shows.settled], { client: observed }));
    expect(one.statements).toHaveLength(1);
    expect(one.statements[0]).toMatch(/ANY\(/);
    const hundred = Array.from({ length: settledShowIdsLimit }, (_, index) => 1_900_000_000 + index);
    const many = await recorder.measure(() => getSettledShowIds(hundred, { client: observed }));
    expect(many.statements).toHaveLength(1);
    expect(many.result).toEqual([]);
  });

  it.each([
    ['a string id', () => ['1']],
    ['a fraction', () => [1.5]],
    ['zero', () => [0]],
    ['a negative id', () => [-3]],
    ['an id past the Postgres Int range', () => [2_147_483_648]],
    ['NaN', () => [Number.NaN]],
    ['a non-array', () => 'all'],
    ['more than one hundred ids', () => Array.from({ length: settledShowIdsLimit + 1 }, (_, index) => index + 1)],
  ])('throws for %s before any statement', async (_label, build) => {
    const { statements, result } = await recorder
      .measure(() => getSettledShowIds(build(), { client: observed }).catch(error => error))
      .catch(error => ({ result: error, statements: [] }));
    expect(result).toBeInstanceOf(Error);
    expect(statements).toHaveLength(0);
  });
});
