/**
 * The Herbalists' goods on the Feed Shop's shelf at their set prices (Equoria-t4ekc.2; owner
 * rulings Q-DESK-957, 963, 970, 971, 998 to 1000, all A), through the real routes: sign-in, CSRF,
 * handler and database. The same things at the same moment are in herbShelfRace. This file's good
 * is the Golden Oat Tonic, 35 EQ.
 */

import { describe, it, expect, beforeAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { answer, craftedRecord, shelfPlayers, shelvesPath } from './helpers/shelfPlayers.mjs';

const goodId = 'goldenOatTonic';
const goodName = 'Golden Oat Tonic';
const setPrice = 35;
const line = 'Given with a feeding, it makes a stat gain a little likelier that time.';
const { player, stock, clearShelf, cleanUp, rows } = shelfPlayers(goodId);
const done = { status: 200, code: undefined };
const pieceGone = { status: 409, code: 'pieceGone' };
const goodGone = { status: 404, code: 'goodGone' };
const withoutId = ({ id: _id, craftedAt: _craftedAt, ...record }) => record;

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);

/** Everything a listing or a sale could change, for each player. */
const everything = (...players) =>
  Promise.all(
    players.map(async one => ({
      money: await one.moneyNow(),
      settings: await one.settingsNow(),
      pieces: await one.pieces(),
      ledger: await one.ledger(),
      notices: await one.notices(),
    })),
  );

/** Makes `one` a working Herbalist. The job is still closed, so its rows are written directly. */
async function becomeHerbalist(one) {
  await prisma.premiumMembership.create({
    data: {
      userId: one.id,
      level: 1,
      monthsGiven: 1,
      startsAt: new Date('2026-06-01T04:00:00Z'),
      endsAt: new Date('2036-06-01T04:00:00Z'),
    },
  });
  await prisma.playerJob.create({
    data: { userId: one.id, job: 'herbalist', pickedAt: new Date() },
  });
}

const tonicPlants = { rosehip: 1, oatSheaf: 2, honey: 1 };

/** A Herbalist with 1000 EQ who has just made one tonic for 12 EQ, and its record. */
async function herbalistWithTonic() {
  const maker = await player({ settings: { herbPlants: tonicPlants } });
  await becomeHerbalist(maker);
  const made = await maker.post('/api/v1/herbalist/make', {
    itemId: goodId,
    have: tonicPlants,
    price: 12,
  });
  expect(made.status).toBe(200);
  return { maker, tonic: made.body.data.item };
}

