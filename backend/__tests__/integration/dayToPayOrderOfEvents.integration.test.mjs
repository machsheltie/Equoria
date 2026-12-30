/**
 * The day an unpaid groom or rider leaves, when two things happen close together (Equoria-ywieu.6,
 * Codex ywieu.6-r1 round 2): an outage that ends on a night the clocks change, a debt paid in full
 * while a payday runs, and a hire back while time is being given back. The day follows the order in
 * which things really happened.
 *
 * Real DB, the real pay routes, settlement, payday, let go and hire, and the real time-back with the
 * Owner's fresh codes. Real locks hold the payday or the time-back in place; only the date is set.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs setJobHold, applyTimeBack and undoTimeBack
 * over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll, jest } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { acquirePayWeekLockTx } from '../../modules/grooms/services/groomEngagementService.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import { acquireRiderPayWeekLockTx } from '../../modules/riders/services/riderPayWeek.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createBarrierClient, holdLock } from '../helpers/rowLockBarrier.mjs';
import { createUnpaidStaffLives, weeksFrom } from '../helpers/unpaidStaffLives.mjs';

const barrierClient = createBarrierClient();
afterAll(() => barrierClient.$disconnect());

const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;

// Week 0 owed. A time-back is given on the night the clocks change and undone; then one that ended
// after it was given. That week cannot be what was corrected, so it moves the day on by itself.
// Hours of these Sundays are counted from midnight: 2:30 is the second 1:30 a.m. on November 1, and
// 2:10 is 3:10 a.m. on March 8.
describe.each([
  [
    'back',
    'dayFallNight',
    'sttbfall',
    '2026-10-25',
    {
      first: { from: [-2, 0, 12], to: [-1, 0, 12] },
      given: [1, 0, 1, 40],
      undone: [1, 0, 1, 45],
      second: { from: [0, 0, 1, 30], to: [1, 0, 2, 30] },
      givenToo: [1, 0, 2, 45],
    },
  ],
  [
    'forward',
    'daySpringNight',
    'sttbsprg',
    '2026-03-01',
    {
      first: { from: [-1, 0, 2, 30], to: [0, 0, 2, 30] },
      given: [1, 0, 1, 0],
      undone: [1, 0, 1, 30],
      second: { from: [0, 0, 3, 5], to: [1, 0, 2, 10] },
      givenToo: [1, 0, 2, 30],
    },
  ],
])('the night the clocks go %s', (_, prefix, ownerTag, firstSunday, night) => {
  const lives = createUnpaidStaffLives(`TestFixture-${prefix}`, ownerTag, weeksFrom(firstSunday));
  const { time, sunday, saturday } = lives.weeks;
  const outage = ({ from, to }) => lives.giveBack(time(...from), time(...to));

  it.each(Object.keys(lives.kinds))(
    'an unpaid %s: an outage that ended after an undone one was given back moves the day on',
    async name => {
      const life = await lives.lifeOf(name);
      await life.settle(sunday(1));
      const first = await life.act(time(...night.given), () => outage(night.first));
      await life.act(time(...night.undone), () => lives.undo(first));
      expect(await life.dayAt(time(...night.undone))).toBe(saturday(2));
      await life.act(time(...night.givenToo), () => outage(night.second));

      expect(await life.dayAt(time(...night.givenToo))).toBe(saturday(3));
      await life.expectLeavesOnSunday(4, 2);
    },
    90_000,
  );
});

describe('two things at once', () => {
  const lives = createUnpaidStaffLives('TestFixture-dayAtOnce', 'sttbonce', weeksFrom('2026-05-03'));
  const { lifeOf, giveBack, kinds } = lives;
  const { dayStart, time, sunday, saturday } = lives.weeks;
  const lastSecondOf = week => new Date(dayStart(week + 1).getTime() - 1000);
  const settleOnly = (life, instant) =>
    atInstant(instant, async () =>
      expect((await settleStaffPayWeeks(new Date(), { userId: life.player.id })).failed).toEqual([]),
    );

  /** Week 0 owed, and four weeks given back: the day of this debt is Saturday of week 5. */
  async function longDebt(name) {
    const life = await lifeOf(name, 0);
    await life.settle(sunday(1));
    await life.act(time(1, 3, 13), () => giveBack(time(-4, 3, 12), time(0, 3, 12)));
    expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(5));
    return life;
  }
  /** The press of week 1, with the coins for all that is owed: the debt is over. */
  async function paidInFull({ kind, player, staff }) {
    await groomPay.setMoney(player, 5000);
    await kind.pay(player.id, staff.id, lastSecondOf(1));
    await groomPay.setMoney(player, 0);
    await kind.writtenNow(player);
    expect(await kind.owedWeeks(player, staff)).toEqual([]);
  }
  /** Unpaid since week 2 only: that debt's own day, and gone right after it. */
  async function expectOwnDay(life, told) {
    const { kind, player, staff } = life;
    expect(await kind.owedWeeks(player, staff)).toEqual([dayStart(2).getTime()]);
    expect((await kind.lineAt(player, staff, told)).lastDayToPay).toBe(saturday(3));
    await settleOnly(life, sunday(3));
    expect(await life.isHere()).toBe(true);
    await settleOnly(life, sunday(4));
    expect(await life.isHere()).toBe(false);
  }

  it('a groom paid in full while a payday runs, then unpaid by that payday: a new debt with its own day', async () => {
    const life = await longDebt('groom');
    await atInstant(time(2, 0, 0, 5), async () => {
      const held = await holdLock(barrierClient, tx => acquirePayWeekLockTx(tx, life.player.id, dayStart(2)));
      let payday;
      try {
        payday = processWeeklySalaries(new Date(), { userId: life.player.id });
        await held.waitForQueued(1);
        jest.setSystemTime(time(2, 0, 0, 6));
        await paidInFull(life);
        expect(await markOf(life)).toBeNull();
        jest.setSystemTime(time(2, 0, 0, 7));
      } finally {
        await held.release();
      }
      expect((await payday).graced).toBe(1);
    });

    await expectOwnDay(life, time(2, 0, 0, 8));
  }, 90_000);

  // Riders have no payday run by hand: only the settlement ever writes a week down for them.
  it('a rider paid in full while the settlement runs, then unpaid: a new debt with its own day', async () => {
    const life = await longDebt('rider');
    await atInstant(time(2, 0, 0, 7), async () => {
      const held = await holdLock(barrierClient, tx => acquireRiderPayWeekLockTx(tx, life.player.id, dayStart(1)));
      let press;
      let settlement;
      try {
        press = paidInFull(life);
        await held.waitForQueued(1);
        jest.setSystemTime(time(2, 0, 0, 8));
        settlement = settleStaffPayWeeks(new Date(), { userId: life.player.id });
        await held.waitForQueued(2);
      } finally {
        await held.release();
      }
      await press;
      expect((await settlement).failed).toEqual([]);
    });
    expect([await markOf(life), await life.kind.owedWeeks(life.player, life.staff)]).toEqual([null, []]);
    await settleOnly(life, sunday(3));

    await expectOwnDay(life, time(3, 0, 0, 8));
  }, 90_000);

  // The order of a payment and a new unpaid week is read from these dates, so a press that waited
  // must not carry the moment it began to wait.
  it('a press that waited for its locks dates the week it paid with the moment it went through', async () => {
    const { kind, player, staff, settle } = await lifeOf('groom', 5000);
    await settle(sunday(1));
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
    );
    let press;
    let released;
    try {
      press = kind.pay(player.id, staff.id, time(1, 2, 12));
      await held.waitForQueued(1);
      released = new Date();
    } finally {
      await held.release();
    }
    await press;
    const row = await prisma.groomSalaryPayment.findFirst({
      where: { groomId: staff.id, status: 'arrearsSettled' },
    });
    expect(row.updatedAt.getTime()).toBeGreaterThanOrEqual(released.getTime());
  }, 90_000);

  // The time-back has moved the unpaid marks and still has other clocks to move, so whoever is hired
  // back now carries a mark it has not seen.
  it.each(Object.keys(kinds))(
    'an unpaid %s hired back while the time is being given back gets those weeks too',
    async name => {
      const life = await lifeOf(name, 5000);
      const { kind, player, staff } = life;
      await life.settle(sunday(1));
      await life.act(time(1, 3, 12), async () => expect((await kind.letGo(player, staff)).status).toBe(200));
      expect(await markOf(life)).toBeNull();
      await atInstant(time(1, 3, 13), async () => {
        const held = await holdLock(barrierClient, tx => tx.$executeRaw`LOCK TABLE "HallOfFameRound" IN SHARE MODE`);
        let giving;
        try {
          giving = giveBack(time(-2, 3, 12), time(0, 3, 12));
          await held.waitForQueued(1);
          expect((await kind.hire(player, staff)).status).toBe(201);
          await kind.hiredNow(staff, player);
          expect(await markOf(life)).toEqual(dayStart(0));
        } finally {
          await held.release();
        }
        await giving;
      });

      expect(await life.dayAt(time(1, 3, 14))).toBe(saturday(3));
      await life.expectLeavesOnSunday(4, 2);
    },
    90_000,
  );
});
