/**
 * One press of Buy at the Horse Trader, the Tack Shop or the Feed Shop is charged once,
 * however often it is sent (Equoria-vnu9z). The page names the press with an
 * Idempotency-Key, as it does at the Leathersmith (economy's purchaseRepeat.mjs).
 *
 * Real routes, sign-in, CSRF and database. Overlaps are forced: another connection holds
 * the player's row until the requests are seen queued behind it.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { feedCatalog } from '../feedShop/services/feedCatalog.mjs';
import { tackInventory } from '../tackShop/services/tackInventory.mjs';

const origin = 'http://localhost:3000';
const horsePrice = 1000;
const startingMoney = 100000;
const barrierClient = createBarrierClient();

const [feed, otherFeed] = feedCatalog;
const [saddle, otherTack] = tackInventory.filter(item => !item.isLegacyAlias && !item.monthlyThemeItem);

let breedId;

beforeAll(async () => {
  const names = Object.keys(
    JSON.parse(readFileSync(new URL('../../../data/breedStarterStats.json', import.meta.url), 'utf8')),
  );
  // A breed the store can sell: starter stats and conformation/gait ranges (q211).
  const [breed] = await prisma.$queryRaw`
    SELECT id FROM breeds
     WHERE name = ANY(${names})
       AND jsonb_typeof("breedGeneticProfile"->'ratingProfiles') = 'object'
     ORDER BY id LIMIT 1`;
  breedId = breed?.id;
  if (!breedId) {
    throw new Error('shopPurchaseRepeat needs a seeded breed in the test database');
  }
}, 30000);

afterAll(() => barrierClient.$disconnect());

const cleanup = createCleanupTracker();

async function makePlayer(money = startingMoney) {
  const tag = randomBytes(6).toString('hex');
  const { id, email } = await prisma.user.create({
    data: {
      emailVerified: true,
      email: `TestFixture-vnu9z-${tag}@example.com`,
      username: `TestFixture-vnu9z-${tag}`,
      password: 'irrelevant-hash',
      firstName: 'Shop',
      lastName: 'Repeater',
      money,
      settings: { inventory: [] },
    },
  });
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: id } }), 'horses');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: id } }), 'ledger');
  cleanup.add(() => prisma.user.deleteMany({ where: { id } }), 'user');
  const token = generateTestToken({ id, email, role: 'user' });
  const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const signed = call => call.set('Authorization', `Bearer ${token}`).set('Origin', origin);
  return {
    id,
    post: (path, body, requestKey) =>
      signed(request(app).post(path))
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .set(requestKey === undefined ? {} : { 'Idempotency-Key': requestKey })
        .send(body),
    history: () => signed(request(app).get('/api/v1/users/transactions')),
  };
}

/** Queue the requests behind the player's row, then let them run. */
async function atOnce(player, ...senders) {
  const held = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
  );
  const inFlight = [];
  try {
    for (const send of senders) {
      // A supertest request is thenable, not a Promise; Promise.resolve starts it.
      inFlight.push(Promise.resolve(send()));
      await held.waitForQueued(inFlight.length);
    }
  } finally {
    await held.release();
  }
  return Promise.all(inFlight);
}

const inventoryOf = async id =>
  (await prisma.user.findUnique({ where: { id }, select: { settings: true } })).settings.inventory;

const moneyOf = async id => (await prisma.user.findUnique({ where: { id }, select: { money: true } })).money;

const ledgerOf = (userId, category) =>
  prisma.userTransaction.findMany({
    where: { userId, category },
    select: { amount: true, metadata: true },
    orderBy: { id: 'asc' },
  });

const shops = [
  {
    shop: 'Horse Trader',
    path: '/api/v1/marketplace/store/buy',
    done: 201,
    price: horsePrice,
    category: 'horseTraderPurchase',
    burnCategory: 'storeHorsePurchaseBurn',
    body: () => ({ breedId, sex: 'Mare' }),
    otherBody: () => ({ breedId, sex: 'Stallion' }),
    moneyLeft: data => data.newBalance,
    thingsHeld: id => prisma.horse.count({ where: { userId: id } }),
    /** The part of an answer that names what was bought. */
    bought: data => ({ id: data.horse.id, name: data.horse.name, price: data.pricePaid }),
  },
  {
    shop: 'Tack Shop',
    path: '/api/v1/tack-shop/purchase',
    done: 200,
    price: saddle.cost,
    category: 'tackPurchase',
    burnCategory: 'tackPurchaseBurn',
    body: () => ({ itemId: saddle.id }),
    otherBody: () => ({ itemId: otherTack.id }),
    moneyLeft: data => data.remainingMoney,
    thingsHeld: async id => (await inventoryOf(id)).length,
    bought: data => ({ item: data.item, record: data.inventoryItem, price: data.cost }),
  },
  {
    shop: 'Feed Shop',
    path: '/api/v1/feed-shop/purchase',
    done: 200,
    price: feed.packPrice * 2,
    category: 'feedPurchase',
    burnCategory: 'feedPurchaseBurn',
    body: () => ({ feedTier: feed.id, packs: 2 }),
    otherBody: () => ({ feedTier: otherFeed.id, packs: 2 }),
    moneyLeft: data => data.remainingMoney,
    // Packs of the first tier held: 100 units each.
    thingsHeld: async id => (await inventoryOf(id)).reduce((units, item) => units + item.quantity, 0) / 200,
    bought: data => ({ id: data.inventoryItem.id }),
  },
];

