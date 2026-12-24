/**
 * Buying from a World shop shelf when something else happens at the same moment
 * (Equoria-8o83w.2).
 *
 * Each case holds a real row lock, sends the requests one at a time so the order they queue in
 * is known, then lets them through. Real routes, sign-in, CSRF and database. This file's good is
 * the Artisan Saddle Pad.
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { playerRow, senderQueue } from './helpers/senderQueue.mjs';
import { answer, craftedRecord, shelfPlayers } from './helpers/shelfPlayers.mjs';

const goodId = 'crafted-overlay-saddle-pad';
const { player, stock, clearShelf, cleanUp } = shelfPlayers(goodId);
const barrierClient = createBarrierClient();
const inOrder = senderQueue(barrierClient);

const done = { status: 200, code: undefined };
const gone = { status: 409, code: 'pieceGone' };

/** Players in ascending id order, the order their rows are locked in. */
async function playersById(count, options) {
  const made = [];
  for (let i = 0; i < count; i += 1) {
    made.push(await player(options));
  }
  return made.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Buyer and seller, with the lower id on the side named. */
async function pair(sellerFirst, options) {
  const [low, high] = await playersById(2, options);
  return sellerFirst ? { seller: low, buyer: high } : { seller: high, buyer: low };
}

const eitherIdFirst = [
  ["the seller's id first", true],
  ["the buyer's id first", false],
];

const money = players => Promise.all(players.map(one => one.moneyNow()));
const owned = async one => (await one.inventoryNow()).map(record => record.itemId);

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);
afterAll(() => barrierClient.$disconnect());

describe('one piece, two purchases', () => {
  it.each([
    ['first', 0],
    ['between the buyers', 1],
    ['last', 2],
  ])(
    'two buyers: one gets it, the other keeps every coin (seller id %s)',
    async (_label, place) => {
      const players = await playersById(3);
      const [seller] = players.splice(place, 1);
      const [first, second] = players;
      const [piece] = await stock(seller, [300]);

      const answers = await inOrder(
        playerRow(seller.id),
        () => first.buy(piece.id),
        () => second.buy(piece.id),
      );

      expect(answers.map(answer)).toEqual([done, gone]);
      expect(await money([first, second, seller])).toEqual([700, 1000, 1300]);
      expect([await owned(first), await owned(second)]).toEqual([[goodId], []]);
      const rows = [await first.ledger(), await second.ledger(), await seller.ledger()];
      expect(rows.map(list => list.length)).toEqual([1, 0, 1]);
      expect(await seller.notices()).toHaveLength(1);
      expect(await seller.pieces()).toEqual([]);
    },
    60000,
  );

  it.each([
    ['with EQ for both', 1000, 700],
    ['with EQ for only one: gone, not short of EQ', 300, 0],
  ])(
    'a double click buys one, and the next piece stays on the shelf: %s',
    async (_label, purse, left) => {
      const buyer = await player({ money: purse });
      const seller = await player();
      const [piece, next] = await stock(seller, [300, 450]);

      const answers = await inOrder(
        playerRow(buyer.id),
        () => buyer.buy(piece.id),
        () => buyer.buy(piece.id),
      );

      expect(answers.map(answer)).toEqual([done, gone]);
      expect(await money([buyer, seller])).toEqual([left, 1300]);
      expect(await owned(buyer)).toEqual([goodId]);
      expect(await buyer.ledger()).toHaveLength(1);
      expect(await seller.pieces()).toEqual([next]);
    },
    60000,
  );
});

