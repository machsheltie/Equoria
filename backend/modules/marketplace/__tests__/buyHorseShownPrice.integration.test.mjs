/**
 * POST /api/v1/marketplace/buy/:horseId — the buyer pays the price on the button
 * (Equoria-b6zb2, audit E04).
 *
 * Defect: the Buy request carried only the horse id, so a seller who delisted
 * and re-listed at a higher price after the buyer opened the listing charged
 * the new price in one click. The request now carries the price the buyer saw;
 * if the listing no longer says that, nothing moves and the current price is
 * returned so the button can show it (owner ruling 2026-10-26: price on the
 * button, no confirm page).
 *
 * A request that carries no price at all is refused the same way (Equoria-6ylxn.6),
 * like every other fee button. Until then it was served at today's price.
 *
 * Real DB, real HTTP, real CSRF, scoped fail-loud fixtures. No mocks.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';

const ORIGIN = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-b6zb2-shown';
const shownPrice = 1000;
const relistPrice = 9000;

const tag = () => randomBytes(6).toString('hex');

async function makeUser(role, money) {
  const suffix = tag();
  const user = await prisma.user.create({
    data: {
      emailVerified: true,
      username: `${fixturePrefix}-${role}-${suffix}`,
      email: `${fixturePrefix}-${role}-${suffix}@example.com`,
      password: 'irrelevant-not-a-login-test',
      firstName: 'Shown',
      lastName: role,
      money,
    },
  });
  return { user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
}

async function post(token, path, body) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .post(path)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
}

async function delist(token, horseId) {
  const csrf = await fetchCsrf(app);
  return request(app)
    .delete(`/api/v1/marketplace/list/${horseId}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', ORIGIN)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken);
}

const buy = (token, horseId, body) => post(token, `/api/v1/marketplace/buy/${horseId}`, body);

/** Two requests signed first, so they are sent together. */
async function bothAtOnce(horseId, requests) {
  const signed = [];
  for (const { token, body } of requests) {
    const csrf = await fetchCsrf(app);
    signed.push(
      request(app)
        .post(`/api/v1/marketplace/buy/${horseId}`)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send(body),
    );
  }
  return Promise.all(signed);
}

async function money(userId) {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  return Number(row.money);
}

