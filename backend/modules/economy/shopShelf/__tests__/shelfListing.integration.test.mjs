/**
 * Putting a crafted piece on a World shop shelf, taking it back, and reading the shelf
 * (Equoria-8o83w.1), through the real routes: sign-in, CSRF, handler and database. The same
 * things at the same moment are in shelfListingRace. This file's good is the Handwoven Blanket.
 */

import { describe, it, expect, beforeAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import { homeShopOf } from '../services/shelfRules.mjs';
import { answer, craftedRecord, shelfPlayers, shelvesPath } from './helpers/shelfPlayers.mjs';

const goodId = 'crafted-cloth-blanket';
const { player, stock, clearShelf, cleanUp, rows } = shelfPlayers(goodId);
const withoutId = ({ id: _id, craftedAt: _craftedAt, ...record }) => record;

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);

describe('listing a piece', () => {
  it('moves it from the inventory to the shelf at the named price, and touches nothing else', async () => {
    const [piece, other] = [craftedRecord(goodId), craftedRecord(goodId)];
    const seller = await player({
      inventory: [piece, other],
      settings: { craftingMaterials: { leather: 2 }, lastWeeklyClaimDate: '2026-12-20' },
    });
    const before = await seller.settingsNow();

    const res = await seller.list(piece.id, 300);

    expect(res.status).toBe(200);
    const [row, ...more] = await seller.pieces();
    expect(more).toEqual([]);
    expect(row).toMatchObject({ goodId, sellerId: seller.id, price: 300, origin: 'crafted' });
    expect(res.body.data).toEqual({ pieceId: row.id, goodId, price: 300 });
    expect(await seller.settingsNow()).toEqual({ ...before, inventory: [other] });
    // No coin moves when a piece is only put on sale.
    expect(await prisma.userTransaction.count({ where: { userId: seller.id } })).toBe(0);
  }, 60000);

  it.each([[1], [9999999]])(
    'takes a price of %i EQ',
    async price => {
      const piece = craftedRecord(goodId);
      const seller = await player({ inventory: [piece] });
      expect((await seller.list(piece.id, price)).status).toBe(200);
      expect((await seller.pieces()).map(row => row.price)).toEqual([price]);
    },
    60000,
  );

  it('refuses every other price, and the piece stays in the inventory', async () => {
    const piece = craftedRecord(goodId);
    const seller = await player({ inventory: [piece] });
    for (const price of [0, -1, 10000000, 2.5, '300', null, undefined, true, [300], {}]) {
      const res = await seller.list(piece.id, price);
      expect({ price, ...answer(res) }).toEqual({ price, status: 400, code: 'priceOutOfRange' });
    }
    expect(await seller.pieces()).toEqual([]);
    expect(await seller.inventoryNow()).toEqual([piece]);
  }, 60000);

  it('refuses goods the shops do not take, and they stay in the inventory', async () => {
    // Shop tack marked as crafted, Glitter Spray, event tack, feed, and items no recipe makes.
    const refused = [
      { id: 'a', itemId: 'all-purpose-saddle', category: 'saddle', origin: 'crafted' },
      { id: 'b', itemId: 'glitter-spray', category: 'decorative' },
      { id: 'f', itemId: 'snowflake-parade-tack', category: 'decorative' },
      { id: 'c', itemId: 'basic', category: 'feed', quantity: 100 },
      { id: 'd', itemId: 'constructor', category: 'halter', origin: 'crafted' },
      { id: 'e', category: 'halter', origin: 'crafted' },
    ];
    const seller = await player({ inventory: refused });
    for (const { id } of refused) {
      const res = await seller.list(id, 300);
      expect({ id, ...answer(res) }).toEqual({ id, status: 400, code: 'notTakenHere' });
    }
    expect(await prisma.shopShelfPiece.count({ where: { sellerId: seller.id } })).toBe(0);
    expect(await seller.inventoryNow()).toEqual(refused);
  }, 60000);

  it('refuses a piece a horse is wearing, and the horse keeps it', async () => {
    const seller = await player();
    const horse = await rows.horse({ userId: seller.id, tack: { blanket: goodId } });
    const worn = craftedRecord(goodId, { equippedToHorseId: horse.id });
    await prisma.user.update({
      where: { id: seller.id },
      data: { settings: { inventory: [worn] } },
    });

    expect(answer(await seller.list(worn.id, 300))).toEqual({ status: 409, code: 'pieceWorn' });

    expect(await seller.pieces()).toEqual([]);
    expect(await seller.inventoryNow()).toEqual([worn]);
    const { tack } = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(tack).toEqual({ blanket: goodId });
  }, 60000);

  it("refuses another player's piece, and a piece already on the shelf", async () => {
    const piece = craftedRecord(goodId);
    const [owner, stranger] = [await player({ inventory: [piece] }), await player()];
    const gone = { status: 404, code: 'goodGone' };

    expect(answer(await stranger.list(piece.id, 300))).toEqual(gone);
    expect(await owner.inventoryNow()).toEqual([piece]);

    expect((await owner.list(piece.id, 300)).status).toBe(200);
    expect(answer(await owner.list(piece.id, 300))).toEqual(gone);
    expect(await owner.pieces()).toHaveLength(1);
    for (const notAnId of [undefined, null, 7, [piece.id], { id: piece.id }]) {
      expect(answer(await owner.list(notAnId, 300))).toEqual(gone);
    }
  }, 60000);

  it('at 20 of a good refuses that player and keeps the piece; another player still lists', async () => {
    const [mine, theirs] = [craftedRecord(goodId), craftedRecord(goodId)];
    const [full, other] = [await player({ inventory: [mine] }), await player({ inventory: [theirs] })];
    await stock(full, Array(20).fill(500));

    const res = await full.list(mine.id, 300);

    expect(answer(res)).toEqual({ status: 409, code: 'shelfFull' });
    expect(res.body.message).toBe('You already have 20 of these on the shelf.');
    expect(await full.pieces()).toHaveLength(20);
    expect(await full.inventoryNow()).toEqual([mine]);
    expect((await other.list(theirs.id, 300)).status).toBe(200);
  }, 60000);

  it('takes one of two old records that share an id, and one of a record that counts three', async () => {
    const twin = craftedRecord(goodId, { id: `1760000000000-${goodId}` });
    const pile = craftedRecord(goodId, { quantity: 3 });
    const seller = await player({ inventory: [twin, twin, pile] });

    expect((await seller.list(twin.id, 300)).status).toBe(200);
    expect(await seller.inventoryNow()).toEqual([twin, pile]);

    expect((await seller.list(pile.id, 400)).status).toBe(200);
    const [, rest, ...more] = await seller.inventoryNow();
    expect(more).toEqual([]);
    expect(rest).toEqual({ ...pile, id: expect.any(String), quantity: 2 });
    // A repeat of the same request must not sell a second one.
    expect(rest.id).not.toBe(pile.id);
    expect(await seller.pieces()).toHaveLength(2);
  }, 60000);
});

