/**
 * Pay Rider takes only the amount its button shows (Equoria-6ylxn.2).
 *
 * What one press takes follows the rider's star level and the weeks owed, so an open Staff
 * page can show an old amount. The request now carries `price`, the amount on the button; any
 * other amount, or none, is refused with 409 `priceChanged` and the amount now, with no coins,
 * pay row or unpaid mark changed. Which weeks a press takes is unchanged. Old contract: no
 * amount was sent and whatever was due was taken.
 *
 * Real DB, real routes (supertest).
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  createRiderPayFixtures,
  ended,
  missedWeek,
  moneyOf,
  payLine,
  payRow,
  payRows,
  press,
  riderRow,
  thisWeek,
  weeksAgo,
} from './helpers/riderPayFixtures.mjs';

const { cleanup, makePlayer, makeRider } = createRiderPayFixtures('TestFixture-riderShownPay');
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

const priceChanged = currentPrice => ({
  success: false,
  message: 'The price changed. The button shows the new price.',
  data: { code: 'priceChanged', currentPrice },
});

/** Everything a press moves: the coins, the pay rows, the unpaid mark, the ledger. */
async function everythingAPressMoves(player, rider) {
  return {
    money: await moneyOf(player),
    rows: await payRows(player),
    mark: (await riderRow(rider)).feeUnpaidSince,
    ledger: await prisma.userTransaction.count({ where: { userId: player.id } }),
  };
}

/** The press is refused with the amount now, and nothing at all moved. */
async function expectRefused(player, rider, body, currentPrice) {
  const before = await everythingAPressMoves(player, rider);
  const res = await press(player, rider, body);
  expect({ status: res.status, body: res.body }).toEqual({
    status: 409,
    body: priceChanged(currentPrice),
  });
  expect(await everythingAPressMoves(player, rider)).toEqual(before);
  // The refusal and the page's own read name the same amount.
  expect((await payLine(player, rider)).amountDue).toBe(currentPrice);
}

const setStars = (rider, starLevel) => prisma.rider.update({ where: { id: rider.id }, data: { starLevel } });

describe('Pay Rider takes only the amount its button shows', () => {
  it('a rider that gained a star costs more: refused, then the new fee pays', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    expect((await payLine(player, rider)).amountDue).toBe(200);
    await setStars(rider, 'intermediate');

    await expectRefused(player, rider, { price: 200 }, 300);

    const paid = await press(player, rider, { price: 300 });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid).toEqual({ riderId: rider.id, amount: 300 });
    expect(await moneyOf(player)).toBe(700);
  });

  it('a week turned out missed after the page loaded: refused, and both weeks are still owed', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await missedWeek(player, rider, ended());

    await expectRefused(player, rider, { price: 200 }, 400);

    expect((await press(player, rider, { price: 400 })).status).toBe(200);
    expect(await moneyOf(player)).toBe(600);
  });

  it('this week was paid and only the debt is left: the old larger amount is refused', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    await missedWeek(player, rider, weeksAgo(2));
    await payRow(player, rider, ended(), 'missed');
    await payRow(player, rider, thisWeek(), 'paid');

    await expectRefused(player, rider, { price: 600 }, 400);
  });

  it.each([
    ['no body', undefined],
    ['no amount', {}],
    ['null', { price: null }],
    ['text', { price: '200' }],
    ['one lower', { price: 199 }],
    ['one higher', { price: 201 }],
    ['nothing', { price: 0 }],
  ])('%s is refused', async (_what, body) => {
    const player = await makePlayer();
    const rider = await makeRider(player);

    await expectRefused(player, rider, body, 200);
  });

  it('an old amount is named before the empty wallet; the right one is refused for the coins', async () => {
    const player = await makePlayer(250);
    const rider = await makeRider(player, { starLevel: 'intermediate' });

    await expectRefused(player, rider, { price: 200 }, 300);

    const short = await press(player, rider, { price: 300 });
    expect(short.status).toBe(400);
    expect(short.body.code).toBe('insufficientFunds');
    expect(await moneyOf(player)).toBe(250);
  });

  it('already paid still wins over the amount', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    expect((await press(player, rider, { price: 200 })).status).toBe(200);
    const before = await everythingAPressMoves(player, rider);

    for (const body of [{ price: 200 }, { price: 1 }, {}]) {
      const again = await press(player, rider, body);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('alreadyPaid');
    }
    expect(await everythingAPressMoves(player, rider)).toEqual(before);
  });

  it('two presses at once: one pays, the other is already paid', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);

    const answers = await Promise.all([press(player, rider, { price: 200 }), press(player, rider, { price: 200 })]);

    expect(answers.map(res => res.status).sort()).toEqual([200, 409]);
    expect(answers.find(res => res.status === 409).body.code).toBe('alreadyPaid');
    expect(await moneyOf(player)).toBe(800);
  });

  it('a star gained while the press waits for the wallet: refused with the new fee', async () => {
    const player = await makePlayer();
    const rider = await makeRider(player);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
    );
    const pressing = press(player, rider, { price: 200 });
    try {
      // Queued at its locks: it has already found the rider at 200 a week.
      await barrier.waitForQueued(1);
      await setStars(rider, 'intermediate');
    } finally {
      await barrier.release();
    }
    const res = await pressing;

    expect({ status: res.status, body: res.body }).toEqual({
      status: 409,
      body: priceChanged(300),
    });
    expect(await moneyOf(player)).toBe(1000);
    expect(await payRows(player)).toEqual([]);
  });
});