describe('buyHorse — the request carries the price the buyer saw (Equoria-b6zb2)', () => {
  let seller;
  let buyer;
  let otherBuyer;
  let horse;
  const cleanup = createCleanupTracker();

  beforeEach(async () => {
    const userIds = () => [seller?.user.id, buyer?.user.id, otherBuyer?.user.id].filter(Boolean);
    cleanup.add(() => prisma.notification.deleteMany({ where: { userId: { in: userIds() } } }), 'notifications');
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: { in: userIds() } } }), 'userTransactions');
    cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: horse.id } }), 'horseSale');
    cleanup.add(() => prisma.horse.deleteMany({ where: { id: horse.id } }), 'horse');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: { in: userIds() } } }), 'users');

    seller = await makeUser('seller', 0);
    buyer = await makeUser('buyer', 20000);
    otherBuyer = await makeUser('other', 20000);
    horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix}-horse-${tag()}`,
        sex: 'Mare',
        dateOfBirth: new Date('2019-06-15'),
        age: 6,
        userId: seller.user.id,
        healthStatus: 'Excellent',
        forSale: true,
        salePrice: shownPrice,
      }),
    });
  }, 60000);

  afterEach(async () => {
    await cleanup.run();
  }, 60000);

  async function expectNothingMoved() {
    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after.userId).toBe(seller.user.id);
    expect(after.forSale).toBe(true);
    expect(await money(buyer.user.id)).toBe(20000);
    expect(await money(seller.user.id)).toBe(0);
    expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.userTransaction.count({ where: { userId: buyer.user.id } })).toBe(0);
  }

  it('buys at the price on the button', async () => {
    const res = await buy(buyer.token, horse.id, { price: shownPrice });
    expect(res.status).toBe(200);
    expect(res.body.data.salePrice).toBe(shownPrice);
    expect(await money(buyer.user.id)).toBe(20000 - shownPrice);
    expect(await money(seller.user.id)).toBe(shownPrice);
    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after.userId).toBe(buyer.user.id);
  });

  // Equoria-aqxv4.6: the page tells these apart by `code`; status and words are as they were.
  it('says why with a code: sold to somebody else, already theirs, or too little money', async () => {
    await prisma.user.update({ where: { id: otherBuyer.user.id }, data: { money: shownPrice - 1 } });
    const poor = await buy(otherBuyer.token, horse.id, { price: shownPrice });
    expect(poor.status).toBe(400);
    expect(poor.body).toEqual({ success: false, message: 'Insufficient funds', code: 'insufficientFunds' });

    const listed = await buy(seller.token, horse.id, { price: shownPrice });
    expect(listed.status).toBe(400);
    expect(listed.body).toEqual({
      success: false,
      message: 'You already own this horse',
      code: 'alreadyYours',
    });

    expect((await buy(buyer.token, horse.id, { price: shownPrice })).status).toBe(200);
    // The answer was lost and the new owner presses again.
    const again = await buy(buyer.token, horse.id, { price: shownPrice });
    expect(again.status).toBe(400);
    expect(again.body).toEqual({ success: false, message: 'Horse is not for sale', code: 'alreadyYours' });
    expect(await money(buyer.user.id)).toBe(20000 - shownPrice);

    const sold = await buy(otherBuyer.token, horse.id, { price: shownPrice });
    expect(sold.status).toBe(400);
    expect(sold.body).toEqual({ success: false, message: 'Horse is not for sale', code: 'notForSale' });
  });

  it('refuses when the horse was re-listed at a higher price, moves nothing and returns the new price', async () => {
    expect((await delist(seller.token, horse.id)).status).toBe(200);
    const relist = await post(seller.token, '/api/v1/marketplace/list', { horseId: horse.id, price: relistPrice });
    expect(relist.status).toBe(200);

    const res = await buy(buyer.token, horse.id, { price: shownPrice });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('priceChanged');
    expect(res.body.data.currentPrice).toBe(relistPrice);
    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after.salePrice).toBe(relistPrice);
    expect(after.userId).toBe(seller.user.id);
    expect(await money(buyer.user.id)).toBe(20000);
    expect(await money(seller.user.id)).toBe(0);
    expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.userTransaction.count({ where: { userId: buyer.user.id } })).toBe(0);
  });

  it('buys at the new price once the buyer sends it', async () => {
    await delist(seller.token, horse.id);
    await post(seller.token, '/api/v1/marketplace/list', { horseId: horse.id, price: relistPrice });
    const res = await buy(buyer.token, horse.id, { price: relistPrice });
    expect(res.status).toBe(200);
    expect(await money(buyer.user.id)).toBe(20000 - relistPrice);
  });

  it('also refuses when the price went down (the buyer agreed to a different number)', async () => {
    await delist(seller.token, horse.id);
    await post(seller.token, '/api/v1/marketplace/list', { horseId: horse.id, price: 400 });
    const res = await buy(buyer.token, horse.id, { price: shownPrice });
    expect(res.status).toBe(409);
    expect(res.body.data.currentPrice).toBe(400);
    expect(await money(buyer.user.id)).toBe(20000);
  });

  async function expectRefusedForPrice(res, currentPrice) {
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      message: 'The price changed',
      code: 'priceChanged',
      data: { currentPrice },
    });
  }

  it('refuses a request with no price for a horse that was never re-priced', async () => {
    await expectRefusedForPrice(await buy(buyer.token, horse.id, {}), shownPrice);
    await expectNothingMoved();
  });

  it('refuses a request with no body at all', async () => {
    await expectRefusedForPrice(await buy(buyer.token, horse.id, undefined), shownPrice);
    await expectNothingMoved();
  });

  it('refuses a request with no price after a re-listing, and names the new price', async () => {
    await delist(seller.token, horse.id);
    await post(seller.token, '/api/v1/marketplace/list', { horseId: horse.id, price: relistPrice });

    await expectRefusedForPrice(await buy(buyer.token, horse.id, {}), relistPrice);

    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after).toMatchObject({ userId: seller.user.id, forSale: true, salePrice: relistPrice });
    expect(await money(buyer.user.id)).toBe(20000);
    expect(await money(seller.user.id)).toBe(0);
    expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(0);
    expect(await prisma.userTransaction.count({ where: { userId: buyer.user.id } })).toBe(0);
  });

  it('sells the horse once when two buyers press at the same price at once', async () => {
    const results = await bothAtOnce(horse.id, [
      { token: buyer.token, body: { price: shownPrice } },
      { token: otherBuyer.token, body: { price: shownPrice } },
    ]);

    // The loser is told "not for sale" (400) or "the listing changed" (409).
    const won = results.filter(res => res.status === 200);
    const lost = results.filter(res => res.status !== 200);
    expect(won).toHaveLength(1);
    expect([400, 409]).toContain(lost[0].status);

    const after = await prisma.horse.findUnique({ where: { id: horse.id } });
    const [winner, loser] = after.userId === buyer.user.id ? [buyer, otherBuyer] : [otherBuyer, buyer];
    expect(after.userId).toBe(winner.user.id);
    expect(await money(winner.user.id)).toBe(20000 - shownPrice);
    expect(await money(loser.user.id)).toBe(20000);
    expect(await money(seller.user.id)).toBe(shownPrice);
    expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(1);
    expect(await prisma.userTransaction.count({ where: { userId: loser.user.id } })).toBe(0);
  });

  it('refuses both of two buyers who press at once without a price', async () => {
    const results = await bothAtOnce(horse.id, [
      { token: buyer.token, body: {} },
      { token: otherBuyer.token, body: {} },
    ]);

    for (const res of results) {
      await expectRefusedForPrice(res, shownPrice);
    }
    await expectNothingMoved();
    expect(await money(otherBuyer.user.id)).toBe(20000);
  });

  it.each([
    ['a text price', { price: 'cheap' }],
    ['a fractional price', { price: 10.5 }],
    ['a negative price', { price: -5 }],
    ['a null price', { price: null }],
    ['a numeric string', { price: '1000' }],
  ])('rejects %s with 400 and moves nothing', async (_label, body) => {
    const res = await buy(buyer.token, horse.id, body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    await expectNothingMoved();
  });
});