describe('one buyer, two pieces', () => {
  it('with EQ for one of them, the second is refused for want of EQ and stays on the shelf', async () => {
    const buyer = await player({ money: 300 });
    const seller = await player();
    const [one, two] = await stock(seller, [300, 300]);

    const answers = await inOrder(
      playerRow(buyer.id),
      () => buyer.buy(one.id),
      () => buyer.buy(two.id),
    );

    expect(answers.map(answer)).toEqual([done, { status: 400, code: 'insufficientFunds' }]);
    expect(await money([buyer, seller])).toEqual([0, 1300]);
    expect(await owned(buyer)).toEqual([goodId]);
    expect(await seller.pieces()).toEqual([two]);
  }, 60000);

  it('with EQ for both, both arrive', async () => {
    const buyer = await player();
    const [seller, other] = [await player(), await player()];
    const [one] = await stock(seller, [300]);
    const [two] = await stock(other, [400]);

    const answers = await inOrder(
      playerRow(buyer.id),
      () => buyer.buy(one.id),
      () => buyer.buy(two.id),
    );

    expect(answers.map(answer)).toEqual([done, done]);
    expect(await money([buyer, seller, other])).toEqual([300, 1300, 1400]);
    const ids = answers.map(res => res.body.data.inventoryItemId);
    expect((await buyer.inventoryNow()).map(record => record.id)).toEqual(ids);
  }, 60000);

  it.each([['the weekly pay'], ['a craft']])(
    '%s that lands just before a purchase is kept',
    async what => {
      const buyer = await player({
        settings: { craftingMaterials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 } },
      });
      const seller = await player();
      const [piece] = await stock(seller, [300]);

      const [other, purchase] = await inOrder(
        playerRow(buyer.id),
        what === 'a craft'
          ? () => buyer.post('/api/v1/crafting/craft', { recipeId: 'basic-halter' })
          : () => buyer.post('/api/v1/bank/claim', {}),
        () => buyer.buy(piece.id),
      );

      expect([other.status, purchase.status]).toEqual([200, 200]);
      const { inventory, lastWeeklyClaimDate } = await buyer.settingsNow();
      const made = what === 'a craft' ? [other.body.data.item.id] : [];
      expect(inventory.map(item => item.id)).toEqual([...made, purchase.body.data.inventoryItemId]);
      if (what !== 'a craft') {
        expect(lastWeeklyClaimDate).toEqual(expect.any(String));
      }
    },
    60000,
  );
});

