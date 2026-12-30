/**
 * The day an unpaid groom or rider leaves, after the Owner has corrected the time she gave back, or a
 * debt was paid in between (Equoria-ywieu.6). The day is worked out from what is on record (the owed
 * week told of first, and the time-backs), not from where undoing or hiring back put the unpaid mark:
 * a week given back is never lost, and the same lost time never counts twice.
 *
 * `act` fails when they are gone before any day the page ever named.
 *
 * Real DB, the real pay routes, settlement, payday, let go and hire, and the real time-back with the
 * Owner's fresh codes. Only the date is set: the weeks run in May and June 2026.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs setJobHold, applyTimeBack and undoTimeBack
 * over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createUnpaidStaffLives, dayStart, saturday, sunday, time } from '../helpers/unpaidStaffLives.mjs';

const prefix = 'TestFixture-dayCorrected';
const { groomSide, kinds, lifeOf, giveBack, undo } = createUnpaidStaffLives(prefix, 'sttbcorr');

const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;
const letGo = async (kind, player, staff) => expect((await kind.letGo(player, staff)).status).toBe(200);
const hire = async (kind, player, staff) => {
  expect((await kind.hire(player, staff)).status).toBe(201);
  await kind.hiredNow(staff, player);
};
const hiredBack = ({ kind, player, staff }, instant) =>
  atInstant(instant, async () => {
    await letGo(kind, player, staff);
    await hire(kind, player, staff);
  });

/** Two weeks that ended on Wednesday of the unpaid week. */
const firstOutage = () => giveBack(time(-2, 3, 12), time(0, 3, 12));
/** A week from Friday of week 1. */
const secondOutage = () => giveBack(time(1, 5, 12), time(2, 5, 12));

