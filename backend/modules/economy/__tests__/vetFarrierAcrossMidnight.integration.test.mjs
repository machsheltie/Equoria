/**
 * A Farrier or Vet booking that waits for a held row while the Eastern day ends belongs to the new
 * day (Equoria-cludh, Codex round 1): the age rule, the weekly shoeing, the visit date and the
 * weekly task all go by the clock read once the rows are held.
 *
 * Real DB and the real controllers, called directly so only the booking itself can queue. The test
 * holds the owner's or the horse's real row, sees the booking wait for it one second before
 * midnight, moves the clock (only Date) past midnight, and lets go.
 */

import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { iso, nearMidnight } from '../../../__tests__/helpers/acrossMidnight.mjs';
import { atInstant } from '../../../__tests__/helpers/atInstant.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { horseStatValues } from '../../../constants/schema.mjs';
import { weeklyTaskWeekKey } from '../../events/index.mjs';
import { shoeHorse } from '../farrier/controllers/farrierController.mjs';
import { bookVetAppointment } from '../vet/controllers/vetController.mjs';

const startMoney = 5000;
const themeMonthKey = '2097-05';
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const setIds = [];

const daysAgo = days => gameCalendarDate(new Date(), -days);
/** Noon, Eastern or an hour off it, `days` game days from the clock's day. */
const noonIn = days => new Date(startOfGameDayIndex(gameDayIndex(new Date()) + days).getTime() + 12 * 3600_000);
/** 21 years of 7 days, and one day short of it today. */
const turns21Tomorrow = () => ({ age: 20, dateOfBirth: daysAgo(21 * 7 - 1) });

let user;

const makeMare = async data =>
  prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-ShopMidnight-${randomBytes(4).toString('hex')}`,
      sex: 'Mare',
      age: 6,
      dateOfBirth: daysAgo(6 * 7 + 3),
      userId: user.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      lastVettedDate: daysAgo(18), // Good: a health check is 200, today and tomorrow
      ...data,
    }),
  });

async function call(controller, body) {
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
  await controller({ user: { id: user.id }, body }, res);
  return res;
}
const shoe = mare => call(shoeHorse, { horseId: mare.id });
const vet = (mare, serviceId, price) => call(bookVetAppointment, { horseId: mare.id, serviceId, price });

const horseNow = mare => prisma.horse.findUnique({ where: { id: mare.id } });
const statTotal = horse => horseStatValues.reduce((sum, stat) => sum + horse[stat], 0);

/** Everything a booking moves. */
async function everything(mare) {
  const [owner, horse, ledger, weeklyCredit] = await Promise.all([
    prisma.user.findUnique({ where: { id: user.id }, select: { money: true } }),
    horseNow(mare),
    prisma.userTransaction.count({ where: { userId: user.id } }),
    prisma.weeklyTaskProgress.count({ where: { userId: user.id } }),
  ]);
  return { money: Number(owner.money), horse, ledger, weeklyCredit };
}

/** The two rows a booking can wait for. */
const heldRows = [
  ['the owner', () => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id} FOR UPDATE`],
  ['the horse', mare => horseRowLock(mare.id)],
];

const retired = { statusCode: 409, body: { success: false, code: 'horseRetired', data: null } };

beforeAll(async () => {
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const tag = randomBytes(8).toString('hex');
  user = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `shopmidnight-${tag}@test.com`,
      username: `shopmidnight${tag}`.slice(0, 30),
      password: 'irrelevant-hash',
      firstName: 'Shop',
      lastName: 'Midnight',
      money: startMoney,
    },
  });
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weekly tasks');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: user.id } }), 'horses');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'users');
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

describe.each(heldRows)('a shoeing that waits for %s past midnight', (_label, lockOf) => {
  it(
    'is refused for a mare who turns 21 on the new day, and nothing moves',
    nearMidnight(barrierClient, async ({ waitPastMidnight }) => {
      const mare = await makeMare(turns21Tomorrow());
      const before = await everything(mare);

      const res = await waitPastMidnight(lockOf(mare), () => shoe(mare));

      expect(res).toMatchObject(retired);
      expect(await everything(mare)).toEqual(before);
    }),
    60000,
  );

  it(
    'is the new day’s shoeing: the next one is seven days after it',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const mare = await makeMare();

      const res = await waitPastMidnight(lockOf(mare), () => shoe(mare));

      expect(res.statusCode).toBe(200);
      const shod = await horseNow(mare);
      expect(iso(shod.lastShod)).toBe(iso(afterMidnight));
      expect(statTotal(shod)).toBe(statTotal(mare) + 1);
      expect(await everything(mare)).toMatchObject({ money: startMoney - 50 });

      const [sixDaysOn, sevenDaysOn] = [noonIn(6), noonIn(7)];
      jest.setSystemTime(sixDaysOn);
      expect((await shoe(mare)).statusCode).toBe(409);
      jest.setSystemTime(sevenDaysOn);
      expect((await shoe(mare)).statusCode).toBe(200);
    }),
    60000,
  );

  it(
    'is given to a mare whose week since the last shoes ends at midnight',
    nearMidnight(barrierClient, async ({ waitPastMidnight }) => {
      const mare = await makeMare({ lastShod: noonIn(-6) });

      expect((await waitPastMidnight(lockOf(mare), () => shoe(mare))).statusCode).toBe(200);

      expect(await everything(mare)).toMatchObject({ money: startMoney - 50 });
    }),
    60000,
  );
});

