/**
 * Buying a piece another player put on a World shop shelf (Equoria-8o83w.2), through the real
 * routes: sign-in, CSRF, handler and database. The same things at the same moment are in
 * shelfPurchaseRace. This file's good is the Artisan Precision Bridle, which scores in shows.
 */

import { describe, it, expect, beforeAll, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { disciplineStandingScore } from '../../../competition/index.mjs';
import { craftingRecipes } from '../../../crafting/index.mjs';
import { homeShopNameOf, homeShopOf } from '../services/shelfRules.mjs';
import { answer, craftedRecord, shelfPlayers, shelvesPath } from './helpers/shelfPlayers.mjs';

const goodId = 'crafted-precision-bridle';
const goodName = 'Artisan Precision Bridle';
const { player, stock, clearShelf, cleanUp, rows } = shelfPlayers(goodId);
const bought = { status: 200, code: undefined };
const gone = { status: 409, code: 'pieceGone' };

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);

/** Everything a purchase could change, for both players. */
const everything = async (...players) =>
  Promise.all(
    players.map(async one => ({
      money: await one.moneyNow(),
      settings: await one.settingsNow(),
      pieces: await one.pieces(),
      ledger: await one.ledger(),
      notices: await one.notices(),
    })),
  );

const conduct = (target, kind) =>
  prisma.conductRecord.create({
    data: {
      userId: target.id,
      kind,
      reason: 'shelf test',
      issuedById: target.id,
      issuedByRole: 'admin',
      ...(kind === 'freeze' && { freezeDays: 7, endsAt: new Date(Date.now() + 7 * 86400000) }),
    },
  });

describe('buying a piece', () => {
  it('pays the seller the whole price, hands the piece over and takes it off the shelf', async () => {
    const own = craftedRecord(goodId);
    const seller = await player({ inventory: [craftedRecord(goodId)] });
    const buyer = await player({
      inventory: [own],
      settings: { craftingMaterials: { leather: 2 }, lastWeeklyClaimDate: '2026-12-20' },
    });
    const [piece, other] = await stock(seller, [300, 450], { origin: 'crafted' });
    const [settingsBefore, sellerSettings] = [await buyer.settingsNow(), await seller.settingsNow()];

    const res = await buyer.buy(piece.id);

    expect(res.status).toBe(200);
    const [kept, record, ...more] = await buyer.inventoryNow();
    expect(more).toEqual([]);
    expect(kept).toEqual(own);
    expect(record).toEqual({
      id: expect.stringContaining('shelf-'),
      itemId: goodId,
      category: 'bridle',
      name: goodName,
      bonus: expect.stringContaining('Dressage'),
      isCosmetic: false,
      quantity: 1,
      origin: 'playerShop',
      equippedToHorseId: null,
      equippedToHorseName: null,
    });
    expect(res.body).toEqual({ success: true, data: { goodId, inventoryItemId: record.id } });
    // Nothing else of either player's changed.
    expect({ ...(await buyer.settingsNow()), inventory: [] }).toEqual({ ...settingsBefore, inventory: [] });
    expect(await seller.settingsNow()).toEqual(sellerSettings);
    expect(await seller.pieces()).toEqual([other]);
  }, 60000);

  it('moves exactly the price: one coin row for each player, and nothing to the game', async () => {
    const [seller, buyer] = [await player({ money: 50 }), await player({ money: 1000 })];
    const [piece] = await stock(seller, [300]);

    expect(answer(await buyer.buy(piece.id))).toEqual(bought);

    expect([await buyer.moneyNow(), await seller.moneyNow()]).toEqual([700, 350]);
    const move = { pieceId: piece.id, goodId };
    const [paid, ...morePaid] = await buyer.ledger();
    const [earned, ...moreEarned] = await seller.ledger();
    // A fee would be another row here, for the game's side of it.
    expect([morePaid, moreEarned]).toEqual([[], []]);
    expect(paid).toMatchObject({
      type: 'debit',
      amount: 300,
      balanceAfter: 700,
      category: 'shopShelfPurchase',
      description: `Purchased ${goodName}`,
      metadata: { ...move, counterpartyId: seller.id },
    });
    expect(earned).toMatchObject({
      type: 'credit',
      amount: 300,
      balanceAfter: 350,
      category: 'shopShelfSale',
      description: `Sold ${goodName}`,
      metadata: { ...move, counterpartyId: buyer.id },
    });
  }, 60000);

  it('tells the seller once, in words, and not who bought it; the buyer gets no notice', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);

    await buyer.buy(piece.id);
    expect(answer(await buyer.buy(piece.id))).toEqual(gone);

    expect(await seller.notices()).toEqual([
      { type: 'shopGoodSold', payload: { goodName, shopName: 'Tack Shop', price: 300 } },
    ]);
    expect(await buyer.notices()).toEqual([]);
  }, 60000);

  it("neither the answer nor either player's coin history says who the other is", async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300], { origin: 'crafted' });
    const res = await buyer.buy(piece.id);
    const history = async one => {
      const page = await one.get('/api/v1/users/transactions');
      expect(page.status).toBe(200);
      return page;
    };
    const [buyerPage, sellerPage] = [await history(buyer), await history(seller)];

    for (const page of [buyerPage, sellerPage]) {
      expect(page.body.data.transactions.map(row => row.metadata)).toEqual([{ pieceId: piece.id, goodId }]);
    }
    for (const secret of [seller.id, seller.username, seller.email]) {
      expect(res.text).not.toContain(secret);
      expect(buyerPage.text).not.toContain(secret);
    }
    for (const secret of [buyer.id, buyer.username, buyer.email]) {
      expect(sellerPage.text).not.toContain(secret);
    }
  }, 60000);

  it('the bridle goes on a horse and scores like any other crafted bridle', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const horse = await rows.horse({ userId: buyer.id, tack: {} });
    const { inventoryItemId } = (await buyer.buy(piece.id)).body.data;

    const worn = await buyer.post('/api/v1/inventory/equip', { inventoryItemId, horseId: horse.id });

    expect(worn.status).toBe(200);
    const ridden = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(ridden.tack).toEqual({ bridle: goodId });
    const bare = disciplineStandingScore({ ...ridden, tack: {} }, 'Dressage');
    expect(disciplineStandingScore(ridden, 'Dressage') - bare).toBe(5);
  }, 60000);

  it('whoever buys a piece may sell it on', async () => {
    const [maker, second, third] = [await player(), await player(), await player()];
    const [piece] = await stock(maker, [300], { origin: 'crafted' });
    const { inventoryItemId } = (await second.buy(piece.id)).body.data;
    const { pieceId } = (await second.list(inventoryItemId, 500)).body.data;

    expect(answer(await third.buy(pieceId))).toEqual(bought);

    // The first maker is paid once, for the first sale only.
    const money = [await maker.moneyNow(), await second.moneyNow(), await third.moneyNow()];
    expect(money).toEqual([1300, 1200, 500]);
    expect((await third.inventoryNow()).map(record => record.origin)).toEqual(['playerShop']);
  }, 60000);
});

