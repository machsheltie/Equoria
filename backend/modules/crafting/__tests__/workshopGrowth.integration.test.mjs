/**
 * The workshop grows by making (Equoria-gq7kj; owner rulings Q-DESK-1057 A and 1074 A): it can
 * make the Saddle Pad after 10 pieces of tack and the Precision Bridle after 30, counting every
 * piece the player ever made, ordinary or themed.
 *
 * Real routes, sign-in, CSRF and database. Earlier crafts are the ledger rows a craft leaves;
 * the crafts that open a piece go through the route.
 *
 * The page's reads are held at the ledger by a table lock, so this file runs alone:
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { craftingRecipes, themedRecipes } from '../data/craftingRecipes.mjs';
import { themedPlayer } from './helpers/themedPlayers.mjs';

const halter = 'basic-halter';
const blanket = 'cloth-blanket';
const pad = 'overlay-saddle-pad';
const bridle = 'precision-bridle';
const lace = recipeId => `${recipeId}-snowflakeLace`;
const plenty = Object.freeze({ leather: 9, cloth: 9, dye: 9, metal: 9, thread: 9 });

const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
afterEach(() => cleanup.run(), 60000);
afterAll(() => barrierClient.$disconnect());

/** Ledger rows as `count` earlier crafts left them, or as another kind of spending does. */
const addRows = ({ id }, count, category = 'crafting') =>
  prisma.userTransaction.createMany({
    data: Array.from({ length: count }, () => ({
      userId: id,
      type: 'debit',
      amount: 75,
      category,
      description: 'Crafted Handcrafted Halter',
      metadata: { recipeId: halter },
    })),
  });

/** A player with materials for anything who has made `made` pieces. */
async function maker(made, { workshopTier = 0 } = {}) {
  const player = await themedPlayer(cleanup, { money: 5000, pieces: { snowflakeLace: 20 } });
  await prisma.user.update({
    where: { id: player.id },
    data: { settings: { craftingMaterials: plenty, workshopTier, inventory: [] } },
  });
  await addRows(player, made);
  return player;
}

/** The workshop page's recipes by id, ordinary and themed. */
async function workshop(player) {
  const { status, body } = await player.get('/api/v1/crafting/recipes');
  expect(status).toBe(200);
  return Object.fromEntries([...body.data.recipes, ...body.data.themedRecipes].map(recipe => [recipe.id, recipe]));
}

const isLocked = piecesToGo => ({
  locked: true,
  affordable: false,
  lockReason: 'Not yet available at your workshop',
  piecesToGo,
});

function expectOpen(recipe) {
  expect(recipe).toMatchObject({ locked: false, affordable: true });
  expect(recipe).not.toHaveProperty('piecesToGo');
  expect(recipe).not.toHaveProperty('lockReason');
}

/** Refused in the ruled words, and nothing is taken. */
async function expectRefused(player, recipeId, have) {
  const before = await player.now();
  const { status, body } = await player.craft(recipeId, have);
  expect([status, body.message]).toEqual([403, 'Not yet available at your workshop']);
  expect(await player.now()).toEqual(before);
}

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

describe('what a workshop can make', () => {
  it('a new player: 10 to go for the Saddle Pad and 30 for the Precision Bridle', async () => {
    const shown = await workshop(await maker(0));
    for (const kind of [id => id, lace]) {
      expectOpen(shown[kind(halter)]);
      expectOpen(shown[kind(blanket)]);
      expect(shown[kind(pad)]).toMatchObject(isLocked(10));
      expect(shown[kind(bridle)]).toMatchObject(isLocked(30));
    }
  }, 60000);

  it('the tenth piece opens the Saddle Pad, not the ninth', async () => {
    const player = await maker(9);
    await expectRefused(player, pad);
    expect((await workshop(player))[pad]).toMatchObject(isLocked(1));

    expect((await player.craft(halter)).status).toBe(200);
    const shown = await workshop(player);
    expectOpen(shown[pad]);
    expect(shown[bridle]).toMatchObject(isLocked(20));
    expect((await player.craft(pad)).status).toBe(200);
    expect((await player.now()).items).toEqual(['crafted-basic-halter', 'crafted-overlay-saddle-pad']);
    expect((await workshop(player))[bridle]).toMatchObject(isLocked(19));
  }, 60000);

  it('the thirtieth piece opens the Precision Bridle, not the twenty-ninth', async () => {
    const player = await maker(29);
    await expectRefused(player, bridle);
    const before = await workshop(player);
    expectOpen(before[pad]);
    expect(before[bridle]).toMatchObject(isLocked(1));

    expect((await player.craft(pad)).status).toBe(200);
    expectOpen((await workshop(player))[bridle]);
    expect((await player.craft(bridle)).status).toBe(200);
    expect((await player.now()).items).toEqual(['crafted-overlay-saddle-pad', 'crafted-precision-bridle']);
  }, 60000);

  it('a themed piece counts, and opens the ordinary and the themed Saddle Pad', async () => {
    const player = await maker(9);
    await expectRefused(player, lace(pad), 20);
    expect((await player.craft(lace(halter), 20)).status).toBe(200);
    const shown = await workshop(player);
    expectOpen(shown[pad]);
    expectOpen(shown[lace(pad)]);
    expect(shown[lace(bridle)]).toMatchObject(isLocked(20));
    expect((await player.craft(lace(pad), 19)).status).toBe(200);
  }, 60000);
});

