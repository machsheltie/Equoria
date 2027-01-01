/**
 * Vet: two overlapping bookings by a player with coins for one (Equoria-7tlt5).
 *
 * Both presses have read the horse before either is paid for. The one that finds the purse
 * short must say the horse has had the service, never that coins are short, and take no
 * second fee. The test holds the player's row until both presses are queued behind it.
 *
 * A horse sold while her press waited for the purse is not there to be treated: the press
 * gets the horse-not-found answer, never that she has had the service.
 *
 * Real DB, no mocks; the controller is driven directly.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate } from '../../../../utils/gameTime.mjs';
import { bookVetAppointment, healthCheckFee } from '../controllers/vetController.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

async function makeFixture(fee) {
  const tag = randomBytes(8).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `vetpurse-${tag}@test.com`,
      username: `vetpurse${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Vet',
      lastName: 'Purse',
      // Enough for one booking, not for two.
      money: fee + 20,
    },
  });
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-VetPurse-${tag}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -45),
      age: 6,
      userId: user.id,
      // Never vetted and no recorded ailment: Bad to the vet.
      healthStatus: 'healthy',
    }),
  });
  // Run in this order: the rows that point at the user go first.
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'users');
  return { user, horse };
}

async function book({ user, horse }, serviceId, price) {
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
  await bookVetAppointment({ user: { id: user.id }, body: { horseId: horse.id, serviceId, price } }, res);
  return res;
}

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  try {
    await cleanup.run();
  } finally {
    await barrierClient.$disconnect();
  }
}, 30000);

describe('the Vet answers the booking before the purse (Equoria-7tlt5)', () => {
  it.each([
    ['health-check', healthCheckFee('Bad'), 'has already been vetted'],
    ['genetic-testing', 500, 'has already been tested'],
  ])('refuses the second of two overlapping %s presses with 409', async (serviceId, fee, said) => {
    const fixture = await makeFixture(fee);

    const answers = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${fixture.user.id} FOR UPDATE`,
      [() => book(fixture, serviceId, fee), () => book(fixture, serviceId, fee)],
    );

    expect(answers.map(res => res.statusCode).sort()).toEqual([200, 409]);
    const refused = answers.find(res => res.statusCode === 409);
    expect(refused.body.message).toBe(`${fixture.horse.name} ${said}`);
    const owner = await prisma.user.findUnique({
      where: { id: fixture.user.id },
      select: { money: true },
    });
    expect(Number(owner.money)).toBe(20);
    expect(
      await prisma.userTransaction.count({
        where: { userId: fixture.user.id, category: 'vetService' },
      }),
    ).toBe(1);
  });
});

/**
 * One genetic-testing press whose debit waits on the player's row. The holder leaves the
 * player `money` coins, `meanwhile` happens to the horse while the press waits, and then
 * the holder commits. The press has already read the horse as hers and untested.
 */
async function bookWhileWaiting({ money, meanwhile }) {
  const fixture = await makeFixture(500);
  const barrier = await holdLock(barrierClient, tx =>
    tx.user.update({ where: { id: fixture.user.id }, data: { money } }),
  );
  let inFlight;
  try {
    inFlight = book(fixture, 'genetic-testing', 500);
    await barrier.waitForQueued(1);
    await meanwhile(fixture);
  } finally {
    await barrier.release();
  }
  return { fixture, res: await inFlight };
}

/** The horse changes owner: to another player, as a sale leaves her. */
async function sell({ horse }) {
  const { user: buyer } = await makeFixture(0);
  await prisma.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
}

async function expectNothingTaken({ user }, money) {
  const owner = await prisma.user.findUnique({ where: { id: user.id }, select: { money: true } });
  expect(Number(owner.money)).toBe(money);
  expect(await prisma.userTransaction.count({ where: { userId: user.id } })).toBe(0);
}

describe('a horse gone before the Vet could treat her (Equoria-7tlt5)', () => {
  it.each([
    ['a short purse', 100],
    ['a purse that could pay', 520],
  ])('answers horse not found, with %s', async (_purse, money) => {
    const { fixture, res } = await bookWhileWaiting({ money, meanwhile: sell });

    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({ success: false, message: 'Horse not found', data: null });
    await expectNothingTaken(fixture, money);
  });

  it('still says a horse tested meanwhile has already been tested, with a short purse', async () => {
    const { fixture, res } = await bookWhileWaiting({
      money: 100,
      meanwhile: ({ horse }) => prisma.horse.update({ where: { id: horse.id }, data: { colorGeneticsTested: true } }),
    });

    expect(res.statusCode).toBe(409);
    expect(res.body.message).toBe(`${fixture.horse.name} has already been tested`);
    await expectNothingTaken(fixture, 100);
  });

  it('still says a short purse is short when the horse is there and untested', async () => {
    const { fixture, res } = await bookWhileWaiting({ money: 100, meanwhile: async () => {} });

    expect(res.statusCode).toBe(400);
    expect(res.body.data).toEqual({ required: 500 });
    await expectNothingTaken(fixture, 100);
  });
});
