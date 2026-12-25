import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { randomUUID } from 'node:crypto';

// Point the shared handle at a real query-logging client before the service loads.
let observedClient = null;
globalThis.__prisma = new Proxy(
  {},
  {
    get(_target, key) {
      if (key === '$disconnect') {
        return () => observedClient.$disconnect();
      }
      const value = observedClient?.[key];
      return typeof value === 'function' ? value.bind(observedClient) : value;
    },
  },
);

const {
  default: prisma,
  PrismaClient,
  sharedClientOmit,
} = await import('../../../../packages/database/prismaClient.mjs');
const { buildDatabaseUrl } = await import('../../../../packages/database/dbPoolConfig.mjs');
observedClient = new PrismaClient({
  datasources: { db: { url: buildDatabaseUrl(process.env.DATABASE_URL, process.env) } },
  log: [{ emit: 'event', level: 'query' }],
  omit: sharedClientOmit,
});
const { createQueryEventRecorder } = await import('../../../__tests__/helpers/queryEventRecorder.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');
const { getTrainableHorses } = await import('../services/trainingModelService.mjs');

const recorder = createQueryEventRecorder(observedClient);
const cleanup = createCleanupTracker();
let mare;
let oneHorse;
let hundredHorses;

beforeAll(async () => {
  const fixtureName = `TestFixture-trainable-reads-${randomUUID()}`;
  const owner = await prisma.user.create({
    data: {
      username: fixtureName,
      email: `${fixtureName}@example.com`,
      password: 'unused-for-service-test',
      firstName: 'Training',
      lastName: 'Reads',
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: owner.id } }), 'fixture horses');
  cleanup.add(() => prisma.user.delete({ where: { id: owner.id } }), 'fixture player');

  const now = new Date();
  const template = await testHorseData(prisma, {
    name: `${fixtureName}-mare`,
    userId: owner.id,
    sex: 'Mare',
    age: 6,
    healthStatus: 'Excellent',
    lastFedDate: now,
    lastVettedDate: gameCalendarDate(now, -18),
  });
  mare = await prisma.horse.create({
    data: {
      ...template,
      hungerSince: gameCalendarDate(now, -12),
      inFoalSinceDate: gameCalendarDate(now, -5),
    },
    select: { id: true, name: true },
  });
  oneHorse = await recorder.measure(() => getTrainableHorses(owner.id));

  await prisma.horse.createMany({
    data: Array.from({ length: 99 }, (_, index) => ({
      ...template,
      name: `${fixtureName}-${index + 2}`,
    })),
  });
  hundredHorses = await recorder.measure(() => getTrainableHorses(owner.id));
}, 60_000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
});

it('does not read the unused horse genome and task log columns', () => {
  const horseReads = hundredHorses.statements.filter(sql => /\bFROM\s+(?:"[^"]+"\.)?"horses"/i.test(sql));
  expect(horseReads.length).toBeGreaterThan(0);
  const sql = horseReads.join('\n');
  expect(sql).not.toMatch(/"(?:appearanceGenome|colorGenotype|taskLog)"/);
  expect(sql).toContain('"inFoalSinceDate"');
});

it('issues the same number of statements for 1 and 100 horses', () => {
  expect(oneHorse.result).toHaveLength(1);
  expect(hundredHorses.result).toHaveLength(100);
  expect(oneHorse.statements.length).toBeGreaterThan(0);
  expect(hundredHorses.statements).toHaveLength(oneHorse.statements.length);
});

it('gives the same health refusal to the hungry mare in foal in either stable size', () => {
  expect(oneHorse.result[0]).toMatchObject({
    id: mare.id,
    sex: 'Mare',
    canTrain: false,
    ineligibleReason: `${mare.name} is in Bad health and cannot train. A horse must be in Fair health or better to breed, train or enter a show. Feed and vet to restore health.`,
    trainableDisciplines: [],
  });
  expect(hundredHorses.result.find(horse => horse.id === mare.id)).toEqual(oneHorse.result[0]);
});

it('still rejects a missing player id and returns an empty list for an unknown player', async () => {
  await expect(getTrainableHorses('')).rejects.toThrow('User ID is required');
  await expect(getTrainableHorses(randomUUID())).resolves.toEqual([]);
});
