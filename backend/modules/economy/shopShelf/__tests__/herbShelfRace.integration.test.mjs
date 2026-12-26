/**
 * The Herbalists' goods on the Feed Shop's shelf when two things happen at the same moment
 * (Equoria-t4ekc.2).
 *
 * Each case holds a real row lock, sends the requests one at a time so the order they queue in is
 * known, then lets them through. Real routes, sign-in, CSRF and database. This file's good is the
 * Sweet Clover Bundle, 15 EQ.
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { createBarrierClient } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { playerRow, senderQueue } from './helpers/senderQueue.mjs';
import { answer, craftedRecord, shelfPlayers } from './helpers/shelfPlayers.mjs';

const goodId = 'sweetCloverBundle';
const setPrice = 15;
const { player, stock, clearShelf, cleanUp } = shelfPlayers(goodId);
const barrierClient = createBarrierClient();
const inOrder = senderQueue(barrierClient);

const done = { status: 200, code: undefined };
const pieceGone = { status: 409, code: 'pieceGone' };

const money = players => Promise.all(players.map(one => one.moneyNow()));
const owned = async one => (await one.inventoryNow()).map(record => record.itemId);

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);
afterAll(() => barrierClient.$disconnect());

describe('the last one', () => {
  it('two buyers: one gets it, the other keeps every coin', async () => {
    const [seller, first, second] = [await player(), await player(), await player()];
    const [piece] = await stock(seller, [setPrice]);

    const answers = await inOrder(
      playerRow(seller.id),
      () => first.buy(piece.id),
      () => second.buy(piece.id),
    );

    expect(answers.map(answer)).toEqual([done, pieceGone]);
    expect(await money([first, second, seller])).toEqual([985, 1000, 1015]);
    expect([await owned(first), await owned(second)]).toEqual([[goodId], []]);
    const ledgers = [await first.ledger(), await second.ledger(), await seller.ledger()];
    expect(ledgers.map(rows => rows.length)).toEqual([1, 0, 1]);
    expect(await seller.notices()).toHaveLength(1);
    expect(await seller.pieces()).toEqual([]);
  }, 60000);

  it.each([
    ['with EQ for both', 1000, 985],
    ['with EQ for only one', setPrice, 0],
  ])(
    'a double click buys one, and the next stays on the shelf: %s',
    async (_label, purse, left) => {
      const [seller, buyer] = [await player(), await player({ money: purse })];
      const [piece] = await stock(seller, [setPrice, setPrice]);

      const answers = await inOrder(
        playerRow(buyer.id),
        () => buyer.buy(piece.id),
        () => buyer.buy(piece.id),
      );

      expect(answers.map(answer)).toEqual([done, pieceGone]);
      expect(await money([buyer, seller])).toEqual([left, 1015]);
      expect(await owned(buyer)).toEqual([goodId]);
      expect(await seller.pieces()).toHaveLength(1);
    },
    60000,
  );

  it.each([
    ['taken back first', true],
    ['bought first', false],
  ])(
    '%s: it ends in one inventory only',
    async (_label, backFirst) => {
      const [seller, buyer] = [await player(), await player()];
      const [piece] = await stock(seller, [setPrice]);
      const senders = [() => seller.takeBack(piece.id), () => buyer.buy(piece.id)];

      const answers = await inOrder(playerRow(seller.id), ...(backFirst ? senders : senders.reverse()));

      expect(answers.map(answer)).toEqual([done, pieceGone]);
      expect(await money([buyer, seller])).toEqual(backFirst ? [1000, 1000] : [985, 1015]);
      const holds = [await owned(buyer), await owned(seller)];
      expect(holds).toEqual(backFirst ? [[], [goodId]] : [[goodId], []]);
      expect(await seller.pieces()).toEqual([]);
    },
    60000,
  );
});

describe('one player, two requests at once', () => {
  it('the same herb listed twice goes on the shelf once', async () => {
    const bundle = craftedRecord(goodId);
    const seller = await player({ inventory: [bundle] });

    const answers = await inOrder(
      playerRow(seller.id),
      () => seller.list(bundle.id),
      () => seller.list(bundle.id),
    );

    expect(answers.map(answer)).toEqual([done, { status: 404, code: 'goodGone' }]);
    expect((await seller.pieces()).map(piece => piece.price)).toEqual([setPrice]);
    expect(await seller.inventoryNow()).toEqual([]);
  }, 60000);

  it('at 19, two different ones: one makes 20 and the other stays in the inventory', async () => {
    const [first, second] = [craftedRecord(goodId), craftedRecord(goodId)];
    const seller = await player({ inventory: [first, second] });
    await stock(seller, Array(19).fill(setPrice));

    const answers = await inOrder(
      playerRow(seller.id),
      () => seller.list(first.id),
      () => seller.list(second.id),
    );

    expect(answers.map(answer)).toEqual([done, { status: 409, code: 'shelfFull' }]);
    expect(await seller.pieces()).toHaveLength(20);
    expect(await seller.inventoryNow()).toEqual([second]);
  }, 60000);

  it.each([
    ['taken back first, so there is room for the new one', true],
    ['the new one first, so the shelf is still full', false],
  ])(
    'at 20, one listed while another is taken back: %s',
    async (_label, backFirst) => {
      const mine = craftedRecord(goodId);
      const seller = await player({ inventory: [mine] });
      const [onShelf] = await stock(seller, Array(20).fill(setPrice));
      const senders = [() => seller.takeBack(onShelf.id), () => seller.list(mine.id)];

      const answers = await inOrder(playerRow(seller.id), ...(backFirst ? senders : senders.reverse()));

      const full = { status: 409, code: 'shelfFull' };
      expect(answers.map(answer)).toEqual(backFirst ? [done, done] : [full, done]);
      // 21 of them before and after.
      expect(await seller.pieces()).toHaveLength(backFirst ? 20 : 19);
      expect(await seller.inventoryNow()).toHaveLength(backFirst ? 1 : 2);
    },
    60000,
  );
});

describe('a Herbalist makes one while a sale goes through', () => {
  it.each([
    ['the seller, making first', true, true],
    ['the seller, the sale first', true, false],
    ['the buyer, making first', false, true],
    ['the buyer, the sale first', false, false],
  ])(
    '%s: no herb, plant or coin is lost',
    async (_label, sellerMakes, makingFirst) => {
      const options = { settings: { herbPlants: { clover: 4 } } };
      const [seller, buyer] = [await player(options), await player(options)];
      const maker = sellerMakes ? seller : buyer;
      await prisma.premiumMembership.create({
        data: {
          userId: maker.id,
          level: 1,
          monthsGiven: 1,
          startsAt: new Date('2026-06-01T04:00:00Z'),
          endsAt: new Date('2036-06-01T04:00:00Z'),
        },
      });
      await prisma.playerJob.create({
        data: { userId: maker.id, job: 'herbalist', pickedAt: new Date() },
      });
      const [piece] = await stock(seller, [setPrice]);
      const make = { itemId: goodId, have: { clover: 4 }, price: 5 };
      const senders = [() => maker.post('/api/v1/herbalist/make', make), () => buyer.buy(piece.id)];

      const answers = await inOrder(playerRow(maker.id), ...(makingFirst ? senders : senders.reverse()));

      expect(answers.map(answer)).toEqual([done, done]);
      const fee = one => (one === maker ? 5 : 0);
      expect(await money([buyer, seller])).toEqual([985 - fee(buyer), 1015 - fee(seller)]);
      expect(await owned(buyer)).toHaveLength(sellerMakes ? 1 : 2);
      expect(await owned(seller)).toHaveLength(sellerMakes ? 1 : 0);
      expect((await maker.settingsNow()).herbPlants.clover).toBe(1);
      expect(await seller.pieces()).toEqual([]);
    },
    60000,
  );
});
