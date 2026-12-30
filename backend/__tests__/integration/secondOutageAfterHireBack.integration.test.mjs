/**
 * Two outages while a groom or rider is unpaid (Equoria-ywieu.6). The second one, given back, moves
 * the day the page named on by its weeks, also when letting go and hiring back, or undoing the first
 * time-back, had put an older unpaid mark back in between. The mark itself stays where they put it.
 * The same lost time never counts twice, and time given back while they were for hire not at all.
 *
 * Every case is told on Sunday of week 1 that week 0 is owed, and then given two weeks back: the day
 * becomes Saturday of week 3. `act` fails when they are gone before any day the page ever named.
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
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { undoTimeBack } from '../../modules/staff/services/timeBackService.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import { createUnpaidStaffLives, dayStart, saturday, sunday, time } from '../helpers/unpaidStaffLives.mjs';

const { kinds, lifeOf, giveBack, ownerWithProof } = createUnpaidStaffLives('TestFixture-secondOut', 'sttb2out');

const markOf = async life => (await life.kind.row(life.staff)).feeUnpaidSince;
const letGo = async ({ kind, player, staff }) => expect((await kind.letGo(player, staff)).status).toBe(200);
const hire = async ({ kind, player, staff }) => {
  expect((await kind.hire(player, staff)).status).toBe(201);
  await kind.hiredNow(staff, player);
};
const hiredBack = (life, instant) =>
  atInstant(instant, async () => {
    await letGo(life);
    await hire(life);
  });
const undoneAt = (life, instant, timeBackId) =>
  life.act(instant, async () => undoTimeBack({ ...(await ownerWithProof('timeBackUndo')), timeBackId }));

/** Told in week 1; two weeks given back on its Wednesday. */
async function firstGivenBack(name) {
  const life = await lifeOf(name, 1000);
  await life.settle(sunday(1));
  const first = await life.act(time(1, 3, 13), () => giveBack(time(-2, 3, 12), time(0, 3, 12)));
  expect([await life.dayAt(time(1, 3, 14)), await markOf(life)]).toEqual([saturday(3), dayStart(2)]);
  return { life, first };
}

/** Down for a week from Friday of week 1, and given back. */
const secondOutage = () => giveBack(time(1, 5, 12), time(2, 5, 12));
const givenBackSecond = life => life.act(time(2, 5, 13), secondOutage);

/** What happens between the two, and the week marked after both. */
const between = {
  nothing: [() => {}, 3],
  'let go and hired back': [life => hiredBack(life, time(1, 4, 9)), 0],
  'the first undone': [(life, first) => undoneAt(life, time(1, 4, 9), first), 0],
  'hired back, then the first undone': [
    async (life, first) => {
      await hiredBack(life, time(1, 4, 9));
      await undoneAt(life, time(1, 4, 10), first);
    },
    0,
  ],
  'the first undone, then hired back': [
    async (life, first) => {
      await undoneAt(life, time(1, 4, 9), first);
      await hiredBack(life, time(1, 4, 10));
    },
    0,
  ],
};

