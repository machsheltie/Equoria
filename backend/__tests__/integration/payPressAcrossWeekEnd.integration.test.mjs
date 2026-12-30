/**
 * Pay Groom and Pay Rider pressed just before the pay week ends, finishing after it has
 * (Equoria-10snx). A press pays the week it was made in, once: also when the week-end settlement
 * gets there first and writes that week down as unpaid while the press waits. And whatever else of
 * the old week waits that long (a press, a payday's failure, a let go) finds the week closed when
 * the player has meanwhile paid it together with the new one.
 *
 * Real DB, the real pay routes and the real settlement. Real row locks hold the press or the
 * settlement in place; only the date is set, around midnight on Saturday May 9, 2026.
 */

import { describe, it, expect, afterAll, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

import prisma from '../../../packages/database/prismaClient.mjs';
import config from '../../config/config.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { acquirePayWeekLockTx } from '../../modules/grooms/services/groomEngagementService.mjs';
import { recordUncollectedFees } from '../../modules/grooms/services/groomFeeArrearsService.mjs';
import {
  getGroomPayStatus,
  payGroom,
  settleEndedGroomPayWeek,
} from '../../modules/grooms/services/groomPlayerPayService.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import * as riderPay from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { acquireRiderPayWeekLockTx } from '../../modules/riders/services/riderPayWeek.mjs';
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
    lockWeek: (player, week) => tx => acquirePayWeekLockTx(tx, player.id, week),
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
    lockWeek: (player, week) => tx => acquireRiderPayWeekLockTx(tx, player.id, week),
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

/** Sunday morning, in the new pay week. A sign-in from the last second is still good. */
const sundayMorning = new Date(nextWeek.getTime() + 10 * 60_000);

/**
 * Hold `lock` as soon as whoever has it lets go: it queues behind `ahead`, before anything started
 * later. An advisory lock is handed on in the order it was asked for.
 */
async function holdNext(ahead, alreadyQueued, lock) {
  const asked = Promise.allSettled([holdLock(barrierClient, lock)]);
  await ahead.waitForQueued(alreadyQueued + 1);
  /** The held lock, once it is ours; or why it is not. */
  return async () => {
    const [{ value, reason }] = await asked;
    if (!value) {
      throw reason;
    }
    return value;
  };
}

// Codex 10snx-r1. Each case holds the old week's own lock, so what belongs to the old week waits
// while the player goes on into the new one.
describe.each(Object.keys(kinds))('a %s whose old week is closed while something of it still waits', name => {
  const kind = kinds[name];
  const { weekPrice, keyOf } = kind;
  const rowsOf = async (player, week) =>
    (await kind.payRows(player)).filter(([, key]) => key === keyOf(week)).map(([status]) => status);
  const inTheLastSecond = (money, work) =>
    atInstant(lastSecond, async () => {
      const player = await groomSide.makePlayer(money);
      await work(player, await kind.make(player));
    });

  /**
   * The settlement of the pressed week is at work; the press of its last second waits behind it. The
   * settlement commits, `meanwhile` runs in the new week, and only then does the press go on.
   */
  async function pressOvertaken(player, staff, price, meanwhile) {
    const row = await holdLock(barrierClient, kind.lockStaff(staff));
    let settling;
    let week;
    let pressing;
    try {
      setClock(justAfter);
      settling = kind.settle(player);
      await row.waitForQueued(1);
      week = await holdNext(row, 1, kind.lockWeek(player, pressedWeek));
      setClock(lastSecond);
      pressing = kind.press(player, staff, { price });
      await row.waitForQueued(3);
      setClock(sundayMorning);
    } finally {
      await row.release();
    }
    const held = await week();
    try {
      await settling;
      // The press is still waiting, now for the week alone.
      await held.waitForQueued(1);
      await meanwhile();
      await held.waitForQueued(1);
    } finally {
      await held.release();
    }
    return pressing;
  }

  it('the new week and the old one are paid first: the waiting press takes nothing', async () => {
    await inTheLastSecond(1000, async (player, staff) => {
      const pressed = await pressOvertaken(player, staff, weekPrice, async () => {
        expect(await rowsOf(player, pressedWeek)).toEqual([kind.owed]);
        expect((await kind.pay(player, staff)).status).toBe(200);
        expect(await kind.moneyOf(player)).toBe(1000 - 2 * weekPrice);
      });

      expect(await kind.moneyOf(player)).toBe(1000 - 2 * weekPrice);
      expect([pressed.status, pressed.body.code]).toEqual([409, 'alreadyPaid']);
      expect(await kind.payRows(player)).toEqual([
        ['arrearsSettled', keyOf(pressedWeek)],
        ['paid', keyOf(nextWeek)],
      ]);
      expect(await kind.unpaidSince(staff)).toBeNull();
      expect(await kind.payLine(player, staff)).toMatchObject({ paidThisWeek: true });
    });
  }, 60_000);

  // Equoria-ywieu.6. Only a groom can owe the running week: riders have no payday run by hand.
  if (name === 'groom') {
    /** The Owner's payday of the new week finds too few coins; then the player has `money`. */
    const paydayFellShort = async (player, money) => {
      await groomPay.setMoney(player, 10);
      await processWeeklySalaries(new Date(), { userId: player.id });
      expect(await rowsOf(player, nextWeek)).toEqual([kind.owed]);
      await groomPay.setMoney(player, money);
    };
    /** The new week costs one fee, and with it paid the groom owes nothing. */
    const payNewWeekOnce = async (player, staff) => {
      const before = await kind.moneyOf(player);
      await payGroom(player.id, staff.id);
      expect(await kind.moneyOf(player)).toBe(before - weekPrice);
      expect(await kind.unpaidSince(staff)).toBeNull();
    };

    it('the new week fell short meanwhile: the press pays the old one, and the groom stays marked for the new', async () => {
      await inTheLastSecond(1000, async (player, staff) => {
        const pressed = await pressOvertaken(player, staff, weekPrice, () => paydayFellShort(player, 1000));

        expect(pressed.status).toBe(200);
        expect(await kind.moneyOf(player)).toBe(1000 - weekPrice);
        expect(await rowsOf(player, pressedWeek)).toEqual(['arrearsSettled', 'paid']);
        expect(await rowsOf(player, nextWeek)).toEqual([kind.owed]);
        expect(await kind.unpaidSince(staff)).toEqual(nextWeek);
        // Told of it inside that week, so the whole week after it is there to pay.
        const { grooms } = await getGroomPayStatus(player.id, new Date());
        expect(grooms).toMatchObject([{ groomId: staff.id, lastDayToPay: '2026-05-23' }]);
        await payNewWeekOnce(player, staff);
      });
    }, 60_000);

    it('the same with an older week paid by the press as well', async () => {
      await inTheLastSecond(2000, async (player, staff) => {
        await kind.missedWeek(player, staff, weekBefore);
        // Told late, so nobody leaves.
        await kind.toldAt(staff, midnight(3));
        const pressed = await pressOvertaken(player, staff, 2 * weekPrice, () => paydayFellShort(player, 2000));

        expect(pressed.status).toBe(200);
        expect(await kind.moneyOf(player)).toBe(2000 - 2 * weekPrice);
        expect(await rowsOf(player, nextWeek)).toEqual([kind.owed]);
        expect(await kind.unpaidSince(staff)).toEqual(nextWeek);
        await payNewWeekOnce(player, staff);
      });
    }, 60_000);

    it('the pressed week was paid before, and the press pays an older one: still marked for the new', async () => {
      await inTheLastSecond(1000, async (player, staff) => {
        await kind.missedWeek(player, staff, weekBefore);
        await kind.payRow(player, staff, pressedWeek, 'paid');
        const week = await holdLock(barrierClient, kind.lockWeek(player, pressedWeek));
        let pressing;
        try {
          pressing = kind.press(player, staff, { price: weekPrice });
          await week.waitForQueued(1);
          setClock(sundayMorning);
          await paydayFellShort(player, 1000);
        } finally {
          await week.release();
        }

        expect((await pressing).status).toBe(200);
        expect(await kind.moneyOf(player)).toBe(1000 - weekPrice);
        expect(await rowsOf(player, weekBefore)).toEqual(['arrearsSettled']);
        expect(await rowsOf(player, nextWeek)).toEqual([kind.owed]);
        expect(await kind.unpaidSince(staff)).toEqual(nextWeek);
        await payNewWeekOnce(player, staff);
      });
    }, 60_000);

    it('the press can pay its own week alone: marked for the oldest one still owed', async () => {
      await inTheLastSecond(weekPrice, async (player, staff) => {
        await kind.missedWeek(player, staff, weekBefore);
        await kind.toldAt(staff, midnight(3));
        const shown = (await kind.payLine(player, staff)).amountDue;
        expect(shown).toBe(weekPrice);
        const pressed = await pressOvertaken(player, staff, shown, () => paydayFellShort(player, weekPrice));

        expect(pressed.status).toBe(200);
        expect(await kind.moneyOf(player)).toBe(0);
        expect(await rowsOf(player, weekBefore)).toEqual([kind.owed]);
        expect(await rowsOf(player, nextWeek)).toEqual([kind.owed]);
        expect(await kind.unpaidSince(staff)).toEqual(weekBefore);
      });
    }, 60_000);
  }

  it('with an older week paid as well: the waiting press says paid, not that the price changed', async () => {
    await inTheLastSecond(2000, async (player, staff) => {
      await kind.missedWeek(player, staff, weekBefore);
      // Told late, so nobody leaves.
      await kind.toldAt(staff, midnight(3));
      const pressed = await pressOvertaken(player, staff, 2 * weekPrice, async () => {
        expect((await kind.pay(player, staff)).status).toBe(200);
      });

      expect([pressed.status, pressed.body.code]).toEqual([409, 'alreadyPaid']);
      expect(await kind.moneyOf(player)).toBe(2000 - 3 * weekPrice);
      expect(await rowsOf(player, pressedWeek)).toEqual(['arrearsSettled']);
      expect(await kind.unpaidSince(staff)).toBeNull();
    });
  }, 60_000);

  it('they left for the old week and were hired back: the waiting press does not charge a written off week', async () => {
    // Coins for one week only, so a groom's button shows this week alone.
    await inTheLastSecond(weekPrice, async (player, staff) => {
      await kind.missedWeek(player, staff, weekBefore);
      const shown = (await kind.payLine(player, staff)).amountDue;
      let before;
      const pressed = await pressOvertaken(player, staff, shown, async () => {
        expect(await rowsOf(player, pressedWeek)).toEqual([kind.left]);
        await groomPay.setMoney(player, 1000);
        expect((await kind.hire(player, staff)).status).toBe(201);
        before = await kind.moneyOf(player);
      });

      expect(await kind.moneyOf(player)).toBe(before);
      expect([pressed.status, pressed.body.code]).toEqual([409, 'alreadyPaid']);
      expect(await rowsOf(player, pressedWeek)).toEqual([kind.left]);
      expect(await kind.unpaidSince(staff)).toBeNull();
    });
  }, 60_000);

  it.each([
    ['written off', () => 'arrearsWrittenOff'],
    ['the one they left for', () => kind.left],
  ])(
    'a week that is %s costs nothing, whatever the press offers',
    async (_, statusOf) => {
      await inTheLastSecond(1000, async (player, staff) => {
        await kind.payRow(player, staff, pressedWeek, statusOf());

        const pressed = await kind.press(player, staff, { price: weekPrice });

        expect([pressed.status, pressed.body.code]).toEqual([409, 'alreadyPaid']);
        expect(await kind.moneyOf(player)).toBe(1000);
        expect(await rowsOf(player, pressedWeek)).toEqual([statusOf()]);
      });
    },
    60_000,
  );

  it('let go in the last second, finishing after both weeks were paid: hired back, nothing is owed', async () => {
    await inTheLastSecond(2000, async (player, staff) => {
      await kind.payRow(player, staff, weekBefore, 'paid');
      // Letting go settles the week before first, so that is the week whose lock it waits for.
      const barrier = await holdLock(barrierClient, kind.lockWeek(player, weekBefore));
      let lettingGo;
      try {
        lettingGo = kind.letGo(player, staff);
        await barrier.waitForQueued(1);
        setClock(sundayMorning);
        await kind.settle(player);
        expect((await kind.pay(player, staff)).status).toBe(200);
      } finally {
        await barrier.release();
      }
      expect((await lettingGo).status).toBe(200);
      expect((await kind.hire(player, staff)).status).toBe(201);

      expect(await kind.unpaidSince(staff)).toBeNull();
      expect(await rowsOf(player, pressedWeek)).toEqual(['arrearsSettled']);
      expect(await kind.payLine(player, staff)).toMatchObject({ owedDue: 0, paidThisWeek: true });
    });
  }, 60_000);
});

// Letting go no longer writes "let go unpaid" beside a paid week, but such rows were written before.
describe('a rider let go unpaid last week is hired back', () => {
  const { rider: kind } = kinds;

  it.each([
    ['nobody paid that week: it is owed', [], pressedWeek],
    ['that week was paid with the next one: nothing is owed', ['arrearsSettled'], null],
  ])(
    '%s',
    async (_, alsoRecorded, owedSince) => {
      await atInstant(sundayMorning, async () => {
        const player = await groomSide.makePlayer(1000);
        const rider = await riderSide.makeRider();
        await kind.payRow(player, rider, weekBefore, 'paid');
        for (const status of ['letGoUnpaid', ...alsoRecorded]) {
          await kind.payRow(player, rider, pressedWeek, status);
        }

        expect((await kind.hire(player, rider)).status).toBe(201);

        expect(await kind.unpaidSince(rider)).toEqual(owedSince);
        expect(await kind.payLine(player, rider)).toMatchObject({
          owed: owedSince ? kind.weekPrice : 0,
          paidThisWeek: owedSince === null,
        });
      });
    },
    60_000,
  );
});

// Blind review r2. A hire pays its own week and leaves no pay row, so once the groom was let go and
// hired back only the ended engagement tells of it. What is late fixed its week, and found the groom
// on the staff, before midnight; it goes on only after the player has hired the groom back.
describe('a groom let go and hired back after midnight, while something of the old week still waits', () => {
  const { weekPrice, keyOf } = groomPay;
  const wednesday = days => new Date(midnight(days + 3).getTime() + 12 * 60 * 60_000);
  const payday = ({ id }) => processWeeklySalaries(new Date(), { userId: id });
  const fault = ({ id }, groom) => recordUncollectedFees(id, [{ groom }], pressedWeek, new Error('connection lost'));
  const press = (player, groom) => groomPay.press(player, groom, { price: weekPrice });

  /** The old week's lock goes to the let go, then to the test while it hires, then to `late`. */
  async function lateAfterHiredBack(player, groom, late) {
    const lockWeek = kinds.groom.lockWeek(player, pressedWeek);
    const first = await holdLock(barrierClient, lockWeek);
    let lettingGo;
    let week;
    let running;
    try {
      setClock(justAfter);
      lettingGo = groomPay.letGo(player, groom);
      await first.waitForQueued(1);
      week = await holdNext(first, 1, lockWeek);
      setClock(lastSecond);
      running = late(player, groom);
      await first.waitForQueued(3);
      setClock(sundayMorning);
    } finally {
      await first.release();
    }
    const held = await week();
    try {
      expect((await lettingGo).status).toBe(200);
      expect((await groomPay.hire(player, groom)).status).toBe(201);
      await held.waitForQueued(1);
    } finally {
      await held.release();
    }
    return running;
  }
  const lifeFrom = (startedAt, money, work) =>
    atInstant(lastSecond, async () => {
      const player = await groomSide.makePlayer(money);
      await work(player, await groomSide.makeGroom(player, { startedAt }));
    });

  it.each([
    ["the Owner's payday", 1000, payday],
    ["the Owner's payday, short of coins", weekPrice + 10, payday],
    ['a payday that failed by our own fault', 1000, fault],
    ['a press of Pay Groom', 1000, press],
  ])(
    '%s: the week the first hire paid is neither charged nor owed',
    async (_, money, late) => {
      await lifeFrom(wednesday(0), money, async (player, groom) => {
        await lateAfterHiredBack(player, groom, late);

        // One hire, and nothing else.
        expect(await groomPay.moneyOf(player)).toBe(money - weekPrice);
        expect(await groomPay.payRows(player)).toEqual([]);
        expect([await groomPay.markOf(groom), await groomPay.pointerOf(player)]).toEqual([null, null]);
        expect(await groomPay.payLine(player, groom)).toMatchObject({ owed: 0, paidThisWeek: true });
      });
    },
    60_000,
  );

  it.each([
    ["the Owner's payday", 1000, payday, 0],
    ["the Owner's payday, short of coins", weekPrice + 10, payday, weekPrice],
    ['a payday that failed by our own fault', 1000, fault, weekPrice],
    ['a press of Pay Groom', 1000, press, 0],
  ])(
    '%s: on the staff since the week before, the old week is still paid, once',
    async (_, money, late, stillOwed) => {
      await lifeFrom(wednesday(-7), money, async (player, groom) => {
        await lateAfterHiredBack(player, groom, late);

        expect(await groomPay.payLine(player, groom)).toMatchObject({ owed: stillOwed });
        expect(await groomPay.markOf(groom)).toBe(stillOwed ? keyOf(pressedWeek) : null);
        if (stillOwed) {
          expect(await groomPay.moneyOf(player)).toBe(money - weekPrice);
          await groomPay.setMoney(player, 1000 - weekPrice);
          expect((await groomPay.pay(player, groom)).status).toBe(200);
        }
        // One hire and one week.
        expect(await groomPay.moneyOf(player)).toBe(1000 - 2 * weekPrice);
        expect(await groomPay.payLine(player, groom)).toMatchObject({ owed: 0, paidThisWeek: true });
      });
    },
    60_000,
  );
});

it('a groom another player hired and let go in the old week, hired back after midnight: that hire paid the week', async () => {
  await atInstant(sundayMorning, async () => {
    const [player, other] = [await groomSide.makePlayer(1000), await groomSide.makePlayer(1000)];
    const groom = await groomSide.makeGroom(player, { startedAt: justAfter });
    await groomSide.engage(player, groom, groomPay.longAgo, midnight(2));
    await groomSide.engage(other, groom, midnight(3), midnight(4));

    // Both fixed their week, and found the groom on the staff, before midnight.
    await processWeeklySalaries(lastSecond, { userId: player.id });
    await recordUncollectedFees(player.id, [{ groom }], pressedWeek, new Error('connection lost'));

    expect(await groomPay.moneyOf(player)).toBe(1000);
    expect([await groomPay.payRows(player), await groomPay.markOf(groom)]).toEqual([[], null]);
  });
}, 60_000);

// Codex 10snx-r1, Equoria-ws6so: a payday writes its failure down in transactions of its own, after
// the one that failed.
describe("a payday's failure, written down after the player has paid that week", () => {
  const owed = 'missedInsufficientFunds';
  const monday = new Date(midnight(1).getTime() + 12 * 60 * 60_000);

  /** Holds the pressed week between the payday that fell short and what it writes down. */
  async function shortPaydayHeldBack(player) {
    const purse = await holdLock(barrierClient, lockPlayer(player));
    let week;
    let running;
    try {
      running = processWeeklySalaries(new Date(), { userId: player.id });
      await purse.waitForQueued(1);
      week = await holdNext(purse, 1, kinds.groom.lockWeek(player, pressedWeek));
    } finally {
      await purse.release();
    }
    return { running, held: await week() };
  }
  /** The other failure, a fault of ours: only its writing down is run. */
  async function faultHeldBack(player, groom) {
    const held = await holdLock(barrierClient, kinds.groom.lockWeek(player, pressedWeek));
    return { running: recordUncollectedFees(player.id, [{ groom }], pressedWeek, new Error('connection lost')), held };
  }

  it.each([
    ['short of coins', shortPaydayHeldBack],
    ['our own fault', faultHeldBack],
  ])(
    '%s: the week stays paid, and the next one costs one fee',
    async (_, heldBack) => {
      await atInstant(monday, async () => {
        const { id } = await groomSide.makePlayer(10);
        const groom = await kinds.groom.make({ id });
        await processWeeklySalaries(new Date(), { userId: id });
        expect(await groomPay.payRows({ id })).toEqual([[owed, groomPay.keyOf(pressedWeek)]]);

        setClock(lastSecond);
        const player = { id, token: jwt.sign({ id }, config.jwtSecret, { expiresIn: '1h' }) };
        const { running, held } = await heldBack(player, groom);
        try {
          await held.waitForQueued(1);
          await groomPay.setMoney(player, 1000);
          setClock(sundayMorning);
          expect((await groomPay.pay(player, groom)).status).toBe(200);
          expect(await groomPay.moneyOf(player)).toBe(1000 - 2 * groomPay.weekPrice);
        } finally {
          await held.release();
        }
        await running;

        expect(await groomPay.payRows(player)).toEqual([
          ['arrearsSettled', groomPay.keyOf(pressedWeek)],
          ['paid', groomPay.keyOf(nextWeek)],
        ]);
        expect([await groomPay.markOf(groom), await groomPay.pointerOf(player)]).toEqual([null, null]);
        // Told once, by the first payday.
        expect(await groomPay.notices(player)).toBe(1);
        expect(await groomPay.payLine(player, groom)).toMatchObject({ owed: 0, paidThisWeek: true });
      });
    },
    60_000,
  );
});
