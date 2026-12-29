/**
 * A trainer's stars change what a horse gains from training (Equoria-p5mcw.2).
 *
 * Owner ruling Q-DESK-974 A (2026-12-21): every training still gives +5; higher-star
 * trainers add 1 extra point now and then (2 stars every 16 trainings, 3 every 8, 4
 * every 6, 5 every 4). The part-point waiting on the horse (Horse.trainerStarCarry, in
 * 48ths: a 5-star session is 12) is hidden: no answer to a player may hold it.
 *
 * Real database, real HTTP, nothing mocked. Races are forced with real row locks held
 * on a second connection (rowLockBarrier.mjs) and observed, never timed.
 *
 * Equoria-6ylxn.3 (old contract: no price sent): a train request carries the fee its button shows.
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
import {
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';

const tag = randomBytes(4).toString('hex');
const prefix = `TestFixture-p5mcw2-${tag}`;
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const eagerLearner = { positive: ['eagerLearner'], negative: [], hidden: [], dormant: [] };

const userIds = [];
const horseIds = [];
const trainerIds = [];
const barrierClient = createBarrierClient();
let seq = 0;

const cleanup = createCleanupTracker();
cleanup.add(() => prisma.trainingLog.deleteMany({ where: { horseId: { in: horseIds } } }), 'trainingLogs');
cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'horseSales');
cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: trainerIds } } }), 'trainers');
cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds } } }), 'notifications');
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

/** A player and the requests they can make. */
async function makePlayer(money = 10000) {
  seq += 1;
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `${prefix}-${seq}@test.com`,
      username: `tfp5mcw2${tag}${seq}`,
      password: 'irrelevant-hash',
      firstName: 'Star',
      lastName: 'Gain',
      money,
    },
  });
  userIds.push(user.id);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  const signed = call =>
    call
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
  const get = path => signed(request(app).get(path));
  return {
    id: user.id,
    get,
    status: (horse, discipline = 'Dressage') => get(`/api/v1/training/status/${horse.id}/${discipline}`),
    /** `price`: the fee on the button, a 5-star trainer's unless the test says otherwise. */
    train: (horse, price = 500) =>
      signed(request(app).post('/api/v1/training/train')).send({ horseId: horse.id, discipline: 'Dressage', price }),
    assign: (trainer, horse) =>
      signed(request(app).post('/api/v1/trainers/assignments')).send({ trainerId: trainer.id, horseId: horse.id }),
    unassign: assignment => signed(request(app).delete(`/api/v1/trainers/assignments/${assignment.id}`)),
    buy: (horse, price) => signed(request(app).post(`/api/v1/marketplace/buy/${horse.id}`)).send({ price }),
  };
}

async function makeTrainer(player, starLevel, extra = {}) {
  const trainer = await prisma.trainer.create({
    data: {
      userId: player.id,
      firstName: 'TestFixture',
      lastName: `Star${randomBytes(4).toString('hex')}`,
      personality: 'focused',
      speciality: 'Dressage',
      bio: 'fixture',
      starLevel,
      ...extra,
    },
  });
  trainerIds.push(trainer.id);
  return trainer;
}

async function makeHorse(player, extra = {}) {
  seq += 1;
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
      userId: player.id,
      ...extra,
    }),
  });
  horseIds.push(horse.id);
  return horse;
}

/** A player, a horse with `carry` waiting on it, and its assigned trainer. */
async function stable({ starLevel = 'expert', carry = 0, money, horse: extra = {}, trainer: trainerExtra } = {}) {
  const player = await makePlayer(money);
  const horse = await makeHorse(player, { trainerStarCarry: carry, ...extra });
  const trainer = await makeTrainer(player, starLevel, trainerExtra);
  const assignment = await prisma.trainerAssignment.create({
    data: { trainerId: trainer.id, horseId: horse.id, userId: player.id },
  });
  return { player, horse, trainer, assignment };
}

