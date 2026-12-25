/**
 * Themed crafts at the same moment as another request (Equoria-hmm14.3).
 *
 * Each case holds the player's real User row, queues the requests behind it one at a time so
 * their order is known, then lets them through. Real routes and database.
 */

import { describe, it, expect, afterEach, afterAll } from '@jest/globals';

import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { givePieces, ordinaryMaterials, themedPlayer } from './helpers/themedPlayers.mjs';

const halter = 'basic-halter-snowflakeLace';
const blanket = 'cloth-blanket-snowflakeLace';
const barrierClient = createBarrierClient();

describe('a themed craft at the same moment as something else', () => {
  const cleanup = createCleanupTracker();
  afterEach(() => cleanup.run(), 60000);
  afterAll(() => barrierClient.$disconnect());

  /** Queue the requests behind the player's row in this order, then let them run. */
  async function inOrder(userId, senders, whileHeld = async () => {}) {
    const held = await holdLock(barrierClient, async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      await whileHeld(tx);
    });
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

  const answers = responses => responses.map(res => [res.status, res.body.data?.code]);
  const onlyTheFirst = [
    [200, undefined],
    [409, 'stockChanged'],
  ];

  it('two crafts with pieces for one make one item and take the coins once', async () => {
    const maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 1 } });
    const craft = () => maker.craft(halter, 1);
    expect(answers(await inOrder(maker.id, [craft, craft]))).toEqual(onlyTheFirst);
    expect(await maker.now()).toEqual({
      money: 925,
      materials: ordinaryMaterials,
      items: ['crafted-basic-halter-snowflakeLace'],
      pieces: { snowflakeLace: 0 },
      crafted: [75],
      burned: [75],
    });
  }, 60000);

  it('a double click with pieces and EQ for many still makes one item', async () => {
    const maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 3 } });
    const craft = () => maker.craft(halter, 3);
    expect(answers(await inOrder(maker.id, [craft, craft]))).toEqual(onlyTheFirst);
    expect(await maker.now()).toMatchObject({
      money: 925,
      pieces: { snowflakeLace: 2 },
      crafted: [75],
    });
  }, 60000);

  it('two different items from the same pieces: only the first is made', async () => {
    const maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 4 } });
    const senders = [() => maker.craft(blanket, 4), () => maker.craft(halter, 4)];
    expect(answers(await inOrder(maker.id, senders))).toEqual(onlyTheFirst);
    expect(await maker.now()).toMatchObject({
      money: 880,
      items: ['crafted-cloth-blanket-snowflakeLace'],
      pieces: { snowflakeLace: 0 },
    });
  }, 60000);

  it.each([
    ['the themed one first', true],
    ['the ordinary one first', false],
  ])(
    'a themed and an ordinary craft both arrive (%s)',
    async (_label, themedFirst) => {
      const maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 1 } });
      const themed = () => maker.craft(halter, 1);
      const ordinary = () => maker.post('/api/v1/crafting/craft', { recipeId: 'basic-halter' });
      const senders = themedFirst ? [themed, ordinary] : [ordinary, themed];
      const responses = await inOrder(maker.id, senders);
      expect(responses.map(res => res.status)).toEqual([200, 200]);
      const after = await maker.now();
      expect(after).toMatchObject({
        money: 850,
        materials: { ...ordinaryMaterials, leather: 1 },
        pieces: { snowflakeLace: 0 },
        crafted: [75, 75],
      });
      expect([...after.items].sort()).toEqual(['crafted-basic-halter', 'crafted-basic-halter-snowflakeLace']);
    },
    60000,
  );

  it('pieces a show gives just before the craft are seen, never lost', async () => {
    const maker = await themedPlayer(cleanup, { pieces: { snowflakeLace: 1 } });
    // The settlement gives pieces while it holds the player's row, as here.
    const responses = await inOrder(maker.id, [() => maker.craft(halter, 1)], tx =>
      givePieces(maker.id, 'snowflakeLace', 3, tx),
    );
    expect(answers(responses)).toEqual([[409, 'stockChanged']]);
    expect(await maker.now()).toMatchObject({
      money: 1000,
      items: [],
      pieces: { snowflakeLace: 4 },
    });
  }, 60000);
});
