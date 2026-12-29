/**
 * Pay Groom and Pay Rider pressed just before the pay week ends, finishing after it has
 * (Equoria-10snx). A press pays the week it was made in, once: also when the week-end settlement
 * gets there first and writes that week down as unpaid while the press waits.
 *
 * Real DB, the real pay routes and the real settlement. Real row locks hold the press or the
 * settlement in place; only the date is set, around midnight on Saturday May 9, 2026.
 */

import { describe, it, expect, afterAll, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

import prisma from '../../../packages/database/prismaClient.mjs';
import config from '../../config/config.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { settleEndedGroomPayWeek } from '../../modules/grooms/services/groomPlayerPayService.mjs';
import * as riderPay from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { settleEndedRiderPayWeek } from '../../modules/riders/services/riderPlayerPayService.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createBarrierClient, holdLock } from '../helpers/rowLockBarrier.mjs';

const prefix = 'TestFixture-payAcross';
const groomSide = groomPay.createGroomPayFixtures(prefix);
const riderSide = riderPay.createRiderPayFixtures(prefix);
const barrierClient = createBarrierClient();
afterAll(async () => {
  await barrierClient.$disconnect();
  await riderSide.cleanup.run();
  await groomSide.cleanup.run();
}, 60_000);

/** Eastern midnight `days` days after the Sunday the pressed week began. */
const midnight = days => startOfGameDayIndex(gameDayIndex(new Date('2026-05-03T12:00:00Z')) + days);
const [weekBefore, pressedWeek, nextWeek] = [-7, 0, 7].map(midnight);
const lastSecond = new Date(nextWeek.getTime() - 1000);
const justAfter = new Date(nextWeek.getTime() + 2000);
const sundayJob = new Date(nextWeek.getTime() + 7 * 60_000);
const nextMonday = new Date(midnight(8).getTime() + 12 * 60 * 60_000);
const setClock = instant => jest.setSystemTime(instant);

const kinds = {
  groom: {
    ...groomPay,
    owed: 'missedInsufficientFunds',
    left: 'terminatedNonPayment',
    make: player => groomSide.makeGroom(player),
    missedWeek: groomPay.missedWeeks,
    toldAt: (groom, createdAt) =>
      prisma.groomSalaryPayment.updateMany({ where: { groomId: groom.id }, data: { createdAt } }),
    unpaidSince: async groom => (await groomPay.groomRow(groom)).feeUnpaidSince,
    settle: player => settleEndedGroomPayWeek(new Date(), { userId: player.id }),
    lockStaff: groom => tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groom.id} FOR UPDATE`,
  },
  rider: {
    ...riderPay,
    owed: 'missed',
    left: 'releasedNonPayment',
    make: player => riderSide.makeRider(player),
    toldAt: (rider, createdAt) =>
      prisma.riderSalaryPayment.updateMany({ where: { riderId: rider.id }, data: { createdAt } }),
    unpaidSince: async rider => (await riderPay.riderRow(rider)).feeUnpaidSince,
    settle: player => settleEndedRiderPayWeek(new Date(), { userId: player.id }),
    lockStaff: rider => tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
  },
};
const lockPlayer = player => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`;

describe.each(Object.keys(kinds))('Pay %s pressed in the last second of the pay week', name => {
  const kind = kinds[name];
  const { weekPrice, keyOf } = kind;
  const rowsOf = async (player, week) =>
    (await kind.payRows(player)).filter(([, key]) => key === keyOf(week)).map(([status]) => status);

  /** Signed in at the last second: a sign-in from today would not be valid on the date set. */
  const inTheLastSecond = work =>
    atInstant(lastSecond, async () => {
      const player = await groomSide.makePlayer(1000);
      await work(player, await kind.make(player));
    });

  /** The settlement stops on the held row with its locks taken; the press queues behind it. */
  async function settledWhileThePressWaits(player, staff, price) {
    const barrier = await holdLock(barrierClient, kind.lockStaff(staff));
    const running = [];
    try {
      setClock(justAfter);
      running.push(kind.settle(player));
      await barrier.waitForQueued(1);
      // The press read its clock before midnight; its transaction began after the settlement's.
      setClock(lastSecond);
      running.push(kind.press(player, staff, { price }));
      await barrier.waitForQueued(2);
      setClock(justAfter);
    } finally {
      await barrier.release();
    }
    return Promise.all(running);
  }

  /** Next week costs one fee, and nothing more is due after it. */
  async function expectNextWeekCostsOneFee({ id }, staff) {
    setClock(nextMonday);
    // Signed in again: the sign-in from Saturday has run out.
    const player = { id, token: jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' }) };
    const before = await kind.moneyOf(player);
    expect(await kind.payLine(player, staff)).toMatchObject({ amountDue: weekPrice, owedDue: 0 });
    expect((await kind.pay(player, staff)).status).toBe(200);
    expect(await kind.moneyOf(player)).toBe(before - weekPrice);
    expect(await kind.payLine(player, staff)).toMatchObject({ paidThisWeek: true });
  }

  it('the press waits past midnight: it pays the week it was made in, and the next week costs one fee', async () => {
    await inTheLastSecond(async (player, staff) => {
      const barrier = await holdLock(barrierClient, lockPlayer(player));
      let pressed;
      try {
        pressed = kind.press(player, staff, { price: weekPrice });
        await barrier.waitForQueued(1);
        setClock(justAfter);
      } finally {
        await barrier.release();
      }
      expect((await pressed).status).toBe(200);
      expect(await kind.moneyOf(player)).toBe(1000 - weekPrice);
      expect(await kind.payRows(player)).toEqual([['paid', keyOf(pressedWeek)]]);

      setClock(sundayJob);
      expect(await kind.settle(player)).toMatchObject({ graced: 0, released: 0 });
      expect(await kind.unpaidSince(staff)).toBeNull();
      await expectNextWeekCostsOneFee(player, staff);
    });
  }, 60_000);

  it('the settlement writes the week down first: the press pays it, and it is not owed as well', async () => {
    await inTheLastSecond(async (player, staff) => {
      const [settled, pressed] = await settledWhileThePressWaits(player, staff, weekPrice);

      expect(settled).toMatchObject({ graced: 1, released: 0 });
      expect(pressed.status).toBe(200);
      expect(await kind.moneyOf(player)).toBe(1000 - weekPrice);
      expect(await kind.unpaidSince(staff)).toBeNull();
      await expectNextWeekCostsOneFee(player, staff);
      expect(await rowsOf(player, pressedWeek)).toEqual(['arrearsSettled', 'paid']);
    });
  }, 60_000);

  it('with an older week owed too: each week is charged once', async () => {
    await inTheLastSecond(async (player, staff) => {
      await kind.missedWeek(player, staff, weekBefore);
      // Told late, so the settlement writes this week down as well and nobody leaves.
      await kind.toldAt(staff, midnight(3));

      const [, pressed] = await settledWhileThePressWaits(player, staff, 2 * weekPrice);

      expect(pressed.status).toBe(200);
      expect(await kind.moneyOf(player)).toBe(1000 - 2 * weekPrice);
      expect(await kind.unpaidSince(staff)).toBeNull();
      await expectNextWeekCostsOneFee(player, staff);
      expect(await rowsOf(player, weekBefore)).toEqual(['arrearsSettled']);
      expect(await rowsOf(player, pressedWeek)).toEqual(['arrearsSettled', 'paid']);
    });
  }, 60_000);

  it('only the owed row of the one being paid is closed', async () => {
    await inTheLastSecond(async (player, staff) => {
      const other = await kind.make(player);
      await kind.missedWeek(player, other, pressedWeek);
      for (const status of ['arrearsWrittenOff', kind.left, kind.owed]) {
        await kind.payRow(player, staff, pressedWeek, status);
      }

      expect((await kind.press(player, staff, { price: weekPrice })).status).toBe(200);

      expect(await rowsOf(player, pressedWeek)).toEqual([
        kind.owed,
        'arrearsWrittenOff',
        kind.left,
        'arrearsSettled',
        'paid',
      ]);
      expect(await kind.unpaidSince(other)).toEqual(pressedWeek);
    });
  }, 60_000);
});