/** What a session moves on the horse and in the purse. */
async function stateOf(horse, player) {
  const row = await prisma.horse.findUnique({
    where: { id: horse.id },
    select: { disciplineScores: true, trainerStarCarry: true, trainingCooldown: true },
  });
  const { money } = await prisma.user.findUnique({ where: { id: player.id }, select: { money: true } });
  return {
    scores: row.disciplineScores ?? {},
    carry: row.trainerStarCarry,
    resting: row.trainingCooldown !== null && row.trainingCooldown > new Date(),
    money,
    logs: await prisma.trainingLog.count({ where: { horseId: horse.id } }),
    fees: await prisma.userTransaction.count({ where: { userId: player.id, category: 'trainingFee' } }),
  };
}

/** The week passes: the horse may train again. */
const nextWeek = horse =>
  prisma.horse.update({ where: { id: horse.id }, data: { trainingCooldown: new Date(Date.now() - 1000) } });

async function trainWeekly(horse, sessions, discipline = 'Dressage') {
  const gains = [];
  for (let session = 0; session < sessions; session += 1) {
    await nextWeek(horse);
    const result = await trainHorse(horse.id, discipline);
    expect(result.success).toBe(true);
    gains.push(result.disciplineScoreIncrease);
  }
  return gains;
}

describe('what the sessions add (Q-DESK-974 A)', () => {
  it('a whole 18-training career with a 4-star trainer gives 93, with the points at 6, 12 and 18', async () => {
    const { player, horse } = await stable({ starLevel: 'advanced' });
    const gains = await trainWeekly(horse, 18);
    expect(gains).toEqual([5, 5, 5, 5, 5, 6, 5, 5, 5, 5, 5, 6, 5, 5, 5, 5, 5, 6]);
    expect(await stateOf(horse, player)).toMatchObject({
      scores: { Dressage: 93 },
      carry: 0,
      money: 10000 - 18 * 400,
      logs: 18,
      fees: 18,
    });
  }, 120000);

  it('four trainings with a 5-star trainer add 21', async () => {
    const { player, horse } = await stable({ starLevel: 'expert' });
    expect(await trainWeekly(horse, 4)).toEqual([5, 5, 5, 6]);
    expect(await stateOf(horse, player)).toMatchObject({ scores: { Dressage: 21 }, carry: 0 });
  }, 60000);

  it('a 1-star trainer always adds exactly 5 and moves the part-point not at all', async () => {
    const { player, horse } = await stable({ starLevel: 'rookie', carry: 47 });
    expect(await trainWeekly(horse, 3)).toEqual([5, 5, 5]);
    expect(await stateOf(horse, player)).toMatchObject({ scores: { Dressage: 15 }, carry: 47 });
  }, 60000);

  it('the point goes to the discipline trained when it arrives', async () => {
    const { player, horse } = await stable({ carry: 24, horse: { disciplineScores: { Racing: 40 } } });
    expect(await trainWeekly(horse, 1, 'Racing')).toEqual([5]);
    expect(await trainWeekly(horse, 1, 'Dressage')).toEqual([6]);
    expect(await stateOf(horse, player)).toMatchObject({ scores: { Racing: 45, Dressage: 6 }, carry: 0 });
  }, 60000);

  it('adds onto Eager Learner for +7; the log agrees and only the trait is named', async () => {
    const { player, horse } = await stable({
      carry: 36,
      horse: { epigeneticModifiers: eagerLearner, disciplineScores: { Dressage: 20 } },
    });
    expect((await player.status(horse)).body.data.expectedDisciplineGain).toBe(7);

    const result = await trainHorse(horse.id, 'Dressage');

    expect(result.disciplineScoreIncrease).toBe(7);
    expect(result.traitEffects.appliedTraits).toEqual(['eagerLearner']);
    expect(await stateOf(horse, player)).toMatchObject({ scores: { Dressage: 27 }, carry: 0 });
    const log = await prisma.trainingLog.findFirst({ where: { horseId: horse.id } });
    expect([log.scoreBefore, log.scoreAfter]).toEqual([20, 27]);
  }, 60000);
});