describe('what counts as a piece made', () => {
  it('a refused craft does not, and one press sent twice counts once', async () => {
    const player = await maker(8);
    await expectRefused(player, pad);
    const key = randomUUID();
    const press = () => player.post('/api/v1/crafting/craft', { recipeId: halter }, { 'Idempotency-Key': key });
    expect([(await press()).status, (await press()).status]).toEqual([200, 200]);
    expect((await workshop(player))[pad]).toMatchObject(isLocked(1));
  }, 60000);

  it("the fee's own row, materials, herbs and another player's pieces do not", async () => {
    const player = await maker(9);
    const other = await maker(30);
    for (const category of ['craftingFeeBurn', 'craftingMaterials', 'herbMaking']) {
      await addRows(player, 30, category);
    }
    expect((await workshop(player))[pad]).toMatchObject(isLocked(1));
    await expectRefused(player, pad);
    expectOpen((await workshop(other))[bridle]);
  }, 60000);

  it('a piece since sold or given to a horse still does', async () => {
    const player = await maker(9);
    expect((await player.craft(halter)).status).toBe(200);
    await prisma.user.update({
      where: { id: player.id },
      data: { settings: { craftingMaterials: plenty, workshopTier: 0, inventory: [] } },
    });
    expectOpen((await workshop(player))[pad]);
  }, 60000);
});

describe('the stored workshop tier is a floor', () => {
  it('a stored 2 opens everything with nothing made', async () => {
    const player = await maker(0, { workshopTier: 2 });
    const shown = await workshop(player);
    expectOpen(shown[pad]);
    expectOpen(shown[bridle]);
    expect((await player.craft(bridle)).status).toBe(200);
  }, 60000);

  it('a stored 1 still grows, and both routes name the same tier', async () => {
    const player = await maker(30, { workshopTier: 1 });
    expectOpen((await workshop(player))[bridle]);
    for (const path of ['recipes', 'materials']) {
      expect((await player.get(`/api/v1/crafting/${path}`)).body.data.workshopTier).toBe(2);
    }
  }, 60000);
});

describe('two crafts at the same moment, with nine made', () => {
  const both = async (player, ...recipeIds) =>
    (await inOrder(player, ...recipeIds.map(id => () => player.craft(id)))).map(({ status }) => status);

  it('the tenth piece first: the Saddle Pad behind it is made', async () => {
    const player = await maker(9);
    expect(await both(player, halter, pad)).toEqual([200, 200]);
    expect((await player.now()).items).toEqual(['crafted-basic-halter', 'crafted-overlay-saddle-pad']);
  }, 60000);

  it('the Saddle Pad first: it is refused, and only the halter is paid for', async () => {
    const player = await maker(9);
    expect(await both(player, pad, halter)).toEqual([403, 200]);
    expect(await player.now()).toMatchObject({
      money: 4925,
      items: ['crafted-basic-halter'],
      materials: { ...plenty, leather: 8 },
      burned: [75],
    });
  }, 60000);
});

