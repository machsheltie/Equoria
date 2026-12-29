/**
 * PATCH /api/v1/marketplace/list/:horseId: the seller changes the sale price of a listed horse
 * (Equoria-aqxv4.2, Q-DESK-1251 A).
 *
 * The horse stays listed the whole time, and the change is made only to the listing the seller
 * was shown: still theirs, still for sale, still at `expectedPrice`. A buyer pays the price on
 * their button or nothing (Equoria-b6zb2).
 *
 * Races are ordered by a real row lock on the horse (rowLockBarrier.mjs): the first request is
 * seen waiting in the database before the second is sent. Real database, HTTP and CSRF.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';

const ORIGIN = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-aqxv42';
const oldPrice = 1800;
const newPrice = 2000;
const buyerMoney = 20000;

const barrierClient = createBarrierClient();
afterAll(() => barrierClient.$disconnect());

const tag = () => randomBytes(6).toString('hex');

async function makePlayer(role, money) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${role}-${suffix}`,
      email: `${fixturePrefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Price',
      lastName: role,
      money,
    },
  });
  return { id: user.id, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

/** A prepared request: nothing is sent until the returned function is called. */
async function prepare(method, player, path, body) {
  const csrf = await fetchCsrf(app);
  return () => {
    const agent = request(app);
    const req = agent[method](`/api/v1/marketplace${path}`)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken);
    if (player) {
      req.set('Authorization', `Bearer ${player.token}`);
    }
    return req.send(body);
  };
}

const send = async prepared => (await prepared)();

