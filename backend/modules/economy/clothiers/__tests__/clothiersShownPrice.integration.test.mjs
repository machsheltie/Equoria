/**
 * Bridleway Clothiers charges only the price the pressed button showed (Equoria-dhwh1).
 *
 * The request carries `price`. Inside the purchase transaction the server compares it with
 * the price now; a missing or different one is refused as `priceChanged` with nothing
 * charged and nothing granted. A repeat of a purchase already paid is still "bought",
 * whatever price it carries. Real database, real handler, real ledger, real grant seam, no
 * mocks. Nothing is on sale yet, so storefront fixtures put two real pieces on sale and, for
 * a changed price, raise the price to 600.
 *
 * Overlaps are forced, never hoped for: a third connection holds the player's row until each
 * purchase is seen queued behind it, one after the other, so the order they run in is known.
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import express from 'express';
import request from 'supertest';
// Fills the shop's grant port, as the running app does.
import '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { clothiersStorefront } from '../services/clothiersStorefront.mjs';
import { purchaseClothiersPiece } from '../controllers/clothiersPurchase.mjs';

const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

const [jacket, , breeches] = clothiersStorefront.pieces;
const [navy] = jacket.colors;
const navyJacket = { item: jacket.item, color: navy };
const purchaseKey = `first:${jacket.item}:${navy}`;

/** The real handler for a signed-in player, with two pieces on sale at `price`. */
function shopAt(price) {
  const storefront = {
    price,
    pieces: clothiersStorefront.pieces.map((piece, index) => (index < 2 ? { ...piece, onSale: true } : piece)),
  };
  const shop = express();
  shop.use(express.json());
  shop.post('/purchase', (req, res, next) => {
    req.user = { id: req.get('X-Fixture-Player') };
    return purchaseClothiersPiece(req, res, next, { storefront });
  });
  shop.use((error, _req, res, _next) => {
    res.status(error.statusCode ?? 500).json({ success: false, message: error.message });
  });
  return shop;
}
const shop500 = shopAt(500);
const shop600 = shopAt(600);