describe('the preview is what the training then adds', () => {
  it.each([
    ['due', 36, 6, 0],
    ['one share short', 35, 5, 47],
  ])(
    'a point %s (same 5-star trainer): preview, answer and score agree',
    async (_label, carry, gain, carryAfter) => {
      const { player, horse } = await stable({ carry });
      expect((await player.status(horse)).body.data.expectedDisciplineGain).toBe(gain);
      const all = await player.get(`/api/v1/training/status/${horse.id}`);
      expect(new Set(Object.values(all.body.data).map(entry => entry.expectedDisciplineGain))).toEqual(new Set([gain]));

      const trained = await player.train(horse);

      expect(trained.status).toBe(200);
      expect(trained.body.disciplineScoreIncrease).toBe(gain);
      expect(trained.body.updatedScore).toBe(gain);
      expect(await stateOf(horse, player)).toMatchObject({ scores: { Dressage: gain }, carry: carryAfter });
    },
    60000,
  );

  it('a retired, a departed or no trainer at all promises no extra', async () => {
    const retired = await stable({ carry: 36, trainer: { retired: true } });
    const departed = await stable({ carry: 36 });
    expect((await departed.player.unassign(departed.assignment)).status).toBe(200);
    const player = await makePlayer();
    const alone = { player, horse: await makeHorse(player, { trainerStarCarry: 36 }) };

    for (const s of [retired, departed, alone]) {
      const { status, body } = await s.player.status(s.horse);
      expect([status, body.data.expectedDisciplineGain]).toEqual([200, 5]);
    }
  }, 60000);
});

