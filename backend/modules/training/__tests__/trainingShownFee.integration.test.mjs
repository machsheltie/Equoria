/**
 * Training takes only the fee its button shows (Equoria-6ylxn.3).
 *
 * The fee is the star price of the trainer the horse has when the session is saved, so an open
 * page can show an old one. The request now carries `price`, the fee on the button; any other
 * fee, or none, is refused with 409 `priceChanged` and the fee now, and nothing is written.
 * Old contract: no price was sent and whatever the trainer cost was taken. Fees, scores and the
 * weekly rest are unchanged. The weekly task is proved in
 * trainingTrainerLoadFailClosed.integration.test.mjs, which runs alone.
 *
 * Real database, real HTTP, nothing mocked. Races are forced with real row locks held on a
 * second connection (rowLockBarrier.mjs) and observed, never timed.
 */
import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { trainHorse } from '../controllers/trainingController.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-6ylxn3-${tag}`;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

const userIds = [];
const horseIds = [];
const trainerIds = [];
const barrierClient = createBarrierClient();
let seq = 0;

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
cleanup.add(() => prisma.xpEvent.deleteMany({ where: { userId: { in: userIds } } }), 'xpEvents');
cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'transactions');
cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');
cleanup.add(() => barrierClient.$disconnect(), 'barrierClient');

afterAll(() => cleanup.run(), 60000);

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function makeTrainer(user, starLevel) {
  seq += 1;
  const trainer = await prisma.trainer.create({
    data: {
      userId: user.id,
      firstName: 'Avery',
      lastName: `Shown${seq}`,
      personality: 'focused',
      starLevel,
      speciality: 'Dressage',
      bio: 'fixture',
    },
  });
  trainerIds.push(trainer.id);
  return trainer;
}

/** A player with `money`, one trainable horse and (unless null) a trainer of `starLevel` on it. */
async function stable({ money = 1000, starLevel = 'novice' } = {}) {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${seq}@test.com`,
      username: `tf6ylxn3${tag}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Fee',
      lastName: 'Payer',
      money,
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
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const signed = call =>
    call
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const assign = async trainer => {
    const res = await signed(request(app).post('/api/v1/trainers/assignments')).send({
      trainerId: trainer.id,
      horseId: horse.id,
    });
    expect(res.status).toBe(201);
  };
  const trainer = starLevel === null ? null : await makeTrainer(user, starLevel);
  if (trainer) {
    await assign(trainer);
  }
  return {
    user,
    horse,
    trainer,
    assign,
    /** Press Train; `body` is what the button sends besides the horse and the discipline. */
    press: body =>
      signed(request(app).post('/api/v1/training/train')).send({
        horseId: horse.id,
        discipline: 'Dressage',
        ...body,
      }),
    /** The fee the page's own read puts on the button. */
    shownFee: async () => {
      const res = await signed(request(app).get('/api/v1/trainers/assignments'));
      return res.body.data.find(row => row.isActive && row.horseId === horse.id).trainerSessionRate;
    },
  };
}

/** Everything a session writes. */
async function everythingATrainingMoves({ user, horse }) {
  return {
    player: await prisma.user.findUnique({
      where: { id: user.id },
      select: { money: true, xp: true, level: true },
    }),
    // The whole row: score, every stat, the weekly rest, the hidden part-point.
    horse: await prisma.horse.findUnique({ where: { id: horse.id } }),
    trainingLogs: await prisma.trainingLog.count({ where: { horseId: horse.id } }),
    xpEvents: await prisma.xpEvent.count({ where: { userId: user.id } }),
    ledgerRows: await prisma.userTransaction.count({ where: { userId: user.id } }),
  };
}

const answerOf = ({ status, body }) => ({ status, body });
const priceChanged = currentPrice => ({
  status: 409,
  body: {
    success: false,
    message: 'The price changed. The button shows the new price.',
    data: { code: 'priceChanged', currentPrice },
  },
});

async function expectRefused(s, body, currentPrice) {
  const before = await everythingATrainingMoves(s);
  expect(answerOf(await s.press(body))).toEqual(priceChanged(currentPrice));
  expect(await everythingATrainingMoves(s)).toEqual(before);
  // The refusal and the page's own read name the same fee.
  expect(await s.shownFee()).toBe(currentPrice);
}

async function expectTrainedFor(s, fee) {
  const { money } = await prisma.user.findUnique({ where: { id: s.user.id }, select: { money: true } });
  const res = await s.press({ price: fee });
  expect(res.status).toBe(200);
  expect(res.body.trainingFee).toBe(fee);
  const after = await everythingATrainingMoves(s);
  expect(after.player.money).toBe(money - fee);
  expect(after.horse.disciplineScores).toMatchObject({ Dressage: 5 });
  expect(after.trainingLogs).toBe(1);
}

