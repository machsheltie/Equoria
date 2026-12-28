/**
 * Who owes the pay week that just ended (Equoria-5t2uj, with Equoria-tpxbu).
 *
 * The player holding a rider when the week ends (Sunday 00:00 Eastern, q268) owes it, if they
 * hired the rider before it ended and nobody paid the rider for it. A player who hired after
 * that owes nothing for it. A missed week is owed (q131) and the rider cannot ride until it is
 * paid (q142); letting the rider go does not cancel it for the same player.
 *
 * Real DB, real hire / let go / pay routes, real settlement and owner re-run. The routes run in
 * the real current week, so the settled week is the one that ended last Sunday.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): one test adds a time-back row, which reaches
 * every player's staff.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { settleEndedRiderPayWeek } from '../index.mjs';
import { handleUnpaidRiders, letRiderGoTx } from '../services/riderUnpaidService.mjs';
import { replayRiderPayrollTx } from '../services/riderPayrollReplay.mjs';
import {
  createRiderPayFixtures,
  ended,
  hire,
  keyOf,
  letGo,
  missedWeek,
  moneyOf,
  notices,
  pay,
  payLine,
  payRow,
  payRows,
  refusal,
  riderRow,
  thisWeek,
  weeksAgo,
} from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderWeekEnd');
afterAll(() => cleanup.run(), 30000);

const minute = 60 * 1000;
const day = 24 * 60 * minute;
const settle = (player, now = new Date()) => settleEndedRiderPayWeek(now, { userId: player.id });
const letGoAt = (player, rider, now) =>
  prisma.$transaction(tx => letRiderGoTx(tx, { riderId: rider.id, userId: player.id, now }));
const ok = async (response, status = 200) => expect((await response).status).toBe(status);
const missed = weekStart => ['missed', keyOf(weekStart)];
const paid = weekStart => ['paid', keyOf(weekStart)];

/** The rider owes exactly one week, cannot ride, and one press of Pay Rider puts that right. */
async function expectOneWeekOwedThenPaid(player, rider, coins) {
  expect((await payRows(player)).filter(([status]) => status === 'missed')).toEqual([missed(ended())]);
  expect(await refusal(player, rider)).toBe('riderFeeUnpaid');
  expect(await payLine(player, rider)).toMatchObject({
    owed: 200,
    amountDue: 200,
    paidThisWeek: false,
    canAfford: true,
    feeUnpaid: true,
  });
  expect(await moneyOf(player)).toBe(coins);
  const res = await pay(player, rider);
  expect(res.status).toBe(200);
  expect(res.body.data.paid.amount).toBe(200);
  expect(await moneyOf(player)).toBe(coins - 200);
  expect(await refusal(player, rider)).toBeNull();
  expect(await payLine(player, rider)).toMatchObject({
    owed: 0,
    amountDue: 200,
    paidThisWeek: true,
  });
}

describe('a player who hired after the week ended owes nothing for it', () => {
  it.each([
    ['settled at once', () => new Date()],
    ['settled by a job running days late', () => new Date(thisWeek().getTime() + 6 * day)],
  ])('%s: no missed week, no notice, charged only the hire', async (_name, when) => {
    const player = await makePlayer();
    const rider = await makeRider();
    await ok(hire(player, rider), 201);

    expect(await settle(player, when())).toEqual({ users: 0, graced: 0, released: 0, errors: [] });

    expect(await payRows(player)).toEqual([paid(thisWeek())]);
    expect(await notices(player)).toBe(0);
    expect((await riderRow(rider)).feeUnpaidSince).toBeNull();
    expect(await refusal(player, rider)).toBeNull();
    expect(await moneyOf(player)).toBe(800);
  });

  it('the boundary is Sunday 00:00 Eastern: one millisecond before owes, exactly then does not', async () => {
    const player = await makePlayer();
    const before = await makeRider(player, { hiredAt: new Date(thisWeek().getTime() - 1) });
    const at = await makeRider(player, { hiredAt: thisWeek() });

    expect(await settle(player)).toMatchObject({ users: 1, graced: 1, released: 0 });

    expect((await riderRow(before)).feeUnpaidSince).toEqual(ended());
    expect((await riderRow(at)).feeUnpaidSince).toBeNull();
    expect(await payRows(player)).toEqual([missed(ended())]);
    expect(await notices(player)).toBe(1);
  });

  it('a rider with no hire date counts from its creation', async () => {
    const player = await makePlayer();
    const createdBefore = await makeRider(player, { hiredAt: null });
    const createdAfter = await makeRider(player, { hiredAt: null, createdAt: thisWeek() });

    await settle(player);

    expect((await riderRow(createdBefore)).feeUnpaidSince).toEqual(ended());
    expect((await riderRow(createdAfter)).feeUnpaidSince).toBeNull();
  });

  it('a hire just before midnight whose repaired date falls after it: the paid week counts, the next is owed', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player, { hiredAt: new Date(thisWeek().getTime() + 500) });
    await payRow(player, rider, ended(), 'paid');

    await settle(player);
    expect(await payRows(player)).toEqual([paid(ended())]);

    await settle(player, new Date(thisWeek().getTime() + 8 * day));
    expect(await payRows(player)).toEqual([paid(ended()), missed(thisWeek())]);
  });

  it('the old holder keeps the debt; the new holder owes nothing and can ride', async () => {
    const first = await makePlayer();
    const second = await makePlayer();
    const rider = await makeRider(first);
    await missedWeek(first, rider, ended());
    await ok(letGo(first, rider));
    const before = await payRows(first);

    await ok(hire(second, rider), 201);
    await settle(second);

    expect(await refusal(second, rider)).toBeNull();
    expect(await payRows(second)).toEqual([paid(thisWeek())]);
    expect(await payLine(second, rider)).toMatchObject({ owed: 0, paidThisWeek: true });
    expect(await payRows(first)).toEqual(before);
  });
});

