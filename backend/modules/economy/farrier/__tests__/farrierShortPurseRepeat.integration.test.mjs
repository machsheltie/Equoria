/**
 * Farrier: a repeat press by a player who can no longer pay (Equoria-7tlt5).
 *
 * The first shoeing took the fee and its answer was lost. The same press again must say
 * the horse has been shod, never that the purse is short, and take no second fee. (A due
 * horse refused for a short purse is covered in farrierBookConcurrentRace.)
 *
 * Real DB, no mocks; the controller is driven directly.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../../tests/helpers/fixtureColor.mjs';
import { testHorseData } from '../../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { gameCalendarDate } from '../../../../utils/gameTime.mjs';
import { shoeHorse, shoeingCost } from '../controllers/farrierController.mjs';

const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
/** Enough for one shoeing, not for two. */
const startMoney = shoeingCost + 20;

async function makeFixture() {
  const tag = randomBytes(8).toString('hex');
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `shortpurse-${tag}@test.com`,
      username: `shortpurse${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Short',
      lastName: 'Purse',
      money: startMoney,
    },
  });
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-ShortPurse-${tag}`,
      sex: 'Mare',
      dateOfBirth: gameCalendarDate(new Date(), -45),
      age: 6,
      userId: user.id,
      healthStatus: 'Good',
    }),
  });
  // Run in this order: the rows that point at the user go first.
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'users');
  return { user, horse };
}

async function shoe({ user, horse }) {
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
  await shoeHorse({ user: { id: user.id }, body: { horseId: horse.id } }, res);
  return res;
}

/** The purse and the fee rows after it all. */
async function paid({ user }) {
  const [owner, fees] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    prisma.userTransaction.count({ where: { userId: user.id, category: 'farrierService' } }),
  ]);
  return { money: Number(owner.money), fees };
}

afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

afterAll(async () => {
  await cleanup.run();
}, 30000);

describe('the Farrier answers the week before the purse (Equoria-7tlt5)', () => {
  it('says "already shod" to the same press again, and takes no second fee', async () => {
    const fixture = await makeFixture();
    expect((await shoe(fixture)).statusCode).toBe(200);

    const again = await shoe(fixture);

    expect(again.statusCode).toBe(409);
    expect(again.body.message).toBe(`${fixture.horse.name} has already been shod this week`);
    expect(await paid(fixture)).toEqual({ money: startMoney - shoeingCost, fees: 1 });
  });

  it('says the same to a second press made while the first is still running', async () => {
    const fixture = await makeFixture();

    const answers = await Promise.all([shoe(fixture), shoe(fixture)]);

    expect(answers.map(res => res.statusCode).sort()).toEqual([200, 409]);
    expect(await paid(fixture)).toEqual({ money: startMoney - shoeingCost, fees: 1 });
  });
});
