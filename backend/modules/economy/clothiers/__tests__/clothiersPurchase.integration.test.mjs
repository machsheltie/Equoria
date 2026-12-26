/**
 * Bridleway Clothiers purchase (Equoria-e31ko.4; owner ruling Q-DESK-467; avatar design
 * draft X-04, D-08, X-02). Real database, real app, real auth and CSRF; no mocks.
 *
 * Through the real routes and the real storefront: nothing is on sale until the
 * show-piece art lands, so every purchase is refused and nothing moves. A successful
 * purchase can therefore only be exercised at service level (the avatar draft's R-10
 * pattern): `buyClothiersPiece` with an explicit storefront fixture that puts real
 * catalog pieces on sale, against the real database, the real ledger and the real grant
 * seam. The fixture changes nothing but the sale switch.
 *
 * Contract changed by Equoria-dhwh1 (a button charges only the price it shows). Old: a purchase
 * sent no price. New: it sends the price shown, or it is refused. Only that input was added here.
 *
 * Game-wide suite lock exclusive (Equoria-0ynxh): the file asserts the exact
 * change of the game-wide burn balance, so another file paying into it at the
 * same moment breaks the count. It runs alone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { InsufficientFundsError } from '../../services/financialLedgerService.mjs';
import { clothiersStorefront } from '../services/clothiersStorefront.mjs';
import { buyClothiersPiece } from '../controllers/clothiersPurchase.mjs';

const ORIGIN = 'http://localhost:3000';
const cleanup = createCleanupTracker();

const [jacket, shirt] = clothiersStorefront.pieces;
const navy = 'c1b7gv';
// The same storefront with the first two pieces on sale; ids, colors and price unchanged.
const onSale = {
  ...clothiersStorefront,
  pieces: clothiersStorefront.pieces.map((piece, index) => (index < 2 ? { ...piece, onSale: true } : piece)),
};

async function makePlayer(label, money) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-clothiers-${label}-${suffix}@test.com`,
      username: `TestFixture-clothiers-${label}-${suffix}`,
      password: 'irrelevant-hash',
      firstName: 'Clothiers',
      lastName: label,
      emailVerified: true,
      money,
    },
  });
  cleanup.add(async () => {
    await prisma.attireEntry.deleteMany({ where: { userId: user.id } });
    await prisma.userTransaction.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }, `fixture user ${label}`);
  const token = generateTestToken({ id: user.id, email: user.email, role: 'user' });
  return { user, token };
}

const post = async (player, body) => {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: [`accessToken=${player.token}`] });
  return request(app)
    .post('/api/v1/bridleway-clothiers/purchase')
    .set('Origin', ORIGIN)
    .set('Authorization', `Bearer ${player.token}`)
    .set('Cookie', csrf.cookieHeader)
    .set('X-CSRF-Token', csrf.csrfToken)
    .send(body);
};

/** Money, wardrobe and ledger rows: everything a purchase may write. */
const stateOf = async userId => ({
  money: (await prisma.user.findUnique({ where: { id: userId }, select: { money: true } })).money,
  entries: await prisma.attireEntry.findMany({
    where: { userId },
    select: { id: true, itemId: true, color: true, origin: true, originRef: true },
    orderBy: { createdAt: 'asc' },
  }),
  ledger: await prisma.userTransaction.findMany({
    where: { userId },
    select: { type: true, amount: true, category: true, description: true },
    orderBy: { id: 'asc' },
  }),
});

const burnBalance = async () => Number((await prisma.systemAccount.findUnique({ where: { name: 'burn' } })).balance);

const players = {};

beforeAll(async () => {
  players.http = await makePlayer('http', 5000);
  players.buyer = await makePlayer('buyer', 1200);
  players.poor = await makePlayer('poor', 499);
  players.refused = await makePlayer('refused', 1000);
  players.race = await makePlayer('race', 500);
}, 30_000);

afterAll(() => cleanup.run(), 30_000);

describe('Bridleway Clothiers routes: sign-in required', () => {
  it.each([
    ['get', '/api/v1/bridleway-clothiers/storefront'],
    ['post', '/api/v1/bridleway-clothiers/purchase'],
  ])('%s %s without a token is refused', async (method, path) => {
    const res = await request(app)[method](path).set('Origin', ORIGIN).send();
    expect(res.status).toBe(401);
  });
});

describe('GET /bridleway-clothiers/storefront', () => {
  it('shows nothing on sale and the one 500-coin price while no show-piece art exists', async () => {
    const res = await request(app)
      .get('/api/v1/bridleway-clothiers/storefront')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${players.http.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ price: 500, pieces: [] });
  });
});

