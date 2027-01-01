/**
 * Who owes a groom's week, and when it can be paid (Equoria-c7zy5).
 *
 * Owner rulings: a missed week is owed ("It's owed.", 2026-09-14); a groom cannot work until
 * every owed week is paid, even if this week is paid (Q-DESK-1017 B); the hire fee pays the week
 * of the hire, the owner's manual payday included (Q-DESK-1050 A); short of coins for both, Pay
 * Groom takes this week alone and the groom does not leave this Sunday (Q-DESK-1075 A).
 *
 * W is the pay week that just ended, V the one now. Real DB, real routes, no mocks.
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { handleUnpaidFees, mayWorkUnpaid, recordUncollectedFees } from '../services/groomFeeArrearsService.mjs';
import { replayGroomPayrollTx } from '../services/groomPayrollReplay.mjs';
import { processWeeklySalaries } from '../services/groomSalaryService.mjs';
import {
  createGroomPayFixtures,
  ended,
  enterShow,
  groomHorse,
  groomRow,
  hire,
  job,
  keyOf,
  letGo,
  markOf,
  mayWork,
  missedWeeks,
  moneyOf,
  notices,
  paidWeek,
  pay,
  payLine,
  payRows,
  pointerOf,
  setMoney,
  thisWeek,
  weekPrice,
  weeksAgo,
} from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom, showHorse } = createGroomPayFixtures('TestFixture-gWeekEnd');
afterAll(() => cleanup.run(), 30000);

const missed = 'missedInsufficientFunds';
const entry = groom => [{ groom, salary: weekPrice }];
const fault = () => new Error('simulated transport fault');

describe('Pay Groom pressed just after midnight, before the weekly job', () => {
  it('the ended week is still owed, and a second press pays it at once', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);

    const first = await pay(player, groom);
    expect([first.status, first.body.data.paid.amount]).toEqual([200, 100]);
    await job(player);
    expect(await payRows(player)).toEqual([
      [missed, keyOf(ended())],
      ['paid', keyOf(thisWeek())],
    ]);
    expect([await markOf(groom), await mayWork(groom)]).toEqual([keyOf(ended()), false]);
    expect(await notices(player)).toBe(1);

    const second = await pay(player, groom);
    expect(second.status).toBe(200);
    expect(second.body.data.paid.amount).toBe(100);
    expect(await moneyOf(player)).toBe(800);
    expect([await markOf(groom), await pointerOf(player), await mayWork(groom)]).toEqual([null, null, true]);
    expect((await payRows(player))[0]).toEqual(['arrearsSettled', keyOf(ended())]);

    const third = await pay(player, groom);
    expect([third.status, third.body.code]).toEqual([409, 'alreadyPaid']);
    expect(await moneyOf(player)).toBe(800);
  }, 60000);

  it('this week paid, short of coins for the owed one: refused, nothing taken, still not working', async () => {
    const player = await makePlayer(50);
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, ended());
    await paidWeek(player, groom, thisWeek());

    const res = await pay(player, groom);

    expect([res.status, res.body.code]).toEqual([400, 'insufficientFunds']);
    expect(await moneyOf(player)).toBe(50);
    expect([await markOf(groom), await mayWork(groom)]).toEqual([keyOf(ended()), false]);
    expect((await payRows(player))[0]).toEqual([missed, keyOf(ended())]);
  }, 60000);
});

describe('coins for one week of two (Q-DESK-1017 B, Q-DESK-1075 A)', () => {
  it('this week is taken; the groom works again only once the older week is paid too', async () => {
    const player = await makePlayer(150);
    const groom = await makeGroom(player);
    const entryFor = await showHorse(player, groom);
    await missedWeeks(player, groom, ended());

    const first = await pay(player, groom);
    expect([first.status, first.body.data.paid.amount]).toEqual([200, 100]);
    expect(await markOf(groom)).toBe(keyOf(ended()));

    const care = await groomHorse(player, entryFor.horse);
    expect([care.status, care.body.data?.code]).toEqual([409, 'groomCannotWork']);
    const refused = await enterShow(player, entryFor);
    expect([refused.status, refused.body.code]).toEqual([400, 'groomRequired']);

    await setMoney(player, 1000);
    const second = await pay(player, groom);
    expect([second.status, second.body.data.paid.amount]).toEqual([200, 100]);
    expect(await markOf(groom)).toBeNull();
    expect((await groomHorse(player, entryFor.horse)).status).toBe(200);
    expect((await enterShow(player, entryFor)).status).toBe(201);
  }, 60000);

  // Q-DESK-1075 A: without the settlement's "a later week is paid" rule the job sends it away.
  it('unpaid for two weeks, this one paid alone at 00:03: the job keeps the groom', async () => {
    const player = await makePlayer(150);
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, weeksAgo(2));

    expect((await pay(player, groom)).body.data.paid.amount).toBe(100);
    const settled = await job(player);

    expect([settled.released, settled.errors]).toEqual([0, []]);
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect(await payRows(player)).toEqual([
      [missed, keyOf(weeksAgo(2))],
      [missed, keyOf(ended())],
      ['paid', keyOf(thisWeek())],
    ]);
  }, 60000);
});

describe('a week is owed once, however often its payday failed', () => {
  const failTwice = {
    'an error, then another': async (player, groom) => {
      await recordUncollectedFees(player.id, entry(groom), ended(), fault());
      await recordUncollectedFees(player.id, entry(await groomRow(groom)), ended(), fault());
    },
    'short of coins, then an error': async (player, groom) => {
      await handleUnpaidFees(player.id, entry(groom), ended());
      await recordUncollectedFees(player.id, entry(await groomRow(groom)), ended(), fault());
    },
  };
  it.each(Object.keys(failTwice))(
    '%s: next week asks for it once and settles both records',
    async kind => {
      const player = await makePlayer();
      const groom = await makeGroom(player);
      await failTwice[kind](player, groom);
      expect(await payRows(player)).toHaveLength(2);

      expect(await payLine(player, groom)).toMatchObject({ owed: 100, owedDue: 100, amountDue: 200 });
      expect((await pay(player, groom)).body.data.paid.amount).toBe(200);

      expect(await moneyOf(player)).toBe(800);
      expect((await payRows(player)).map(([status]) => status)).toEqual(['arrearsSettled', 'arrearsSettled', 'paid']);
      expect(await mayWork(groom)).toBe(true);
    },
    60000,
  );
});

describe('the settlement acts on the groom as it now is', () => {
  it('run again after the owed week was paid: nothing new, the groom works', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await job(player);
    expect((await pay(player, groom)).body.data.paid.amount).toBe(200);
    const before = await payRows(player);

    const again = await job(player);

    expect([again.graced, again.released, again.errors]).toEqual([0, 0, []]);
    expect(await payRows(player)).toEqual(before);
    expect([await markOf(groom), await mayWork(groom)]).toEqual([null, true]);
    expect(await notices(player)).toBe(1);
  }, 60000);

  it('its list says unpaid since the week before, but the groom was let go and hired back: stays', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, weeksAgo(2));
    const listed = await groomRow(groom);
    expect((await letGo(player, groom)).status).toBe(200);
    expect((await hire(player, groom)).status).toBe(201);
    const before = await payRows(player);

    const settled = await handleUnpaidFees(player.id, entry(listed), ended(), { endedWeek: true });

    expect(settled).toEqual({ graced: 0, released: 0 });
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect(await payRows(player)).toEqual(before);
  }, 60000);

  it('its list says unpaid since the week before, but this week was paid: stays, the ended week owed', async () => {
    const player = await makePlayer(150);
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, weeksAgo(2));
    const listed = await groomRow(groom);
    expect((await pay(player, groom)).body.data.paid.amount).toBe(100);

    const settled = await handleUnpaidFees(player.id, entry(listed), ended(), { endedWeek: true });

    expect(settled.released).toBe(0);
    expect((await groomRow(groom)).userId).toBe(player.id);
    expect((await payRows(player))[1]).toEqual([missed, keyOf(ended())]);
  }, 60000);

  it("the owner's payday failed this week, then a late job: the ended week is owed, the mark unmoved", async () => {
    const player = await makePlayer(50);
    const groom = await makeGroom(player);
    expect((await processWeeklySalaries(new Date(), { userId: player.id })).graced).toBe(1);

    await job(player);

    expect(await payRows(player)).toEqual([
      [missed, keyOf(ended())],
      [missed, keyOf(thisWeek())],
    ]);
    expect(await markOf(groom)).toBe(keyOf(thisWeek()));
    expect(await notices(player)).toBe(1);
  }, 60000);

  it('hired at the first instant of this week: not owed. Hired just before the ended week: owed', async () => {
    const player = await makePlayer();
    const hiredNow = await makeGroom(player, { startedAt: thisWeek() });
    const hiredBefore = await makeGroom(player, { startedAt: new Date(ended().getTime() - 1) });

    const settled = await job(player);

    expect(settled.graced).toBe(1);
    expect([await markOf(hiredNow), await markOf(hiredBefore)]).toEqual([null, keyOf(ended())]);
    expect(await payRows(player)).toEqual([[missed, keyOf(ended())]]);
  }, 60000);
});

describe('a failed payday recorded late', () => {
  it('the week was paid meanwhile: no record, no mark', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    expect((await pay(player, groom)).status).toBe(200);

    const recorded = await recordUncollectedFees(player.id, entry(groom), thisWeek(), fault());

    expect(recorded).toEqual({ recorded: 0, graced: 0 });
    expect(await payRows(player)).toEqual([['paid', keyOf(thisWeek())]]);
    expect(await markOf(groom)).toBeNull();
  }, 60000);

  it('the groom was let go meanwhile: no record, no mark', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await paidWeek(player, groom, ended());
    expect((await letGo(player, groom)).status).toBe(200);

    const recorded = await recordUncollectedFees(player.id, entry(groom), thisWeek(), fault());

    expect(recorded).toEqual({ recorded: 0, graced: 0 });
    expect(await payRows(player)).toEqual([['paid', keyOf(ended())]]);
    expect([await markOf(groom), await pointerOf(player)]).toEqual([null, null]);
  }, 60000);
});

describe("the owner's payday leaves a groom hired this week alone (Q-DESK-1050 A)", () => {
  const staff = async money => {
    const player = await makePlayer(money);
    const hiredThisWeek = await makeGroom(player, { startedAt: new Date() });
    const older = await makeGroom(player);
    return { player, hiredThisWeek, older };
  };

  it('only the groom hired before this week is charged', async () => {
    const { player, older } = await staff(1000);

    const run = await processWeeklySalaries(new Date(), { userId: player.id });

    expect([run.successful, run.totalAmount]).toEqual([1, 100]);
    expect(await moneyOf(player)).toBe(900);
    const paid = await prisma.groomSalaryPayment.findMany({ where: { userId: player.id } });
    expect(paid.map(row => [row.groomId, row.status])).toEqual([[older.id, 'paid']]);
  }, 60000);

  it('short of coins: only the groom hired before this week is marked', async () => {
    const { player, hiredThisWeek, older } = await staff(50);

    const run = await processWeeklySalaries(new Date(), { userId: player.id });

    expect(run.graced).toBe(1);
    expect([await markOf(hiredThisWeek), await markOf(older)]).toEqual([null, keyOf(thisWeek())]);
    expect(await payRows(player)).toEqual([[missed, keyOf(thisWeek())]]);
  }, 60000);

  it('re-run for the groom hired this week: takes nothing and says why', async () => {
    const { player, hiredThisWeek } = await staff(1000);

    const replay = await prisma.$transaction(tx =>
      replayGroomPayrollTx(tx, {
        staffId: hiredThisWeek.id,
        userId: player.id,
        source: 'manualPayroll',
        weekStart: thisWeek(),
      }),
    );

    expect([replay.outcome, replay.amount]).toEqual(['hiredThatWeek', 0]);
    expect(await moneyOf(player)).toBe(1000);
  }, 60000);
});

describe('whether a groom may still work with the week unpaid (Equoria-8f5wr)', () => {
  it('yes when that cannot be read, no when the week is paid', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    expect(await mayWorkUnpaid('unreadable', player.id, thisWeek())).toBe(true);
    expect(await mayWorkUnpaid(groom.id, player.id, thisWeek())).toBe(true);
    await paidWeek(player, groom, thisWeek());
    expect(await mayWorkUnpaid(groom.id, player.id, thisWeek())).toBe(false);
  });
});

describe('what the Staff page is told', () => {
  const owing = weeks => Array.from({ length: weeks }, (_, i) => weeksAgo(weeks - i));

  it.each([1, 2, 3])('this week paid and %i owed: the button takes the debt', async weeks => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, ...owing(weeks));
    await paidWeek(player, groom, thisWeek());

    const owed = weeks * 100;
    expect(await payLine(player, groom)).toMatchObject({
      owed,
      owedDue: owed,
      amountDue: owed,
      paidThisWeek: false,
      canAfford: true,
      feeUnpaid: true,
    });
    expect((await pay(player, groom)).body.data.paid.amount).toBe(owed);
    expect(await payLine(player, groom)).toMatchObject({ owed: 0, owedDue: 0, paidThisWeek: true });
  });

  it.each([2, 3])('this week unpaid and %i owed: all of it with the coins, else this week alone', async weeks => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await missedWeeks(player, groom, ...owing(weeks));

    const owed = weeks * 100;
    expect(await payLine(player, groom)).toMatchObject({ owed, owedDue: owed, amountDue: owed + 100 });
    await setMoney(player, 150);
    expect(await payLine(player, groom)).toMatchObject({ owed, owedDue: 0, amountDue: 100, canAfford: true });
  });
});
