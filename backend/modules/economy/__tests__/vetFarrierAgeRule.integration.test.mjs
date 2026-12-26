/**
 * vetFarrierAgeRule.integration.test.mjs (Equoria-cludh, Equoria-pwx0m point 1)
 *
 * The Vet and the Farrier use one age rule for their lists and their services: horses
 * under 21 on the live Eastern age (owner ruling 2026-10-26, q78). A mare in foal keeps
 * both Vet services until she foals (owner ruling 2026-10-23), and gets no shoes. The
 * answer is a 409 with the code `horseRetired`, and nothing is charged or written.
 *
 * Real DB, real routes via supertest, scoped fixtures. The cases where something changes
 * while a request waits call the real controller, so only its own debit can queue behind
 * the held User row.
 *
 * The weekly task cases set the clock (Date only) to a week of 2098: a set of weekly tasks
 * for the real current week would record players of other suites too.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { weeklyTaskWeekKey } from '../../events/index.mjs';
import { shoeHorse } from '../farrier/controllers/farrierController.mjs';
import { bookVetAppointment } from '../vet/controllers/vetController.mjs';

const origin = 'http://localhost:3000';
const startMoney = 5000;
const themeMonthKey = '2098-05';
const weeklyTaskDay = new Date('2098-05-14T16:00:00Z');
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const setIds = [];

const daysAgo = days => gameCalendarDate(new Date(), -days);
const goodDate = () => daysAgo(18); // health check fee 200

let user;
let otherUser;
let token;

const makeUser = label => {
  const tag = randomBytes(8).toString('hex');
  return prisma.user.create({
    data: {
      emailVerified: true,
      email: `agerule-${label}-${tag}@test.com`,
      username: `agerule${label}${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Age',
      lastName: 'Rule',
      money: startMoney,
    },
  });
};

/** A mare of `age`; `birthAge` is the age her birth date says, when it is a day ahead. */
async function makeMare({ age, birthAge = age, ...data }) {
  return prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-AgeRule-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      age,
      dateOfBirth: birthDateForAge(birthAge),
      userId: user.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      lastVettedDate: goodDate(),
      ...data,
    }),
  });
}

async function post(path, body) {
  const csrf = await fetchCsrf(app, { extraCookies: [`accessToken=${token}`] });
  return request(app)
    .post(path)
    .set('Origin', origin)
    .set('Authorization', `Bearer ${token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}
const shoe = horseId => post('/api/v1/farrier/shoe-horse', { horseId });
const vet = (horseId, serviceId, price) => post('/api/v1/vet/book-appointment', { horseId, serviceId, price });

/** Everything either shop moves: the coins, the whole horse, the ledger, weekly credit. */
async function everything(horseId) {
  const [owner, horse, ledger, weeklyCredit] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.horse.findUnique({ where: { id: horseId } }),
    prisma.userTransaction.findMany({
      where: { userId: user.id },
      select: { category: true, amount: true },
      orderBy: { category: 'asc' },
    }),
    prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  ]);
  return {
    money: Number(owner.money),
    horse,
    ledger: ledger.map(entry => `${entry.category}:${Number(entry.amount)}`),
    weeklyCredit,
  };
}

function answerCatcher() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(answer) {
      res.body = answer;
      return res;
    },
  };
  return res;
}

async function callDirectly(controller, body) {
  const res = answerCatcher();
  await controller({ user: { id: user.id }, body }, res);
  return res;
}

/** Runs a controller, changes something once its debit is queued, and returns its answer. */
async function whileWaiting(controller, body, change) {
  const barrier = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`,
  );
  const running = callDirectly(controller, body);
  try {
    await barrier.waitForQueued(1);
    await change();
  } finally {
    await barrier.release();
  }
  return running;
}

const retiredAnswer = {
  success: false,
  code: 'horseRetired',
  message: expect.not.stringMatching(/already been/),
  data: null,
};

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  user = await makeUser('a');
  otherUser = await makeUser('b');
  const userIds = [user.id, otherUser.id];
  token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weekly tasks');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds } } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: { in: userIds } } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds } } }), 'users');

  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'TestFixture-AgeRule-theme' },
  });
  const set = await makeWeeklySet(prisma, {
    weekKey: weeklyTaskWeekKey(weeklyTaskDay),
    themeId: theme.id,
    entries: ['shoeHorse', 'colorGeneticsTest', 'trainHorse', 'breedMare', 'enterShows'].map(kind => [kind, 1]),
    unlockCount: 4,
  });
  setIds.push(set.id);
}, 30000);

beforeEach(async () => {
  await prisma.weeklyTaskProgress.deleteMany({ where: { userId: user.id } });
  await prisma.userTransaction.deleteMany({ where: { userId: user.id } });
  await prisma.user.update({ where: { id: user.id }, data: { money: startMoney } });
});

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 30000);