describe('two old records that share an id, one of them on a horse', () => {
  it.each([
    ['the worn one first', true],
    ['the free one first', false],
  ])(
    'the free one is listed and the horse keeps the other: %s',
    async (_label, wornFirst) => {
      const id = `1760000000000-${goodId}`;
      const seller = await player();
      const horse = await rows.horse({ userId: seller.id, tack: { blanket: goodId } });
      const free = craftedRecord(goodId, { id });
      const worn = craftedRecord(goodId, { id, equippedToHorseId: horse.id });
      const inventory = wornFirst ? [worn, free] : [free, worn];
      await prisma.user.update({ where: { id: seller.id }, data: { settings: { inventory } } });

      expect(answer(await seller.list(id, 300))).toEqual({ status: 200, code: undefined });
      expect(await seller.pieces()).toHaveLength(1);
      expect(await seller.inventoryNow()).toEqual([worn]);

      expect(answer(await seller.list(id, 300))).toEqual({ status: 409, code: 'pieceWorn' });
      expect(await seller.pieces()).toHaveLength(1);
    },
    60000,
  );
});

describe('a record that holds nothing (Equoria-pp0b6)', () => {
  const gone = { status: 404, code: 'goodGone' };

  it.each([
    ['0', 0],
    ['a negative number', -1],
    ['text', '2'],
    ['a fraction', 1.5],
    ['null', null],
    ['more than can be counted exactly', 2 ** 53],
  ])(
    'with a quantity of %s it is refused and not offered, and nothing is written',
    async (_label, quantity) => {
      const bad = craftedRecord(goodId, { quantity });
      const seller = await player({ inventory: [bad] });
      const before = await seller.settingsNow();

      expect(answer(await seller.list(bad.id, 300))).toEqual(gone);

      expect(await seller.pieces()).toEqual([]);
      expect(await seller.settingsNow()).toEqual(before);
      expect((await seller.tackShop()).sellable).toEqual([]);
    },
    60000,
  );

  it('a record with no quantity is still one piece', async () => {
    const { quantity: _quantity, ...piece } = craftedRecord(goodId);
    const seller = await player({ inventory: [piece] });
    const offered = (await seller.tackShop()).sellable.map(item => item.inventoryItemId);
    expect(offered).toEqual([piece.id]);

    expect((await seller.list(piece.id, 300)).status).toBe(200);

    expect(await seller.pieces()).toHaveLength(1);
    expect(await seller.inventoryNow()).toEqual([]);
  }, 60000);

  it('ahead of a good one with the same id, the good one is listed', async () => {
    const id = `1760000000000-${goodId}`;
    const bad = craftedRecord(goodId, { id, quantity: 0 });
    const good = craftedRecord(goodId, { id });
    const seller = await player({ inventory: [bad, good] });
    expect((await seller.tackShop()).sellable).toHaveLength(1);

    expect((await seller.list(id, 300)).status).toBe(200);

    expect(await seller.pieces()).toHaveLength(1);
    expect(await seller.inventoryNow()).toEqual([bad]);
    expect(answer(await seller.list(id, 300))).toEqual(gone);
  }, 60000);

  it('beside a worn one with the same id, the worn one is still refused as worn', async () => {
    const id = `1760000000000-${goodId}`;
    const bad = craftedRecord(goodId, { id, quantity: 0 });
    const worn = craftedRecord(goodId, { id, equippedToHorseId: 7 });
    const seller = await player({ inventory: [bad, worn] });

    expect(answer(await seller.list(id, 300))).toEqual({ status: 409, code: 'pieceWorn' });

    expect(await seller.pieces()).toEqual([]);
    expect(await seller.inventoryNow()).toEqual([bad, worn]);
  }, 60000);
});

