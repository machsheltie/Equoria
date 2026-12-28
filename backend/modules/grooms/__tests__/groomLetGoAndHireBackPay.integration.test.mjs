/**
 * Letting a groom go does not cancel a week the player missed (Equoria-c7zy5).
 *
 * Owner ruling Q-DESK-1049 A: "Yes. You owe that week and see it on the Staff page after you
 * hire them back. Otherwise letting go and hiring back is a way to skip a week's pay." The hire
 * fee pays the week of the hire (Q-DESK-1050 A), and another player who hires the groom owes
 * nothing.
 *
 * W is the pay week that just ended, V the one now. Real DB, real routes, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { getGroomPayStatus, payGroom } from '../services/groomPlayerPayService.mjs';
import { processWeeklySalaries } from '../services/groomSalaryService.mjs';
import {
  createGroomPayFixtures,
  dayOf,
  ended,
  groomRow,
  hire,
  job,
  keyOf,
  letGo,
  longAgo,
  markOf,
  mayWork,
  missedWeeks,
  moneyOf,
  nextWeek,
  notices,
  openEngagement,
  paidWeek,
  pay,
  payLine,
  payRow,
  payRows,
  setMoney,
  weeksAgo,
} from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom, engage } = createGroomPayFixtures('TestFixture-gHireBack');
afterAll(() => cleanup.run(), 30000);

const missed = 'missedInsufficientFunds';

/** Hired back in V with W owed: one press pays W, and only W. */
async function expectOnlyEndedWeekOwed(player, groom) {
  expect(await payRows(player)).toEqual([[missed, keyOf(ended())]]);
  expect([await markOf(groom), await mayWork(groom)]).toEqual([keyOf(ended()), false]);
  expect(await payLine(player, groom)).toMatchObject({ owed: 100, owedDue: 100, amountDue: 100 });
  const before = await moneyOf(player);
  const res = await pay(player, groom);
  expect([res.status, res.body.data?.paid?.amount]).toEqual([200, 100]);
  expect(await moneyOf(player)).toBe(before - 100);
  expect([await markOf(groom), await mayWork(groom)]).toEqual([null, true]);
}

describe('let go and hired back by the same player', () => {
  it('let go just after midnight and hired back before the job: the ended week is owed, once', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    expect((await letGo(player, groom)).status).toBe(200);
    expect((await hire(player, groom)).status).toBe(201);
    expect(await moneyOf(player)).toBe(900); // the hire's own price, unchanged
    await job(player);

    // Old contract: no message. Equoria-w3w36 (Q-DESK-1156 A): hiring back someone owed sends it.
    expect(await notices(player)).toBe(1);
    await expectOnlyEndedWeekOwed(player, groom);
    const { hiredDate } = await groomRow(groom);
    expect(hiredDate.getTime()).toBe((await openEngagement(groom)).startedAt.getTime());
  }, 60000);

  it('let go on the Saturday of the unpaid week, hired back in the next: owed, once', async () => {
    const player = await makePlayer();
    const groom = await makeGroom();
    await engage(player, groom, longAgo, dayOf(ended(), 6));

    expect((await hire(player, groom)).status).toBe(201);
    await job(player);

    await expectOnlyEndedWeekOwed(player, groom);
  }, 60000);

  it('already unpaid since the week before: letting go is leaving, debts written off, nothing owed after', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, weeksAgo(2));

    expect((await letGo(player, groom)).status).toBe(200);

    const [engagement] = await prisma.groomEngagement.findMany({ where: { groomId: groom.id } });
    expect(engagement.endReason).toBe('feeUnpaid');
    expect((await payRows(player)).map(([status]) => status)).toEqual(['arrearsWrittenOff', 'terminatedNonPayment']);
    expect(await notices(player)).toBe(0);

    expect((await hire(player, groom)).status).toBe(201);
    expect([await markOf(groom), await mayWork(groom)]).toEqual([null, true]);
    expect(await payLine(player, groom)).toMatchObject({ owed: 0, paidThisWeek: true });
  }, 60000);

  it("the owner's payday failed this week, then let go and hired back: next week costs one week", async () => {
    const player = await makePlayer(50);
    const groom = await makeGroom(player);
    await paidWeek(player, groom, ended());
    expect((await processWeeklySalaries(new Date(), { userId: player.id })).graced).toBe(1);
    expect((await letGo(player, groom)).status).toBe(200);
    await setMoney(player, 1000);
    expect((await hire(player, groom)).status).toBe(201);
    expect(await moneyOf(player)).toBe(900);

    const { grooms } = await getGroomPayStatus(player.id, nextWeek());
    expect(grooms[0]).toMatchObject({ owed: 0, amountDue: 100, paidThisWeek: false });
    expect((await payGroom(player.id, groom.id, nextWeek())).amount).toBe(100);
    expect(await moneyOf(player)).toBe(800);
  }, 60000);

  it('an older week was already owed, so the groom could not work in the ended one: only the older is owed', async () => {
    const player = await makePlayer();
    const groom = await makeGroom();
    await engage(player, groom, longAgo, dayOf(ended(), 2));
    await payRow(player, groom, weeksAgo(3), missed);
    await paidWeek(player, groom, weeksAgo(2));

    expect((await hire(player, groom)).status).toBe(201);

    expect(await markOf(groom)).toBe(keyOf(weeksAgo(3)));
    expect(await payRows(player)).toEqual([
      [missed, keyOf(weeksAgo(3))],
      ['paid', keyOf(weeksAgo(2))],
    ]);
    expect(await payLine(player, groom)).toMatchObject({ owed: 100, owedDue: 100, amountDue: 100 });
  }, 60000);

  it('hired back many weeks later with a recorded debt: cannot work until it is paid; another player owes nothing', async () => {
    const [player, other] = [await makePlayer(), await makePlayer()];
    const [mine, theirs] = [await makeGroom(), await makeGroom()];
    for (const groom of [mine, theirs]) {
      await engage(player, groom, longAgo, dayOf(weeksAgo(6), 3));
      await payRow(player, groom, weeksAgo(7), missed);
    }

    expect((await hire(player, mine)).status).toBe(201);
    expect([await markOf(mine), await mayWork(mine)]).toEqual([keyOf(weeksAgo(7)), false]);
    expect((await pay(player, mine)).body.data?.paid?.amount).toBe(100);
    expect([await markOf(mine), await mayWork(mine)]).toEqual([null, true]);

    expect((await hire(other, theirs)).status).toBe(201);
    expect([await markOf(theirs), await mayWork(theirs)]).toEqual([null, true]);
    expect(await payLine(other, theirs)).toMatchObject({ owed: 0, paidThisWeek: true });
    expect(await payRows(other)).toEqual([]);
  }, 60000);
});