describe('the Farrier shoes horses under 21', () => {
  it.each([
    ['of 21', { age: 21 }],
    ['whose 21st birthday is today, before the nightly job', { age: 20, birthAge: 21 }],
    ['of 21, also when she was shod this week', { age: 21, lastShod: new Date() }],
    ['of 21 in foal', { age: 21, inFoalSinceDate: daysAgo(2) }],
  ])('a mare %s gets the retired answer and nothing moves', async (_label, data) => {
    const mare = await makeMare(data);
    const before = await everything(mare.id);
    const res = await shoe(mare.id);
    expect(res.status).toBe(409);
    expect(res.body).toEqual(retiredAnswer);
    expect(await everything(mare.id)).toEqual(before);
    expect(before).toMatchObject({ money: startMoney, ledger: [] });
  });

  it('a mare of 20 is shod for 50', async () => {
    const mare = await makeMare({ age: 20 });
    expect((await shoe(mare.id)).status).toBe(200);
    const after = await everything(mare.id);
    expect(after.money).toBe(startMoney - 50);
    expect(after.horse.lastShod).not.toBeNull();
    expect(after.ledger).toEqual(['farrierService:50', 'farrierServiceBurn:50']);
  });

  it('a mare of 20 shod this week still hears that she has been shod', async () => {
    const mare = await makeMare({ age: 20, lastShod: new Date() });
    const before = await everything(mare.id);
    const res = await shoe(mare.id);
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      message: `${mare.name} has already been shod this week`,
      data: null,
    });
    expect(await everything(mare.id)).toEqual(before);
  });

  it('a mare sold while the request waits is not found, and nobody pays', async () => {
    const mare = await makeMare({ age: 6 });
    const res = await whileWaiting(shoeHorse, { horseId: mare.id }, () =>
      prisma.horse.update({ where: { id: mare.id }, data: { userId: otherUser.id } }),
    );
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Horse not found', data: null });
    const after = await everything(mare.id);
    expect(after).toMatchObject({ money: startMoney, ledger: [] });
    expect(after.horse).toMatchObject({ userId: otherUser.id, lastShod: null });
  });
});

describe('the Vet sees horses under 21 and mares in foal', () => {
  const services = [
    ['health-check', 200],
    ['genetic-testing', 500],
  ];
  const retiredMares = [
    ['of 21', { age: 21 }],
    ['whose 21st birthday is today, before the nightly job', { age: 20, birthAge: 21 }],
    ['of 21 with nothing left to do', { age: 21, lastVettedDate: daysAgo(0), colorGeneticsTested: true }],
  ];

  it.each(services.flatMap(service => retiredMares.map(mare => [...service, ...mare])))(
    '%s at %i: a mare %s gets the retired answer and nothing moves',
    async (serviceId, price, _label, data) => {
      const mare = await makeMare(data);
      const before = await everything(mare.id);
      const res = await vet(mare.id, serviceId, price);
      expect(res.status).toBe(409);
      expect(res.body).toEqual(retiredAnswer);
      expect(await everything(mare.id)).toEqual(before);
      expect(before).toMatchObject({ money: startMoney, ledger: [] });
    },
  );

  it.each(services)('%s: the age rule is answered before the price', async serviceId => {
    const mare = await makeMare({ age: 21 });
    const res = await vet(mare.id, serviceId, 1);
    expect(res.status).toBe(409);
    expect(res.body).toEqual(retiredAnswer);
  });

  it.each([
    ['of 20', { age: 20 }],
    ['of 21 in foal', { age: 21, inFoalSinceDate: daysAgo(2) }],
  ])('a mare %s gets both services', async (_label, data) => {
    const mare = await makeMare(data);
    expect((await vet(mare.id, 'health-check', 200)).status).toBe(200);
    expect((await vet(mare.id, 'genetic-testing', 500)).status).toBe(200);
    const after = await everything(mare.id);
    expect(after.money).toBe(startMoney - 700);
    expect(after.horse.lastVettedDate).toEqual(gameCalendarDate());
    expect(after.horse.colorGeneticsTested).toBe(true);
  });

  it.each(services)(
    '%s at %i: a mare of 21 who foals while the request waits gets the retired answer',
    async (serviceId, price) => {
      const mare = await makeMare({ age: 21, inFoalSinceDate: daysAgo(7) });
      const res = await whileWaiting(bookVetAppointment, { horseId: mare.id, serviceId, price }, () =>
        prisma.horse.update({ where: { id: mare.id }, data: { inFoalSinceDate: null } }),
      );
      expect(res.statusCode).toBe(409);
      expect(res.body).toEqual(retiredAnswer);
      const after = await everything(mare.id);
      expect(after).toMatchObject({ money: startMoney, ledger: [] });
      expect(after.horse).toMatchObject({ lastVettedDate: goodDate(), colorGeneticsTested: false });
    },
  );
});

describe('weekly tasks count only the services given', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: weeklyTaskDay,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
  });
  afterEach(() => jest.useRealTimers());

  it.each([
    ['shoeing', shoeHorse, horseId => ({ horseId })],
    ['the genetics panel', bookVetAppointment, horseId => ({ horseId, serviceId: 'genetic-testing', price: 500 })],
  ])('%s: a mare of 21 earns no credit, a mare of 20 earns one', async (_label, controller, body) => {
    const [retired, active] = [await makeMare({ age: 21 }), await makeMare({ age: 20 })];
    expect((await callDirectly(controller, body(retired.id))).body).toEqual(retiredAnswer);
    expect((await everything(retired.id)).weeklyCredit).toBe(0);
    expect((await callDirectly(controller, body(active.id))).statusCode).toBe(200);
    expect((await everything(active.id)).weeklyCredit).toBe(1);
  });
});