describe('the price on the button', () => {
  it('300 is offered first, then 450, and the good stays in view when both are sold', async () => {
    const [seller, buyer] = [await player(), await player()];
    await stock(seller, [450, 300]);
    const offered = async () => (await buyer.tackShop()).shelf.forSale;

    for (const [price, left] of [
      [300, 700],
      [450, 250],
    ]) {
      const forSale = await offered();
      expect(forSale.price).toBe(price);
      expect(answer(await buyer.buy(forSale.pieceId))).toEqual(bought);
      expect(await buyer.moneyNow()).toBe(left);
    }
    expect((await buyer.tackShop()).shelf).toMatchObject({ goodId, count: 0, forSale: null });
  }, 60000);

  it('a piece the seller has since put back at a higher price is not bought from the old button', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [shown] = await stock(seller, [300]);
    const { inventoryItemId } = (await seller.takeBack(shown.id)).body.data;
    const { pieceId } = (await seller.list(inventoryItemId, 900)).body.data;
    const before = await everything(buyer, seller);

    expect(answer(await buyer.buy(shown.id))).toEqual(gone);

    expect(await everything(buyer, seller)).toEqual(before);
    expect((await buyer.tackShop()).shelf.forSale).toEqual({ pieceId, price: 900 });
  }, 60000);

  it('a price, a player or a good in the request changes nothing: the piece says what it costs', async () => {
    const [seller, buyer, stranger] = [await player(), await player(), await player()];
    const [piece] = await stock(seller, [300]);

    const extra = { price: 1, buyerId: stranger.id, sellerId: stranger.id, goodId: 'crafted-basic-halter' };
    expect(answer(await buyer.buy(piece.id, extra))).toEqual(bought);

    const money = [await buyer.moneyNow(), await seller.moneyNow(), await stranger.moneyNow()];
    expect(money).toEqual([700, 1300, 1000]);
    expect((await buyer.inventoryNow()).map(record => record.itemId)).toEqual([goodId]);
  }, 60000);
});

