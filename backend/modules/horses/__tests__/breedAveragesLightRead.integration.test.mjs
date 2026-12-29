/**
 * Equoria-po33i: GET /api/v1/breeds/:id/conformation-averages aggregates in PostgreSQL so
 * one request reads a single summary row instead of every horse in the breed, and reads only
 * the breed's id and name instead of the whole row.
 *
 * Real database, real Express app. The shared client handle is pointed (before the app loads)
 * at a REAL PrismaClient with query-event logging; the statements the endpoint sends against
 * horses are then run again with their own parameters to count the rows returned. No mocks.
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

const {
  default: prisma,
  PrismaClient,
  Prisma,
  sharedClientOmit,
} = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  omit: sharedClientOmit,
  log: [{ emit: 'event', level: 'query' }],
  errorFormat: 'minimal',
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const recorder = createQueryEventRecorder(observedClient);

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');

const conformationRegions = [
  'head',
  'neck',
  'shoulders',
  'back',
  'hindquarters',
  'legs',
  'hooves',
  'topline',
  'overallConformation',
];

const allRegions = value => Object.fromEntries(conformationRegions.map(region => [region, value]));

const PREFIX = `TestFixture-po33i-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const userIds = [];
const breedIds = [];
const horseIds = [];
let seq = 0;

cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.breed.deleteMany({ where: { id: { in: breedIds } } }), 'breeds');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

async function makeOwner() {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      email: `${PREFIX}-${seq}@example.com`,
      username: `${PREFIX}-${seq}`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Breed',
      lastName: 'Averages',
      emailVerified: true,
    },
    select: { id: true },
  });
  userIds.push(user.id);
  return user.id;
}

async function makeBreed(label) {
  seq += 1;
  const breed = await prisma.breed.create({
    data: {
      name: `${PREFIX}-breed-${label}-${seq}`,
      description: 'Breed conformation averages integration fixture',
    },
    select: { id: true, name: true },
  });
  breedIds.push(breed.id);
  return breed;
}

async function makeHorses(ownerId, breedId, scoresList) {
  const template = await testHorseData(prisma, {
    name: PREFIX,
    sex: 'Mare',
    age: 8,
    userId: ownerId,
    breedId,
  });
  for (const conformationScores of scoresList) {
    seq += 1;
    const horse = await prisma.horse.create({
      data: {
        ...template,
        name: `${PREFIX}-horse-${seq}`,
        conformationScores,
      },
      select: { id: true },
    });
    horseIds.push(horse.id);
  }
}

async function measuredAverages(breedId) {
  const { result: res, events } = await recorder.measure(() =>
    request(app).get(`/api/v1/breeds/${breedId}/conformation-averages`),
  );
  expect(res.status).toBe(200);
  expect(res.body.success).toBe(true);

  const horseReads = [];
  for (const event of events.filter(e => e.query.includes('"horses"'))) {
    const params = JSON.parse(event.params);
    // Prisma logs a bound jsonb 'null' literal as JS null; replaying that as SQL NULL
    // turns `::jsonb <> $n` into `<> NULL` (0 rows). Cast logged nulls back to jsonb 'null'.
    let replayQuery = event.query;
    const replayParams = params.map((param, idx) => {
      const re = new RegExp(`::jsonb <> \\$${idx + 1}(?!\\d)`, 'g');
      if (param === null && re.test(replayQuery)) {
        replayQuery = replayQuery.replace(re, `::jsonb <> $${idx + 1}::jsonb`);
        return 'null';
      }
      return param;
    });
    const rows = await observedClient.$queryRawUnsafe(replayQuery, ...replayParams);
    horseReads.push(rows.length);
  }

  const breedEvents = events.filter(e => e.query.includes('"breeds"'));
  return { data: res.body.data, horseReads, breedEvents };
}

describe('GET /api/v1/breeds/:id/conformation-averages', () => {
  it('reads a single summary row from horses and omits the breed profile column', async () => {
    const ownerId = await makeOwner();
    const breed = await makeBreed('light-read');
    await makeHorses(ownerId, breed.id, [
      allRegions(70),
      allRegions(75),
      allRegions(80),
      allRegions(85),
      allRegions(90),
      allRegions(95),
    ]);

    const { data, horseReads, breedEvents } = await measuredAverages(breed.id);

    expect(horseReads).toEqual([1]);
    expect(breedEvents).toHaveLength(1);
    expect(breedEvents[0].query).not.toContain('breedGeneticProfile');
    expect(data).toEqual({
      breedId: String(breed.id),
      breedName: breed.name,
      horseCount: 6,
      averages: allRegions(82.5),
    });
  }, 60_000);

  it('keeps JS half-up rounding for 80, 80, 80, 81 -> 80.3', async () => {
    const ownerId = await makeOwner();
    const breed = await makeBreed('rounding');
    await makeHorses(ownerId, breed.id, [allRegions(80), allRegions(80), allRegions(80), allRegions(81)]);

    const { data } = await measuredAverages(breed.id);

    expect(data).toEqual({
      breedId: String(breed.id),
      breedName: breed.name,
      horseCount: 4,
      averages: allRegions(80.3),
    });
  }, 60_000);

  it('matches legacy counting and summing for missing regions, text scores, empty objects, arrays, DB null, and JSON null', async () => {
    const ownerId = await makeOwner();
    const breed = await makeBreed('edge-cases');
    const missingNeck = allRegions(60);
    delete missingNeck.neck;
    const textBack = { ...allRegions(60), back: '80' };

    await makeHorses(ownerId, breed.id, [
      allRegions(90),
      missingNeck,
      textBack,
      {},
      [],
      Prisma.DbNull,
      Prisma.JsonNull,
    ]);

    const { data } = await measuredAverages(breed.id);

    // 5 counted horses: full, missingNeck, textBack, {}, []. DB null and JSON null excluded.
    // Most regions: (90 + 60 + 60 + 0 + 0) / 5 = 42. neck and back: (90 + 60 + 0 + 0 + 0) / 5 = 30.
    expect(data).toEqual({
      breedId: String(breed.id),
      breedName: breed.name,
      horseCount: 5,
      averages: {
        ...allRegions(42),
        neck: 30,
        back: 30,
      },
    });
  }, 60_000);

  it('returns zero averages when a breed has only DB null and JSON null scores', async () => {
    const ownerId = await makeOwner();
    const breed = await makeBreed('only-nulls');
    await makeHorses(ownerId, breed.id, [Prisma.DbNull, Prisma.JsonNull]);

    const { data } = await measuredAverages(breed.id);

    expect(data).toEqual({
      breedId: String(breed.id),
      breedName: breed.name,
      horseCount: 0,
      averages: allRegions(0),
    });
  }, 60_000);

  it('returns zero averages for a breed with no horses', async () => {
    const breed = await makeBreed('empty');

    const { data } = await measuredAverages(breed.id);

    expect(data).toEqual({
      breedId: String(breed.id),
      breedName: breed.name,
      horseCount: 0,
      averages: allRegions(0),
    });
  }, 60_000);
});