// Equoria-gq7kj, Codex round 1.
describe('the page shows one moment, while a craft is saved', () => {
  const forThePad = Object.freeze({ leather: 1, cloth: 3, dye: 2, metal: 0, thread: 2 });
  const afterTheBlanket = Object.freeze({ leather: 1, cloth: 1, dye: 1, metal: 0, thread: 1 });
  const holding = craftingMaterials => ({ craftingMaterials, workshopTier: 0, inventory: [] });

  /** A player one piece short of the Saddle Pad, holding just what it costs. */
  async function oneShort() {
    const player = await maker(9);
    await prisma.user.update({ where: { id: player.id }, data: { settings: holding(forThePad) } });
    return player;
  }

  /**
   * Ask for `path` and hold the answer at the ledger, after the player's row has been read.
   * Then commit what the tenth piece, a Cloth Blanket, and one piece of lace spent leave.
   */
  async function readAcrossACraft(player, path) {
    const userId = player.id;
    const among = await appPoolSessionPids(prisma);
    const held = await holdLock(barrierClient, async tx => {
      await tx.$executeRaw`LOCK TABLE "user_transactions" IN ACCESS EXCLUSIVE MODE`;
      await tx.user.update({ where: { id: userId }, data: { settings: holding(afterTheBlanket) } });
      await tx.userTransaction.create({
        data: { userId, type: 'debit', amount: 120, category: 'crafting', description: 'Crafted Handwoven Blanket' },
      });
      await tx.craftingMaterialEntry.create({
        data: { userId, material: 'snowflakeLace', quantity: -1, source: 'craft', sourceKey: `craft:${randomUUID()}` },
      });
    });
    let answer;
    try {
      // A supertest request is thenable, not a Promise; Promise.resolve starts it.
      answer = Promise.resolve(player.get(path));
      await waitForBlockedSessions(barrierClient, held.pid, 1, undefined, { among });
    } finally {
      await held.release();
    }
    const { status, body } = await answer;
    expect(status).toBe(200);
    return body.data;
  }

  it('the recipes are all as they stood before it', async () => {
    const player = await oneShort();
    const data = await readAcrossACraft(player, '/api/v1/crafting/recipes');

    expect(data.workshopTier).toBe(0);
    const shown = Object.fromEntries([...data.recipes, ...data.themedRecipes].map(recipe => [recipe.id, recipe]));
    expect(shown[pad]).toMatchObject(isLocked(1));
    expect(shown[pad]).not.toHaveProperty('deficit');
    expectOpen(shown[blanket]);
    expect(shown[lace(halter)].have).toBe(20);

    // The next read has all of the craft.
    const next = await workshop(player);
    expect(next[pad]).toMatchObject({ locked: false, affordable: false });
    expect(next[lace(halter)].have).toBe(19);
  }, 60000);

  it('the materials, the tier and the themed pieces are all as they stood before it', async () => {
    const player = await oneShort();
    const data = await readAcrossACraft(player, '/api/v1/crafting/materials');

    expect(data).toMatchObject({ materials: forThePad, workshopTier: 0 });
    expect(data.themed).toEqual([expect.objectContaining({ material: 'snowflakeLace', quantity: 20 })]);
    const next = await player.get('/api/v1/crafting/materials');
    expect(next.body.data).toMatchObject({ materials: afterTheBlanket, workshopTier: 1 });
    expect(next.body.data.themed).toEqual([expect.objectContaining({ quantity: 19 })]);
  }, 60000);
});

// A craft that counted on the shared client would want one more connection than the pool has.
it('crafts that hold every pooled connection at once all finish', async () => {
  const player = await maker(9);
  const { length: connections } = await appPoolSessionPids(prisma);
  expect(connections).toBeGreaterThan(1);
  // A themed craft goes first, so its own reads run while every connection is held too.
  const presses = [
    () => player.craft(lace(halter), 20),
    ...Array.from({ length: connections - 1 }, () => () => player.craft(halter)),
  ];

  const answers = await inOrder(player, ...presses);

  expect(answers.map(({ status }) => status)).toEqual(presses.map(() => 200));
  expect((await player.now()).items).toHaveLength(connections);
}, 60000);

it('every recipe a new workshop cannot make has a number of pieces that opens it', async () => {
  const { piecesForTier } = await import('../services/workshopGrowth.mjs');
  expect(piecesForTier).toEqual({ 1: 10, 2: 30 });
  const lockedTiers = [...craftingRecipes, ...themedRecipes].map(({ tier }) => tier).filter(tier => tier > 0);
  expect(lockedTiers.filter(tier => !(piecesForTier[tier] > 0))).toEqual([]);
});
