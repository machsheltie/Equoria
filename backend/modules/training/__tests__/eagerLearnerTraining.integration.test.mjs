/**
 * Eager Learner (Equoria-br8s1): an active Eager Learner adds +1 discipline gain
 * per completed training session (+6 in total, against the flat +5).
 *
 * Real DB, real trainHorse, no mocks. The rollback case uses a real Postgres
 * CHECK constraint scoped to the fixture horse.
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { trainHorse, trainRouteHandler } from '../controllers/trainingController.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { assignTestTrainer, cleanupTestTrainers } from '../../../tests/helpers/assignTrainer.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { disciplineGainBreakdown, hasActiveEagerLearner } from '../services/eagerLearnerTraining.mjs';
import { gameWideSuiteLock, gameWideSuiteWaitMs } from '../../../__tests__/helpers/gameWideSuiteLock.mjs';

// Time-back suites move pending deadlines on every player's rows, among them
// Horse.trainingCooldown and an open show's runDate and closeDate
// (modules/staff/services/timeBackRules.mjs). This file asserts values that move
// with them, so a time-back in the other CI worker would change them mid-test.
// It takes the game-wide suite lock in shared mode first and releases it last. It
// changes nothing game-wide, so other shared holders run alongside it
// (Equoria-g750f.1.1.1). The assertions are unchanged.
const suiteLock = gameWideSuiteLock({ shared: true });
beforeAll(() => suiteLock.take(), gameWideSuiteWaitMs);

afterAll(() => cleanupTestTrainers(), 60000);

const tag = randomBytes(4).toString('hex');
const fixturePrefix = 'TestFixture-br8s1';
const constraintName = `tf_br8s1_block_score_${tag}`;
const statSelect = Object.fromEntries(horseStatValues.map(stat => [stat, true]));

const active = { positive: ['eagerLearner'], negative: [], hidden: [], dormant: [] };
const hidden = { positive: [], negative: [], hidden: ['eagerLearner'], dormant: [] };
const dormant = { positive: [], negative: [], hidden: [], dormant: ['eagerLearner'] };
const plain = { positive: ['brave'], negative: [], hidden: [], dormant: [] };

let testUser;
let counter = 0;
const createdHorseIds = [];
const cleanup = createCleanupTracker();

async function createHorse(modifiers, extra = {}) {
  counter += 1;
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${fixturePrefix}-${counter}-${tag}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      userId: testUser.id,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      trainingCooldown: null,
      epigeneticModifiers: modifiers,
      ...extra,
    }),
  });
  await assignTestTrainer(horse);
  createdHorseIds.push(horse.id);
  return horse;
}

const readHorse = async id =>
  prisma.horse.findUnique({ where: { id }, select: { ...statSelect, disciplineScores: true, trainingCooldown: true } });

beforeAll(async () => {
  testUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${tag}@test.com`,
      username: `${fixturePrefix}-${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Eager',
      lastName: 'Learner',
      money: 100000,
    },
  });
}, 60000);

afterAll(async () => {
  cleanup.add(
    () => prisma.$executeRaw(Prisma.sql`ALTER TABLE horses DROP CONSTRAINT IF EXISTS ${Prisma.raw(constraintName)}`),
    'check constraint',
  );
  if (createdHorseIds.length) {
    cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: createdHorseIds } } }), 'trainingLogs');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: createdHorseIds } } }), 'horses');
  }
  if (testUser) {
    cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: testUser.id } }), 'xpEvents');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: testUser.id } }), 'users');
  }
  await cleanup.run();
}, 30000);

describe('disciplineGainBreakdown (pure)', () => {
  it('adds exactly 1 for an active Eager Learner and nothing otherwise', () => {
    expect(disciplineGainBreakdown(active, 5)).toEqual({ base: 5, eagerLearner: 1, total: 6 });
    for (const modifiers of [hidden, dormant, plain, null, undefined, [], 'x']) {
      expect(disciplineGainBreakdown(modifiers, 5)).toEqual({ base: 5, eagerLearner: 0, total: 5 });
    }
    expect(hasActiveEagerLearner(active)).toBe(true);
    expect(hasActiveEagerLearner(hidden)).toBe(false);
  });
});

describe('trainHorse with Eager Learner (Equoria-br8s1)', () => {
  it('an active Eager Learner session scores +6 against +5 for the control, with a breakdown and a log pair', async () => {
    const eager = await createHorse(active);
    const control = await createHorse(plain);

    const eagerResult = await trainHorse(eager.id, 'Dressage');
    const controlResult = await trainHorse(control.id, 'Dressage');

    expect(eagerResult.success).toBe(true);
    expect(eagerResult.disciplineScoreIncrease).toBe(6);
    expect(eagerResult.disciplineGain).toEqual({ base: 5, eagerLearner: 1, total: 6 });
    expect(eagerResult.message).toContain('+6 added');
    expect(controlResult.disciplineScoreIncrease).toBe(5);
    expect(controlResult.disciplineGain).toEqual({ base: 5, eagerLearner: 0, total: 5 });
    expect((await readHorse(eager.id)).disciplineScores).toEqual({ Dressage: 6 });
    expect((await readHorse(control.id)).disciplineScores).toEqual({ Dressage: 5 });
    const log = await prisma.trainingLog.findFirst({ where: { horseId: eager.id } });
    expect([log.scoreBefore, log.scoreAfter]).toEqual([0, 6]);
  });

  it('touches no stat, and sets the same one-week cooldown as the control', async () => {
    const eager = await createHorse(active);
    const control = await createHorse(plain);
    const eagerBefore = await readHorse(eager.id);
    await trainHorse(eager.id, 'Dressage');
    await trainHorse(control.id, 'Dressage');
    const eagerAfter = await readHorse(eager.id);
    const controlAfter = await readHorse(control.id);
    for (const stat of horseStatValues) {
      expect([stat, eagerAfter[stat]]).toEqual([stat, eagerBefore[stat]]);
    }
    const week = 7 * 24 * 60 * 60 * 1000;
    expect(Math.abs(eagerAfter.trainingCooldown - controlAfter.trainingCooldown)).toBeLessThan(60 * 1000);
    expect(eagerAfter.trainingCooldown.getTime() - Date.now()).toBeGreaterThan(week - 60 * 1000);
  });

  it('adds onto an existing score', async () => {
    const horse = await createHorse(active, { disciplineScores: { Dressage: 20 } });
    await trainHorse(horse.id, 'Dressage');
    expect((await readHorse(horse.id)).disciplineScores).toEqual({ Dressage: 26 });
  });

  it.each([
    ['hidden Eager Learner', hidden],
    ['dormant Eager Learner', dormant],
  ])('%s grants the plain +5 and a zero bonus in the breakdown', async (_label, modifiers) => {
    const horse = await createHorse(modifiers);
    const result = await trainHorse(horse.id, 'Dressage');
    expect(result.disciplineScoreIncrease).toBe(5);
    expect(result.disciplineGain.eagerLearner).toBe(0);
    expect((await readHorse(horse.id)).disciplineScores).toEqual({ Dressage: 5 });
  });

  it('a same-week retry and a cooldown-blocked other discipline grant nothing extra', async () => {
    const horse = await createHorse(active);
    expect((await trainHorse(horse.id, 'Dressage')).success).toBe(true);
    const retry = await trainHorse(horse.id, 'Dressage');
    const other = await trainHorse(horse.id, 'Racing');
    expect(retry.success).toBe(false);
    expect(other.success).toBe(false);
    expect((await readHorse(horse.id)).disciplineScores).toEqual({ Dressage: 6 });
  });

  it('two concurrent requests complete exactly one session: one +6', async () => {
    const horse = await createHorse(active);
    const results = await Promise.all([trainHorse(horse.id, 'Dressage'), trainHorse(horse.id, 'Dressage')]);
    expect(results.filter(r => r.success)).toHaveLength(1);
    expect((await readHorse(horse.id)).disciplineScores).toEqual({ Dressage: 6 });
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(1);
  });

  it('a refused session (ineligible horse) grants nothing', async () => {
    const horse = await createHorse(active, { healthStatus: 'Bad' });
    const result = await trainHorse(horse.id, 'Dressage');
    expect(result.success).toBe(false);
    expect((await readHorse(horse.id)).disciplineScores ?? {}).toEqual({});
  });

  it('stacks independently with Focused: +6 score and the +2 stat', async () => {
    const horse = await createHorse({ ...active, positive: ['eagerLearner', 'focused'] });
    const result = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    expect(result.disciplineScoreIncrease).toBe(6);
    expect(result.focusedStatGain).toEqual({ stat: 'precision', amount: 2 });
    const after = await readHorse(horse.id);
    expect(after.disciplineScores).toEqual({ Dressage: 6 });
    expect(after.precision).toBe(2);
  });

  it('a failure at the score write rolls everything back: no cooldown, log, score or XP', async () => {
    const horse = await createHorse(active);
    const xpBefore = (await prisma.user.findUnique({ where: { id: testUser.id }, select: { xp: true } })).xp;
    await prisma.$executeRaw(
      Prisma.sql`ALTER TABLE horses ADD CONSTRAINT ${Prisma.raw(constraintName)} CHECK (id <> ${Prisma.raw(
        String(horse.id),
      )} OR "disciplineScores" IS NULL OR "disciplineScores" = '{}'::jsonb) NOT VALID`,
    );
    let outcome;
    try {
      outcome = await trainHorse(horse.id, 'Dressage').then(
        value => ({ threw: false, value }),
        error => ({ threw: true, error }),
      );
    } finally {
      await prisma.$executeRaw(Prisma.sql`ALTER TABLE horses DROP CONSTRAINT IF EXISTS ${Prisma.raw(constraintName)}`);
    }
    expect(outcome.threw).toBe(true);
    const after = await readHorse(horse.id);
    expect(after.trainingCooldown).toBeNull();
    expect(after.disciplineScores?.Dressage).toBeUndefined();
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(0);
    const xpAfter = (await prisma.user.findUnique({ where: { id: testUser.id }, select: { xp: true } })).xp;
    expect(xpAfter).toBe(xpBefore);
  });

  // Contract change (Codex desk-round-1203, Equoria-br8s1): the response used to
  // carry disciplineGain { base: 5, eagerLearner: 1, total: 6 }, a code name and a
  // trait number. Players see only the approved total; the breakdown stays in
  // trainHorse's own result (asserted above).
  it('the route handler reports the +6 total and no breakdown', async () => {
    const call = async horseId => {
      const res = {
        statusCode: 200,
        body: null,
        status(c) {
          this.statusCode = c;
          return this;
        },
        json(b) {
          this.body = b;
          return this;
        },
      };
      await trainRouteHandler({ body: { horseId, discipline: 'Dressage' }, user: { id: testUser.id } }, res);
      return res;
    };
    const eager = await call((await createHorse(active)).id);
    expect(eager.body.success).toBe(true);
    expect(eager.body.disciplineScoreIncrease).toBe(6);
    expect(eager.body.updatedScore).toBe(6);
    expect(eager.body).not.toHaveProperty('disciplineGain');
    expect(JSON.stringify(eager.body)).not.toContain('eagerLearner');
    const control = await call((await createHorse(plain)).id);
    expect(control.body.disciplineScoreIncrease).toBe(5);
    expect(control.body.updatedScore).toBe(5);
    expect(control.body).not.toHaveProperty('disciplineGain');
  });
});

// Last: the next game-wide suite may start.
afterAll(() => suiteLock.release());
