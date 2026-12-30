/**
 * Review probes, never to land: orders of events named one by one.
 *
 * Game-wide suite lock exclusive: holds the jobs and runs applyTimeBack and undoTimeBack.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createUnpaidStaffLives, dayStart, saturday, sunday, time } from '../helpers/unpaidStaffLives.mjs';

const { groomSide, kinds, lifeOf, giveBack, undo } = createUnpaidStaffLives('TestFixture-rev5Orders', 'sttbr5or');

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
const firstOutage = () => giveBack(time(-2, 3, 12), time(0, 3, 12));
const secondOutage = () => giveBack(time(1, 5, 12), time(2, 5, 12));

describe.each(Object.keys(kinds))('orders, an unpaid %s', name => {
  async function told(money = 5000) {
    const life = await lifeOf(name, money);
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), firstOutage);
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
    return { life, first };
  }

  // The time-back of a paid debt had put the mark on the very week owed now; undone, it takes the mark back.
  it.each([
    ['stands', false],
    ['is undone', true],
  ])(
    'PAIDDEBT the first time-back, for a debt since paid, %s; then a second outage',
    async (_, undone) => {
      const { life, first } = await told();
      await life.payAll(time(1, 4, 9));
      await life.settle(sunday(2));
      await life.settle(sunday(3));
      expect([await life.dayAt(time(3, 0, 9)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
      if (undone) {
        await life.act(time(3, 1, 9), () => undo(first));
        expect(await life.dayAt(time(3, 1, 10))).toBe(saturday(3));
      }
      const markBefore = await markOf(life);
      await life.act(time(3, 2, 13), secondOutage);
      expect({ markBefore, day: await life.dayAt(time(3, 2, 14)) }).toMatchObject({ day: saturday(4) });
    },
    90_000,
  );

  it.each([
    ['nothing between', false],
    ['hired back between', true],
  ])(
    'TWICE %s: the first undone and given again while the second stands',
    async (_, back) => {
      const { life, first } = await told();
      if (back) {
        await hiredBack(life, time(1, 4, 9));
      }
      await life.act(time(2, 5, 13), secondOutage);
      expect(await life.dayAt(time(2, 5, 14))).toBe(saturday(4));
      await life.act(time(2, 5, 15), () => undo(first));
      await life.act(time(2, 5, 17), firstOutage);
      expect(await life.dayAt(time(2, 5, 18))).toBe(saturday(4));
    },
    90_000,
  );

  it('HOLDER unpaid with another player in between, who was given time back too: only their own count', async () => {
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
    expect([await markOf(life), (await kind.lineAt(other, staff, time(3, 1, 14))).lastDayToPay]).toEqual([
      dayStart(3),
      saturday(4),
    ]);
    await atInstant(time(3, 2, 9), async () => {
      await letGo(kind, other, staff);
      await hire(kind, player, staff);
    });
    expect([await life.dayAt(time(3, 2, 10)), await markOf(life)]).toEqual([saturday(5), dayStart(0)]);
    await life.act(time(4, 3, 13), () => giveBack(time(3, 3, 12), time(4, 3, 12)));
    expect(await life.dayAt(time(4, 3, 14))).toBe(saturday(6));
    await life.expectLeavesOnSunday(7, 5);
  }, 90_000);

  it('UNDO of the second puts back only what it moved, and records one line for each it left', async () => {
    const { life } = await told();
    await hiredBack(life, time(1, 4, 9));
    const second = await life.act(time(2, 5, 13), secondOutage);
    const lines = await prisma.timeBackChange.findMany({
      where: { timeBackId: second, tableName: `${name}s`, rowId: String(life.staff.id) },
      select: { field: true, newValue: true },
    });
    expect(lines.filter(({ field }) => field.startsWith('unpaidMark') || field === 'feeUnpaidSince')).toEqual([
      { field: 'unpaidMarkStood', newValue: true },
    ]);
    const before = await life.kind.row(life.staff);
    await life.act(time(2, 5, 15), () => undo(second));
    expect(await life.kind.row(life.staff)).toMatchObject({
      feeUnpaidSince: before.feeUnpaidSince,
      userId: before.userId,
    });
    const { reverseSummary } = await prisma.timeBack.findUnique({ where: { id: second } });
    const key = `${name === 'groom' ? 'Groom' : 'Rider'}.feeUnpaidSince`;
    expect([reverseSummary.restored[key], reverseSummary.skipped[key]]).toEqual([0, 0]);
  }, 90_000);

  it('PAID in full after both, then unpaid anew: the new debt has its own day, and one price', async () => {
    const { life } = await told();
    await hiredBack(life, time(1, 4, 9));
    await life.act(time(2, 5, 13), secondOutage);
    const { kind, player, staff } = life;
    const before = await groomPay.moneyOf(player);
    await life.payAll(time(2, 5, 15));
    // Week 0 owed and week 2 running: two weeks, and week 1 was paid by the hire.
    expect(before - (await groomPay.moneyOf(player))).toBe(2 * kind.weekPrice);
    await life.settle(sunday(3));
    await life.settle(sunday(4));
    expect(await life.dayAt(time(4, 0, 9))).toBe(saturday(4));
    expect(await kind.owedWeeks(player, staff)).toEqual([dayStart(3).getTime()]);
    await life.expectLeavesOnSunday(5, 5);
  }, 90_000);
});