describe.each(Object.keys(kinds))('a second outage given back, an unpaid %s', name => {
  it.each(Object.keys(between))(
    '%s in between: the day moves on by the week, and they go right after it',
    async what => {
      const [work, markedWeek] = between[what];
      const { life, first } = await firstGivenBack(name);
      await work(life, first);
      expect(await life.dayAt(time(1, 5, 11))).toBe(saturday(3));
      await givenBackSecond(life);

      expect([await life.dayAt(time(2, 5, 14)), await markOf(life)]).toEqual([saturday(4), dayStart(markedWeek)]);
      await life.settle(time(2, 5, 15));
      await life.expectLeavesOnSunday(5, 3);
    },
    90_000,
  );

  it('everything undone and hired back once more: the day holds, and the new message names it', async () => {
    const { life, first } = await firstGivenBack(name);
    await hiredBack(life, time(1, 4, 9));
    const second = await givenBackSecond(life);
    await undoneAt(life, time(2, 5, 14), second);
    expect([await life.dayAt(time(2, 5, 15)), await markOf(life)]).toEqual([saturday(4), dayStart(0)]);
    await undoneAt(life, time(2, 5, 16), first);
    await hiredBack(life, time(2, 5, 17));

    expect([await life.dayAt(time(2, 5, 18)), await markOf(life)]).toEqual([saturday(4), dayStart(0)]);
    const { payload } = await prisma.notification.findFirst({
      where: { userId: life.player.id },
      orderBy: { id: 'desc' },
    });
    expect(payload).toMatchObject({ lastDayToPay: saturday(4) });
    await life.expectLeavesOnSunday(5, 3);
  }, 90_000);

  it('hired back before each of two more outages: the day moves on by both', async () => {
    const { life } = await firstGivenBack(name);
    await hiredBack(life, time(1, 4, 9));
    await givenBackSecond(life);
    await hiredBack(life, time(2, 6, 9));
    await life.act(time(3, 6, 13), () => giveBack(time(2, 6, 12), time(3, 6, 12)));

    expect([await life.dayAt(time(3, 6, 14)), await markOf(life)]).toEqual([saturday(5), dayStart(0)]);
    await life.expectLeavesOnSunday(6, 4);
  }, 90_000);

  it('a further day was named and undone, and the mark still lies ahead: the furthest day moves on', async () => {
    const { life } = await firstGivenBack(name);
    const further = await life.act(time(1, 3, 15), () => giveBack(time(-4, 3, 12), time(-2, 3, 12)));
    expect(await life.dayAt(time(1, 3, 16))).toBe(saturday(5));
    await undoneAt(life, time(1, 3, 17), further);
    expect(await markOf(life)).toEqual(dayStart(2));
    await givenBackSecond(life);

    expect([await life.dayAt(time(2, 5, 14)), await markOf(life)]).toEqual([saturday(6), dayStart(3)]);
    await life.expectLeavesOnSunday(7, 3);
  }, 90_000);

  // The outage ran from Wednesday to Wednesday, before the first time-back was given.
  it.each([
    ['hired back: the day moves on, as it would have', life => hiredBack(life, time(1, 4, 9)), 4],
    [
      'the first undone: the day named after that outage already stands',
      (life, first) => undoneAt(life, time(1, 4, 9), first),
      3,
    ],
  ])(
    'an earlier outage given back second, %s',
    async (_, work, week) => {
      const { life, first } = await firstGivenBack(name);
      await work(life, first);
      await life.act(time(1, 4, 13), () => giveBack(time(0, 3, 12), time(1, 3, 12)));

      expect([await life.dayAt(time(1, 4, 14)), await markOf(life)]).toEqual([saturday(week), dayStart(0)]);
      await life.expectLeavesOnSunday(week + 1, 2);
    },
    90_000,
  );

  it('an outage of less than a week moves nothing', async () => {
    const { life } = await firstGivenBack(name);
    await hiredBack(life, time(1, 4, 9));
    await life.act(time(2, 4, 13), () => giveBack(time(1, 5, 12), time(2, 4, 12)));

    expect(await life.dayAt(time(2, 4, 14))).toBe(saturday(3));
    await life.expectLeavesOnSunday(4, 3);
  }, 90_000);

  it('given back while they were for hire: the day named before', async () => {
    const { life } = await firstGivenBack(name);
    await atInstant(time(1, 4, 9), () => letGo(life));
    await atInstant(time(2, 5, 13), secondOutage);
    await atInstant(time(2, 5, 14), () => hire(life));

    expect([await life.dayAt(time(2, 5, 15)), await markOf(life)]).toEqual([saturday(3), dayStart(0)]);
    await life.expectLeavesOnSunday(4, 3);
  }, 90_000);
});

describe("the Owner's own payday after a second outage, a groom hired back in between", () => {
  it.each([
    ['short of coins: the week is owed once', 10, [0, 2]],
    ['paying this week alone: the older one stays owed', groomPay.weekPrice, [0]],
  ])(
    '%s, and the day holds',
    async (_, coins, owed) => {
      const { life } = await firstGivenBack('groom');
      await hiredBack(life, time(1, 4, 9));
      await givenBackSecond(life);
      // The hire paid week 1, and week 2 is not over.
      await groomPay.setMoney(life.player, coins);
      await life.payday(time(2, 6, 9));

      expect((await life.kind.owedWeeks(life.player, life.staff)).sort()).toEqual(
        owed.map(week => dayStart(week).getTime()).sort(),
      );
      expect([await life.dayAt(time(2, 6, 10)), await markOf(life)]).toEqual([saturday(4), dayStart(0)]);
      await life.expectLeavesOnSunday(5, 3);
    },
    90_000,
  );
});