describe('a refused purchase changes nothing', () => {
  it('one EQ short; the exact price is enough', async () => {
    const [seller, short, exact] = [await player(), await player({ money: 299 }), await player({ money: 300 })];
    const [piece] = await stock(seller, [300]);
    const before = await everything(short, seller);

    const res = await short.buy(piece.id);

    expect(answer(res)).toEqual({ status: 400, code: 'insufficientFunds' });
    expect(res.body.message).toBe('Not enough EQ for this piece.');
    expect(await everything(short, seller)).toEqual(before);
    expect(answer(await exact.buy(piece.id))).toEqual(bought);
    expect(await exact.moneyNow()).toBe(0);
  }, 60000);

  it("the player's own piece", async () => {
    const seller = await player();
    const [piece] = await stock(seller, [300]);
    const before = await everything(seller);

    const res = await seller.buy(piece.id);

    expect(answer(res)).toEqual({ status: 400, code: 'ownPiece' });
    expect(res.body.message).toBe('That one is yours.');
    expect(await everything(seller)).toEqual(before);
  }, 60000);

  it('a piece that was never there, and anything that is not a piece', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const before = await everything(buyer, seller);

    for (const id of [randomUUID(), undefined, null, 7, 'nothing', '\u0000', { not: 'x' }, [piece.id]]) {
      expect({ id, ...answer(await buyer.buy(id)) }).toEqual({ id, ...gone });
    }

    expect(await everything(buyer, seller)).toEqual(before);
  }, 60000);

  it("a deleted seller's piece went with the account", async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    await prisma.user.delete({ where: { id: seller.id } });
    const before = await everything(buyer);

    expect(answer(await buyer.buy(piece.id))).toEqual(gone);
    expect(await everything(buyer)).toEqual(before);
  }, 60000);

  it('a good no shop sells any more', async () => {
    const [seller, buyer] = [await player(), await player()];
    const retired = `retired-${seller.id}`;
    await prisma.shopShelf.create({ data: { goodId: retired } });
    try {
      const data = { goodId: retired, sellerId: seller.id, price: 300 };
      const piece = await prisma.shopShelfPiece.create({ data });
      const before = await everything(buyer, seller);

      expect(answer(await buyer.buy(piece.id))).toEqual(gone);

      expect(await everything(buyer, seller)).toEqual(before);
      expect(await prisma.shopShelfPiece.count({ where: { id: piece.id } })).toBe(1);
    } finally {
      await prisma.shopShelfPiece.deleteMany({ where: { goodId: retired } });
      await prisma.shopShelf.deleteMany({ where: { goodId: retired } });
    }
  }, 60000);

  it('a seller whose purse cannot hold the coins', async () => {
    const [seller, buyer] = [await player({ money: 2147483647 - 299 }), await player()];
    const [piece] = await stock(seller, [300]);
    const before = await everything(buyer, seller);

    // Equoria-itvo9 gives this refusal its own words; that nothing moves is what counts here.
    expect((await buyer.buy(piece.id)).status).toBeGreaterThanOrEqual(400);

    expect(await everything(buyer, seller)).toEqual(before);
  }, 60000);
});

describe("a player's standing", () => {
  it.each([['freeze'], ['ban']])(
    "a seller under a %s still sells, and is paid; as a buyer they're refused",
    async kind => {
      const [seller, buyer] = [await player(), await player()];
      const [piece] = await stock(seller, [300]);
      const [theirs] = await stock(buyer, [200]);
      await conduct(seller, kind);

      expect(answer(await buyer.buy(piece.id))).toEqual(bought);
      expect([await buyer.moneyNow(), await seller.moneyNow()]).toEqual([700, 1300]);

      expect((await seller.buy(theirs.id)).status).toBe(403);
      expect(await seller.moneyNow()).toBe(1300);
      expect(await buyer.pieces()).toEqual([theirs]);
    },
    60000,
  );

  it.each([
    ['the buyer blocked the seller', true],
    ['the seller blocked the buyer', false],
  ])(
    '%s: the shelf names nobody, so the sale goes through',
    async (_label, byBuyer) => {
      const [seller, buyer] = [await player(), await player()];
      const [piece] = await stock(seller, [300]);
      const [blocker, blocked] = byBuyer ? [buyer, seller] : [seller, buyer];
      await prisma.playerBlock.create({
        data: { blockerId: blocker.id, blockedId: blocked.id, kind: 'block' },
      });

      expect(answer(await buyer.buy(piece.id))).toEqual(bought);
      expect([await buyer.moneyNow(), await seller.moneyNow()]).toEqual([700, 1300]);
      expect(await seller.notices()).toHaveLength(1);
    },
    60000,
  );
});

describe('the words and the door', () => {
  it('every good a shop takes has a shop name a player can read', () => {
    const taken = craftingRecipes.filter(recipe => homeShopOf(recipe) !== null);
    expect(taken.length).toBeGreaterThan(0);
    expect([...new Set(taken.map(homeShopNameOf))]).toEqual(['Tack Shop']);
  });

  it('buying refuses both a stranger and a missing token', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const before = await everything(buyer, seller);
    const send = () => request(app).post(`${shelvesPath}/buy`).set('Origin', 'http://localhost:3000');

    expect((await send().send({ pieceId: piece.id })).status).toBe(401);
    const noToken = await send().set('Authorization', `Bearer ${buyer.token}`).send({ pieceId: piece.id });
    expect(noToken.status).toBe(403);

    expect(await everything(buyer, seller)).toEqual(before);
  }, 60000);
});