describe('reading the Feed Shop shelf', () => {
  it('shows all five goods in order at their prices, also before anyone has made one', async () => {
    const { shelves, shelf, sellable } = await (await player()).feedShop();

    expect(shelves.map(good => [good.name, good.setPrice, good.description])).toEqual([
      ['Sweet Clover Bundle', 15, 'Given with a feeding, it lifts a hungry horse two steps instead of one.'],
      ['Rosehip Treat', 12, 'A treat from your hand: +2 bond, on top of grooming.'],
      ['Raspberry Leaf Blend', 20, "For a mare in foal. That day's feeding does more for her foal."],
      [goodName, setPrice, line],
      ["Mare's Gold Mash", 50, 'For a mare in foal. Like the Raspberry Leaf Blend, but stronger.'],
    ]);
    expect(shelf).toEqual({
      goodId,
      name: goodName,
      category: 'herb',
      categoryLabel: 'Herb',
      setPrice,
      description: line,
      count: 0,
      forSale: null,
      yours: [],
      limitReached: false,
    });
    expect(sellable).toEqual([]);
  }, 60000);

  it('each shop shows and takes its own goods only', async () => {
    const tonic = craftedRecord(goodId);
    const halter = craftedRecord('crafted-basic-halter');
    const seller = await player({ inventory: [halter, tonic] });
    await stock(seller, [setPrice]);

    const [feedShop, tackShop] = [await seller.feedShop(), await seller.tackShop()];

    expect(feedShop.sellable).toEqual([
      {
        inventoryItemId: tonic.id,
        goodId,
        name: goodName,
        category: 'herb',
        categoryLabel: 'Herb',
        setPrice,
        worn: false,
      },
    ]);
    expect(feedShop.shelves).toHaveLength(5);
    expect(tackShop.sellable.map(piece => piece.inventoryItemId)).toEqual([halter.id]);
    expect(tackShop.sellable[0]).not.toHaveProperty('setPrice');
    expect(tackShop.shelves.filter(good => good.category === 'herb')).toEqual([]);
  }, 60000);

  it('offers the one listed first, never your own, and never says who is selling', async () => {
    const [seller, other, visitor] = [await player(), await player(), await player()];
    const listedAt = day => ({ listedAt: new Date(`2026-12-${day}T12:00:00Z`) });
    const [later] = await stock(seller, [setPrice], listedAt('12'));
    const [earlier] = await stock(other, [setPrice], { ...listedAt('11'), origin: 'playerShop' });

    const { res, shelf } = await visitor.feedShop();
    expect(shelf).toMatchObject({
      count: 2,
      forSale: { pieceId: earlier.id, price: setPrice },
      yours: [],
    });
    expect((await other.feedShop()).shelf).toMatchObject({
      forSale: { pieceId: later.id, price: setPrice },
      yours: [{ pieceId: earlier.id, price: setPrice }],
    });
    for (const one of [seller, other]) {
      for (const secret of [one.id, one.username, one.email, 'playerShop', 'listedAt']) {
        expect(res.text).not.toContain(secret);
      }
    }
  }, 60000);

  it('is not read without signing in', async () => {
    const res = await request(app).get(`${shelvesPath}/feed-shop`).set('Origin', 'http://localhost:3000');
    expect(res.status).toBe(401);
  }, 60000);
});

describe('putting an herb on the shelf', () => {
  it('whatever price is sent, or none, it is on sale at the set price', async () => {
    const prices = [1, 9999999, 'x', null, undefined, -5, 2.5, { price: 1 }];
    const inventory = prices.map(() => craftedRecord(goodId));
    const seller = await player({ inventory });

    for (const [index, price] of prices.entries()) {
      const res = await seller.list(inventory[index].id, price);
      expect({ sent: price, ...answer(res) }).toEqual({ sent: price, ...done });
      expect(res.body.data).toEqual({ pieceId: expect.any(String), goodId, price: setPrice });
    }

    expect((await seller.pieces()).map(piece => piece.price)).toEqual(prices.map(() => setPrice));
    expect(await seller.inventoryNow()).toEqual([]);
    // Listing moves no coins.
    expect([await seller.moneyNow(), await seller.ledger()]).toEqual([1000, []]);
  }, 60000);

  it('tack still needs a price, and stays in the inventory without one', async () => {
    const halter = craftedRecord('crafted-basic-halter');
    const seller = await player({ inventory: [halter] });

    const refused = { status: 400, code: 'priceOutOfRange' };
    expect(answer(await seller.list(halter.id, undefined))).toEqual(refused);
    expect(await seller.inventoryNow()).toEqual([halter]);
  }, 60000);

  it('the 21st is refused and kept; another player still lists', async () => {
    const [mine, theirs] = [craftedRecord(goodId), craftedRecord(goodId)];
    const [full, other] = [await player({ inventory: [mine] }), await player({ inventory: [theirs] })];
    await stock(full, Array(20).fill(setPrice));
    expect((await full.feedShop()).shelf.limitReached).toBe(true);

    expect(answer(await full.list(mine.id))).toEqual({ status: 409, code: 'shelfFull' });

    expect(await full.pieces()).toHaveLength(20);
    expect(await full.inventoryNow()).toEqual([mine]);
    expect(answer(await other.list(theirs.id))).toEqual(done);
  }, 60000);

  it("the same request again, and another player's herb, are refused", async () => {
    const tonic = craftedRecord(goodId);
    const [seller, stranger] = [await player({ inventory: [tonic] }), await player()];

    expect(answer(await stranger.list(tonic.id))).toEqual(goodGone);
    expect(answer(await seller.list(tonic.id))).toEqual(done);
    expect(answer(await seller.list(tonic.id))).toEqual(goodGone);

    expect(await seller.pieces()).toHaveLength(1);
    expect(await stranger.pieces()).toEqual([]);
  }, 60000);
});

