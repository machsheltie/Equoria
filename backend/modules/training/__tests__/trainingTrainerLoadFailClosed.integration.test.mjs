/**
 * A training session is decided and paid with the trainer the horse has when it
 * is saved (Equoria-jt69g).
 *
 * Owner rulings: a trainer is required to train (2026-10-26, Equoria-r8a6h); each
 * weekly session charges that trainer's fee once (2026-10-22, Equoria-3kegj).
 *
 * Contract: a session whose trainer cannot be read is refused as 503
 * 'trainerUnavailable'; one whose trainer has gone is refused as 400
 * 'trainerRequired'. Either way nothing at all is written, so the player can press
 * Train again.
 *
 * Real database, real HTTP, nothing mocked. Each interleaving is forced with real
 * PostgreSQL locks held on a second connection (rowLockBarrier.mjs) and observed,
 * never timed. A plain read cannot be paused by a row lock but a table lock pauses
 * it, so stopBeforeSecondHorseRead walks the request between two table locks.
 *
 * Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
 *
 * The table locks stop every other suite's reads, and the current-week task set
 * records every player who acts while it exists, so this file runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { weeklyTaskWeekKey } from '../../events/index.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  makeWeeklySet,
  removeWeeklyFixtures,
  removeLeftoverWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-jt69g-${tag}`;
const startMoney = 1000;
// A Novice (2 star) trainer's price (owner ruling q226).
const fee = 200;
const themeMonthKey = '2099-03';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const userIds = [];
const horseIds = [];
const trainerIds = [];
const setIds = [];
const barrierClient = createBarrierClient();
let seq = 0;

const cleanup = createCleanupTracker();
cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xpEvents');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'transactions');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: `${prefix}-theme` },
  });
  // A "train a horse" task this week, so a session that is saved leaves a progress row.
  const set = await makeWeeklySet(prisma, {
    themeId: theme.id,
    weekKey: weeklyTaskWeekKey(new Date()),
    entries: [['trainHorse', 1]],
    unlockCount: 1,
  });
  setIds.push(set.id);
}, 60000);

afterAll(() => cleanup.run(), 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

/** A player with 1,000 EQ, one trainable horse and a 2-star trainer assigned to it. */
async function stable() {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${seq}@test.com`,
      username: `tfjt69g${tag}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Fee',
      lastName: 'Payer',
      money: startMoney,
    },
  });
  userIds.push(user.id);
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse-${seq}`,
      sex: 'Mare',
      dateOfBirth: birthDateForAge(6),
      age: 6,
      healthStatus: 'Excellent',
      lastFedDate: new Date(),
      trainingCooldown: null,
      userId: user.id,
    }),
  });
  horseIds.push(horse.id);
  const trainer = await prisma.trainer.create({
    data: {
      userId: user.id,
      firstName: 'Avery',
      lastName: `Load${seq}`,
      personality: 'focused',
      starLevel: 'novice',
      speciality: 'Dressage',
      bio: 'fixture',
    },
  });
  trainerIds.push(trainer.id);
  const assignment = await prisma.trainerAssignment.create({
    data: { trainerId: trainer.id, horseId: horse.id, userId: user.id },
  });

  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const signed = call =>
    call
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  return {
    user,
    horse,
    trainer,
    assignment,
    train: (price = fee) =>
      signed(request(app).post('/api/v1/training/train')).send({
        horseId: horse.id,
        discipline: 'Dressage',
        price,
      }),
    unassign: () => signed(request(app).delete(`/api/v1/trainers/assignments/${assignment.id}`)),
  };
}

/** Everything a session may write, for a before/after comparison. */
async function stateOf({ user, horse }) {
  return {
    player: await prisma.user.findUnique({
      where: { id: user.id },
      select: { money: true, xp: true, level: true },
    }),
    // The whole row: score, every stat, cooldown.
    horse: await prisma.horse.findUnique({ where: { id: horse.id } }),
    trainingLogs: await prisma.trainingLog.count({ where: { horseId: horse.id } }),
    xpEvents: await prisma.xpEvent.count({ where: { userId: user.id } }),
    ledgerRows: await prisma.userTransaction.count({ where: { userId: user.id } }),
    weeklyTaskRows: await prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  };
}

/** What the player was told; a refusal carries no trainingFee at all. */
const answerOf = ({ status, body }) => ({
  status,
  code: body.code,
  trainingFee: body.trainingFee,
});

/** One complete session: one gain, one cooldown, exactly one fee. */
async function expectTrainedAndPaidOnce(s, response) {
  expect(response.status).toBe(200);
  expect(response.body.trainingFee).toBe(fee);
  const after = await stateOf(s);
  expect(after.player.money).toBe(startMoney - fee);
  expect(after.horse.disciplineScores).toMatchObject({ Dressage: 5 });
  expect(after.horse.trainingCooldown).not.toBeNull();
  expect(after.trainingLogs).toBe(1);
  expect(after.xpEvents).toBe(1);
  expect(after.weeklyTaskRows).toBe(1);
  const charges = await prisma.userTransaction.findMany({
    where: { userId: s.user.id, category: 'trainingFee' },
  });
  expect(charges).toHaveLength(1);
  expect(charges[0]).toMatchObject({ type: 'debit', amount: fee });
}

const lockTable = {
  trainers: tx => tx.$executeRaw`LOCK TABLE "trainers" IN ACCESS EXCLUSIVE MODE`,
  horses: tx => tx.$executeRaw`LOCK TABLE "horses" IN ACCESS EXCLUSIVE MODE`,
  trainerAssignments: tx => tx.$executeRaw`LOCK TABLE "trainer_assignments" IN ACCESS EXCLUSIVE MODE`,
};

/**
 * Press Train while locks are held. The request is settled from the start, so a
 * barrier step that fails first never leaves an unhandled rejection; `response`
 * gives the answer or rethrows the request's own failure.
 */
function pressTrain(s, held) {
  const settled = Promise.allSettled([s.train()]);
  held.inFlight = settled;
  return {
    async response() {
      const [outcome] = await settled;
      if (outcome.status === 'rejected') {
        throw outcome.reason;
      }
      return outcome.value;
    },
  };
}

/**
 * Start a session and stop it just after its first trainer check has passed:
 * queued on "trainers" (inside that check), then on "horses" (the next read).
 * Every lock taken is pushed to `held`; the caller releases them.
 */
async function stopBeforeSecondHorseRead(s, held) {
  const trainers = await holdLock(barrierClient, lockTable.trainers);
  held.push(trainers);
  const pressed = pressTrain(s, held);
  await trainers.waitForQueued(1);
  const horses = await holdLock(barrierClient, lockTable.horses);
  held.push(horses);
  await trainers.release();
  await horses.waitForQueued(1);
  return { pressed, horses };
}

/** Run `steps` with a list of held locks, and always release them and settle the request. */
async function withLocks(steps) {
  const held = [];
  try {
    return await steps(held);
  } finally {
    await Promise.allSettled(held.map(lock => lock.release()));
    await held.inFlight;
  }
}

/** Fail the session's next trainer read with a real cancelled statement. */
async function trainWithFailedTrainerRead(s) {
  return withLocks(async held => {
    const { pressed, horses } = await stopBeforeSecondHorseRead(s, held);
    const assignments = await holdLock(barrierClient, lockTable.trainerAssignments);
    held.push(assignments);
    await horses.release();
    await assignments.waitForQueued(1);
    const pids = await blockedSessionPids(barrierClient, assignments.pid);
    expect(pids).toHaveLength(1);
    const [{ query }] = await barrierClient.$queryRaw`
      SELECT "query" FROM pg_stat_activity WHERE pid = ${pids[0]}::int`;
    expect(query).toMatch(/trainer_assignments/);
    await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pids[0]}::int) AS cancelled`;
    await assignments.release();
    return pressed.response();
  });
}