describe('POST /bridleway-clothiers/purchase refuses and moves nothing', () => {
  it('refuses a piece that is not on sale yet (409), with no coins, entry or ledger row written', async () => {
    const before = await stateOf(players.http.user.id);
    const res = await post(players.http, { item: jacket.item, color: navy });
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ success: false, message: "That piece isn't on sale yet." });
    expect(await stateOf(players.http.user.id)).toEqual(before);
  });

  it.each([
    ['an item the shop does not sell', { item: 'zzzz99', color: navy }],
    ['a color the piece is not sold in', { item: jacket.item, color: 'ovrz2v' }],
    ['a free starter piece', { item: 'w2uh8c', color: 'ovrz2v' }],
  ])('refuses %s (404)', async (_label, body) => {
    const before = await stateOf(players.http.user.id);
    const res = await post(players.http, body);
    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Bridleway Clothiers doesn't sell that piece.");
    expect(await stateOf(players.http.user.id)).toEqual(before);
  });

  it.each([
    ['no color', { item: jacket.item }],
    ['a non-string item', { item: 7, color: navy }],
    ['an over-long id', { item: 'x'.repeat(33), color: navy }],
  ])('refuses a body with %s (400)', async (_label, body) => {
    const res = await post(players.http, body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
  });

  it('refuses a purchase without the CSRF token', async () => {
    const res = await request(app)
      .post('/api/v1/bridleway-clothiers/purchase')
      .set('Origin', ORIGIN)
      .set('Authorization', `Bearer ${players.http.token}`)
      .send({ item: jacket.item, color: navy });
    expect(res.status).toBe(403);
  });
});

describe('buyClothiersPiece with real pieces on sale (service level, real database)', () => {
  it('takes 500 coins and puts the piece in the wardrobe with origin "shop", in one step', async () => {
    const burnBefore = await burnBalance();
    const outcome = await buyClothiersPiece(
      { userId: players.buyer.user.id, item: jacket.item, color: navy, price: 500 },
      { storefront: onSale },
    );
    expect(outcome).toEqual({ ok: true, item: jacket.item, color: navy, cost: 500, remainingMoney: 700 });

    const after = await stateOf(players.buyer.user.id);
    expect(after.money).toBe(700);
    expect(after.entries).toHaveLength(1);
    expect(after.entries[0]).toMatchObject({ itemId: jacket.item, color: navy, origin: 'shop', originRef: null });
    expect(after.entries[0].id).toMatch(/^attire[a-z0-9]{10}$/);
    // The player's debit, and the burn account's paired credit attributed to her.
    expect(after.ledger).toEqual([
      { type: 'credit', amount: 500, category: 'clothiersPurchaseBurn', description: 'Bridleway Clothiers' },
      { type: 'debit', amount: 500, category: 'clothiersPurchase', description: 'Bridleway Clothiers' },
    ]);
    expect((await burnBalance()) - burnBefore).toBe(500);
  });

  it('sells a second copy as a second wardrobe entry: the shop never reads her wardrobe (X-02b, D-09)', async () => {
    const outcome = await buyClothiersPiece(
      { userId: players.buyer.user.id, item: jacket.item, color: navy, price: 500 },
      { storefront: onSale },
    );
    expect(outcome.ok).toBe(true);
    const after = await stateOf(players.buyer.user.id);
    expect(after.money).toBe(200);
    expect(after.entries.map(entry => [entry.itemId, entry.color])).toEqual([
      [jacket.item, navy],
      [jacket.item, navy],
    ]);
    expect(new Set(after.entries.map(entry => entry.id)).size).toBe(2);
  });

  it('refuses too few coins: nothing is charged and nothing is added', async () => {
    const before = await stateOf(players.poor.user.id);
    await expect(
      buyClothiersPiece(
        { userId: players.poor.user.id, item: shirt.item, color: shirt.colors[0], price: 500 },
        { storefront: onSale },
      ),
    ).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(await stateOf(players.poor.user.id)).toEqual(before);
    expect(before).toEqual({ money: 499, entries: [], ledger: [] });
  });

  it('a grant the wardrobe refuses rolls the coins and ledger back with it (one transaction)', async () => {
    // A storefront row on sale whose id the avatar catalog does not know: the shop's own
    // checks pass, the debit and ledger rows are written, then the seam refuses.
    const broken = { ...onSale, pieces: [{ item: 'zzzz99', colors: [navy], onSale: true }] };
    const before = await stateOf(players.refused.user.id);
    await expect(
      buyClothiersPiece(
        { userId: players.refused.user.id, item: 'zzzz99', color: navy, price: 500 },
        { storefront: broken },
      ),
    ).rejects.toThrow("That piece can't be added to the wardrobe");
    expect(await stateOf(players.refused.user.id)).toEqual(before);
    expect(before.money).toBe(1000);
  });

  it('two purchases at once with coins for one: exactly one lands', async () => {
    const buy = () =>
      buyClothiersPiece(
        { userId: players.race.user.id, item: shirt.item, color: shirt.colors[1], price: 500 },
        { storefront: onSale },
      );
    const results = await Promise.allSettled([buy(), buy()]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter(result => result.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(InsufficientFundsError);
    const after = await stateOf(players.race.user.id);
    expect(after.money).toBe(0);
    expect(after.entries).toHaveLength(1);
  });

  it('refuses at service level what the route refuses: not sold here, not on sale', async () => {
    expect(
      await buyClothiersPiece({ userId: players.buyer.user.id, item: 'zzzz99', color: navy }, { storefront: onSale }),
    ).toEqual({ ok: false, status: 404, message: "Bridleway Clothiers doesn't sell that piece." });
    const third = clothiersStorefront.pieces[2];
    expect(
      await buyClothiersPiece(
        { userId: players.buyer.user.id, item: third.item, color: third.colors[0] },
        { storefront: onSale },
      ),
    ).toEqual({ ok: false, status: 409, message: "That piece isn't on sale yet." });
  });
});