describe('which goods the shops take', () => {
  it.each([
    ['a good with a home shop', { homeShop: 'tackShop' }, 'tackShop'],
    ['a good with no home shop', {}, null],
    ['a good with a rarity', { homeShop: 'tackShop', rarity: 'rare' }, null],
    ['an item no recipe makes', null, null],
  ])('%s', (_label, recipe, shop) => {
    expect(homeShopOf(recipe)).toBe(shop);
  });
});

describe('taking a piece back', () => {
  it.each([
    ['a piece the player made', { origin: 'crafted' }],
    ['a piece bought from another player', { origin: 'playerShop' }],
    ['an old record that says nothing of where it came from', { origin: undefined }],
  ])(
    'returns %s as it was, once',
    async (_label, extra) => {
      const piece = JSON.parse(JSON.stringify(craftedRecord(goodId, extra)));
      const kept = craftedRecord(goodId);
      const seller = await player({ inventory: [piece, kept] });
      const { pieceId } = (await seller.list(piece.id, 300)).body.data;

      const res = await seller.takeBack(pieceId);

      expect(res.status).toBe(200);
      const [first, back, ...more] = await seller.inventoryNow();
      expect(more).toEqual([]);
      expect(first).toEqual(kept);
      expect(withoutId(back)).toEqual(withoutId(piece));
      expect(res.body.data).toEqual({ goodId, inventoryItemId: back.id });
      expect(await seller.pieces()).toEqual([]);

      const again = await seller.takeBack(pieceId);
      expect(answer(again)).toEqual({ status: 409, code: 'pieceGone' });
      // The first listing, sent again, must not sell the returned piece.
      expect(answer(await seller.list(piece.id, 300))).toEqual({ status: 404, code: 'goodGone' });
      expect(await seller.inventoryNow()).toEqual([kept, back]);
    },
    60000,
  );

  it('refuses a stranger, and anything that is not a piece', async () => {
    const [seller, stranger] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const gone = { status: 409, code: 'pieceGone' };

    expect(answer(await stranger.takeBack(piece.id))).toEqual(gone);
    for (const notAPiece of [undefined, null, 7, 'nothing', '\u0000', { not: 'x' }, [piece.id]]) {
      expect(answer(await seller.takeBack(notAPiece))).toEqual(gone);
    }
    expect(await stranger.inventoryNow()).toEqual([]);
    expect(await seller.pieces()).toEqual([piece]);
  }, 60000);

  it('a crafted blanket goes on the shelf and comes back to the Inventory page', async () => {
    const seller = await player({
      settings: { craftingMaterials: { leather: 0, cloth: 2, dye: 1, metal: 0, thread: 1 } },
    });
    const made = await seller.post('/api/v1/crafting/craft', { recipeId: 'cloth-blanket' });
    const items = async () => (await seller.get('/api/v1/inventory')).body.data.items;
    const [shown] = await items();
    // Q-DESK-1290 A: a blanket made today is looks only and stores no Coming soon.
    expect(made.body.data.item).not.toHaveProperty('comingSoon');

    const listed = await seller.list(made.body.data.item.id, 300);
    expect(listed.status).toBe(200);
    expect(await items()).toEqual([]);

    expect((await seller.takeBack(listed.body.data.pieceId)).status).toBe(200);
    expect((await items()).map(withoutId)).toEqual([withoutId(shown)]);
  }, 60000);
});

