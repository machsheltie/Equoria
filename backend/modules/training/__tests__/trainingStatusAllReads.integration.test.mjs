/**
 * Equoria-o4ziu: GET /api/v1/training/status/:horseId (the horse page's read) loads the horse
 * and its training history once, however many disciplines there are, and answers byte for byte
 * what asking one discipline at a time answers.
 *
 * Real database, real app, no mocks. The shared client handle is pointed (before the app loads)
 * at a REAL PrismaClient with query-event logging, so the statements one request sends are
 * counted.
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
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

const { default: request } = await import('supertest');
const { default: app } = await import('../../../app.mjs');
const { getTrainingStatus } = await import('../controllers/trainingController.mjs');
const { getAllDisciplines } = await import('../../../utils/statMap.mjs');
const { generateTestToken } = await import('../../../tests/helpers/authHelper.mjs');
const { gameCalendarDate } = await import('../../../utils/gameTime.mjs');
const { birthDateForAge } = await import('../../../utils/horseAge.mjs');
const { isGaitedBreed } = await import('../../../utils/gaitedBreed.mjs');
const { assignTestTrainer, cleanupTestTrainers } = await import('../../../tests/helpers/assignTrainer.mjs');
const { createCleanupTracker } = await import('../../../__tests__/helpers/failLoudCleanup.mjs');
const { testHorseData } = await import('../../../__tests__/helpers/createTestHorse.mjs');

const PREFIX = `TestFixture-o4ziu-${randomBytes(4).toString('hex')}`;
const disciplines = getAllDisciplines();
const day = 24 * 60 * 60 * 1000;
const minute = 60 * 1000;
const cleanup = createCleanupTracker();
const horseIds = [];
let user;
let token;
let thoroughbred;
let gaitedBreed;
let seq = 0;

cleanup.add(() => cleanupTestTrainers(), 'trainers');
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'logs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.user.deleteMany({ where: { id: user?.id ?? '' } }), 'user');

beforeAll(async () => {
  const breeds = await prisma.breed.findMany();
  thoroughbred = breeds.find(breed => breed.name === 'Thoroughbred');
  gaitedBreed = breeds.find(breed => isGaitedBreed(breed));
  if (!thoroughbred || !gaitedBreed) {
    throw new Error('Needs the seeded Thoroughbred and a gaited breed; refusing to skip.');
  }
  user = await prisma.user.create({
    data: {
      email: `${PREFIX}@example.com`,
      username: PREFIX,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Status',
      lastName: 'Reads',
      emailVerified: true,
    },
  });
  token = generateTestToken({ id: user.id, role: user.role, email: user.email });
}, 60_000);

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await observedClient.$disconnect();
  }
}, 60_000);

/** A healthy six-year-old with a trainer, unless the options say otherwise. */
async function makeHorse({ age = 6, trainer = true, starLevel = null, logs = [], ...data } = {}) {
  seq += 1;
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `${PREFIX}-${seq}`,
      dateOfBirth: birthDateForAge(age),
      age,
      sex: 'Mare',
      userId: user.id,
      breedId: thoroughbred.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      lastVettedDate: gameCalendarDate(new Date()),
      ...data,
    }),
  });
  horseIds.push(horse.id);
  if (trainer) {
    const { trainer: row } = await assignTestTrainer(horse);
    if (starLevel) {
      await prisma.trainer.update({ where: { id: row.id }, data: { starLevel } });
    }
  }
  if (logs.length > 0) {
    await prisma.trainingLog.createMany({
      data: logs.map(([discipline, daysAgo]) => ({
        horseId: horse.id,
        discipline,
        trainedAt: new Date(Date.now() - daysAgo * day),
      })),
    });
  }
  return horse;
}

const get = path =>
  request(app).get(path).set('Origin', 'http://localhost:3000').set('Authorization', `Bearer ${token}`);

/** The whole answer and the answer built from the one-discipline path, both as sent. */
async function bothAnswers(horse) {
  const response = await get(`/api/v1/training/status/${horse.id}`);
  expect(response.status).toBe(200);
  const data = {};
  for (const discipline of disciplines) {
    data[discipline] = await getTrainingStatus(horse.id, discipline);
  }
  return {
    sent: response.text,
    oneByOne: JSON.stringify({ success: true, data }),
    data: response.body.data,
  };
}

