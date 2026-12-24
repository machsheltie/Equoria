/**
 * World shop shelves when two things happen at the same moment (Equoria-8o83w.1).
 *
 * Each case holds a real row lock, sends the requests one at a time so the order they queue in
 * is known, then lets them through. Real routes, sign-in, CSRF and database. This file's good is
 * the Handcrafted Halter.
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../../packages/database/prismaClient.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { answer, craftedRecord, shelfPlayers } from './helpers/shelfPlayers.mjs';

const goodId = 'crafted-basic-halter';
const { player, stock, clearShelf, cleanUp, rows } = shelfPlayers(goodId);
const barrierClient = createBarrierClient();

const playerRow = id => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;

/** Queue the requests behind `lock` in this order, then let them run. */
async function inOrder(lock, ...senders) {
  const held = await holdLock(barrierClient, lock);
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

beforeAll(clearShelf, 60000);
afterEach(cleanUp, 60000);
afterAll(() => barrierClient.$disconnect());

describe('one player, two requests at once', () => {
  it('the same piece listed twice goes on the shelf once', async () => {
    const piece = craftedRecord(goodId);
    const seller = await player({ inventory: [piece] });

    const answers = await inOrder(
      playerRow(seller.id),
      () => seller.list(piece.id, 300),
      () => seller.list(piece.id, 300),
    );

    expect(answers.map(answer)).toEqual([
      { status: 200, code: undefined },
      { status: 404, code: 'goodGone' },
    ]);
    expect(await seller.pieces()).toHaveLength(1);
    expect(await seller.inventoryNow()).toEqual([]);
  }, 60000);

  it('at 19, two different pieces: one makes 20 and the other stays in the inventory', async () => {
    const [first, second] = [craftedRecord(goodId), craftedRecord(goodId)];
    const seller = await player({ inventory: [first, second] });
    await stock(seller, Array(19).fill(500));

    const answers = await inOrder(
      playerRow(seller.id),
      () => seller.list(first.id, 300),
      () => seller.list(second.id, 300),
    );

    expect(answers.map(answer)).toEqual([
      { status: 200, code: undefined },
      { status: 409, code: 'shelfFull' },
    ]);
    expect(await seller.pieces()).toHaveLength(20);
    expect(await seller.inventoryNow()).toEqual([second]);
  }, 60000);

  it('one piece taken back twice comes back once', async () => {
    const seller = await player();
    const [piece] = await stock(seller, [300]);

    const answers = await inOrder(
      playerRow(seller.id),
      () => seller.takeBack(piece.id),
      () => seller.takeBack(piece.id),
    );

    expect(answers.map(answer)).toEqual([
      { status: 200, code: undefined },
      { status: 409, code: 'pieceGone' },
    ]);
    expect(await seller.pieces()).toEqual([]);
    expect(await seller.inventoryNow()).toHaveLength(1);
  }, 60000);

  it.each([
    ['listed first', true],
    ['put on the horse first', false],
  ])(
    'a piece %s is never both on the shelf and on a horse',
    async (_label, listedFirst) => {
      const piece = craftedRecord(goodId);
      const seller = await player({ inventory: [piece] });
      const horse = await rows.horse({ userId: seller.id, tack: {} });
      const list = () => seller.list(piece.id, 300);
      const equip = () => seller.post('/api/v1/inventory/equip', { inventoryItemId: piece.id, horseId: horse.id });

      const [first, second] = await inOrder(playerRow(seller.id), ...(listedFirst ? [list, equip] : [equip, list]));

      expect([first.status, second.status]).toEqual([200, 409]);
      const { tack } = await prisma.horse.findUnique({ where: { id: horse.id } });
      expect(await seller.pieces()).toHaveLength(listedFirst ? 1 : 0);
      expect(tack).toEqual(listedFirst ? {} : { halter: goodId });
      expect(await seller.inventoryNow()).toHaveLength(listedFirst ? 0 : 1);
    },
    60000,
  );

  it.each([
    ['the weekly pay', 'listing'],
    ['the weekly pay', 'taking back'],
    ['a craft', 'listing'],
    ['a craft', 'taking back'],
  ])(
    '%s that lands just before %s is kept',
    async (what, doing) => {
      const piece = craftedRecord(goodId);
      const seller = await player({
        inventory: [piece],
        settings: { craftingMaterials: { leather: 1, cloth: 0, dye: 0, metal: 0, thread: 0 } },
      });
      const [onShelf] = await stock(seller, [500], { origin: 'crafted' });

      const [other, moved] = await inOrder(
        playerRow(seller.id),
        what === 'a craft'
          ? () => seller.post('/api/v1/crafting/craft', { recipeId: 'basic-halter' })
          : () => seller.post('/api/v1/bank/claim', {}),
        doing === 'listing' ? () => seller.list(piece.id, 300) : () => seller.takeBack(onShelf.id),
      );

      expect([other.status, moved.status]).toEqual([200, 200]);
      const { inventory, lastWeeklyClaimDate } = await seller.settingsNow();
      const kept = doing === 'listing' ? [] : [piece.id, moved.body.data.inventoryItemId];
      if (what === 'a craft') {
        kept.push(other.body.data.item.id);
      } else {
        expect(lastWeeklyClaimDate).toEqual(expect.any(String));
      }
      expect(inventory.map(item => item.id).sort()).toEqual(kept.sort());
    },
    60000,
  );
});

describe('two players at once', () => {
  it('the first two listings of a good both succeed', async () => {
    const [mine, theirs] = [craftedRecord(goodId), craftedRecord(goodId)];
    const [one, two] = [await player({ inventory: [mine] }), await player({ inventory: [theirs] })];

    // There is no shelf row to lock yet: the barrier is creating it.
    const answers = await inOrder(
      tx => tx.shopShelf.create({ data: { goodId } }),
      () => one.list(mine.id, 300),
      () => two.list(theirs.id, 400),
    );

    expect(answers.map(res => res.status)).toEqual([200, 200]);
    expect(await prisma.shopShelfPiece.count({ where: { goodId } })).toBe(2);
  }, 60000);

  it('nobody waits for a shelf that somebody else holds', async () => {
    const mine = craftedRecord(goodId);
    const lister = await player({ inventory: [mine] });
    const [onShelf] = await stock(lister, [500]);
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "goodId" FROM "shop_shelves" WHERE "goodId" = ${goodId} FOR NO KEY UPDATE`,
    );
    const race = { finished: false };
    const inFlight = (async () => {
      const listed = await lister.list(mine.id, 300);
      return [listed, await lister.takeBack(onShelf.id)];
    })().finally(() => {
      race.finished = true;
    });
    let waiting = [];
    try {
      while (!race.finished && waiting.length === 0) {
        waiting = await blockedSessionPids(barrierClient, held.pid);
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    } finally {
      await held.release();
    }
    const answers = await inFlight;
    expect(waiting).toEqual([]);
    expect(answers.map(res => res.status)).toEqual([200, 200]);
  }, 60000);
});

describe('a request that fails half way', () => {
  it('a listing stopped at its last step leaves the piece in the inventory', async () => {
    const piece = craftedRecord(goodId);
    const seller = await player({ inventory: [piece] });
    await stock(seller, []);
    // FOR UPDATE stops the new piece's key check, which comes after the inventory write.
    const held = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "goodId" FROM "shop_shelves" WHERE "goodId" = ${goodId} FOR UPDATE`,
    );
    const inFlight = Promise.resolve(seller.list(piece.id, 300));
    let seen;
    try {
      await held.waitForQueued(1);
      seen = [await seller.inventoryNow(), await seller.pieces()];
      const [pid] = await blockedSessionPids(barrierClient, held.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      expect((await inFlight).status).toBe(500);
    } finally {
      await held.release();
    }
    // Until both are done, nobody sees either.
    expect(seen).toEqual([[piece], []]);
    expect(await seller.inventoryNow()).toEqual([piece]);
    expect(await seller.pieces()).toEqual([]);
  }, 60000);

  it('a piece that cannot be given back stays on the shelf', async () => {
    const seller = await player();
    // A good that no recipe makes any more.
    const retired = `retired-${seller.id}`;
    await prisma.shopShelf.create({ data: { goodId: retired } });
    try {
      const piece = await prisma.shopShelfPiece.create({
        data: { goodId: retired, sellerId: seller.id, price: 300 },
      });
      expect((await seller.takeBack(piece.id)).status).toBe(500);
      expect(await prisma.shopShelfPiece.count({ where: { id: piece.id } })).toBe(1);
      expect(await seller.inventoryNow()).toEqual([]);
    } finally {
      await prisma.shopShelfPiece.deleteMany({ where: { goodId: retired } });
      await prisma.shopShelf.deleteMany({ where: { goodId: retired } });
    }
  }, 60000);
});