describe('a Herbalist makes one, lists it and takes it back', () => {
  it('it comes back once, the same as a fresh one', async () => {
    const { maker, tonic } = await herbalistWithTonic();
    const { pieceId } = (await maker.list(tonic.id)).body.data;
    expect(await maker.inventoryNow()).toEqual([]);

    const res = await maker.takeBack(pieceId);

    expect(answer(res)).toEqual(done);
    const [back, ...more] = await maker.inventoryNow();
    expect(more).toEqual([]);
    expect(withoutId(back)).toEqual(withoutId(tonic));
    expect(res.body.data).toEqual({ goodId, inventoryItemId: back.id });
    expect(await maker.pieces()).toEqual([]);

    expect(answer(await maker.takeBack(pieceId))).toEqual(pieceGone);
    expect(answer(await maker.list(tonic.id))).toEqual(goodGone);
    expect(await maker.inventoryNow()).toEqual([back]);
    // Only the 12 EQ for making it has left the purse.
    expect(await maker.moneyNow()).toBe(988);
  }, 60000);

  it.each([
    ['the job', maker => prisma.playerJob.update({ where: { userId: maker.id }, data: { job: 'farrier' } })],
    [
      'Premium',
      maker =>
        prisma.premiumMembership.update({
          where: { userId: maker.id },
          data: { endsAt: new Date('2026-07-01T04:00:00Z') },
        }),
    ],
  ])(
    'a maker who has lost %s still lists, is paid in full and takes back',
    async (_label, lose) => {
      const { maker, tonic } = await herbalistWithTonic();
      const { inventory } = await maker.settingsNow();
      const second = craftedRecord(goodId);
      await prisma.user.update({
        where: { id: maker.id },
        data: { settings: { inventory: [...inventory, second] } },
      });
      const buyer = await player();
      const { pieceId } = (await maker.list(tonic.id)).body.data;

      await lose(maker);
      const making = await maker.post('/api/v1/herbalist/make', {
        itemId: goodId,
        have: tonicPlants,
        price: 12,
      });
      expect(answer(making)).toEqual({ status: 403, code: 'notHerbalist' });

      expect(answer(await buyer.buy(pieceId))).toEqual(done);
      expect([await buyer.moneyNow(), await maker.moneyNow()]).toEqual([965, 988 + 35]);
      const listed = await maker.list(second.id);
      expect(answer(listed)).toEqual(done);
      expect(answer(await maker.takeBack(listed.body.data.pieceId))).toEqual(done);
      expect((await maker.inventoryNow()).map(withoutId)).toEqual([withoutId(second)]);
    },
    60000,
  );
});