// Each groom was let go by the player and is hired back now; nobody ever paid a week's pay.
describe('hired back, and the ended week is not owed', () => {
  const histories = {
    'it had been hired back inside that week too': async (player, groom) => {
      await engage(player, groom, longAgo, dayOf(ended(), 2));
      await engage(player, groom, dayOf(ended(), 3), dayOf(ended(), 4));
    },
    "another player's hire paid that week": async (player, groom, other) => {
      await engage(player, groom, longAgo, dayOf(ended(), 2));
      await engage(other, groom, dayOf(ended(), 3), dayOf(ended(), 4));
    },
    'it was let go two weeks ago': async (player, groom) => {
      await engage(player, groom, longAgo, dayOf(weeksAgo(2), 6));
    },
  };
  it.each(Object.keys(histories))(
    '%s',
    async history => {
      const [player, other] = [await makePlayer(), await makePlayer()];
      const groom = await makeGroom();
      await histories[history](player, groom, other);

      expect((await hire(player, groom)).status).toBe(201);
      await job(player);

      expect(await payRows(player)).toEqual([]);
      expect([await markOf(groom), await mayWork(groom)]).toEqual([null, true]);
    },
    60000,
  );
});

// The week that holds a clock change is 167 or 169 hours long. `now` is 00:03 Eastern on the
// Sunday after it; counting back 168 hours would land in the wrong week.
describe('letting go in the first minutes after a clock-change week', () => {
  it.each([
    ['spring', '2027-03-14', '2027-03-14T05:00:00.000Z', '2027-03-21T04:03:00.000Z'],
    ['autumn', '2027-11-07', '2027-11-07T04:00:00.000Z', '2027-11-14T05:03:00.000Z'],
  ])(
    '%s: one owed row, for the week that just ended',
    async (_season, weekKey, weekStart, now) => {
      const { letGroomGoTx } = await import('../services/groomLetGoPay.mjs');
      const player = await makePlayer();
      const groom = await makeGroom(player);

      await prisma.$transaction(tx => letGroomGoTx(tx, { groomId: groom.id, userId: player.id, now: new Date(now) }));

      const rows = await prisma.groomSalaryPayment.findMany({ where: { groomId: groom.id } });
      expect(rows.map(r => [r.status, r.weekKey, r.paymentDate.toISOString(), r.amount])).toEqual([
        [missed, weekKey, weekStart, 100],
      ]);
      expect((await groomRow(groom)).userId).toBeNull();
      const [engagement] = await prisma.groomEngagement.findMany({ where: { groomId: groom.id } });
      expect([engagement.endReason, engagement.endedAt.toISOString()]).toEqual(['released', now]);
    },
    60000,
  );
});
