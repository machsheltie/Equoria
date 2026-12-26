/**
 * One press of Buy at the Leathersmith is charged once, however often it is sent
 * (Equoria-7apqc). The page names the press with an Idempotency-Key; the server keeps a
 * mark of it on the player's own ledger row and answers a repeat as bought.
 *
 * Real routes, sign-in, CSRF and database. Overlaps are forced: another connection holds
 * the player's row until the requests are seen queued behind it.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { materialPrices } from '../data/materialPrices.mjs';
import { buyMaterial } from '../services/materialPurchase.mjs';

const origin = 'http://localhost:3000';
const prices = { leather: 20, cloth: 15 };
const halterFee = 75;
const barrierClient = createBarrierClient();

describe('one press of Buy, sent more than once (Equoria-7apqc)', () => {
  const cleanup = createCleanupTracker();
  let player;
  let key;

  async function makePlayer(money = 1000) {
    const tag = randomBytes(6).toString('hex');
    const { id, email } = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `TestFixture-7apqc-${tag}@example.com`,
        username: `TestFixture-7apqc-${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Material',
        lastName: 'Repeater',
        money,
        settings: {
          craftingMaterials: { leather: 2, cloth: 2, dye: 2, metal: 0, thread: 1 },
          inventory: [],
        },
      },
    });
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: id } }), 'ledger');
    cleanup.add(() => prisma.user.deleteMany({ where: { id } }), 'user');
    const token = generateTestToken({ id, email, role: 'user' });
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    const post = (path, body, headers = {}) =>
      request(app)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .set(headers)
        .send(body);
    return {
      id,
      /** Three leather, from a page that shows two, unless the case says otherwise. */
      buy: (requestKey, { material = 'leather', quantity = 3, have = 2, price = prices[material] } = {}) =>
        post(
          '/api/v1/crafting/materials/buy',
          { material, quantity, have, price },
          requestKey === undefined ? {} : { 'Idempotency-Key': requestKey },
        ),
      craftHalter: () => post('/api/v1/crafting/craft', { recipeId: 'basic-halter' }),
    };
  }

  /** Everything a purchase may write: coins, materials and the amounts on the ledger. */
  async function booksOf({ id }) {
    const { money, settings } = await prisma.user.findUnique({
      where: { id },
      select: { money: true, settings: true },
    });
    const rows = await prisma.userTransaction.findMany({
      where: { userId: id, category: { in: ['craftingMaterials', 'craftingMaterialsBurn'] } },
      select: { category: true, amount: true },
      orderBy: { id: 'asc' },
    });
    const amounts = category => rows.filter(row => row.category === category).map(row => row.amount);
    const { leather, cloth } = settings.craftingMaterials;
    return {
      money,
      leather,
      cloth,
      paid: amounts('craftingMaterials'),
      burned: amounts('craftingMaterialsBurn'),
    };
  }

  /** Queue the requests behind the player's row in this order, then let them run. */
  async function inOrder(...senders) {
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

  const seen = ({ status, body }) => ({ status, ...body });
  const bought = data => ({ status: 200, success: true, message: 'Bought', data });
  const refused = (status, code) => ({ status, success: false, data: { code } });
  const boughtOnce = { money: 940, leather: 5, cloth: 2, paid: [60], burned: [60] };
  const untouched = { money: 1000, leather: 2, cloth: 2, paid: [], burned: [] };

  beforeEach(async () => {
    player = await makePlayer();
    key = randomUUID();
  }, 60000);
  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect());

  it('one after the other: one charge, and the repeat is answered as bought', async () => {
    const answer = bought({ material: 'leather', have: 5, remainingMoney: 940 });
    expect(seen(await player.buy(key))).toEqual(answer);
    expect(seen(await player.buy(key))).toEqual(answer);
    // Also from a page that has read the materials again since.
    expect(seen(await player.buy(key, { have: 5 }))).toEqual(answer);
    expect(await booksOf(player)).toEqual(boughtOnce);
  }, 60000);

  it('at the same moment: one charge, and both are answered as bought', async () => {
    const press = () => player.buy(key);
    const answers = await inOrder(press, press);
    const answer = bought({ material: 'leather', have: 5, remainingMoney: 940 });
    expect(answers.map(seen)).toEqual([answer, answer]);
    expect(await booksOf(player)).toEqual(boughtOnce);
  }, 60000);

  it('two tabs: a craft uses the material before the first tab looks again; its retry is not charged', async () => {
    // Tab A buys and never hears the answer. Tab B's craft waits right behind it.
    const [, crafted] = await inOrder(
      () => player.buy(key),
      () => player.craftHalter(),
    );
    expect(crafted.status).toBe(200);
    // Tab A reads 4, not the 5 it hoped for, says it failed, and Buy is pressed again.
    expect(seen(await player.buy(key, { have: 4 }))).toEqual(
      bought({ material: 'leather', have: 4, remainingMoney: 940 - halterFee }),
    );
    expect(await booksOf(player)).toEqual({ ...boughtOnce, money: 940 - halterFee, leather: 4 });
  }, 60000);

  it('a repeat is bought although the EQ is gone and the price it names is old', async () => {
    await player.buy(key);
    await prisma.user.update({ where: { id: player.id }, data: { money: 0 } });
    expect(seen(await player.buy(key, { price: 1 }))).toEqual(
      bought({ material: 'leather', have: 5, remainingMoney: 0 }),
    );
    expect(await booksOf(player)).toEqual({ ...boughtOnce, money: 0 });
  }, 60000);

  it('two keys are two purchases, in turn and at the same moment', async () => {
    await player.buy(key);
    expect((await player.buy(randomUUID(), { have: 5 })).status).toBe(200);
    expect(await booksOf(player)).toMatchObject({ money: 880, leather: 8, paid: [60, 60] });
    const answers = await inOrder(
      () => player.buy(randomUUID(), { have: 8 }),
      () => player.buy(randomUUID(), { have: 11 }),
    );
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(await booksOf(player)).toMatchObject({
      money: 760,
      leather: 14,
      paid: [60, 60, 60, 60],
      burned: [60, 60, 60, 60],
    });
  }, 60000);

  it('a key reused for another material or another quantity is another purchase', async () => {
    await player.buy(key);
    expect((await player.buy(key, { material: 'cloth' })).status).toBe(200);
    expect((await player.buy(key, { quantity: 1, have: 5 })).status).toBe(200);
    expect(await booksOf(player)).toMatchObject({ money: 875, leather: 6, cloth: 5, paid: [60, 45, 20] });
  }, 60000);

  it("another player's same key does not matter", async () => {
    const other = await makePlayer();
    await player.buy(key);
    expect(seen(await other.buy(key))).toEqual(bought({ material: 'leather', have: 5, remainingMoney: 940 }));
    expect(await booksOf(player)).toEqual(boughtOnce);
    expect(await booksOf(other)).toEqual(boughtOnce);
  }, 60000);

  it('a refused purchase does not use up its key', async () => {
    await prisma.user.update({ where: { id: player.id }, data: { money: 59 } });
    expect(seen(await player.buy(key))).toMatchObject(refused(400, 'insufficientFunds'));
    await prisma.user.update({ where: { id: player.id }, data: { money: 1000 } });
    expect(seen(await player.buy(key, { have: 1 }))).toMatchObject(refused(409, 'stockChanged'));
    expect(seen(await player.buy(key, { price: 19 }))).toMatchObject(refused(409, 'priceChanged'));
    expect(await booksOf(player)).toEqual(untouched);
    expect((await player.buy(key)).status).toBe(200);
    expect(await booksOf(player)).toEqual(boughtOnce);
  }, 60000);

  describe('after leather left sale (Equoria-lfmj1)', () => {
    const { leather: _offSale, ...prices } = materialPrices;
    const buyNow = (requestKey, changes = {}) =>
      buyMaterial(
        { userId: player.id, material: 'leather', quantity: 3, have: 2, price: 20, requestKey, ...changes },
        { prices },
      );

    it('a repeat of a paid press is answered as bought, with no new ledger row', async () => {
      await player.buy(key);
      expect(await buyNow(key)).toEqual({ material: 'leather', have: 5, remainingMoney: 940 });
      expect(await booksOf(player)).toEqual(boughtOnce);
    }, 60000);

    it('a repeat waits for a first press that is still saving, and is answered as bought', async () => {
      const [first, repeat] = await inOrder(
        () => player.buy(key),
        () => buyNow(key),
      );
      expect(first.status).toBe(200);
      expect(repeat).toEqual({ material: 'leather', have: 5, remainingMoney: 940 });
      expect(await booksOf(player)).toEqual(boughtOnce);
    }, 60000);

    it.each([
      ['a new key', 'another', {}],
      ['no key', undefined, {}],
      ['the paid key for another quantity', 'paid', { quantity: 1 }],
      ['the paid key and a quantity that is none', 'paid', { quantity: 0 }],
    ])(
      '%s is refused as not sold, uncharged',
      async (_label, named, changes) => {
        await player.buy(key);
        const refusal = buyNow(named === 'paid' ? key : named, { have: 5, ...changes });
        await expect(refusal).rejects.toMatchObject({ code: 'notSoldHere', status: 404 });
        expect(await booksOf(player)).toEqual(boughtOnce);
      },
      60000,
    );

    it('says so before anything about the count, the price or the EQ', async () => {
      await prisma.user.update({ where: { id: player.id }, data: { money: 0 } });
      await expect(buyNow(key, { have: 9, price: 1 })).rejects.toMatchObject({ code: 'notSoldHere' });
    }, 60000);

    it('what the shop never sold is refused with a key too, and what it still sells is sold', async () => {
      for (const material of ['snowflakeLace', 'toString', ['leather'], undefined]) {
        await expect(buyNow(key, { material })).rejects.toMatchObject({ code: 'notSoldHere' });
      }
      expect(await buyNow(key, { material: 'cloth', price: 15 })).toMatchObject({ have: 5 });
      expect(await booksOf(player)).toMatchObject({ money: 955, leather: 2, cloth: 5, paid: [45] });
    }, 60000);
  });

  it.each([
    ['an empty key', ''],
    ['a key over 100 characters', 'k'.repeat(101)],
  ])(
    'refuses %s, uncharged',
    async (_label, badKey) => {
      expect(seen(await player.buy(badKey))).toEqual({
        status: 428,
        success: false,
        message: 'Reload the page and try again.',
      });
      expect(await booksOf(player)).toEqual(untouched);
    },
    60000,
  );

  it('without a key (a page from before this) the count still refuses a repeat', async () => {
    expect((await player.buy(undefined)).status).toBe(200);
    expect(seen(await player.buy(undefined))).toMatchObject(refused(409, 'stockChanged'));
    expect(await booksOf(player)).toEqual(boughtOnce);
  }, 60000);

  it("keeps a mark on the player's own row, never the key itself", async () => {
    await player.buy(key);
    const rows = await prisma.userTransaction.findMany({
      where: { userId: player.id },
      select: { category: true, metadata: true },
    });
    const metadataOf = category => rows.find(row => row.category === category).metadata;
    expect(metadataOf('craftingMaterials')).toEqual({
      material: 'leather',
      quantity: 3,
      purchaseMark: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(metadataOf('craftingMaterialsBurn')).not.toHaveProperty('purchaseMark');
    expect(JSON.stringify(rows)).not.toContain(key);
  }, 60000);
});