async function makePlayer(label, money = 2000) {
  const suffix = randomBytes(6).toString('hex');
  const user = await prisma.user.create({
    data: {
      email: `testfixture-clothiersprice-${label}-${suffix}@test.com`,
      username: `TestFixture-clothprice-${label}-${suffix}`,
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

/** One press of Buy. `shown` is what the button said; an empty object sends no price. */
const press = (shop, userId, shown, { piece = navyJacket, key = purchaseKey } = {}) => {
  const sending = request(shop).post('/purchase').set('X-Fixture-Player', userId);
  if (key !== null) {
    sending.set('Idempotency-Key', key);
  }
  return sending.send({ ...piece, ...shown });
};

/** Everything a purchase may write. */
async function booksOf(userId) {
  const { money } = await prisma.user.findUnique({ where: { id: userId }, select: { money: true } });
  const entries = await prisma.attireEntry.findMany({ where: { userId }, select: { itemId: true, color: true } });
  const ledger = await prisma.userTransaction.findMany({
    where: { userId },
    select: { category: true, amount: true },
  });
  return {
    money,
    pieces: entries.map(entry => `${entry.itemId}:${entry.color}`),
    ledger: ledger.map(row => `${row.category} ${row.amount}`).sort(),
  };
}

const untouched = money => ({ money, pieces: [], ledger: [] });
const boughtOnce = (money, paid) => ({
  money,
  pieces: [`${jacket.item}:${navy}`],
  ledger: [`clothiersPurchase ${paid}`, `clothiersPurchaseBurn ${paid}`],
});

const priceChanged = currentPrice => ({
  success: false,
  message: 'The price changed. The button shows the new price.',
  data: { code: 'priceChanged', currentPrice },
});
const bought = (cost, remainingMoney) => ({
  success: true,
  message: 'Bought',
  data: { ...navyJacket, cost, remainingMoney },
});

function expectAnswer(res, status, body) {
  expect({ status: res.status, body: res.body }).toEqual({ status, body });
}

afterAll(async () => {
  await barrierClient.$disconnect();
  await cleanup.run();
}, 30_000);

describe('a price that is not the one charged now', () => {
  it.each([
    ['lower', { price: 499 }],
    ['higher', { price: 501 }],
    ['text', { price: '500' }],
    ['missing', {}],
    ['null', { price: null }],
  ])('%s: refused with the price now; no coins, piece or ledger row', async (label, shown) => {
    const player = await makePlayer(label);
    expectAnswer(await press(shop500, player, shown), 409, priceChanged(500));
    expect(await booksOf(player)).toEqual(untouched(2000));
  });

  it('the price went up after she saw it: the old price is refused, the new one buys', async () => {
    const player = await makePlayer('raised');
    expectAnswer(await press(shop600, player, { price: 500 }), 409, priceChanged(600));
    expect(await booksOf(player)).toEqual(untouched(2000));
    expectAnswer(await press(shop600, player, { price: 600 }), 200, bought(600, 1400));
    expect(await booksOf(player)).toEqual(boughtOnce(1400, 600));
  });

  it('is named before too few coins: the button must show the new price first', async () => {
    const player = await makePlayer('poor', 499);
    expectAnswer(await press(shop500, player, { price: 400 }), 409, priceChanged(500));
    expect(await booksOf(player)).toEqual(untouched(499));
  });
});

describe('what stays as it was', () => {
  it('an unchanged price buys', async () => {
    const player = await makePlayer('same');
    expectAnswer(await press(shop500, player, { price: 500 }), 200, bought(500, 1500));
    expect(await booksOf(player)).toEqual(boughtOnce(1500, 500));
  });

  it('a repeat of a paid purchase is bought with no price, an old price or the new one, and charged once', async () => {
    const player = await makePlayer('repeat');
    await press(shop500, player, { price: 500 });
    for (const shown of [{}, { price: 500 }, { price: 600 }]) {
      expectAnswer(await press(shop600, player, shown), 200, bought(500, 1500));
    }
    expect(await booksOf(player)).toEqual(boughtOnce(1500, 500));
  });

  it('too few coins at the right price is still "Not enough EQ"', async () => {
    const player = await makePlayer('short', 499);
    expectAnswer(await press(shop500, player, { price: 500 }), 400, {
      success: false,
      message: 'Not enough EQ. Each piece costs 500 EQ.',
    });
  });

  it('a piece not on sale, and a purchase with no key, keep their own refusals', async () => {
    const player = await makePlayer('order');
    const notOnSale = { item: breeches.item, color: breeches.colors[0] };
    expectAnswer(await press(shop500, player, { price: 1 }, { piece: notOnSale }), 409, {
      success: false,
      message: "That piece isn't on sale yet.",
    });
    expectAnswer(await press(shop500, player, { price: 1 }, { key: null }), 428, {
      success: false,
      message: 'Reload the page and try again.',
    });
    expect(await booksOf(player)).toEqual(untouched(2000));
  });
});

describe('two presses of the same purchase at once, one with the old price', () => {
  /** Queues the presses behind the held player row one after the other, then lets them run. */
  async function inOrder(player, presses) {
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player} FOR NO KEY UPDATE`,
    );
    const answers = [];
    try {
      for (const send of presses) {
        answers.push(Promise.resolve(send()));
        await barrier.waitForQueued(answers.length);
      }
    } finally {
      await barrier.release();
    }
    return Promise.all(answers);
  }

  it('the old price first: it is refused, and the new price buys once', async () => {
    const player = await makePlayer('oldfirst');
    const [old, now] = await inOrder(player, [
      () => press(shop600, player, { price: 500 }),
      () => press(shop600, player, { price: 600 }),
    ]);
    expectAnswer(old, 409, priceChanged(600));
    expectAnswer(now, 200, bought(600, 1400));
    expect(await booksOf(player)).toEqual(boughtOnce(1400, 600));
  });

  it('the new price first: it buys, and the old price is answered as that same purchase', async () => {
    const player = await makePlayer('newfirst');
    const [now, old] = await inOrder(player, [
      () => press(shop600, player, { price: 600 }),
      () => press(shop600, player, { price: 500 }),
    ]);
    expectAnswer(now, 200, bought(600, 1400));
    expectAnswer(old, 200, bought(600, 1400));
    expect(await booksOf(player)).toEqual(boughtOnce(1400, 600));
  });

  it('both with the old price: both refused, nothing charged', async () => {
    const player = await makePlayer('bothold');
    const old = () => press(shop600, player, { price: 500 });
    for (const answer of await inOrder(player, [old, old])) {
      expectAnswer(answer, 409, priceChanged(600));
    }
    expect(await booksOf(player)).toEqual(untouched(2000));
  });
});
