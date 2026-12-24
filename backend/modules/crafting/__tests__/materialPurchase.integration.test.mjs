/**
 * Buying materials from the Leathersmith (Equoria-8kwrq.1), through the real route:
 * sign-in, CSRF, the rate limiter, the handler and the real database. Prices are the
 * owner's ruling Q-DESK-1059 A. The races are in materialPurchaseRaces.
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { getTransactionsForUser } from '../../economy/index.mjs';
import { craftingRecipes } from '../data/craftingRecipes.mjs';

const origin = 'http://localhost:3000';
const buyPath = '/api/v1/crafting/materials/buy';
const ruledPrices = { leather: 20, cloth: 15, dye: 10, metal: 20, thread: 5 };
const startingMoney = 1000;

describe('POST /crafting/materials/buy (Equoria-8kwrq.1)', () => {
  const cleanup = createCleanupTracker();
  let userId;
  let token;

  /** One player; `settings` as stored, so a case can start from any document. */
  async function makePlayer({ money = startingMoney, settings } = {}) {
    const tag = randomBytes(6).toString('hex');
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        email: `TestFixture-8kwrq1-${tag}@example.com`,
        username: `TestFixture-8kwrq1-${tag}`,
        password: 'irrelevant-hash',
        firstName: 'Material',
        lastName: 'Buyer',
        money,
        settings: settings ?? {
          craftingMaterials: { leather: 2, cloth: 2, dye: 2, metal: 0, thread: 1 },
          inventory: [],
        },
      },
    });
    cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: user.id } }), 'ledger');
    cleanup.add(() => prisma.user.deleteMany({ where: { id: user.id } }), 'user');
    userId = user.id;
    token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  }

  async function post(path, body) {
    const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
    return request(app)
      .post(path)
      .set('Authorization', `Bearer ${token}`)
      .set('Origin', origin)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
  }
  /** As the page sends it: with the price it showed, unless the case names another. */
  const buy = body => post(buyPath, { price: ruledPrices[body.material], ...body });

  const readPlayer = () => prisma.user.findUnique({ where: { id: userId }, select: { money: true, settings: true } });
  const ledger = () =>
    prisma.userTransaction.findMany({
      where: { userId },
      orderBy: { category: 'asc' },
      select: { type: true, amount: true, category: true, description: true, metadata: true },
    });

  /** The refusal, and proof that coins, materials and ledger are exactly as before. */
  async function expectRefusedUncharged(body, { status, code, message }) {
    const before = await readPlayer();
    const res = await buy(body);
    expect({ status: res.status, body: res.body }).toMatchObject({
      status,
      body: { success: false, message, data: { code } },
    });
    expect(await readPlayer()).toEqual(before);
    expect(await ledger()).toEqual([]);
  }

  beforeEach(() => makePlayer(), 60000);
  afterEach(() => cleanup.run(), 60000);

  it('GET /crafting/materials sells the five materials at exactly the ruled prices', async () => {
    const res = await request(app)
      .get('/api/v1/crafting/materials')
      .set('Origin', origin)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const { forSale } = res.body.data;
    expect(forSale).toHaveLength(5);
    expect(Object.fromEntries(forSale.map(({ material, price }) => [material, price]))).toEqual(ruledPrices);
    // Nothing a recipe asks for is missing from the counter.
    const needed = craftingRecipes.flatMap(({ materials }) =>
      Object.keys(materials).filter(name => materials[name] > 0),
    );
    expect(needed.filter(name => !(name in ruledPrices))).toEqual([]);
  }, 60000);

  it.each(Object.entries(ruledPrices))(
    'three %s cost three times %i EQ, and arrive beside the other materials',
    async (material, price) => {
      const before = (await readPlayer()).settings;
      const have = before.craftingMaterials[material];
      const res = await buy({ material, quantity: 3, have });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        material,
        have: have + 3,
        remainingMoney: startingMoney - 3 * price,
      });
      const after = await readPlayer();
      expect(after.money).toBe(startingMoney - 3 * price);
      expect(after.settings).toEqual({
        ...before,
        craftingMaterials: { ...before.craftingMaterials, [material]: have + 3 },
      });

      // The coins went to the burn account, once, and the player has one row of their own.
      expect(await ledger()).toEqual([
        {
          type: 'debit',
          amount: 3 * price,
          category: 'craftingMaterials',
          description: 'Leathersmith materials',
          metadata: { material, quantity: 3 },
        },
        {
          type: 'credit',
          amount: 3 * price,
          category: 'craftingMaterialsBurn',
          description: 'Leathersmith materials',
          metadata: { material, quantity: 3, systemAccount: 'burn', systemAccountSide: 'credit' },
        },
      ]);
      const history = await getTransactionsForUser(userId);
      expect(history.transactions.map(row => row.category)).toEqual(['craftingMaterials']);
    },
    60000,
  );

  it('the same request again, after the first went through, is refused uncharged', async () => {
    const order = { material: 'leather', quantity: 3, have: 2 };
    expect((await buy(order)).status).toBe(200);
    const again = await buy(order);
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({
      success: false,
      message: 'Your shelf just changed. Here is what you have now.',
      data: { code: 'stockChanged' },
    });
    const after = await readPlayer();
    expect(after.money).toBe(startingMoney - 60);
    expect(after.settings.craftingMaterials.leather).toBe(5);
    expect(await ledger()).toHaveLength(2);
  }, 60000);

  it.each([
    ['a stale count', 1],
    ['no count', undefined],
    ['a count as text', '2'],
    ['a negative count', -1],
  ])(
    'refuses %s uncharged',
    (_label, have) =>
      expectRefusedUncharged(
        { material: 'leather', quantity: 1, have },
        { status: 409, code: 'stockChanged', message: 'Your shelf just changed. Here is what you have now.' },
      ),
    60000,
  );

  it('refuses a count too large to add to exactly, uncharged', async () => {
    const have = 2 ** 53;
    await makePlayer({ settings: { craftingMaterials: { leather: have }, inventory: [] } });
    await expectRefusedUncharged(
      { material: 'leather', quantity: 1, have },
      { status: 409, code: 'stockChanged', message: 'Your shelf just changed. Here is what you have now.' },
    );
  }, 60000);

  it.each(['null', '[]', '"leather"'])(
    'refuses the JSON body %s as a bad request, uncharged',
    async raw => {
      const before = await readPlayer();
      const csrf = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
      const res = await request(app)
        .post(buyPath)
        .set('Authorization', `Bearer ${token}`)
        .set('Origin', origin)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .set('Content-Type', 'application/json')
        .send(raw);
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.status).toBeLessThan(500);
      expect(await readPlayer()).toEqual(before);
      expect(await ledger()).toEqual([]);
    },
    60000,
  );

  it.each([[0], [-1], [1.5], [100], ['3'], [null], [undefined]])(
    'refuses quantity %p uncharged',
    quantity =>
      expectRefusedUncharged(
        { material: 'leather', quantity, have: 2 },
        { status: 400, code: 'invalidQuantity', message: 'Choose between 1 and 99.' },
      ),
    60000,
  );

  it.each([
    ['an unknown name', 'velvet'],
    ['an inherited name', 'toString'],
    ['another inherited name', 'hasOwnProperty'],
    ['a themed piece', 'snowflakeLace'],
    ['a name inside a list', ['leather']],
    ['no name', undefined],
  ])(
    'refuses %s uncharged',
    (_label, material) =>
      expectRefusedUncharged(
        { material, quantity: 1, have: 0 },
        { status: 404, code: 'notSoldHere', message: "The leathersmith isn't selling that right now." },
      ),
    60000,
  );

  const priceChanged = {
    status: 409,
    code: 'priceChanged',
    message: 'The price changed. The button shows the new price.',
  };

  // A player pays what the button showed, or nothing (Equoria-8kwrq.2, Codex).
  it.each([
    ['a lower price than the shop charges now', 19],
    ['a higher price', 21],
    ['a price of 1', 1],
    ['no price, as a page left open from before sends', undefined],
    ['no price as null', null],
    ['the price as text', '20'],
  ])(
    'refuses %s uncharged',
    (_label, price) => expectRefusedUncharged({ material: 'leather', quantity: 1, have: 2, price }, priceChanged),
    60000,
  );

  it('a player short of EQ with an out-of-date price is told the price changed', async () => {
    await makePlayer({ money: 0 });
    await expectRefusedUncharged({ material: 'leather', quantity: 1, have: 2, price: 19 }, priceChanged);
  }, 60000);

  it('sells 99 at once', async () => {
    await makePlayer({ money: 1980 });
    expect((await buy({ material: 'metal', quantity: 99, have: 0 })).status).toBe(200);
    const after = await readPlayer();
    expect(after.money).toBe(0);
    expect(after.settings.craftingMaterials.metal).toBe(99);
  }, 60000);

  it('one EQ short buys nothing', async () => {
    await makePlayer({ money: 59 });
    await expectRefusedUncharged(
      { material: 'leather', quantity: 3, have: 2 },
      { status: 400, code: 'insufficientFunds', message: 'Not enough EQ for that.' },
    );
  }, 60000);

  it('a stale count is what a player short of EQ is told about first', async () => {
    await makePlayer({ money: 0 });
    await expectRefusedUncharged(
      { material: 'leather', quantity: 1, have: 1 },
      { status: 409, code: 'stockChanged', message: 'Your shelf just changed. Here is what you have now.' },
    );
  }, 60000);

  it('an account that never had materials can buy, and keeps its other settings', async () => {
    await makePlayer({ settings: { bio: 'Hello' } });
    expect((await buy({ material: 'thread', quantity: 2, have: 0 })).status).toBe(200);
    expect((await readPlayer()).settings).toEqual({ bio: 'Hello', craftingMaterials: { thread: 2 } });
  }, 60000);

  it('when handing over the goods fails, the coins and the ledger go back too', async () => {
    // PostgreSQL refuses to set a path inside a settings document that is not an
    // object, so the very last write of the purchase really fails.
    await makePlayer({ settings: 'notAnObject' });
    const res = await buy({ material: 'leather', quantity: 1, have: 0 });
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ success: false });
    expect(await readPlayer()).toEqual({ money: startingMoney, settings: 'notAnObject' });
    expect(await ledger()).toEqual([]);
  }, 60000);

  it('a player with no leather buys one and makes a Halter for 95 EQ in all', async () => {
    await makePlayer({
      settings: { craftingMaterials: { leather: 0, cloth: 0, dye: 0, metal: 0, thread: 0 }, inventory: [] },
    });
    const craft = () => post('/api/v1/crafting/craft', { recipeId: 'basic-halter' });
    expect((await craft()).status).toBe(400);
    expect((await buy({ material: 'leather', quantity: 1, have: 0 })).status).toBe(200);
    expect((await craft()).status).toBe(200);
    const after = await readPlayer();
    expect(after.money).toBe(startingMoney - 95);
    expect(after.settings.craftingMaterials.leather).toBe(0);
    expect(after.settings.inventory.map(item => item.itemId)).toEqual(['crafted-basic-halter']);
  }, 60000);
});