describe('letting an unpaid rider go does not cancel the week for the same player', () => {
  it('let go and hired back after midnight, before the job: owes that one week', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);

    await ok(letGo(player, rider));
    await ok(hire(player, rider), 201);
    await settle(player);

    // Old contract: no message. Equoria-w3w36 (Q-DESK-1156 A): hiring back someone owed sends it.
    expect(await notices(player)).toBe(1);
    await expectOneWeekOwedThenPaid(player, rider, 800);
  });

  it('let go just before midnight, hired back in the next week: the same', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await payRow(player, rider, weeksAgo(2), 'paid');

    await letGoAt(player, rider, new Date(thisWeek().getTime() - minute));
    await ok(hire(player, rider), 201);
    await settle(player);

    await expectOneWeekOwedThenPaid(player, rider, 800);
  });

  it('a week already recorded missed is still owed after let go and hire back (Equoria-tpxbu)', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await settle(player);
    expect(await refusal(player, rider)).toBe('riderFeeUnpaid');

    await ok(letGo(player, rider));
    await ok(hire(player, rider), 201);

    await expectOneWeekOwedThenPaid(player, rider, 800);
  });

  it('hired back inside the week it was let go in: the hire pays that week', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await payRow(player, rider, ended(), 'paid');

    await ok(letGo(player, rider));
    await ok(hire(player, rider), 201);
    await settle(player, new Date(thisWeek().getTime() + 8 * day));

    expect(await refusal(player, rider)).toBeNull();
    expect(await payLine(player, rider)).toMatchObject({ owed: 0, paidThisWeek: true });
    expect(await moneyOf(player)).toBe(800);
  });

  it('hired back two weeks later: nothing owed', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await payRow(player, rider, weeksAgo(3), 'paid');

    await letGoAt(player, rider, new Date(ended().getTime() - minute));
    await ok(hire(player, rider), 201);
    await settle(player);

    expect(await refusal(player, rider)).toBeNull();
    expect(await payLine(player, rider)).toMatchObject({ owed: 0, paidThisWeek: true });
  });

  it('another player paid the rider for that week in between: nothing owed', async () => {
    const player = await makePlayer();
    const between = await makePlayer();
    const rider = await makeRider(player);
    await payRow(player, rider, weeksAgo(2), 'paid');

    await letGoAt(player, rider, new Date(thisWeek().getTime() - 60 * minute));
    await payRow(between, rider, ended(), 'paid');
    await ok(hire(player, rider), 201);
    await settle(player);

    expect(await refusal(player, rider)).toBeNull();
    expect(await payLine(player, rider)).toMatchObject({ owed: 0, paidThisWeek: true });
  });

  it('a second full unpaid week, let go before the job: the debt is written off, no notice', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await missedWeek(player, rider, weeksAgo(2));

    await ok(letGo(player, rider));

    expect(await riderRow(rider)).toMatchObject({ userId: null, retired: false, feeUnpaidSince: null });
    expect((await riderRow(rider)).freeAgentSince).not.toBeNull();
    expect(await payRows(player)).toEqual([
      ['arrearsWrittenOff', keyOf(weeksAgo(2))],
      ['releasedNonPayment', keyOf(ended())],
    ]);
    expect(await notices(player)).toBe(0);
    expect(await moneyOf(player)).toBe(1000);

    await ok(hire(player, rider), 201);
    await settle(player);
    expect(await refusal(player, rider)).toBeNull();
    expect(await payLine(player, rider)).toMatchObject({ owed: 0, paidThisWeek: true });
  });
});

