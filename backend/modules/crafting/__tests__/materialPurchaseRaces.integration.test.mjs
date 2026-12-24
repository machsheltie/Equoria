/**
 * Material purchases at the same moment as another request (Equoria-8kwrq.1).
 *
 * Each case holds the player's real User row, sends the requests one at a time so the
 * order they queue in is known, then lets them through. Real routes, sign-in, CSRF and
 * database. Every pair runs in both orders.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';

const origin = 'http://localhost:3000';
const startingMoney = 1000;
const halterFee = 75;
const weeklyPay = 5000;

const barrierClient = createBarrierClient();

describe('a material purchase at the same moment as something else (Equoria-8kwrq.1)', () => {
  const cleanup = createCleanupTracker();
  let userId;
  let token;
  let csrf;

  const post = (path, body) => () =>
    request(app)
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  const prices = { leather: 20, cloth: 15, dye: 10, metal: 20, thread: 5 };
  const buy = (material, quantity, have) =>
    post('/api/v1/crafting/materials/buy', { material, quantity, have, price: prices[material] });
  const craftHalter = () => post('/api/v1/crafting/craft', { recipeId: 'basic-halter' });
  const claimPay = () => post('/api/v1/bank/claim', {});

  /** Queue the requests behind the player's row in this order, then let them run. */
  async function inOrder(...senders) {
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`,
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

  async function playerNow() {
    const { money, settings } = await prisma.user.findUnique({
      where: { id: userId },
      select: { money: true, settings: true },
    });
    const rows = await prisma.userTransaction.findMany({
      where: { userId },
      select: { category: true, amount: true },
    });
    const spent = category => rows.filter(row => row.category === category).map(row => row.amount);
    return {
      money,
      settings,
      materials: settings.craftingMaterials,
      halters: settings.inventory.filter(item => item.itemId === 'crafted-basic-halter').length,
      paid: spent('craftingMaterials'),
      burned: spent('craftingMaterialsBurn'),
    };
  }

  function expectStockChanged(res) {
    expect({ status: res.status, body: res.body }).toMatchObject({
      status: 409,
      body: { success: false, data: { code: 'stockChanged' } },
    });
  }

  beforeEach(async () => {
    const tag = randomBytes(6).toString('hex');
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `TestFixture-8kwrq1r-${tag}@example.com`,
        username: `TestFixture-8kwrq1r-${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Material',
        lastName: 'Racer',
        money: startingMoney,
        settings: {
          craftingMaterials: { leather: 2, cloth: 2, dye: 2, metal: 0, thread: 1 },
          inventory: [],
        },
      },
    });
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
    userId = user.id;
    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
    csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  }, 60000);

  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect());

  it('a double click charges once and delivers once', async () => {
    const [first, second] = await inOrder(buy('leather', 3, 2), buy('leather', 3, 2));
    expect(first.status).toBe(200);
    expectStockChanged(second);
    expect(await playerNow()).toMatchObject({
      money: startingMoney - 60,
      materials: { leather: 5, cloth: 2, dye: 2, metal: 0, thread: 1 },
      paid: [60],
      burned: [60],
    });
  }, 60000);

  it('a double click with EQ for only one is told the shelf changed, not that EQ ran out', async () => {
    await prisma.user.update({ where: { id: userId }, data: { money: 60 } });
    const [first, second] = await inOrder(buy('leather', 3, 2), buy('leather', 3, 2));
    expect(first.status).toBe(200);
    expectStockChanged(second);
    expect(await playerNow()).toMatchObject({ money: 0, materials: { leather: 5 }, paid: [60], burned: [60] });
  }, 60000);

  it.each([
    ['leather first', ['leather', 'cloth']],
    ['cloth first', ['cloth', 'leather']],
  ])(
    'two different materials both arrive (%s)',
    async (_label, order) => {
      const responses = await inOrder(...order.map(material => buy(material, 1, 2)));
      expect(responses.map(res => res.status)).toEqual([200, 200]);
      expect(await playerNow()).toMatchObject({
        money: startingMoney - 35,
        materials: { leather: 3, cloth: 3, dye: 2, metal: 0, thread: 1 },
      });
    },
    60000,
  );

  it('leather bought just before a Halter is made: both count', async () => {
    const [bought, crafted] = await inOrder(buy('leather', 3, 2), craftHalter());
    expect([bought.status, crafted.status]).toEqual([200, 200]);
    expect(await playerNow()).toMatchObject({
      money: startingMoney - 60 - halterFee,
      materials: { leather: 4, cloth: 2, dye: 2, metal: 0, thread: 1 },
      halters: 1,
      paid: [60],
    });
  }, 60000);

  it('leather asked for just after a Halter used some: refused uncharged, the Halter stays', async () => {
    const [crafted, bought] = await inOrder(craftHalter(), buy('leather', 3, 2));
    expect(crafted.status).toBe(200);
    expectStockChanged(bought);
    expect(await playerNow()).toMatchObject({
      money: startingMoney - halterFee,
      materials: { leather: 1, cloth: 2, dye: 2, metal: 0, thread: 1 },
      halters: 1,
      paid: [],
      burned: [],
    });
  }, 60000);

  it.each([
    ['the cloth first', true],
    ['the Halter first', false],
  ])(
    'cloth bought while a Halter is made: both succeed (%s)',
    async (_label, clothFirst) => {
      const cloth = buy('cloth', 2, 2);
      const responses = await inOrder(...(clothFirst ? [cloth, craftHalter()] : [craftHalter(), cloth]));
      expect(responses.map(res => res.status)).toEqual([200, 200]);
      expect(await playerNow()).toMatchObject({
        money: startingMoney - 30 - halterFee,
        materials: { leather: 1, cloth: 4, dye: 2, metal: 0, thread: 1 },
        halters: 1,
        paid: [30],
      });
    },
    60000,
  );

  it.each([
    ['the purchase first', true],
    ['the claim first', false],
  ])(
    'weekly pay claimed during a purchase survives (%s)',
    async (_label, purchaseFirst) => {
      const leather = buy('leather', 1, 2);
      const responses = await inOrder(...(purchaseFirst ? [leather, claimPay()] : [claimPay(), leather]));
      expect(responses.map(res => res.status)).toEqual([200, 200]);
      const after = await playerNow();
      expect(after.money).toBe(startingMoney - 20 + weeklyPay);
      expect(after.materials.leather).toBe(3);
      expect(typeof after.settings.lastWeeklyClaimDate).toBe('string');
    },
    60000,
  );
});
