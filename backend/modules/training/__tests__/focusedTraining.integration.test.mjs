/**
 * Focused (Equoria-issgt): an active Focused adds +2 to exactly one of the trained
 * discipline's three scoring stats, on top of the flat +5 discipline score.
 *
 * Real DB, real trainHorse, no mocks. The random source is the injected `rng`
 * option, so each of the three slots is driven deterministically. The rollback
 * case uses a real Postgres CHECK constraint scoped to the fixture horse.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): the file adds and drops a
 * CHECK constraint with ALTER TABLE horses. A table-level lock beside another
 * file queues behind that file's held row lock and holds up its next write to
 * the table, which that file's row-lock barrier would count as queued.
 *
 * @gameWideLock exclusive
 */
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma, { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { trainHorse } from '../controllers/trainingController.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { disciplineStats } from '../../competition/index.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { assignTestTrainer, cleanupTestTrainers, testTrainerFee } from '../../../tests/helpers/assignTrainer.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { focusedStatGain } from '../services/focusedTraining.mjs';

afterAll(() => cleanupTestTrainers(), 60000);

const tag = randomBytes(4).toString('hex');
const fixturePrefix = 'TestFixture-issgt';
const constraintName = `tf_issgt_block_stat_${tag}`;
const statSelect = Object.fromEntries(horseStatValues.map(stat => [stat, true]));

const active = { positive: ['focused'], negative: [], hidden: [], dormant: [] };
const hidden = { positive: [], negative: [], hidden: ['focused'], dormant: [] };
const dormant = { positive: [], negative: [], hidden: [], dormant: ['focused'] };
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

const readStats = async id =>
  prisma.horse.findUnique({ where: { id }, select: { ...statSelect, disciplineScores: true } });

beforeAll(async () => {
  testUser = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${fixturePrefix}-${tag}@test.com`,
      username: `${fixturePrefix}-${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Focused',
      lastName: 'Training',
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

describe('focusedStatGain (pure)', () => {
  it('for every one of the 24 disciplines, each of its three stats is selectable and no other is', () => {
    for (const [discipline, stats] of Object.entries(disciplineStats)) {
      const picked = [0, 0.34, 0.67, 0.999999].map(r => focusedStatGain(active, discipline, () => r).stat);
      expect([discipline, picked]).toEqual([discipline, [stats[0], stats[1], stats[2], stats[2]]]);
    }
  });

  it('is inert for hidden, dormant, absent Focused and for an unknown discipline', () => {
    expect(focusedStatGain(hidden, 'Dressage', () => 0)).toBeNull();
    expect(focusedStatGain(dormant, 'Dressage', () => 0)).toBeNull();
    expect(focusedStatGain(plain, 'Dressage', () => 0)).toBeNull();
    expect(focusedStatGain(null, 'Dressage', () => 0)).toBeNull();
    expect(focusedStatGain(active, 'Not A Discipline', () => 0)).toBeNull();
  });
});

describe('trainHorse with Focused (Equoria-issgt)', () => {
  // Dressage scoring stats are precision, flexibility, obedience (Equoria-10u77.3; old contract: focus).
  it.each([
    [0, 'precision'],
    [0.5, 'flexibility'],
    [0.99, 'obedience'],
  ])('rng %s raises exactly %s by 2 and the Dressage score by the flat 5', async (r, expectedStat) => {
    const horse = await createHorse(active);
    const before = await readStats(horse.id);

    const result = await trainHorse(horse.id, 'Dressage', { rng: () => r });

    expect(result.success).toBe(true);
    expect(result.disciplineScoreIncrease).toBe(5);
    expect(result.focusedStatGain).toEqual({ stat: expectedStat, amount: 2 });
    const after = await readStats(horse.id);
    for (const stat of horseStatValues) {
      expect([stat, after[stat]]).toEqual([stat, before[stat] + (stat === expectedStat ? 2 : 0)]);
    }
    expect(after.disciplineScores).toEqual({ Dressage: 5 });
  });

  it('chooses within the trained discipline only (Racing: speed, stamina, strength)', async () => {
    const racing = disciplineStats.Racing;
    expect(racing).toEqual(['speed', 'stamina', 'strength']);
    for (const [r, expectedStat] of [
      [0, 'speed'],
      [0.5, 'stamina'],
      [0.99, 'strength'],
    ]) {
      const horse = await createHorse(active);
      const result = await trainHorse(horse.id, 'Racing', { rng: () => r });
      expect(result.focusedStatGain.stat).toBe(expectedStat);
      expect((await readStats(horse.id))[expectedStat]).toBe(2);
    }
  });

  it('is not capped: a stat already above 100 keeps growing', async () => {
    const horse = await createHorse(active, { precision: 150 });
    await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    expect((await readStats(horse.id)).precision).toBe(152);

    const high = await createHorse(active, { precision: 99 });
    await trainHorse(high.id, 'Dressage', { rng: () => 0 });
    expect((await readStats(high.id)).precision).toBe(101);
  });

  it.each([
    ['hidden Focused', hidden],
    ['dormant Focused', dormant],
    ['a horse without Focused', plain],
  ])('%s grants +5 discipline only: no stat moves and no focusedStatGain', async (_label, modifiers) => {
    const horse = await createHorse(modifiers);
    const before = await readStats(horse.id);

    const result = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });

    expect(result.success).toBe(true);
    expect(result).not.toHaveProperty('focusedStatGain');
    const { disciplineScores, ...stats } = await readStats(horse.id);
    const { disciplineScores: _unused, ...statsBefore } = before;
    expect(stats).toEqual(statsBefore);
    expect(disciplineScores).toEqual({ Dressage: 5 });
  });

  it('a same-week retry is refused and grants no second +2', async () => {
    const horse = await createHorse(active);
    const first = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    expect(first.success).toBe(true);

    const retry = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    const otherDiscipline = await trainHorse(horse.id, 'Racing', { rng: () => 0 });

    expect(retry.success).toBe(false);
    expect(retry).not.toHaveProperty('focusedStatGain');
    expect(otherDiscipline.success).toBe(false);
    const after = await readStats(horse.id);
    expect(after.precision).toBe(2);
    expect(after.speed).toBe(0);
    expect(after.disciplineScores).toEqual({ Dressage: 5 });
  });

  it('a refused session (ineligible horse) grants no stat', async () => {
    const horse = await createHorse(active, { healthStatus: 'Bad' });
    const before = await readStats(horse.id);
    const result = await trainHorse(horse.id, 'Dressage', { rng: () => 0 });
    expect(result.success).toBe(false);
    expect(await readStats(horse.id)).toEqual(before);
  });

  it('a failure at the stat write rolls everything back: no cooldown, log, score, XP or stat', async () => {
    const horse = await createHorse(active);
    const xpBefore = (await prisma.user.findUnique({ where: { id: testUser.id }, select: { xp: true } })).xp;
    await prisma.$executeRaw(
      Prisma.sql`ALTER TABLE horses ADD CONSTRAINT ${Prisma.raw(constraintName)} CHECK (id <> ${Prisma.raw(
        String(horse.id),
      )} OR precision < 1) NOT VALID`,
    );
    let outcome;
    try {
      outcome = await trainHorse(horse.id, 'Dressage', { rng: () => 0 }).then(
        value => ({ threw: false, value }),
        error => ({ threw: true, error }),
      );
    } finally {
      await prisma.$executeRaw(Prisma.sql`ALTER TABLE horses DROP CONSTRAINT IF EXISTS ${Prisma.raw(constraintName)}`);
    }

    expect(outcome.threw).toBe(true);
    const after = await prisma.horse.findUnique({
      where: { id: horse.id },
      select: { trainingCooldown: true, disciplineScores: true, precision: true },
    });
    expect(after.trainingCooldown).toBeNull();
    expect(after.disciplineScores?.Dressage).toBeUndefined();
    expect(after.precision).toBe(0);
    expect(await prisma.trainingLog.count({ where: { horseId: horse.id } })).toBe(0);
    const xpAfter = (await prisma.user.findUnique({ where: { id: testUser.id }, select: { xp: true } })).xp;
    expect(xpAfter).toBe(xpBefore);
  });

  // Contract change (Codex desk-round-1203, Equoria-issgt): the response used to
  // carry focusedStatGain { stat, amount: 2 }. Players never read a trait's exact
  // numbers, so the route now sends neither; the +2 is read from the database.
  it('the route handler raises the stat but never reports the Focused stat or amount', async () => {
    const { trainRouteHandler } = await import('../controllers/trainingController.mjs');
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
      // Equoria-6ylxn.3 (old contract: no price sent): the fee the Train button shows.
      const body = { horseId, discipline: 'Dressage', price: testTrainerFee };
      await trainRouteHandler({ body, user: { id: testUser.id } }, res);
      return res;
    };
    const dressageSum = row => disciplineStats.Dressage.reduce((sum, stat) => sum + row[stat], 0);
    const focusedHorse = await createHorse(active);
    const before = await readStats(focusedHorse.id);
    const withFocused = await call(focusedHorse.id);
    expect(withFocused.body.success).toBe(true);
    expect(dressageSum(await readStats(focusedHorse.id)) - dressageSum(before)).toBe(2);
    expect(withFocused.body).not.toHaveProperty('focusedStatGain');
    expect(JSON.stringify(withFocused.body)).not.toContain('"focused"');
    const plainHorse = await createHorse(plain);
    const plainBefore = await readStats(plainHorse.id);
    const without = await call(plainHorse.id);
    expect(without.body.success).toBe(true);
    expect(dressageSum(await readStats(plainHorse.id))).toBe(dressageSum(plainBefore));
    expect(without.body).not.toHaveProperty('focusedStatGain');
  });
});