describe('Pay Rider around the job', () => {
  it('pressed before the job it takes the new week; after it, a second press takes the missed one', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);

    expect((await pay(player, rider)).body.data.paid.amount).toBe(200);
    expect(await settle(player)).toMatchObject({ graced: 1, released: 0 });
    expect(await notices(player)).toBe(1);

    await expectOneWeekOwedThenPaid(player, rider, 800);
    const third = await pay(player, rider);
    expect(third.status).toBe(409);
    expect(third.body.code).toBe('alreadyPaid');
    expect(await moneyOf(player)).toBe(600);
  });

  it('short of coins for the missed week: refused, nothing taken', async () => {
    const player = await makePlayer(350);
    const rider = await makeRider(player);
    await ok(pay(player, rider));
    await settle(player);
    expect(await payLine(player, rider)).toMatchObject({ amountDue: 200, canAfford: false });

    const res = await pay(player, rider);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('insufficientFunds');
    expect(await moneyOf(player)).toBe(150);
    expect(await payRows(player)).toEqual([missed(ended()), paid(thisWeek())]);
    expect(await refusal(player, rider)).toBe('riderFeeUnpaid');
  });

  it('a repeated job after the player paid everything changes nothing', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await settle(player);
    expect((await pay(player, rider)).body.data.paid.amount).toBe(400);
    const before = await payRows(player);

    expect(await settle(player)).toMatchObject({ graced: 0, released: 0, errors: [] });

    expect(await payRows(player)).toEqual(before);
    expect(await notices(player)).toBe(1);
    expect(await refusal(player, rider)).toBeNull();
  });
});

describe('the job acts on the rider as it is now, not on the roster it read', () => {
  const settleFrom = async (player, roster) => {
    const failures = [];
    const result = await handleUnpaidRiders(player.id, roster, ended(), {
      onFailure: async (_rider, error) => failures.push(error),
    });
    expect(failures).toEqual([]);
    return result;
  };

  it('the player paid in between: the rider is not sent away', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await missedWeek(player, rider, weeksAgo(2));
    const roster = [await riderRow(rider)];
    expect((await pay(player, rider)).body.data.paid.amount).toBe(400);

    expect(await settleFrom(player, roster)).toEqual({ graced: 1, released: 0 });

    expect((await riderRow(rider)).userId).toBe(player.id);
    expect(await payRows(player)).toEqual([['arrearsSettled', keyOf(weeksAgo(2))], missed(ended()), paid(thisWeek())]);
  });

  it('the player let the rider go and hired it back in between: one missed week, no departure', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    const roster = [await riderRow(rider)];
    await ok(letGo(player, rider));
    await ok(hire(player, rider), 201);

    expect(await settleFrom(player, roster)).toEqual({ graced: 0, released: 0 });

    await expectOneWeekOwedThenPaid(player, rider, 800);
  });

  it('let go when it was due to leave, then hired back: it stays and owes nothing', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await missedWeek(player, rider, weeksAgo(2));
    const roster = [await riderRow(rider)];
    await ok(letGo(player, rider));
    await ok(hire(player, rider), 201);

    expect(await settleFrom(player, roster)).toEqual({ graced: 0, released: 0 });

    expect((await riderRow(rider)).userId).toBe(player.id);
    expect(await refusal(player, rider)).toBeNull();
  });
});

it.each([
  ['the week just ended is owed too', false, 'missed'],
  ['the time-back covers the week just ended: it stays free', true, 'arrearsWrittenOff'],
])('let go with a mark a time-back moved onto it: %s', async (_label, covered, status) => {
  const player = await makePlayer();
  const rider = await makeRider(player);
  await payRow(player, rider, weeksAgo(2), 'missed');
  await prisma.rider.update({ where: { id: rider.id }, data: { feeUnpaidSince: ended() } });
  const window = { windowStart: ended(), windowEnd: thisWeek(), pauseSeconds: 604800, summary: {} };
  await prisma.timeBack.createMany({ data: covered ? [{ ...window, appliedById: player.id }] : [] });
  try {
    await ok(letGo(player, rider));
    expect(await payRows(player)).toEqual([missed(weeksAgo(2)), [status, keyOf(ended())]]);
  } finally {
    await prisma.timeBack.deleteMany({ where: { appliedById: player.id } });
  }
});

describe("the owner's re-run", () => {
  const rerun = (player, rider) =>
    prisma.$transaction(tx =>
      replayRiderPayrollTx(tx, {
        staffId: rider.id,
        userId: player.id,
        source: 'weeklySettlement',
        weekStart: ended(),
      }),
    );

  it('a holder who hired after the week: hiredThatWeek, nothing written', async () => {
    const player = await makePlayer();
    const rider = await makeRider();
    await ok(hire(player, rider), 201);

    expect(await rerun(player, rider)).toEqual({
      outcome: 'hiredThatWeek',
      amount: 0,
      afterCommit: null,
    });
    expect(await payRows(player)).toEqual([paid(thisWeek())]);
    expect((await riderRow(rider)).feeUnpaidSince).toBeNull();
  });

  it('the other outcomes are unchanged', async () => {
    const player = await makePlayer();
    const alreadyPaid = await makeRider(player);
    await payRow(player, alreadyPaid, ended(), 'paid');
    const unpaid = await makeRider(player);
    const leaving = await makeRider(player);
    await missedWeek(player, leaving, weeksAgo(2));

    expect((await rerun(player, alreadyPaid)).outcome).toBe('alreadyPaid');
    expect((await rerun(player, unpaid)).outcome).toBe('cannotRide');
    expect((await rerun(player, unpaid)).outcome).toBe('alreadySettled');
    expect((await rerun(player, leaving)).outcome).toBe('leftRoster');
    expect((await rerun(player, leaving)).outcome).toBe('noLongerOnStaff');
  });
});