const states = [
  [
    'untrained',
    {},
    data => {
      expect(data.Racing).toMatchObject({ eligible: true, reason: null, score: 0, cooldown: null });
      expect(data.Racing.expectedDisciplineGain).toBe(5);
      expect(data.Gaited.reason).toBe('Only gaited breeds can train in Gaited');
    },
  ],
  [
    'trained today',
    {
      logs: [['Racing', 0]],
      trainingCooldown: new Date(Date.now() + 7 * day - 30 * minute),
      disciplineScores: { Racing: 5 },
    },
    data => {
      expect(data.Racing).toMatchObject({ eligible: false, score: 5 });
      expect(data.Racing.lastTrainingDate).not.toBeNull();
      expect(data.Dressage.lastTrainingDate).toBeNull();
      expect(data.Dressage.cooldown).toMatchObject({ active: true, remainingDays: 7 });
    },
  ],
  [
    'trained several times in other disciplines, with a log under no listed name',
    {
      logs: [
        ['Dressage', 30],
        ['Dressage', 16],
        ['Show Jumping', 23],
        ['Obedience Training', 9],
        ['racing', 2],
      ],
      trainingCooldown: new Date(Date.now() + 5 * day - 30 * minute),
      disciplineScores: { Dressage: 10, 'Show Jumping': 5, Racing: 'drifted' },
    },
    data => {
      expect(data.Racing).toMatchObject({ lastTrainingDate: null, score: 0 });
      expect(data.Dressage.score).toBe(10);
      expect(Date.parse(data.Dressage.lastTrainingDate)).toBeGreaterThan(Date.now() - 17 * day);
      expect(Date.parse(data.Racing.cooldown.lastTrainingDate)).toBeGreaterThan(Date.now() - 3 * day);
    },
  ],
  [
    'cooldown just ended',
    { logs: [['Racing', 7]], trainingCooldown: new Date(Date.now() - 1000) },
    data => {
      expect(data.Racing).toMatchObject({ eligible: true, nextEligibleDate: null });
      expect(data.Racing.cooldown).toMatchObject({ active: false, remainingDays: 0 });
    },
  ],
  [
    'cooldown not yet ended',
    { logs: [['Racing', 7]], trainingCooldown: new Date(Date.now() + 30 * minute) },
    data => {
      expect(data.Racing).toMatchObject({ eligible: false });
      expect(data.Racing.cooldown).toMatchObject({ active: true, remainingHours: 1 });
    },
  ],
  ['under 3', { age: 2 }, data => expect(data.Racing.reason).toBe('Horse is under age')],
  [
    'a third birthday the nightly job has not recorded',
    { age: 2, dateOfBirth: birthDateForAge(3) },
    data => expect(data.Racing).toMatchObject({ eligible: true, horseAge: 3 }),
  ],
  ['21', { age: 21 }, data => expect(data.Racing.reason).toBe('Horse is too old to train')],
  ['over 21', { age: 30 }, data => expect(data.Racing.reason).toBe('Horse is too old to train')],
  [
    'in Bad health',
    { lastFedDate: null, lastVettedDate: null },
    data => expect(data.Racing.reason).toContain('is in Bad health and cannot train'),
  ],
  [
    'with a stored legacy Injured finding',
    { healthStatus: 'Injured' },
    data => expect(data.Racing.reason).toBe('A horse in Bad health cannot train - visit the Vet'),
  ],
  [
    'without a trainer',
    { trainer: false },
    data => {
      expect(data.Racing).toMatchObject({ code: 'trainerRequired', expectedDisciplineGain: 5 });
    },
  ],
  [
    'with an active Eager Learner and a trainer whose extra point is due',
    {
      epigeneticModifiers: { positive: ['eagerLearner'], negative: [], hidden: [] },
      starLevel: 'expert',
      trainerStarCarry: 40,
    },
    data => expect(data.Racing.expectedDisciplineGain).toBe(7),
  ],
  [
    'with a hidden Eager Learner',
    { epigeneticModifiers: { positive: [], negative: [], hidden: ['eagerLearner'] } },
    data => expect(data.Racing.expectedDisciplineGain).toBe(5),
  ],
  ['of a gaited breed', { gaited: true }, data => expect(data.Gaited).toMatchObject({ eligible: true, reason: null })],
];

describe('GET /api/v1/training/status/:horseId answers as one discipline at a time does', () => {
  it.each(states)(
    'a horse %s',
    async (_label, { gaited, ...options }, check) => {
      const horse = await makeHorse(gaited ? { ...options, breedId: gaitedBreed.id } : options);

      const { sent, oneByOne, data } = await bothAnswers(horse);

      expect(Object.keys(data)).toEqual(disciplines);
      expect(sent).toBe(oneByOne);
      check(data);
    },
    60_000,
  );
});

/** How many statements one request sends. */
async function statementsFor(path) {
  const { result, statements } = await recorder.measure(() => get(path));
  expect(result.status).toBe(200);
  // Signing in stamps user_presence without waiting for it (middleware/auth.mjs), so that
  // write can land inside or outside this window.
  return statements.filter(sql => !sql.startsWith('INSERT INTO "public"."user_presence"')).length;
}

describe('GET /api/v1/training/status/:horseId statements', () => {
  it('sends no more for every discipline than for one, however long the history', async () => {
    const fresh = await makeHorse({ starLevel: 'expert' });
    const veteran = await makeHorse({
      starLevel: 'expert',
      logs: Array.from({ length: 10 }, (_, round) =>
        disciplines.map((discipline, i) => [discipline, round * 30 + i + 1]),
      ).flat(),
    });

    const oneDiscipline = await statementsFor(`/api/v1/training/status/${fresh.id}/Racing`);
    const freshAll = await statementsFor(`/api/v1/training/status/${fresh.id}`);
    const veteranAll = await statementsFor(`/api/v1/training/status/${veteran.id}`);

    expect(disciplines.length).toBeGreaterThan(20);
    expect(veteranAll).toBe(freshAll);
    expect(freshAll).toBeLessThanOrEqual(oneDiscipline);
    expect(freshAll).toBeLessThanOrEqual(12);
  }, 60_000);
});
