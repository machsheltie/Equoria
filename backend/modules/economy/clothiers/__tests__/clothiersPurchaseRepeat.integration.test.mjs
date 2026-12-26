/**
 * Bridleway Clothiers never charges twice for the same purchase (Equoria-e31ko.18).
 *
 * The page names each purchase with a key. The server keeps a mark of it on the player's own
 * ledger row, looked up under her User row lock, so a repeat is answered "bought" and writes
 * nothing. Real database, real ledger, real grant seam, no mocks. Nothing is on sale yet, so
 * a storefront fixture puts two real pieces on sale; it changes only the sale switch.
 *
 * Overlaps are forced, never hoped for: a third connection holds the player's row until both
 * purchases are seen queued behind it in the database.
 *
 * Contract changed by Equoria-dhwh1 (a button charges only the price it shows). Old: a purchase
 * sent no price. New: it sends the price shown, or it is refused. Only that input was added here.
 */

import { describe, it, expect, afterAll, beforeAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import express from 'express';
import request from 'supertest';
import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { InsufficientFundsError } from '../../services/financialLedgerService.mjs';
import * as storefrontModule from '../services/clothiersStorefront.mjs';
import { buyClothiersPiece, purchaseClothiersPiece } from '../controllers/clothiersPurchase.mjs';

const { clothiersStorefront } = storefrontModule;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

const onSale = {
  ...clothiersStorefront,
  pieces: clothiersStorefront.pieces.map((piece, index) => (index < 2 ? { ...piece, onSale: true } : piece)),
};
const [jacket, shirt] = clothiersStorefront.pieces;
const [navy, black] = jacket.colors;
const keyFor = (item, color) => `first:${item}:${color}`;
const navyJacket = { item: jacket.item, color: navy };
const navyJacketKey = keyFor(jacket.item, navy);

async function makePlayer(label, money = 2000) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-clothiersrepeat-${label}-${suffix}@test.com`,
      username: `TestFixture-clothrep-${label}-${suffix}`,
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
  return user.id;
}

const buy = (userId, requestKey, piece = navyJacket) =>
  buyClothiersPiece({ userId, ...piece, price: 500, requestKey }, { storefront: onSale });

const holdPlayer = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;

/** Everything a purchase may write. */
async function booksOf(userId) {
  const { money } = await prisma.user.findUnique({
    where: { id: userId },
    select: { money: true },
  });
  const entries = await prisma.attireEntry.findMany({
    where: { userId },
    select: { itemId: true, color: true },
    orderBy: { createdAt: 'asc' },
  });
  const ledger = await prisma.userTransaction.findMany({
    where: { userId },
    select: { category: true },
    orderBy: { id: 'asc' },
  });
  return {
    money,
    pieces: entries.map(entry => `${entry.itemId}:${entry.color}`).sort(),
    ledger: ledger.map(row => row.category).sort(),
  };
}

const ledgerFor = purchases => [
  ...Array(purchases).fill('clothiersPurchase'),
  ...Array(purchases).fill('clothiersPurchaseBurn'),
];
const navyJacketEntry = `${jacket.item}:${navy}`;
const boughtOnce = money => ({ money, pieces: [navyJacketEntry], ledger: ledgerFor(1) });
const sold = remainingMoney => ({ ok: true, ...navyJacket, cost: 500, remainingMoney });

/** The real handler on a real port, for a signed-in player, with pieces on sale. */
const handled = [];
let server;
beforeAll(async () => {
  const shop = express();
  shop.use(express.json());
  shop.post('/purchase', (req, res, next) => {
    req.user = { id: req.get('X-Fixture-Player') };
    const run = purchaseClothiersPiece(req, res, next, { storefront: onSale });
    handled.push(run);
  });
  shop.use((error, _req, res, _next) => {
    res.status(error.statusCode ?? 500).json({ success: false, message: error.message });
  });
  server = shop.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
});

afterAll(async () => {
  await new Promise(resolve => server.close(resolve));
  await barrierClient.$disconnect();
  await cleanup.run();
}, 30_000);

/** One POST on its own socket; `drop()` cuts the connection. */
function send(userId, requestKey, piece = navyJacket) {
  const body = JSON.stringify({ ...piece, price: 500 });
  const req = http.request({
    host: '127.0.0.1',
    port: server.address().port,
    path: '/purchase',
    method: 'POST',
    agent: false,
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      'X-Fixture-Player': userId,
      ...(requestKey === undefined ? {} : { 'Idempotency-Key': requestKey }),
    },
  });
  const answer = new Promise(resolve => {
    req.on('error', () => resolve('no answer'));
    req.on('response', res => {
      let text = '';
      res.on('data', chunk => {
        text += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
    });
  });
  req.end(body);
  return { answer, drop: () => req.destroy() };
}

describe('the same purchase sent twice', () => {
  it('one after the other: one charge, one piece, and the repeat is answered as bought', async () => {
    const player = await makePlayer('inturn');
    expect(await buy(player, navyJacketKey)).toEqual(sold(1500));
    expect(await buy(player, navyJacketKey)).toEqual(sold(1500));
    expect(await booksOf(player)).toEqual(boughtOnce(1500));
  });

  it('at once, both held at the player row until both are queued: one charge, one piece', async () => {
    const player = await makePlayer('atonce');
    const press = () => buy(player, navyJacketKey);
    const answers = await raceBehindLock(barrierClient, holdPlayer(player), [press, press]);
    expect(answers).toEqual([sold(1500), sold(1500)]);
    expect(await booksOf(player)).toEqual(boughtOnce(1500));
  });

  it('with coins for only one: the repeat is bought, not "not enough EQ"', async () => {
    const player = await makePlayer('exact', 500);
    await buy(player, navyJacketKey);
    expect(await buy(player, navyJacketKey)).toEqual(sold(0));
    expect(await booksOf(player)).toEqual(boughtOnce(0));
  });

  it('answers with the coins she has now, not the coins she had then', async () => {
    const player = await makePlayer('coinsnow');
    await buy(player, navyJacketKey);
    await prisma.user.update({ where: { id: player }, data: { money: 1234 } });
    expect(await buy(player, navyJacketKey)).toEqual(sold(1234));
  });

  it('after the connection dropped while the first was still saving: one charge, one piece', async () => {
    const player = await makePlayer('dropped');
    handled.length = 0;
    const barrier = await holdLock(barrierClient, holdPlayer(player));
    let second;
    try {
      const first = send(player, navyJacketKey);
      await barrier.waitForQueued(1);
      first.drop();
      expect(await first.answer).toBe('no answer');
      second = send(player, navyJacketKey);
      await barrier.waitForQueued(2);
    } finally {
      await barrier.release();
    }
    const { status, body } = await second.answer;
    await Promise.all(handled);
    expect(handled).toHaveLength(2);
    expect(status).toBe(200);
    expect(body.data).toEqual({ ...navyJacket, cost: 500, remainingMoney: 1500 });
    expect(await booksOf(player)).toEqual(boughtOnce(1500));
  });
});

describe('purchases that are not the same one', () => {
  it('two different keys are two purchases, in turn and at once', async () => {
    const player = await makePlayer('separate', 3000);
    await buy(player, 'one');
    await buy(player, 'two');
    expect((await booksOf(player)).money).toBe(2000);
    await raceBehindLock(barrierClient, holdPlayer(player), [() => buy(player, 'three'), () => buy(player, 'four')]);
    expect(await booksOf(player)).toEqual({
      money: 1000,
      pieces: Array(4).fill(navyJacketEntry),
      ledger: ledgerFor(4),
    });
  });

  it('a key reused for another color or another piece buys that piece', async () => {
    const player = await makePlayer('reused');
    const shirtColor = shirt.colors[0];
    await buy(player, 'reused');
    await buy(player, 'reused', { item: jacket.item, color: black });
    await buy(player, 'reused', { item: shirt.item, color: shirtColor });
    expect(await booksOf(player)).toEqual({
      money: 500,
      pieces: [navyJacketEntry, `${jacket.item}:${black}`, `${shirt.item}:${shirtColor}`].sort(),
      ledger: ledgerFor(3),
    });
  });

  it('two players with the same key each buy their own', async () => {
    const [ada, bea] = [await makePlayer('ada'), await makePlayer('bea')];
    await buy(ada, navyJacketKey);
    expect(await buy(bea, navyJacketKey)).toEqual(sold(1500));
    expect(await booksOf(ada)).toEqual(boughtOnce(1500));
    expect(await booksOf(bea)).toEqual(boughtOnce(1500));
  });

  it('a purchase refused for too few coins is not remembered: it sells once she has them', async () => {
    const player = await makePlayer('poor', 499);
    await expect(buy(player, navyJacketKey)).rejects.toBeInstanceOf(InsufficientFundsError);
    expect(await booksOf(player)).toEqual({ money: 499, pieces: [], ledger: [] });
    await prisma.user.update({ where: { id: player }, data: { money: 600 } });
    expect(await buy(player, navyJacketKey)).toEqual(sold(100));
    expect(await booksOf(player)).toEqual(boughtOnce(100));
  });
});

describe('after the piece left sale (Equoria-lfmj1)', () => {
  // The real storefront, where nothing is on sale, on the real handler.
  const closed = express();
  closed.use(express.json());
  closed.post('/purchase', (req, res, next) => {
    req.user = { id: req.get('X-Fixture-Player') };
    return purchaseClothiersPiece(req, res, next);
  });
  const press = (userId, requestKey, piece = navyJacket) => {
    const sending = request(closed).post('/purchase').set('X-Fixture-Player', userId);
    if (requestKey !== undefined) {
      sending.set('Idempotency-Key', requestKey);
    }
    return sending.send({ ...piece, price: 500 });
  };
  const notOnSale = { success: false, message: "That piece isn't on sale yet." };

  it('a repeat of a paid purchase is answered as bought, and nothing is written', async () => {
    const player = await makePlayer('leftsale');
    await buy(player, navyJacketKey);
    const { status, body } = await press(player, navyJacketKey);
    expect({ status, body }).toEqual({
      status: 200,
      body: {
        success: true,
        message: 'Bought',
        data: { ...navyJacket, cost: 500, remainingMoney: 1500 },
      },
    });
    expect(await booksOf(player)).toEqual(boughtOnce(1500));
  });

  it.each([
    ['a new key', 'another', navyJacket],
    ['no key', undefined, navyJacket],
    ['a key over 100 characters', 'k'.repeat(101), navyJacket],
    ['the paid key for another color', navyJacketKey, { item: jacket.item, color: black }],
  ])('%s is refused as not on sale, uncharged', async (_label, requestKey, piece) => {
    const player = await makePlayer('stilloff');
    await buy(player, navyJacketKey);
    const { status, body } = await press(player, requestKey, piece);
    expect({ status, body }).toEqual({ status: 409, body: notOnSale });
    expect(await booksOf(player)).toEqual(boughtOnce(1500));
  });

  it("another player's paid key does not open the shop, and an unknown piece stays unknown", async () => {
    const [ada, bea] = [await makePlayer('adaoff'), await makePlayer('beaoff')];
    await buy(ada, navyJacketKey);
    expect((await press(bea, navyJacketKey)).body).toEqual(notOnSale);
    expect((await press(ada, navyJacketKey, { item: 'zzzz99', color: navy })).status).toBe(404);
    expect(await booksOf(bea)).toEqual({ money: 2000, pieces: [], ledger: [] });
  });
});

describe('what the server asks for and what it keeps', () => {
  it.each([
    ['no key', undefined],
    ['an empty key', ''],
    ['a key over 100 characters', 'k'.repeat(101)],
  ])('refuses a purchase with %s and writes nothing', async (_label, requestKey) => {
    const player = await makePlayer('nokey');
    const { status, body } = await send(player, requestKey).answer;
    expect(status).toBe(428);
    expect(body).toEqual({ success: false, message: 'Reload the page and try again.' });
    expect(await booksOf(player)).toEqual({ money: 2000, pieces: [], ledger: [] });
  });

  it('accepts plain text of 1 to 100 characters as a key, and nothing else', () => {
    const { requestKeyRefusal } = storefrontModule;
    for (const key of ['k', navyJacketKey, 'k'.repeat(100)]) {
      expect(requestKeyRefusal(key)).toBeNull();
    }
    for (const key of [undefined, null, '', 'k'.repeat(101), 7, ['k']]) {
      expect(requestKeyRefusal(key)).toMatchObject({ status: 428 });
    }
  });

  it('says what a piece costs when coins are short, and what is not sold, before asking for a key', async () => {
    const player = await makePlayer('order', 10);
    const short = await send(player, navyJacketKey).answer;
    expect(short.status).toBe(400);
    expect(short.body.message).toBe('Not enough EQ. Each piece costs 500 EQ.');
    const notSold = await send(player, undefined, { item: 'zzzz99', color: navy }).answer;
    expect(notSold.status).toBe(404);
  });

  it('keeps only a mark on her own ledger row: no piece, color or key', async () => {
    const player = await makePlayer('mark');
    await buy(player, navyJacketKey);
    const rows = await prisma.userTransaction.findMany({
      where: { userId: player },
      select: { category: true, metadata: true },
    });
    const own = rows.find(row => row.category === 'clothiersPurchase');
    expect(own.metadata).toEqual({ purchaseMark: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(rows)).not.toMatch(new RegExp(`${jacket.item}|${navy}|first:`));
  });

  it('a page on an allowed other origin may send the key', async () => {
    const res = await request(app)
      .options('/api/v1/bridleway-clothiers/purchase')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'idempotency-key');
    expect(res.headers['access-control-allow-headers']).toMatch(/(^|,)Idempotency-Key(,|$)/);
  });
});