describe('the seller acts while the piece is being bought', () => {
  it.each([
    ['taken back first', true],
    ['bought first', false],
  ])(
    'a piece %s ends in one inventory only',
    async (_label, backFirst) => {
      const [seller, buyer] = [await player(), await player()];
      const [piece] = await stock(seller, [300], { origin: 'crafted' });
      const takeBack = () => seller.takeBack(piece.id);
      const buy = () => buyer.buy(piece.id);

      const answers = await inOrder(playerRow(seller.id), ...(backFirst ? [takeBack, buy] : [buy, takeBack]));

      expect(answers.map(answer)).toEqual([done, gone]);
      expect(await money([buyer, seller])).toEqual(backFirst ? [1000, 1000] : [700, 1300]);
      const [mine, theirs] = [await owned(buyer), await owned(seller)];
      expect([mine, theirs]).toEqual(backFirst ? [[], [goodId]] : [[goodId], []]);
      expect(await seller.pieces()).toEqual([]);
      expect(await seller.notices()).toHaveLength(backFirst ? 0 : 1);
    },
    60000,
  );

  it.each(eitherIdFirst)(
    'put back at a higher price just before the coins move: nobody pays (%s)',
    async (_label, sellerFirst) => {
      const { seller, buyer } = await pair(sellerFirst);
      const [shown] = await stock(seller, [300]);
      // The seller's take-back and new listing, in the transaction the purchase waits for.
      const [answered] = await inOrder(
        async tx => {
          await playerRow(seller.id)(tx);
          await tx.shopShelfPiece.delete({ where: { id: shown.id } });
          await tx.shopShelfPiece.create({ data: { goodId, sellerId: seller.id, price: 900 } });
        },
        () => buyer.buy(shown.id),
      );

      expect(answer(answered)).toEqual(gone);
      expect(await money([buyer, seller])).toEqual([1000, 1000]);
      expect(await owned(buyer)).toEqual([]);
      expect((await seller.pieces()).map(piece => piece.price)).toEqual([900]);
    },
    60000,
  );

  it('were the price of the very same piece ever to change, the old price does not buy it', async () => {
    const [seller, buyer] = [await player(), await player()];
    const [piece] = await stock(seller, [300]);
    const [answered] = await inOrder(
      async tx => {
        await playerRow(seller.id)(tx);
        await tx.shopShelfPiece.update({ where: { id: piece.id }, data: { price: 900 } });
      },
      () => buyer.buy(piece.id),
    );

    expect(answer(answered)).toEqual(gone);
    expect(await money([buyer, seller])).toEqual([1000, 1000]);
    expect(await seller.pieces()).toHaveLength(1);
  }, 60000);

  it.each(eitherIdFirst)(
    'the account is deleted just before the coins move: refused, coins unchanged (%s)',
    async (_label, sellerFirst) => {
      const { seller, buyer } = await pair(sellerFirst);
      const [piece] = await stock(seller, [300]);

      const [answered] = await inOrder(
        tx => tx.user.delete({ where: { id: seller.id } }),
        () => buyer.buy(piece.id),
      );

      expect(answer(answered)).toEqual(gone);
      expect(await buyer.moneyNow()).toBe(1000);
      expect(await buyer.ledger()).toEqual([]);
      expect(await owned(buyer)).toEqual([]);
    },
    60000,
  );

  it.each(eitherIdFirst)(
    'two players buy from each other, and neither waits for ever (%s)',
    async (_label, lowBuysFirst) => {
      const [low, high] = await playersById(2);
      const [ofLow] = await stock(low, [300]);
      const [ofHigh] = await stock(high, [450]);
      const buyers = [() => low.buy(ofHigh.id), () => high.buy(ofLow.id)];

      const answers = await inOrder(playerRow(low.id), ...(lowBuysFirst ? buyers : buyers.reverse()));

      expect(answers.map(answer)).toEqual([done, done]);
      expect(await money([low, high])).toEqual([1000 - 450 + 300, 1000 - 300 + 450]);
      expect([await owned(low), await owned(high)]).toEqual([[goodId], [goodId]]);
      expect(await prisma.shopShelfPiece.count({ where: { goodId } })).toBe(0);
    },
    60000,
  );
});

describe('a purchase that fails half way', () => {
  it('stopped at its last step, it leaves coins, inventories and shelf as they were', async () => {
    const own = craftedRecord(goodId);
    const [seller, buyer] = [await player(), await player({ inventory: [own] })];
    const [piece] = await stock(seller, [300]);
    const state = async () => ({
      money: await money([buyer, seller]),
      ledger: [await buyer.ledger(), await seller.ledger()],
      inventory: await buyer.inventoryNow(),
      pieces: await seller.pieces(),
      notices: await seller.notices(),
    });
    const before = await state();
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "shop_shelf_pieces" WHERE "id" = ${piece.id} FOR UPDATE`,
    );
    const inFlight = Promise.resolve(buyer.buy(piece.id));
    let seen;
    let free;
    try {
      await held.waitForQueued(1);
      seen = await state();
      // It waits for the piece with both players' rows already in hand.
      free = await prisma.$queryRaw`
        SELECT "id" FROM "User" WHERE "id" IN (${buyer.id}, ${seller.id})
        FOR NO KEY UPDATE SKIP LOCKED`;
      const [pid] = await blockedSessionPids(barrierClient, held.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      expect((await inFlight).status).toBe(500);
    } finally {
      await held.release();
    }
    expect(free).toEqual([]);
    // Until all of it is done, nobody sees any of it.
    expect(seen).toEqual(before);
    expect(await state()).toEqual(before);
  }, 60000);
});