describe('buying an herb', () => {
  it('its whole price goes from the buyer to the seller, and the herb to the buyer', async () => {
    const [seller, buyer] = [await player({ money: 50 }), await player({ money: 100 })];
    const [piece] = await stock(seller, [setPrice], { origin: 'crafted' });

    // A price in the request changes nothing.
    const res = await buyer.buy(piece.id, { price: 1 });

    expect(answer(res)).toEqual(done);
    expect([await buyer.moneyNow(), await seller.moneyNow()]).toEqual([65, 85]);
    const [record, ...more] = await buyer.inventoryNow();
    expect(more).toEqual([]);
    expect(record).toEqual({
      id: expect.stringContaining('shelf-'),
      itemId: goodId,
      category: 'herb',
      name: goodName,
      quantity: 1,
      origin: 'playerShop',
      equippedToHorseId: null,
      equippedToHorseName: null,
    });
    expect(res.body.data).toEqual({ goodId, inventoryItemId: record.id });
    expect(await seller.pieces()).toEqual([]);

    // One coin row each. A fee would be another, for the game's side of it.
    const coins = async one =>
      (await one.ledger()).map(({ type, amount, category, description }) => ({
        type,
        amount,
        category,
        description,
      }));
    expect(await coins(buyer)).toEqual([
      {
        type: 'debit',
        amount: setPrice,
        category: 'shopShelfPurchase',
        description: `Purchased ${goodName}`,
      },
    ]);
    expect(await coins(seller)).toEqual([
      {
        type: 'credit',
        amount: setPrice,
        category: 'shopShelfSale',
        description: `Sold ${goodName}`,
      },
    ]);
    expect(await seller.notices()).toEqual([
      {
        type: 'shopGoodSold',
        payload: { goodName, shopName: 'Feed Shop', price: setPrice },
      },
    ]);
    expect(await buyer.notices()).toEqual([]);
  }, 60000);

  it('the same request again is refused, and nothing more moves', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [setPrice, setPrice]);
    expect(answer(await buyer.buy(piece.id))).toEqual(done);
    const before = await everything(buyer, seller);

    expect(answer(await buyer.buy(piece.id))).toEqual(pieceGone);

    expect(await everything(buyer, seller)).toEqual(before);
  }, 60000);

  it('one EQ short is refused and changes nothing; the exact price is enough', async () => {
    const [seller, short, exact] = [
      await player(),
      await player({ money: setPrice - 1 }),
      await player({ money: setPrice }),
    ];
    const [piece] = await stock(seller, [setPrice]);
    const before = await everything(short, seller);

    expect(answer(await short.buy(piece.id))).toEqual({ status: 400, code: 'insufficientFunds' });

    expect(await everything(short, seller)).toEqual(before);
    expect(answer(await exact.buy(piece.id))).toEqual(done);
    expect(await exact.moneyNow()).toBe(0);
  }, 60000);

  it("the player's own is refused, and changes nothing", async () => {
    const seller = await player();
    const [piece] = await stock(seller, [setPrice]);
    const before = await everything(seller);

    expect(answer(await seller.buy(piece.id))).toEqual({ status: 400, code: 'ownPiece' });

    expect(await everything(seller)).toEqual(before);
  }, 60000);

  it('a buyer without the job sells it on at the same price; no horse can wear it', async () => {
    const [maker, second, third] = [await player(), await player(), await player()];
    const [piece] = await stock(maker, [setPrice], { origin: 'crafted' });
    const { inventoryItemId } = (await second.buy(piece.id)).body.data;
    const horse = await rows.horse({ userId: second.id, tack: {} });

    const worn = await second.post('/api/v1/inventory/equip', {
      inventoryItemId,
      horseId: horse.id,
    });
    expect(worn.status).toBe(400);
    expect((await prisma.horse.findUnique({ where: { id: horse.id } })).tack).toEqual({});

    const { pieceId, price } = (await second.list(inventoryItemId, 500)).body.data;
    expect(price).toBe(setPrice);
    expect(answer(await third.buy(pieceId))).toEqual(done);

    const money = [await maker.moneyNow(), await second.moneyNow(), await third.moneyNow()];
    expect(money).toEqual([1035, 1000, 965]);
    expect((await third.inventoryNow()).map(record => record.itemId)).toEqual([goodId]);
  }, 60000);

  it('the good stays in view, sold out, when the last one goes', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [setPrice]);
    await buyer.buy(piece.id);

    const { shelf, shelves } = await buyer.feedShop();

    expect(shelf).toMatchObject({ count: 0, forSale: null, setPrice });
    expect(shelves).toHaveLength(5);
  }, 60000);
});