describe.each(Object.keys(kinds))('an unpaid %s, and time given back that is corrected', name => {
  /** Told on Sunday of week 1 that week 0 is owed; two weeks given back on its Wednesday. */
  async function firstGivenBack() {
    const life = await lifeOf(name, 5000);
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), firstOutage);
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    return { life, first };
  }

  // The new unpaid week is the very one the first time-back had moved the old mark to, so undoing
  // that time-back takes the new mark back with it.
  it.each([
    ['stands', false],
    ['is undone', true],
  ])(
    'a time-back for a debt since paid %s: an outage in the new debt moves its day on by the week',
    async (_, undone) => {
      const { life, first } = await firstGivenBack();
      await life.payAll(time(1, 4, 9));
      await life.settle(sunday(2));
      await life.settle(sunday(3));
      expect([await life.dayAt(time(3, 0, 9)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
      if (undone) {
        await life.act(time(3, 1, 9), () => undo(first));
        expect([await life.dayAt(time(3, 1, 10)), await markOf(life)]).toEqual([saturday(3), dayStart(0)]);
      }
      await life.act(time(3, 2, 13), secondOutage);

      expect(await life.dayAt(time(3, 2, 14))).toBe(saturday(4));
      await life.expectLeavesOnSunday(5, 4);
    },
    90_000,
  );

  it.each([
    ['the same again', false, firstOutage, 4],
    ['the same again, hired back in between', true, firstOutage, 4],
    ['a week longer', false, () => giveBack(time(-3, 3, 12), time(0, 3, 12)), 5],
    ['a week longer, hired back in between', true, () => giveBack(time(-3, 3, 12), time(0, 3, 12)), 5],
  ])(
    'the first undone while a second stands, and given %s: every lost week counts once',
    async (_, back, corrected, week) => {
      const { life, first } = await firstGivenBack();
      if (back) {
        await hiredBack(life, time(1, 4, 9));
      }
      await life.act(time(2, 5, 13), secondOutage);
      expect(await life.dayAt(time(2, 5, 14))).toBe(saturday(4));
      await life.act(time(2, 5, 15), () => undo(first));
      expect(await life.dayAt(time(2, 5, 16))).toBe(saturday(4));
      await life.act(time(2, 5, 17), corrected);

      expect(await life.dayAt(time(2, 5, 18))).toBe(saturday(week));
      await life.expectLeavesOnSunday(week + 1, 3);
    },
    90_000,
  );

  it('undone, then an outage that began before it was given and lasted beyond: the week counts', async () => {
    const { life, first } = await firstGivenBack();
    await life.act(time(1, 4, 9), () => undo(first));
    await life.act(time(2, 2, 13), () => giveBack(time(1, 2, 12), time(2, 2, 12)));

    expect(await life.dayAt(time(2, 2, 14))).toBe(saturday(4));
    await life.expectLeavesOnSunday(5, 3);
  }, 90_000);

  it('unpaid with another player in between, who was given time back too: only their own counts', async () => {
    const life = await lifeOf(name, 5000);
    const { kind, player, staff } = life;
    await life.settle(sunday(1));
    await life.act(time(1, 3, 13), () => giveBack(time(-4, 3, 12), time(0, 3, 12)));
    expect([await life.dayAt(time(1, 3, 14)), await markOf(life)]).toEqual([saturday(5), dayStart(4)]);
    const other = await groomSide.makePlayer(5000);
    await atInstant(time(1, 4, 9), async () => {
      await letGo(kind, player, staff);
      await hire(kind, other, staff);
    });
    await atInstant(sunday(3), () => settleStaffPayWeeks(new Date(), { userId: other.id }));
    expect(await markOf(life)).toEqual(dayStart(2));
    await atInstant(time(3, 1, 13), secondOutage);
    const { lastDayToPay } = await kind.lineAt(other, staff, time(3, 1, 14));
    expect([await markOf(life), lastDayToPay]).toEqual([dayStart(3), saturday(4)]);
    await atInstant(time(3, 2, 9), async () => {
      await letGo(kind, other, staff);
      await hire(kind, player, staff);
    });

    expect([await life.dayAt(time(3, 2, 10)), await markOf(life)]).toEqual([saturday(5), dayStart(0)]);
    await life.act(time(4, 3, 13), () => giveBack(time(3, 3, 12), time(4, 3, 12)));
    expect(await life.dayAt(time(4, 3, 14))).toBe(saturday(6));
    await life.expectLeavesOnSunday(7, 5);
  }, 90_000);

  // The new holder's first owed week is the very one that time-back had moved the other's mark to.
  it('a time-back that met only the player who had them before is undone: it takes nothing from this one', async () => {
    const life = await lifeOf(name, 5000);
    const { kind, player, staff } = life;
    await hiredBack(life, time(-1, 4, 9));
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), firstOutage);
    expect(await markOf(life)).toEqual(dayStart(2));
    const other = await groomSide.makePlayer(5000);
    await atInstant(time(1, 4, 9), async () => {
      await letGo(kind, player, staff);
      await hire(kind, other, staff);
    });
    const dayOfOther = async instant => (await kind.lineAt(other, staff, instant)).lastDayToPay;
    for (const week of [2, 3]) {
      await atInstant(sunday(week), () => settleStaffPayWeeks(new Date(), { userId: other.id }));
    }
    expect([await dayOfOther(time(3, 0, 9)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
    await atInstant(time(3, 1, 9), () => undo(first));
    expect(await dayOfOther(time(3, 1, 10))).toBe(saturday(3));
    await atInstant(time(3, 1, 13), () => giveBack(time(-5, 3, 12), time(-1, 3, 12)));

    expect(await dayOfOther(time(3, 1, 14))).toBe(saturday(7));
    // Theirs until that day has ended, and gone right after it: no unpaid mark is left for another case.
    for (let week = 4; week <= 8; week++) {
      await atInstant(sunday(week), () => settleStaffPayWeeks(new Date(), { userId: other.id }));
      expect([week, (await kind.row(staff)).userId === other.id]).toEqual([week, week < 8]);
    }
    expect(await markOf(life)).toBeNull();
  }, 90_000);

  it('paid in full after both, then unpaid anew: every week paid once, and the new debt has its own day', async () => {
    const { life } = await firstGivenBack();
    await hiredBack(life, time(1, 4, 9));
    await life.act(time(2, 5, 13), secondOutage);
    const { kind, player, staff } = life;
    const before = await groomPay.moneyOf(player);
    await life.payAll(time(2, 5, 15));
    // Week 0 owed and week 2 running; the hire paid week 1.
    expect(before - (await groomPay.moneyOf(player))).toBe(2 * kind.weekPrice);
    await life.settle(sunday(3));
    await life.settle(sunday(4));

    expect(await life.dayAt(time(4, 0, 9))).toBe(saturday(4));
    expect(await kind.owedWeeks(player, staff)).toEqual([dayStart(3).getTime()]);
    await life.expectLeavesOnSunday(5, 5);
  }, 90_000);

  // A time-back moves every unpaid mark in the game, so the Owner's summary counts them all: here one
  // neighbour's, whose mark was never put back.
  it('undoing a time-back that left their mark alone puts back only the marks it moved', async () => {
    const neighbour = await lifeOf(name);
    await neighbour.settle(sunday(1));
    const { life } = await firstGivenBack();
    await hiredBack(life, time(1, 4, 9));
    const second = await life.act(time(2, 5, 13), secondOutage);
    const changes = await prisma.timeBackChange.findMany({
      where: { timeBackId: second, tableName: `${name}s`, field: 'feeUnpaidSince' },
      select: { rowId: true },
    });
    expect(changes).toEqual([{ rowId: String(neighbour.staff.id) }]);
    expect([await markOf(life), await markOf(neighbour)]).toEqual([dayStart(0), dayStart(3)]);
    await life.act(time(2, 5, 15), () => undo(second));

    expect([await markOf(life), await markOf(neighbour)]).toEqual([dayStart(0), dayStart(2)]);
    const { reverseSummary } = await prisma.timeBack.findUnique({ where: { id: second } });
    const key = `${name === 'groom' ? 'Groom' : 'Rider'}.feeUnpaidSince`;
    expect([reverseSummary.restored[key], reverseSummary.skipped[key]]).toEqual([1, 0]);
  }, 90_000);
});

// Week 0 owed, two weeks given back, all paid; then week 2 unpaid, the week that mark had been on.
describe.each(Object.keys(kinds))('an unpaid %s whose mark an undone time-back for a paid debt takes back', name => {
  const steps = {
    undo: (life, at, first) => life.act(at, () => undo(first)),
    hire: (life, at) => hiredBack(life, at),
    'four weeks': (life, at) => life.act(at, () => giveBack(time(-5, 3, 12), time(-1, 3, 12))),
    'three weeks': (life, at) => life.act(at, () => giveBack(time(-4, 3, 12), time(-1, 3, 12))),
  };
  it.each([
    [['undo', 'four weeks'], 5],
    [['undo', 'hire', 'four weeks'], 5],
    [['hire', 'undo', 'four weeks'], 5],
    [['undo', 'four weeks', 'hire'], 5],
    [['undo', 'three weeks'], 4],
    [['undo', 'hire', 'three weeks'], 4],
  ])(
    '%j: hiring back loses no week, Saturday of week %i',
    async (order, week) => {
      const life = await lifeOf(name, 5000);
      await life.settle(sunday(1));
      const first = await life.act(time(1, 3, 13), firstOutage);
      await life.payAll(time(1, 4, 9));
      await life.settle(sunday(2));
      await life.settle(sunday(3));
      expect([await life.dayAt(time(3, 0, 9)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
      for (const [n, step] of order.entries()) {
        await steps[step](life, time(3, 1, 9 + n), first);
      }

      expect(await life.dayAt(time(3, 1, 13))).toBe(saturday(week));
      await life.expectLeavesOnSunday(week + 1, 4);
    },
    90_000,
  );
});

// Codex ywieu.6-r1. The payday of the new week falls short before the press of the old week's last
// second is through, twice running: something was owed all the time, so the day named first holds.
it('two old presses, each after the payday of the new week fell short: a day named before both holds', async () => {
  const life = await lifeOf('groom', 0);
  const { kind, player, staff } = life;
  await life.settle(sunday(1));
  const fourWeeks = await life.act(time(1, 3, 13), () => giveBack(time(-4, 3, 12), time(0, 3, 12)));
  await life.act(time(1, 3, 14), () => undo(fourWeeks));
  expect(await life.dayAt(time(1, 3, 15))).toBe(saturday(5));
  for (const week of [2, 3]) {
    await life.payday(time(week, 0, 0, 5));
    await groomPay.setMoney(player, 5000);
    const lastSecond = new Date(dayStart(week).getTime() - 1000);
    await life.act(time(week, 0, 0, 6), () => kind.pay(player.id, staff.id, lastSecond));
    await groomPay.setMoney(player, 0);
    expect(await kind.owedWeeks(player, staff)).toEqual([dayStart(week).getTime()]);
    expect([week, await life.dayAt(time(week, 0, 0, 7))]).toEqual([week, saturday(5)]);
  }
  await life.expectLeavesOnSunday(6, 4);
}, 90_000);

// Only week 2 is owed after the press, and four weeks lost before it are given back to it in full: the
// same as for anybody else who owes just that week, whenever the first four were undone.
it.each([
  ['before', ['undo', 'press']],
  ['after', ['press', 'undo']],
])(
  'time given back undone %s an old press left only the new week owed, then four weeks more',
  async (_, order) => {
    const life = await lifeOf('groom', 0);
    const { kind, player, staff } = life;
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), () => giveBack(time(-4, 3, 12), time(0, 3, 12)));
    const steps = {
      undo: instant => life.act(instant, () => undo(first)),
      press: async instant => {
        await groomPay.setMoney(player, 5000);
        const lastSecond = new Date(dayStart(2).getTime() - 1000);
        await life.act(instant, () => kind.pay(player.id, staff.id, lastSecond));
        await groomPay.setMoney(player, 0);
        expect(await kind.owedWeeks(player, staff)).toEqual([dayStart(2).getTime()]);
      },
    };
    await life.payday(time(2, 0, 0, 5));
    for (const [n, step] of order.entries()) {
      await steps[step](time(2, 0, 0, 6 + n));
      expect([step, await life.dayAt(time(2, 0, 0, 6 + n))]).toEqual([step, saturday(5)]);
    }
    await life.act(time(2, 1, 13), () => giveBack(time(-5, 3, 12), time(-1, 3, 12)));

    expect(await life.dayAt(time(2, 1, 14))).toBe(saturday(7));
    await life.expectLeavesOnSunday(8, 3);
  },
  90_000,
);

// Only the Owner's payday can mark the running week before an older one is written down: the page
// counts from the running week, and hiring back puts the mark on the older one.
describe('a groom marked by a payday, an older week written down since, and hired back', () => {
  it.each([
    [
      'an outage from before both',
      () => giveBack(time(-3, 3, 12), time(0, 3, 12)),
      time(2, 4, 13),
      [saturday(5), dayStart(3)],
    ],
    [
      'an outage from between the two, which leaves the mark alone',
      () => giveBack(time(0, 5, 12), time(2, 5, 12)),
      time(2, 5, 13),
      [saturday(4), dayStart(0)],
    ],
  ])(
    'given back %s: the day the page counted from moves on by all of it',
    async (_, outage, instant, dayAndMark) => {
      const life = await lifeOf('groom', 0);
      await life.payday(time(1, 3, 13));
      await life.settle(sunday(2));
      expect([await life.dayAt(time(2, 0, 9)), await markOf(life)]).toEqual([saturday(2), dayStart(1)]);
      await groomPay.setMoney(life.player, life.kind.weekPrice);
      await hiredBack(life, time(2, 1, 13));
      // The hire paid week 2.
      expect([await life.dayAt(time(2, 1, 14)), await markOf(life)]).toEqual([saturday(3), dayStart(0)]);
      await life.act(instant, outage);

      expect([await life.dayAt(new Date(instant.getTime() + 3_600_000)), await markOf(life)]).toEqual(dayAndMark);
      const week = dayAndMark[0] === saturday(5) ? 6 : 5;
      await life.expectLeavesOnSunday(week, 3);
    },
    90_000,
  );
});