describe('reading the shelf', () => {
  it('a good nobody has listed is not there; once listed it stays when no piece is left', async () => {
    const piece = craftedRecord(goodId);
    const [seller, visitor] = [await player({ inventory: [piece] }), await player()];
    expect((await visitor.tackShop()).shelf).toBeUndefined();

    const { pieceId } = (await seller.list(piece.id, 300)).body.data;
    expect((await visitor.tackShop()).shelf).toEqual({
      goodId,
      name: 'Handwoven Blanket',
      // Old contract: comingSoon true and "to keep your horse warm and cozy".
      // Owner ruling Q-DESK-1290 A: looks only, described by its looks.
      description: 'A soft woven stable blanket in a cozy classic style.',
      category: 'blanket',
      categoryLabel: 'Tack',
      count: 1,
      forSale: { pieceId, price: 300 },
      yours: [],
      limitReached: false,
    });

    await seller.takeBack(pieceId);
    expect((await visitor.tackShop()).shelf).toMatchObject({ count: 0, forSale: null, yours: [] });
  }, 60000);

  it('offers the lowest price first, the one listed first at equal prices, and never your own', async () => {
    const [cheap, dear, visitor] = [await player(), await player(), await player()];
    const [own] = await stock(cheap, [100]);
    const listedAt = day => ({ listedAt: new Date(`2026-12-${day}T12:00:00Z`) });
    await stock(dear, [450], listedAt('01'));
    const [later] = await stock(dear, [300], listedAt('12'));
    const [earlier] = await stock(dear, [300], listedAt('11'));

    expect((await visitor.tackShop()).shelf.forSale).toEqual({ pieceId: own.id, price: 100 });
    const { shelf } = await cheap.tackShop();
    expect(shelf.forSale).toEqual({ pieceId: earlier.id, price: 300 });
    expect(shelf.yours).toEqual([{ pieceId: own.id, price: 100 }]);
    expect(shelf.count).toBe(4);

    await prisma.shopShelfPiece.delete({ where: { id: earlier.id } });
    expect((await cheap.tackShop()).shelf.forSale.pieceId).toBe(later.id);
  }, 60000);

  it('says nothing about who is selling, nor where a piece came from', async () => {
    const [seller, visitor] = [await player(), await player()];
    await stock(seller, [300], { origin: 'playerShop' });
    const { res, shelf } = await visitor.tackShop();
    expect(shelf.forSale).toEqual({ pieceId: expect.any(String), price: 300 });
    for (const secret of [seller.id, seller.username, seller.email, 'playerShop', 'listedAt']) {
      expect(res.text).not.toContain(secret);
    }
  }, 60000);

  it("a block changes nothing, and a banned player's piece stays on sale", async () => {
    const [seller, visitor] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const before = (await visitor.tackShop()).shelf;
    expect(before.forSale).toEqual({ pieceId: piece.id, price: 300 });
    await prisma.playerBlock.createMany({
      data: [
        { blockerId: visitor.id, blockedId: seller.id, kind: 'block' },
        { blockerId: seller.id, blockedId: visitor.id, kind: 'block' },
      ],
    });
    expect((await visitor.tackShop()).shelf).toEqual(before);
    await prisma.conductRecord.create({
      data: {
        userId: seller.id,
        kind: 'ban',
        reason: 'shelf test',
        issuedById: visitor.id,
        issuedByRole: 'admin',
      },
    });
    expect((await visitor.tackShop()).shelf).toEqual(before);
  }, 60000);

  it('names what the player can put on sale, and says when a horse wears it or 20 are there', async () => {
    // `free` was made while blankets were Coming soon and still stores the mark.
    const free = craftedRecord(goodId, { comingSoon: true });
    const worn = craftedRecord(goodId, { equippedToHorseId: 7 });
    const saddle = { id: 'a', itemId: 'all-purpose-saddle', category: 'saddle' };
    const seller = await player({ inventory: [saddle, free, worn, null] });
    const good = {
      goodId,
      name: 'Handwoven Blanket',
      category: 'blanket',
      categoryLabel: 'Tack',
      // Old contract: comingSoon true. Q-DESK-1290 A: the stored mark is not sent.
    };
    expect((await seller.tackShop()).sellable).toEqual([
      { inventoryItemId: free.id, ...good, worn: false },
      { inventoryItemId: worn.id, ...good, worn: true },
    ]);

    await stock(seller, Array(19).fill(300));
    expect((await seller.tackShop()).shelf.limitReached).toBe(false);
    await stock(seller, [300]);
    expect((await seller.tackShop()).shelf.limitReached).toBe(true);
  }, 60000);
});

describe('sign-in and the CSRF token', () => {
  let seller;
  let piece;
  beforeEach(async () => {
    piece = craftedRecord(goodId);
    seller = await player({ inventory: [piece] });
  }, 60000);
  const origin = 'http://localhost:3000';

  it.each([['list'], ['take-back']])(
    '%s refuses both a stranger and a missing token',
    async path => {
      const [onShelf] = await stock(seller, [300]);
      const body = { inventoryItemId: piece.id, price: 300, pieceId: onShelf.id };
      const send = () => request(app).post(`${shelvesPath}/${path}`).set('Origin', origin);

      expect((await send().send(body)).status).toBe(401);
      const noToken = await send().set('Authorization', `Bearer ${seller.token}`).send(body);
      expect(noToken.status).toBe(403);

      expect(await seller.pieces()).toEqual([onShelf]);
      expect(await seller.inventoryNow()).toEqual([piece]);
    },
    60000,
  );

  it('the shelf is not read without signing in', async () => {
    const res = await request(app).get(`${shelvesPath}/tack-shop`).set('Origin', origin);
    expect(res.status).toBe(401);
  }, 60000);
});