describe('the part-point moves once, or not at all', () => {
  /** One session with a point due happened, and only one. */
  const oneSession = { scores: { Dressage: 6 }, carry: 0, resting: true, money: 9500, logs: 1, fees: 1 };

  it('two presses that both wait on the horse: one point, one fee', async () => {
    const { player, horse } = await stable({ carry: 36 });
    const answers = await raceBehindLock(barrierClient, horseRowLock(horse.id), [
      () => player.train(horse),
      () => player.train(horse),
    ]);
    expect(answers.map(a => a.status).sort()).toEqual([200, 400]);
    expect(await stateOf(horse, player)).toEqual(oneSession);
  }, 60000);

  it('ten presses at once: one point, one fee', async () => {
    const { player, horse } = await stable({ carry: 36 });
    const settled = await Promise.allSettled(
      Array.from({ length: 10 }, () => trainHorse(horse.id, 'Dressage', { actorUserId: player.id })),
    );
    expect(settled.filter(s => s.status === 'fulfilled' && s.value.success)).toHaveLength(1);
    expect(await stateOf(horse, player)).toEqual(oneSession);
  }, 60000);

  it('no coins, or still resting: score and part-point stay as they were', async () => {
    const poor = await stable({ carry: 36, money: 499 });
    const resting = await stable({
      carry: 36,
      horse: { trainingCooldown: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    });
    for (const s of [poor, resting]) {
      const before = await stateOf(s.horse, s.player);
      expect(before.carry).toBe(36);
      expect((await s.player.train(s.horse)).status).toBe(400);
      expect(await stateOf(s.horse, s.player)).toEqual(before);
    }
  }, 60000);
});

describe('the trainer changes while the training waits for the horse', () => {
  it.each([
    // Trainer when Train is pressed, trainer when it is saved, their fee, the gain, the part-point left.
    ['rookie', 'expert', 500, 6, 0],
    ['expert', 'rookie', 100, 5, 36],
  ])(
    'from %s to %s: the new one is paid and earns the share',
    async (from, to, fee, gain, carryAfter) => {
      const { player, horse } = await stable({ starLevel: from, carry: 36 });
      const replacement = await makeTrainer(player, to);
      const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
      let answers;
      try {
        const assigning = Promise.allSettled([player.assign(replacement, horse)]);
        await barrier.waitForQueued(1);
        // The page already shows the new trainer's fee; the old one's is refused
        // (trainingShownFee.integration.test.mjs).
        const training = Promise.allSettled([player.train(horse, fee)]);
        await barrier.waitForQueued(2);
        await barrier.release();
        answers = [...(await assigning), ...(await training)];
      } finally {
        await barrier.release();
      }

      expect(answers.map(a => a.value?.status)).toEqual([201, 200]);
      expect(answers[1].value.body).toMatchObject({ trainingFee: fee, disciplineScoreIncrease: gain });
      expect(await stateOf(horse, player)).toMatchObject({
        scores: { Dressage: gain },
        carry: carryAfter,
        money: 10000 - fee,
        fees: 1,
      });
    },
    60000,
  );

  it('let go: refused, and the part-point stays with the horse for the next trainer', async () => {
    const { player, horse, assignment } = await stable({ carry: 36 });
    const before = await stateOf(horse, player);
    const barrier = await holdLock(barrierClient, horseRowLock(horse.id));
    let answer;
    try {
      const training = Promise.allSettled([player.train(horse)]);
      await barrier.waitForQueued(1);
      expect((await player.unassign(assignment)).status).toBe(200);
      await barrier.release();
      [answer] = await training;
    } finally {
      await barrier.release();
    }
    expect([answer.value?.status, answer.value?.body.code]).toEqual([400, 'trainerRequired']);
    expect(await stateOf(horse, player)).toEqual(before);

    expect((await player.assign(await makeTrainer(player, 'expert'), horse)).status).toBe(201);
    expect((await player.train(horse)).body.disciplineScoreIncrease).toBe(6);
    expect((await stateOf(horse, player)).carry).toBe(0);
  }, 60000);
});

describe('a sold horse', () => {
  it("keeps its part-point, and the buyer's trainer completes it", async () => {
    const seller = await stable({ carry: 36, horse: { forSale: true, salePrice: 400 } });
    const { horse } = seller;
    const buyer = await makePlayer();

    const bought = await buyer.buy(horse, 400);

    expect(bought.status).toBe(200);
    expect((await stateOf(horse, buyer)).carry).toBe(36);
    expect((await buyer.status(horse)).body.data.expectedDisciplineGain).toBe(5);
    expect((await buyer.assign(await makeTrainer(buyer, 'expert'), horse)).status).toBe(201);
    expect((await buyer.status(horse)).body.data.expectedDisciplineGain).toBe(6);
    expect((await buyer.train(horse)).body.disciplineScoreIncrease).toBe(6);
    expect(await stateOf(horse, buyer)).toMatchObject({ scores: { Dressage: 6 }, carry: 0, fees: 1 });
  }, 60000);
});

describe('no answer to a player holds the part-point', () => {
  const secret = /trainerStar|starCarry/i;

  it('reads are word for word the same whether nothing waits on the horse or 47 shares do', async () => {
    // A 1-star trainer adds no share, so even the preview must not move.
    const { player, horse } = await stable({ starLevel: 'rookie' });
    const readAll = async () => {
      const answers = {};
      for (const path of [
        `/api/v1/training/status/${horse.id}/Dressage`,
        `/api/v1/training/status/${horse.id}`,
        `/api/v1/training/trainable/${player.id}`,
        `/api/v1/horses/${horse.id}`,
        '/api/v1/horses',
      ]) {
        const { status, body } = await player.get(path);
        expect([path, status]).toEqual([path, 200]);
        expect(JSON.stringify(body)).not.toMatch(secret);
        answers[path] = body;
      }
      return answers;
    };

    const empty = await readAll();
    await prisma.$executeRaw`UPDATE "horses" SET "trainerStarCarry" = 47 WHERE "id" = ${horse.id}`;
    expect(await readAll()).toEqual(empty);
  }, 60000);

  it('the training answer holds the total only', async () => {
    const { player, horse } = await stable({ carry: 36 });
    const { status, body } = await player.train(horse);
    expect(status).toBe(200);
    expect(body.message).toBe(`${horse.name} trained in Dressage. +6 added.`);
    expect(JSON.stringify(body)).not.toMatch(secret);
    expect(Object.keys(body).sort()).toEqual([
      'disciplineScoreIncrease',
      'message',
      'nextEligibleDate',
      'success',
      'trainingFee',
      'traitEffects',
      'updatedScore',
      'xpAwarded',
    ]);
  }, 60000);
});
