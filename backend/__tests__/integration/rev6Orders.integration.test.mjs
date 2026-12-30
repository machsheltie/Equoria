/**
 * Review probes, never to land: a hire back between undoing a paid debt's time-back and giving another.
 *
 * Game-wide suite lock exclusive: holds the jobs and runs applyTimeBack and undoTimeBack.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect } from '@jest/globals';

import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createUnpaidStaffLives, dayStart, saturday, sunday, time } from '../helpers/unpaidStaffLives.mjs';

const { kinds, lifeOf, giveBack, undo } = createUnpaidStaffLives('TestFixture-rev6Orders', 'sttbr6or');

const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;
const hiredBack = ({ kind, player, staff }, instant) =>
  atInstant(instant, async () => {
    expect((await kind.letGo(player, staff)).status).toBe(200);
    expect((await kind.hire(player, staff)).status).toBe(201);
    await kind.hiredNow(staff, player);
  });

describe.each(Object.keys(kinds))('orders, an unpaid %s', name => {
  /** Week 0 owed, two weeks given back, all paid; then week 2 owed, the week the mark had been moved to. */
  async function newDebt() {
    const life = await lifeOf(name, 5000);
    await life.settle(sunday(1));
    const first = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
    await life.payAll(time(1, 4, 9));
    await life.settle(sunday(2));
    await life.settle(sunday(3));
    expect([await life.dayAt(time(3, 0, 9)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
    return { life, first };
  }
  const steps = {
    undo: ({ life, first }, at) => life.act(at, () => undo(first)),
    hire: ({ life }, at) => hiredBack(life, at),
    four: ({ life }, at) => life.act(at, () => giveBack(time(-5, 3, 12), time(-1, 3, 12))),
    three: ({ life }, at) => life.act(at, () => giveBack(time(-4, 3, 12), time(-1, 3, 12))),
    before: ({ life }, at) => life.act(at, () => giveBack(time(-6, 3, 12), time(-2, 3, 12))),
  };

  it.each([
    [['undo', 'four'], 5],
    [['undo', 'four', 'hire'], 5],
    [['undo', 'hire', 'four'], 5],
    [['hire', 'undo', 'four'], 5],
    [['undo', 'three'], 4],
    [['undo', 'hire', 'three'], 4],
    [['before'], 7],
    [['hire', 'before'], 7],
  ])(
    'ORDER %j: the day is Saturday of week %i',
    async (order, week) => {
      const debt = await newDebt();
      let hour = 9;
      for (const step of order) {
        await steps[step](debt, time(3, 1, hour));
        hour += 1;
      }
      const { life } = debt;
      const mark = await markOf(life);
      process.stdout.write(
        `PROBE ${name} ${order.join()} mark ${mark.toISOString()} day ${await life.dayAt(time(3, 1, hour))}\n`,
      );
      expect(await life.dayAt(time(3, 1, hour))).toBe(saturday(week));
      // The next Sunday's settlement leaves them where the day says.
      await atInstant(sunday(4), () => settleStaffPayWeeks(new Date(), { userId: life.player.id }));
      expect(await life.isHere()).toBe(true);
    },
    90_000,
  );
});