describe.each(shops)('$shop: one press of Buy, sent more than once (Equoria-vnu9z)', shop => {
  let player;
  let key;

  const buy = (requestKey, body = shop.body()) => player.post(shop.path, body, requestKey);

  /** Charged `times` times, and holding as many things. */
  async function expectBought(times, price = shop.price) {
    const spent = price * times;
    expect(await moneyOf(player.id)).toBe(startingMoney - spent);
    expect(await shop.thingsHeld(player.id)).toBe(times);
    expect((await ledgerOf(player.id, shop.category)).map(row => row.amount)).toEqual(Array(times).fill(price));
    expect((await ledgerOf(player.id, shop.burnCategory)).map(row => row.amount)).toEqual(Array(times).fill(price));
  }

  beforeEach(async () => {
    player = await makePlayer();
    key = randomUUID();
  }, 60000);
  afterEach(() => cleanup.run(), 60000);

  it('one after the other: one charge, and the repeat gives the first answer', async () => {
    const first = await buy(key);
    const repeat = await buy(key);
    expect([first.status, repeat.status]).toEqual([shop.done, shop.done]);
    expect(repeat.body.message).toBe(first.body.message);
    expect(shop.bought(repeat.body.data)).toEqual(shop.bought(first.body.data));
    expect(shop.moneyLeft(repeat.body.data)).toBe(startingMoney - shop.price);
    expect(repeat.body.data.repeated).toBe(true);
    expect(first.body.data).not.toHaveProperty('repeated');
    await expectBought(1);
  }, 60000);

  it('at the same moment: one charge, and both are answered as bought', async () => {
    const press = () => buy(key);
    const [first, repeat] = await atOnce(player, press, press);
    expect([first.status, repeat.status]).toEqual([shop.done, shop.done]);
    expect(shop.bought(repeat.body.data)).toEqual(shop.bought(first.body.data));
    await expectBought(1);
  }, 60000);

  it('two keys are two purchases, in turn and at the same moment', async () => {
    expect((await buy(key)).status).toBe(shop.done);
    expect((await buy(randomUUID())).status).toBe(shop.done);
    const answers = await atOnce(
      player,
      () => buy(randomUUID()),
      () => buy(randomUUID()),
    );
    expect(answers.map(({ status }) => status)).toEqual([shop.done, shop.done]);
    await expectBought(4);
  }, 60000);

  it('without a key, each send is a purchase', async () => {
    await buy();
    const second = await buy();
    expect(second.body.data).not.toHaveProperty('repeated');
    await expectBought(2);
    const [row] = await ledgerOf(player.id, shop.category);
    expect(row.metadata).not.toHaveProperty('purchaseMark');
  }, 60000);

  it('a key that cannot be used is refused, and nothing is charged', async () => {
    for (const bad of ['', 'k'.repeat(101)]) {
      const answer = await buy(bad);
      expect(answer.status).toBe(428);
      expect(answer.body.success).toBe(false);
    }
    await expectBought(0);
  }, 60000);

  it('a refused purchase does not use up its key', async () => {
    await prisma.user.update({ where: { id: player.id }, data: { money: shop.price - 1 } });
    expect((await buy(key)).status).toBe(400);
    expect(await ledgerOf(player.id, shop.category)).toEqual([]);
    await prisma.user.update({ where: { id: player.id }, data: { money: startingMoney } });
    expect((await buy(key)).status).toBe(shop.done);
    await expectBought(1);
  }, 60000);

  it('a repeat is answered as bought although the EQ is gone', async () => {
    await buy(key);
    await prisma.user.update({ where: { id: player.id }, data: { money: 0 } });
    const repeat = await buy(key);
    expect(repeat.status).toBe(shop.done);
    expect(shop.moneyLeft(repeat.body.data)).toBe(0);
    expect(await shop.thingsHeld(player.id)).toBe(1);
  }, 60000);

  it('the same key for something else is another purchase', async () => {
    await buy(key);
    const other = await buy(key, shop.otherBody());
    expect(other.status).toBe(shop.done);
    expect(other.body.data).not.toHaveProperty('repeated');
    expect(await ledgerOf(player.id, shop.category)).toHaveLength(2);
  }, 60000);

  it("another player's same key does not matter", async () => {
    const other = await makePlayer();
    await buy(key);
    const theirs = await other.post(shop.path, shop.body(), key);
    expect(theirs.body.data).not.toHaveProperty('repeated');
    expect(await moneyOf(other.id)).toBe(startingMoney - shop.price);
    await expectBought(1);
  }, 60000);

  it('the Bank history does not show the mark', async () => {
    await buy(key);
    const answer = await player.history();
    expect(answer.status).toBe(200);
    const text = JSON.stringify(answer.body);
    expect(text).toContain(shop.category);
    expect(text).not.toContain('purchaseMark');
    expect(text).not.toContain('purchaseAnswer');
  }, 60000);
});

describe('Horse Trader: a repeat after the horse has left the stable (Equoria-vnu9z)', () => {
  let player;

  beforeEach(async () => {
    player = await makePlayer();
  }, 60000);
  afterEach(() => cleanup.run(), 60000);

  it('names the horse that was bought and sends nothing else about it', async () => {
    const key = randomUUID();
    const path = '/api/v1/marketplace/store/buy';
    const body = { breedId, sex: 'Mare' };
    const first = await player.post(path, body, key);
    const newOwner = await makePlayer();
    const { id, name } = first.body.data.horse;
    await prisma.horse.update({ where: { id }, data: { userId: newOwner.id } });

    const repeat = await player.post(path, body, key);

    expect(repeat.status).toBe(201);
    expect(repeat.body.data.horse).toEqual({ id, name });
    expect(await moneyOf(player.id)).toBe(startingMoney - horsePrice);
  }, 60000);
});