describe('the trainer cannot be read (Equoria-jt69g)', () => {
  it('refuses with trainerUnavailable and writes nothing; pressing again trains and pays once', async () => {
    const s = await stable();
    const before = await stateOf(s);

    const refused = await trainWithFailedTrainerRead(s);

    expect(answerOf(refused)).toEqual({ status: 503, code: 'trainerUnavailable' });
    expect(await stateOf(s)).toEqual(before);

    await expectTrainedAndPaidOnce(s, await s.train());
  }, 60000);
});

describe('the trainer leaves while the session is in flight (Equoria-jt69g)', () => {
  const expectRefusedForNoTrainer = async (s, before, response) => {
    expect(answerOf(response)).toEqual({ status: 400, code: 'trainerRequired' });
    expect(await stateOf(s)).toEqual(before);
  };

  it('unassigned between the first check and the save: refused, nothing written', async () => {
    const s = await stable();
    const before = await stateOf(s);

    const response = await withLocks(async held => {
      const { pressed, horses } = await stopBeforeSecondHorseRead(s, held);
      expect((await s.unassign()).status).toBe(200);
      await horses.release();
      return pressed.response();
    });

    await expectRefusedForNoTrainer(s, before, response);
  }, 60000);

  it('unassigned while the save waits for the horse: refused, the departed trainer is not paid', async () => {
    const s = await stable();
    const before = await stateOf(s);

    const response = await withLocks(async held => {
      const horseRow = await holdLock(barrierClient, horseRowLock(s.horse.id));
      held.push(horseRow);
      const pressed = pressTrain(s, held);
      await horseRow.waitForQueued(1);
      expect((await s.unassign()).status).toBe(200);
      await horseRow.release();
      return pressed.response();
    });

    await expectRefusedForNoTrainer(s, before, response);
  }, 60000);

  it('an unassign not yet committed is waited for, then the session is refused', async () => {
    const s = await stable();
    const before = await stateOf(s);

    const [response] = await raceBehindLock(
      barrierClient,
      tx =>
        tx.trainerAssignment.updateMany({
          where: { id: s.assignment.id, isActive: true },
          data: { isActive: false },
        }),
      [() => s.train()],
    );

    await expectRefusedForNoTrainer(s, before, response);
  }, 60000);
});

describe('a press at a fee the button no longer shows (Equoria-6ylxn.3)', () => {
  it('writes nothing, the weekly task included; the fee it names then trains and counts', async () => {
    const s = await stable();
    const before = await stateOf(s);

    const refused = await s.train(100);

    expect([refused.status, refused.body.data]).toEqual([409, { code: 'priceChanged', currentPrice: fee }]);
    expect(await stateOf(s)).toEqual(before);
    await expectTrainedAndPaidOnce(s, await s.train(refused.body.data.currentPrice));
  }, 60000);
});

describe('a normal session (Equoria-jt69g)', () => {
  it('trains once and pays the assigned trainer once', async () => {
    const s = await stable();
    await expectTrainedAndPaidOnce(s, await s.train());
  }, 60000);
});