describe('Train takes only the fee its button shows (Equoria-6ylxn.3)', () => {
  it.each([
    ['dearer', 'expert', 500],
    ['cheaper', 'rookie', 100],
  ])(
    'a %s trainer took over after the page loaded: refused, then the new fee trains',
    async (_what, starLevel, fee) => {
      const s = await stable();
      expect(await s.shownFee()).toBe(200);
      await s.assign(await makeTrainer(s.user, starLevel));

      await expectRefused(s, { price: 200 }, fee);

      await expectTrainedFor(s, fee);
    },
    60000,
  );

  it.each([
    ['no price', {}],
    ['null', { price: null }],
    ['text', { price: '200' }],
    ['a list', { price: [200] }],
    ['one lower', { price: 199 }],
    ['one higher', { price: 201 }],
    ['nothing', { price: 0 }],
  ])(
    '%s is refused',
    async (_what, body) => {
      await expectRefused(await stable(), body, 200);
    },
    60000,
  );

  it('an old fee is named before the short purse; the right one is refused for the coins', async () => {
    const s = await stable({ money: 250, starLevel: 'intermediate' });

    await expectRefused(s, { price: 200 }, 300);

    const before = await everythingATrainingMoves(s);
    const short = await s.press({ price: 300 });
    expect(short.status).toBe(400);
    expect(short.body.message).toMatch(/Not enough EQ/);
    expect(await everythingATrainingMoves(s)).toEqual(before);
  }, 60000);

  it('no trainer, and already trained this week, still win over the fee', async () => {
    const alone = await stable({ starLevel: null });
    const trained = await stable();
    await expectTrainedFor(trained, 200);

    for (const body of [{ price: 200 }, { price: 1 }, {}]) {
      const none = await alone.press(body);
      expect([none.status, none.body.code]).toEqual([400, 'trainerRequired']);
      const resting = await trained.press(body);
      expect(resting.status).toBe(400);
      expect(resting.body.message).toMatch(/cooldown/);
    }
  }, 60000);

  it('trainHorse called with no shown fee trains and charges as before', async () => {
    const s = await stable();

    const result = await trainHorse(s.horse.id, 'Dressage', { actorUserId: s.user.id });

    expect(result).toMatchObject({ success: true, trainingFee: 200, disciplineScoreIncrease: 5 });
    expect((await everythingATrainingMoves(s)).player.money).toBe(800);
  }, 60000);
});

describe('a change commits while the press is under way (Equoria-6ylxn.3)', () => {
  it('another trainer takes over while the press waits for the horse', async () => {
    const s = await stable();
    const dearer = await makeTrainer(s.user, 'expert');
    const before = await everythingATrainingMoves(s);

    const [answer] = await raceBehindLock(
      barrierClient,
      async tx => {
        await tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${s.horse.id} FOR UPDATE`;
        await tx.trainerAssignment.updateMany({
          where: { horseId: s.horse.id, isActive: true },
          data: { isActive: false },
        });
        await tx.trainerAssignment.create({
          data: { trainerId: dearer.id, horseId: s.horse.id, userId: s.user.id },
        });
      },
      [() => s.press({ price: 200 })],
    );

    expect(answerOf(answer)).toEqual(priceChanged(500));
    expect(await everythingATrainingMoves(s)).toEqual(before);
    await expectTrainedFor(s, 500);
  }, 60000);

  it('the trainer gains stars, committed after the press began and before it is saved', async () => {
    const s = await stable();
    const before = await everythingATrainingMoves(s);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${s.user.id} FOR UPDATE`,
    );
    const pressing = Promise.allSettled([s.press({ price: 200 })]);
    try {
      await barrier.waitForQueued(1);
      await prisma.trainer.update({ where: { id: s.trainer.id }, data: { starLevel: 'expert' } });
    } finally {
      await barrier.release();
    }
    const [{ value: answer }] = await pressing;

    expect(answerOf(answer)).toEqual(priceChanged(500));
    expect(await everythingATrainingMoves(s)).toEqual(before);
  }, 60000);

  it('a star change not yet committed is waited for: the old fee is never taken on its strength', async () => {
    const s = await stable();
    const before = await everythingATrainingMoves(s);

    const [answer] = await raceBehindLock(
      barrierClient,
      tx => tx.trainer.update({ where: { id: s.trainer.id }, data: { starLevel: 'expert' } }),
      [() => s.press({ price: 200 })],
    );

    expect(answerOf(answer)).toEqual(priceChanged(500));
    expect(await everythingATrainingMoves(s)).toEqual(before);
    await expectTrainedFor(s, 500);
  }, 60000);
});
