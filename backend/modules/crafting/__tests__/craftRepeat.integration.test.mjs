/**
 * One press of Craft makes one item and is charged once, however often it is sent
 * (Equoria-hmm14.4). The page names the press with an Idempotency-Key; the server keeps a
 * mark of it on the player's own ledger row and answers a repeat as made.
 *
 * Real routes, sign-in, CSRF and database. Overlaps are forced: another connection holds
 * a real row until the requests are seen queued behind it.
 */

import { describe, it, expect, beforeEach, afterEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { givePieces, ordinaryMaterials, themedPlayer } from './helpers/themedPlayers.mjs';

const halter = 'basic-halter-snowflakeLace';
const blanket = 'cloth-blanket-snowflakeLace';
const madeHalter = 'crafted-basic-halter-snowflakeLace';
const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
afterAll(() => barrierClient.$disconnect());

/** Send one press; `have` is left out for an ordinary recipe. */
const press = (player, requestKey, recipeId, have) =>
  player.post(
    '/api/v1/crafting/craft',
    { recipeId, ...(have === undefined ? {} : { have }) },
    requestKey === undefined ? {} : { 'Idempotency-Key': requestKey },
  );

/** Queue the requests behind the player's row in this order, then let them run. */
async function inOrder({ id }, ...senders) {
  const held = await holdLock(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`);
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

const statuses = answers => answers.map(({ status }) => status);

describe('one press of Craft on a themed recipe, sent more than once', () => {
  let maker;
  let key;

  const madeOnce = {
    money: 925,
    materials: ordinaryMaterials,
    items: [madeHalter],
    pieces: { snowflakeLace: 2 },
    crafted: [75],
    burned: [75],
  };

  /** Answered as made, with the pieces and the EQ of now. */
  const expectMade = ({ status, body }, quantity, newBalance) =>
    expect({ status, body }).toMatchObject({
      status: 200,
      body: {
        success: true,
        message: 'You crafted Snowflake Lace Halter!',
        data: {
          remainingMaterials: ordinaryMaterials,
          remainingPieces: { material: 'snowflakeLace', name: 'Snowflake Lace', quantity },
          coinsSpent: 75,
          newBalance,
        },
      },
    });

  beforeEach(async () => {
    maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 3 } });
    key = randomUUID();
  }, 60000);
  afterEach(() => cleanup.run(), 60000);

  it('one after the other: one item, one charge, and the repeat is answered as made', async () => {
    expectMade(await press(maker, key, halter, 3), 2, 925);
    expectMade(await press(maker, key, halter, 3), 2, 925);
    // Also from a page that has read the pieces again since.
    expectMade(await press(maker, key, halter, 2), 2, 925);
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it('at the same moment: one item, one charge, and both are answered as made', async () => {
    const send = () => press(maker, key, halter, 3);
    for (const answer of await inOrder(maker, send, send)) {
      expectMade(answer, 2, 925);
    }
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it('pieces won after a lost answer: the retry with the new count makes no second item', async () => {
    await press(maker, key, halter, 3);
    await givePieces(maker.id, 'snowflakeLace', 3);
    expectMade(await press(maker, key, halter, 5), 5, 925);
    // Even when the count is again the one the first press named.
    await givePieces(maker.id, 'snowflakeLace', -2);
    expectMade(await press(maker, key, halter, 3), 3, 925);
    expect(await maker.now()).toEqual({ ...madeOnce, pieces: { snowflakeLace: 3 } });
  }, 60000);

  it('a repeat is made although the pieces and the EQ to make it are gone', async () => {
    await press(maker, key, halter, 3);
    await givePieces(maker.id, 'snowflakeLace', -2);
    await prisma.user.update({ where: { id: maker.id }, data: { money: 0 } });
    expectMade(await press(maker, key, halter, 0), 0, 0);
    expect(await maker.now()).toEqual({ ...madeOnce, money: 0, pieces: { snowflakeLace: 0 } });
  }, 60000);

  it('two keys are two crafts, in turn and at the same moment', async () => {
    expectMade(await press(maker, key, halter, 3), 2, 925);
    const answers = await inOrder(
      maker,
      () => press(maker, randomUUID(), halter, 2),
      () => press(maker, randomUUID(), halter, 1),
    );
    expect(statuses(answers)).toEqual([200, 200]);
    expect(await maker.now()).toMatchObject({
      money: 775,
      items: [madeHalter, madeHalter, madeHalter],
      pieces: { snowflakeLace: 0 },
      crafted: [75, 75, 75],
    });
  }, 60000);

  it('a key reused for another recipe is another craft, with its own checks', async () => {
    await press(maker, key, halter, 3);
    const refused = await press(maker, key, blanket, 2);
    expect([refused.status, refused.body.data.code]).toEqual([400, 'notEnoughPieces']);
    expect(await maker.now()).toEqual(madeOnce);
    await givePieces(maker.id, 'snowflakeLace', 4);
    expect((await press(maker, key, blanket, 6)).status).toBe(200);
    // The ordinary halter is not the lace one either.
    expect((await press(maker, key, 'basic-halter')).status).toBe(200);
    expect(await maker.now()).toMatchObject({
      money: 1000 - 75 - 120 - 75,
      materials: { ...ordinaryMaterials, leather: 1 },
      items: [madeHalter, 'crafted-cloth-blanket-snowflakeLace', 'crafted-basic-halter'],
      pieces: { snowflakeLace: 2 },
    });
  }, 60000);

  it('a key that already bought materials still crafts', async () => {
    const bought = await maker.post(
      '/api/v1/crafting/materials/buy',
      { material: 'leather', quantity: 1, have: ordinaryMaterials.leather, price: 20 },
      { 'Idempotency-Key': key },
    );
    expect(bought.status).toBe(200);
    expect((await press(maker, key, halter, 3)).status).toBe(200);
    expect(await maker.now()).toMatchObject({ money: 905, items: [madeHalter], crafted: [75] });
  }, 60000);

  it("another player's same key does not matter", async () => {
    const other = await themedPlayer(cleanup, { pieces: { snowflakeLace: 3 } });
    expectMade(await press(maker, key, halter, 3), 2, 925);
    expectMade(await press(other, key, halter, 3), 2, 925);
    expect(await maker.now()).toEqual(madeOnce);
    expect(await other.now()).toEqual(madeOnce);
  }, 60000);

  it('a refused craft does not use up its key', async () => {
    const before = await maker.now();
    expect((await press(maker, key, halter, 9)).status).toBe(409);
    await prisma.user.update({ where: { id: maker.id }, data: { money: 74 } });
    expect((await press(maker, key, halter, 3)).status).toBe(400);
    await prisma.user.update({ where: { id: maker.id }, data: { money: 1000 } });
    expect(await maker.now()).toEqual(before);
    expectMade(await press(maker, key, halter, 3), 2, 925);
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it('a craft that failed after the EQ was taken is rolled back, and the same key makes it', async () => {
    const before = await maker.now();
    // The craft has taken the player's EQ when it queues here, and is stopped there.
    const burn = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "name" FROM "system_accounts" WHERE "name" = 'burn' FOR UPDATE`,
    );
    let answer;
    try {
      const inFlight = Promise.resolve(press(maker, key, halter, 3));
      await burn.waitForQueued(1);
      for (const pid of await blockedSessionPids(barrierClient, burn.pid)) {
        await barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;
      }
      answer = await inFlight;
    } finally {
      await burn.release();
    }
    expect([answer.status, answer.body.success]).toEqual([500, false]);
    expect(await maker.now()).toEqual(before);

    expectMade(await press(maker, key, halter, 3), 2, 925);
    expectMade(await press(maker, key, halter, 3), 2, 925);
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it.each([
    ['an empty key', ''],
    ['a key over 100 characters', 'k'.repeat(101)],
  ])(
    'refuses %s, uncharged',
    async (_label, badKey) => {
      const before = await maker.now();
      const { status, body } = await press(maker, badKey, halter, 3);
      expect({ status, body }).toEqual({
        status: 428,
        body: { success: false, message: 'Reload the page and try again.' },
      });
      expect(await maker.now()).toEqual(before);
    },
    60000,
  );

  it('without a key (a page from before this) it crafts, and the count refuses a repeat', async () => {
    expect((await press(maker, undefined, halter, 3)).status).toBe(200);
    const repeat = await press(maker, undefined, halter, 3);
    expect([repeat.status, repeat.body.data.code]).toEqual([409, 'stockChanged']);
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it("keeps a mark on the player's own row, never the key itself", async () => {
    await press(maker, key, halter, 3);
    const rows = await prisma.userTransaction.findMany({
      where: { userId: maker.id },
      select: { category: true, metadata: true },
    });
    const metadataOf = category => rows.find(row => row.category === category).metadata;
    expect(metadataOf('crafting')).toEqual({
      recipeId: halter,
      result: madeHalter,
      purchaseMark: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(metadataOf('craftingFeeBurn')).not.toHaveProperty('purchaseMark');
    expect(JSON.stringify(rows)).not.toContain(key);
  }, 60000);
});

describe('one press of Craft on an ordinary recipe, sent more than once', () => {
  let maker;
  let key;
  const recipeId = 'basic-halter';
  const giveLeather = leather =>
    prisma.user.update({
      where: { id: maker.id },
      data: { settings: { craftingMaterials: { ...ordinaryMaterials, leather }, inventory: [] } },
    });

  beforeEach(async () => {
    maker = await themedPlayer(cleanup);
    // Leather for exactly one halter: a repeat must not be told that it ran out.
    await giveLeather(1);
    key = randomUUID();
  }, 60000);
  afterEach(() => cleanup.run(), 60000);

  const madeOnce = {
    money: 925,
    materials: { ...ordinaryMaterials, leather: 0 },
    items: ['crafted-basic-halter'],
    pieces: {},
    crafted: [75],
    burned: [75],
  };
  const expectMade = ({ status, body }) => {
    expect({ status, body }).toMatchObject({
      status: 200,
      body: {
        success: true,
        message: 'You crafted Handcrafted Halter!',
        data: { remainingMaterials: madeOnce.materials, coinsSpent: 75, newBalance: 925 },
      },
    });
    expect(body.data).not.toHaveProperty('remainingPieces');
  };

  it('in turn: one item and one charge, though the leather for a second is gone', async () => {
    expectMade(await press(maker, key, recipeId));
    expectMade(await press(maker, key, recipeId));
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it('at the same moment: one item and one charge', async () => {
    const send = () => press(maker, key, recipeId);
    for (const answer of await inOrder(maker, send, send)) {
      expectMade(answer);
    }
    expect(await maker.now()).toEqual(madeOnce);
  }, 60000);

  it('another key, or no key, is another craft', async () => {
    await giveLeather(3);
    const answers = [
      await press(maker, key, recipeId),
      await press(maker, randomUUID(), recipeId),
      await press(maker, undefined, recipeId),
    ];
    expect(statuses(answers)).toEqual([200, 200, 200]);
    expect(await maker.now()).toMatchObject({ money: 775, crafted: [75, 75, 75] });
  }, 60000);
});
