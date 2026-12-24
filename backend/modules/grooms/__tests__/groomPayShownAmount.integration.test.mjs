/**
 * Pay Groom takes only the amount its button shows (Equoria-6ylxn.2).
 *
 * What one press takes follows the groom's star level, the weeks owed and the coins in the
 * wallet, so an open Staff page can show an old amount. The request now carries `price`, the
 * amount on the button; any other amount, or none, is refused with 409 `priceChanged` and the
 * amount now, with no coins, pay row or unpaid mark changed. Which weeks a press takes is
 * unchanged. Old contract: no amount was sent and whatever was due was taken.
 *
 * Real DB, real routes (supertest).
 */

import { describe, it, expect, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  createGroomPayFixtures,
  ended,
  groomRow,
  markOf,
  mayWork,
  missedWeeks,
  moneyOf,
  payLine,
  payRows,
  press,
  setMoney,
} from './helpers/groomPayFixtures.mjs';

const { cleanup, makePlayer, makeGroom } = createGroomPayFixtures('TestFixture-groomShownPay');
const barrierClient = createBarrierClient();
cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
afterAll(() => cleanup.run(), 30000);

const priceChanged = currentPrice => ({
  success: false,
  message: 'The price changed. The button shows the new price.',
  data: { code: 'priceChanged', currentPrice },
});

/** Everything a press moves: the coins, the pay rows, the unpaid mark, the ledger. */
async function everythingAPressMoves(player, groom) {
  return {
    money: await moneyOf(player),
    rows: await payRows(player),
    mark: await markOf(groom),
    engagements: await prisma.groomEngagement.count({ where: { groomId: groom.id } }),
    ledger: await prisma.userTransaction.count({ where: { userId: player.id } }),
  };
}

/** The press is refused with the amount now, and nothing at all moved. */
async function expectRefused(player, groom, body, currentPrice) {
  const before = await everythingAPressMoves(player, groom);
  const res = await press(player, groom, body);
  expect({ status: res.status, body: res.body }).toEqual({
    status: 409,
    body: priceChanged(currentPrice),
  });
  expect(await everythingAPressMoves(player, groom)).toEqual(before);
  // The refusal and the page's own read name the same amount.
  expect((await payLine(player, groom)).amountDue).toBe(currentPrice);
}

/** A groom owing last week, on the staff of a player with `money` coins. */
async function groomOwingAWeek(money) {
  const player = await makePlayer(money);
  const groom = await makeGroom(player);
  await missedWeeks(player, groom, ended());
  return { player, groom };
}

describe('Pay Groom takes only the amount its button shows', () => {
  it('coins arrive after the page showed one week: refused, still owed; then the new amount pays both', async () => {
    const { player, groom } = await groomOwingAWeek(150);
    expect((await payLine(player, groom)).amountDue).toBe(100);
    await setMoney(player, 1000);

    await expectRefused(player, groom, { price: 100 }, 200);
    expect(await mayWork(groom)).toBe(false);

    const paid = await press(player, groom, { price: 200 });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid).toEqual({ groomId: groom.id, amount: 200 });
    expect(await moneyOf(player)).toBe(800);
    expect(await mayWork(groom)).toBe(true);
  });

  it('the wallet falls after the page showed both weeks: refused with this week alone, which then pays', async () => {
    const { player, groom } = await groomOwingAWeek(1000);
    expect((await payLine(player, groom)).amountDue).toBe(200);
    await setMoney(player, 150);

    await expectRefused(player, groom, { price: 200 }, 100);

    const paid = await press(player, groom, { price: 100 });
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid.amount).toBe(100);
    expect(await moneyOf(player)).toBe(50);
    expect(await mayWork(groom)).toBe(false);
  });

  it('a groom that gained a star costs more: refused with the new fee', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    await prisma.groom.update({ where: { id: groom.id }, data: { starLevel: 'novice' } });

    await expectRefused(player, groom, { price: 100 }, 200);
  });

  it.each([
    ['no body', undefined],
    ['no amount', {}],
    ['null', { price: null }],
    ['text', { price: '100' }],
    ['one lower', { price: 99 }],
    ['one higher', { price: 101 }],
    ['nothing', { price: 0 }],
  ])('%s is refused', async (_what, body) => {
    const player = await makePlayer();
    const groom = await makeGroom(player);

    await expectRefused(player, groom, body, 100);
  });

  it('an old amount is named before the empty wallet; the right one is refused for the coins', async () => {
    const { player, groom } = await groomOwingAWeek(50);

    await expectRefused(player, groom, { price: 200 }, 100);

    const short = await press(player, groom, { price: 100 });
    expect(short.status).toBe(400);
    expect(short.body.code).toBe('insufficientFunds');
    expect(await moneyOf(player)).toBe(50);
  });

  it('already paid still wins over the amount', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);
    expect((await press(player, groom, { price: 100 })).status).toBe(200);
    const before = await everythingAPressMoves(player, groom);

    for (const body of [{ price: 100 }, { price: 1 }, {}]) {
      const again = await press(player, groom, body);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('alreadyPaid');
    }
    expect(await everythingAPressMoves(player, groom)).toEqual(before);
  });

  it('two presses at once: one pays, the other is already paid', async () => {
    const player = await makePlayer();
    const groom = await makeGroom(player);

    const answers = await Promise.all([press(player, groom, { price: 100 }), press(player, groom, { price: 100 })]);

    expect(answers.map(res => res.status).sort()).toEqual([200, 409]);
    expect(answers.find(res => res.status === 409).body.code).toBe('alreadyPaid');
    expect(await moneyOf(player)).toBe(900);
  });

  it('coins that arrive while the press waits for the wallet: refused with the larger amount', async () => {
    const { player, groom } = await groomOwingAWeek(150);
    const rowsBefore = await payRows(player);
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`UPDATE "User" SET "money" = 1000 WHERE "id" = ${player.id} RETURNING "id"`,
    );
    const pressing = press(player, groom, { price: 100 });
    try {
      await barrier.waitForQueued(1);
    } finally {
      await barrier.release();
    }
    const res = await pressing;

    expect({ status: res.status, body: res.body }).toEqual({
      status: 409,
      body: priceChanged(200),
    });
    expect(await moneyOf(player)).toBe(1000);
    expect(await payRows(player)).toEqual(rowsBefore);
    expect((await groomRow(groom)).feeUnpaidSince).toEqual(ended());
  });
});