describe.each(heldRows)('a Vet visit that waits for %s past midnight', (_label, lockOf) => {
  it(
    'is dated the new day',
    nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
      const mare = await makeMare();

      const res = await waitPastMidnight(lockOf(mare), () => vet(mare, 'health-check', 200));

      expect(res.statusCode).toBe(200);
      const today = iso(gameCalendarDate(afterMidnight));
      expect(iso((await horseNow(mare)).lastVettedDate)).toBe(today);
      expect(iso(res.body.data.horse.lastVettedDate)).toBe(today);
      expect(await everything(mare)).toMatchObject({ money: startMoney - 200 });
    }),
    60000,
  );

  it.each([
    ['health-check', 200],
    ['genetic-testing', 500],
  ])(
    '%s at %i is refused for a mare who turns 21 on the new day, and nothing moves',
    nearMidnight(barrierClient, async ({ waitPastMidnight }, serviceId, price) => {
      const mare = await makeMare(turns21Tomorrow());
      const before = await everything(mare);

      const res = await waitPastMidnight(lockOf(mare), () => vet(mare, serviceId, price));

      expect(res).toMatchObject(retired);
      expect(await everything(mare)).toEqual(before);
    }),
    60000,
  );

  it(
    'is refused at the old price when the fee goes up at midnight',
    nearMidnight(barrierClient, async ({ waitPastMidnight }) => {
      const mare = await makeMare({ lastVettedDate: daysAgo(21) }); // the last day of Good
      const before = await everything(mare);

      const res = await waitPastMidnight(lockOf(mare), () => vet(mare, 'health-check', 200));

      expect(res.statusCode).toBe(409);
      expect(res.body.data).toEqual({ code: 'priceChanged', currentPrice: 300 });
      expect(await everything(mare)).toEqual(before);
    }),
    60000,
  );
});

describe('a booking that waits past the end of the task week', () => {
  // A year of its own: a set of tasks for the real current week would record other suites' players.
  const weekKeyOf = dayIndex => weeklyTaskWeekKey(startOfGameDayIndex(dayIndex));
  let lastDay = gameDayIndex(new Date('2097-05-15T16:00:00Z'));
  while (weekKeyOf(lastDay) === weekKeyOf(lastDay + 1)) {
    lastDay += 1;
  }
  const lastNoon = new Date(startOfGameDayIndex(lastDay).getTime() + 12 * 3600_000);

  beforeAll(async () => {
    const theme = await prisma.seasonalTheme.create({
      data: { monthKey: themeMonthKey, name: 'TestFixture-ShopMidnight-theme' },
    });
    for (const day of [lastDay, lastDay + 1]) {
      const set = await makeWeeklySet(prisma, {
        weekKey: weekKeyOf(day),
        themeId: theme.id,
        entries: ['shoeHorse', 'colorGeneticsTest', 'trainHorse', 'breedMare', 'enterShows'].map(kind => [kind, 1]),
        unlockCount: 4,
      });
      setIds.push(set.id);
    }
  }, 30000);

  it.each([
    ['shoeHorse', shoe],
    ['colorGeneticsTest', mare => vet(mare, 'genetic-testing', 500)],
  ])(
    '%s counts for the new week',
    (kind, book) =>
      atInstant(
        lastNoon,
        nearMidnight(barrierClient, async ({ afterMidnight, waitPastMidnight }) => {
          const mare = await makeMare();

          const res = await waitPastMidnight(horseRowLock(mare.id), () => book(mare));

          expect(res.statusCode).toBe(200);
          const credit = await prisma.weeklyTaskProgress.findMany({
            where: { userId: user.id },
            select: { occurredAt: true, task: { select: { kind: true, setId: true } } },
          });
          expect(credit.map(row => ({ ...row, occurredAt: iso(row.occurredAt) }))).toEqual([
            { occurredAt: iso(afterMidnight), task: { kind, setId: setIds[1] } },
          ]);
        }),
      ),
    60000,
  );
});