describe('changing the sale price of a listed horse (Equoria-aqxv4.2)', () => {
  let seller;
  let buyer;
  let horse;
  const cleanup = createCleanupTracker();

  const change = (body, player = seller) => prepare('patch', player, `/list/${horse.id}`, body);
  const toNewPrice = () => change({ price: newPrice, expectedPrice: oldPrice });
  const buyAt = price => prepare('post', buyer, `/buy/${horse.id}`, { price, color: horse.phenotype.colorName });
  const takeOffSale = () => prepare('delete', seller, `/list/${horse.id}`);

  const listing = () =>
    prisma.horse.findUnique({
      where: { id: horse.id },
      select: { userId: true, forSale: true, salePrice: true },
    });
  const coins = async ({ id }) =>
    Number((await prisma.user.findUnique({ where: { id }, select: { money: true } })).money);

  async function expectNothingPaid() {
    const both = { userId: { in: [buyer.id, seller.id] } };
    expect(await coins(buyer)).toBe(buyerMoney);
    expect(await coins(seller)).toBe(0);
    expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.userTransaction.count({ where: both })).toBe(0);
  }

  /**
   * Both requests meet at the horse's row, `first` ahead of `second`: each is seen waiting for
   * the row before the next step, and Postgres serves the queue in order.
   */
  async function raceInOrder(first, second) {
    const [sendFirst, sendSecond] = await Promise.all([first, second]);
    const lock = await holdLock(barrierClient, horseRowLock(horse.id));
    const answers = [];
    try {
      answers.push(Promise.resolve(sendFirst()));
      await lock.waitForQueued(1);
      answers.push(Promise.resolve(sendSecond()));
      await lock.waitForQueued(2);
    } finally {
      await lock.release();
    }
    return Promise.all(answers);
  }

  /** The price change waits for the row while `write` changes the horse and commits. */
  async function changeWhile(write) {
    const sendChange = await toNewPrice();
    const lock = await holdLock(barrierClient, write);
    let answer;
    try {
      answer = Promise.resolve(sendChange());
      await lock.waitForQueued(1);
    } finally {
      await lock.release();
    }
    return answer;
  }

  beforeEach(async () => {
    const userIds = () => [seller?.id, buyer?.id].filter(Boolean);
    const ofUsers = () => ({ where: { userId: { in: userIds() } } });
    cleanup.add(() => prisma.notification.deleteMany(ofUsers()), 'notifications');
    cleanup.add(() => prisma.userTransaction.deleteMany(ofUsers()), 'userTransactions');
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { sellerId: { in: userIds() } } }), 'horseSales');
    cleanup.add(() => prisma.horse.deleteMany(ofUsers()), 'horses');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'users');

    seller = await makePlayer('seller', 0);
    buyer = await makePlayer('buyer', buyerMoney);
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: seller.id,
        healthStatus: 'Excellent',
        forSale: true,
        salePrice: oldPrice,
      }),
    });
  }, 60000);

  afterEach(async () => {
    await cleanup.run();
  }, 60000);

  it('changes 1,800 to 2,000; a buyer who still sees 1,800 is refused with the new price and pays nothing', async () => {
    const changed = await send(toNewPrice());

    expect(changed.status).toBe(200);
    expect(changed.body).toEqual({
      success: true,
      message: `${horse.name} is now listed for 2,000 EQ`,
      data: { horseId: horse.id, salePrice: newPrice },
    });
    expect(await listing()).toEqual({ userId: seller.id, forSale: true, salePrice: newPrice });

    const refused = await send(buyAt(oldPrice));

    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ code: 'priceChanged', data: { currentPrice: newPrice } });
    expect(await listing()).toEqual({ userId: seller.id, forSale: true, salePrice: newPrice });
    await expectNothingPaid();
  });

  it.each([100, 9_999_999])('takes the price %i, as listing does', async price => {
    const res = await send(change({ price, expectedPrice: oldPrice }));
    expect(res.status).toBe(200);
    expect((await listing()).salePrice).toBe(price);
  });

  it.each([
    ['a price below 100', { price: 99, expectedPrice: oldPrice }],
    ['a price above 9,999,999', { price: 10_000_000, expectedPrice: oldPrice }],
    ['a fraction', { price: 1999.5, expectedPrice: oldPrice }],
    ['a price in text', { price: '2000', expectedPrice: oldPrice }],
    ['no price', { expectedPrice: oldPrice }],
    ['no expected price', { price: newPrice }],
    ['an expected price in text', { price: newPrice, expectedPrice: '1800' }],
    ['an empty body', undefined],
  ])('refuses %s with 400 and changes nothing', async (_label, body) => {
    const res = await send(change(body));
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect((await listing()).salePrice).toBe(oldPrice);
  });

  it('refuses a seller who saw another price, and tells them the price now', async () => {
    const res = await send(change({ price: newPrice, expectedPrice: 1700 }));
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'priceChanged', data: { currentPrice: oldPrice } });
    expect((await listing()).salePrice).toBe(oldPrice);
  });

  it('never puts a horse on sale that is not for sale', async () => {
    await prisma.horse.update({ where: { id: horse.id }, data: { forSale: false, salePrice: 0 } });
    const res = await send(change({ price: newPrice, expectedPrice: 0 }));
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('listingGone');
    expect(await listing()).toEqual({ userId: seller.id, forSale: false, salePrice: 0 });
  });

  it("answers 404 for another player's horse and 401 without a sign-in", async () => {
    const body = { price: newPrice, expectedPrice: oldPrice };
    const byAnother = await send(change(body, buyer));
    expect(byAnother.status).toBe(404);
    expect(byAnother.body.message).toBe('Horse not found');
    expect((await send(change(body, null))).status).toBe(401);
    expect((await listing()).salePrice).toBe(oldPrice);
  });

  describe('when it meets another request at the same horse', () => {
    it('price change first: the buyer already paying 1,800 is refused, and every coin goes back', async () => {
      const [changed, bought] = await raceInOrder(toNewPrice(), buyAt(oldPrice));

      expect([changed.status, bought.status]).toEqual([200, 409]);
      expect(await listing()).toEqual({ userId: seller.id, forSale: true, salePrice: newPrice });
      await expectNothingPaid();
    });

    it('purchase first: the horse is sold at 1,800 and the price change is refused', async () => {
      const [bought, changed] = await raceInOrder(buyAt(oldPrice), toNewPrice());

      expect([bought.status, changed.status]).toEqual([200, 409]);
      expect(changed.body.code).toBe('listingGone');
      expect(await listing()).toEqual({ userId: buyer.id, forSale: false, salePrice: 0 });
      expect(await coins(buyer)).toBe(buyerMoney - oldPrice);
      expect(await coins(seller)).toBe(oldPrice);
    });

    it('taken off sale first: the price change is refused and the horse stays off sale', async () => {
      const [off, changed] = await raceInOrder(takeOffSale(), toNewPrice());

      expect([off.status, changed.status]).toEqual([200, 409]);
      expect(changed.body.code).toBe('listingGone');
      expect(await listing()).toEqual({ userId: seller.id, forSale: false, salePrice: 0 });
    });

    it('price change first: taking the horse off sale at the old price is refused, and says why', async () => {
      const [changed, off] = await raceInOrder(toNewPrice(), takeOffSale());

      expect([changed.status, off.status]).toEqual([200, 409]);
      expect(off.body.message).toContain('its price changed');
      expect(await listing()).toEqual({ userId: seller.id, forSale: true, salePrice: newPrice });
    });

    it('two price changes from 1,800: the first counts, the second is told the price now', async () => {
      const [first, late] = await raceInOrder(toNewPrice(), change({ price: 2500, expectedPrice: oldPrice }));

      expect([first.status, late.status]).toEqual([200, 409]);
      expect(late.body).toMatchObject({ code: 'priceChanged', data: { currentPrice: newPrice } });
      expect((await listing()).salePrice).toBe(newPrice);
    });

    it("never prices the next owner's listing, even one at the same price", async () => {
      const res = await changeWhile(tx => tx.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } }));

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('listingGone');
      expect(await listing()).toEqual({ userId: buyer.id, forSale: true, salePrice: oldPrice });
    });

    it('answers 409 when the horse itself is gone', async () => {
      const res = await changeWhile(tx => tx.horse.delete({ where: { id: horse.id } }));

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('listingGone');
    });
  });
});
