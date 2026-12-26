/**
 * The Herbalist at the same moment as another request (Equoria-t4ekc.1). Each case holds a real
 * row, queues the requests behind it in a known order, then lets them run. Real routes, sign-in,
 * CSRF and database.
 */

import { describe, it, expect, afterEach, afterAll } from '@jest/globals';
import { randomUUID } from 'node:crypto';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gatherPlants } from '../services/herbalist.mjs';
import { herbalistPlayer, plantCounts } from './helpers/herbalistPlayers.mjs';

const barrierClient = createBarrierClient();
const cleanup = createCleanupTracker();
afterEach(() => cleanup.run(), 60000);
afterAll(() => barrierClient.$disconnect());

const bundle = 'sweetCloverBundle';
/** What a Premium player of level 1 claims. */
const weeklyPay = 10_000;
const sumOf = counts => Object.values(counts).reduce((sum, count) => sum + count, 0);
const statuses = answers => answers.map(({ status }) => status);
const codes = answers => answers.map(({ body }) => body.data?.code ?? 'done');
const player = start => herbalistPlayer(cleanup, start);
const withClover = (clover, more = {}) => player({ settings: { herbPlants: plantCounts({ clover }), ...more } });
const makeBundle = (maker, clover, headers) => () => maker.make(bundle, { clover }, 5, headers);

/** Queue the requests behind the player's row in this order, run `meanwhile`, then let them go. */
async function inOrder(maker, senders, meanwhile = async () => {}) {
  const held = await holdLock(
    barrierClient,
    tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${maker.id} FOR UPDATE`,
  );
  const inFlight = [];
  try {
    for (const send of senders) {
      // A supertest request is thenable, not a Promise; Promise.resolve starts it.
      inFlight.push(Promise.resolve(send()));
      await held.waitForQueued(inFlight.length);
    }
    await meanwhile();
  } finally {
    await held.release();
  }
  return Promise.all(inFlight);
}

const eitherOrder = [
  ['the first one first', false],
  ['the second one first', true],
];
/** Two named answers, whichever was sent first. */
async function both(maker, reversed, one, two) {
  const answers = await inOrder(maker, reversed ? [two, one] : [one, two]);
  return reversed ? answers.reverse() : answers;
}

describe('two at once', () => {
  it('two gathers find 6 plants, not 12', async () => {
    const maker = await player();
    const answers = await inOrder(maker, [maker.gather, maker.gather]);
    expect(statuses(answers)).toEqual([200, 409]);
    expect(codes(answers)).toEqual(['done', 'gatheredToday']);
    expect(answers[1].body.data.plants).toEqual(answers[0].body.data.plants);
    expect(sumOf((await maker.now()).plants)).toBe(6);
  }, 60000);

  it('one on each side of midnight both count, and both finds are kept', async () => {
    const maker = await player();
    const midnight = Date.parse('2026-12-27T05:00:00Z');
    const at = ms => () => gatherPlants(maker.id, { now: new Date(ms), rng: () => 0 });
    await inOrder(maker, [at(midnight - 1), at(midnight)]);
    const { plants, settings } = await maker.now();
    expect({ plants, day: settings.herbGatheredOn }).toEqual({
      plants: plantCounts({ clover: 12 }),
      day: '2026-12-27',
    });
  }, 60000);

  it.each([
    ['without a key', () => undefined, [200, 409], ['done', 'stockChanged']],
    ['with one key', () => ({ 'Idempotency-Key': randomUUID() }), [200, 200], ['done', 'done']],
  ])(
    'the same make twice %s gives one item for one fee',
    async (_label, headersOf, wantedStatuses, wantedCodes) => {
      const maker = await withClover(6);
      const send = makeBundle(maker, 6, headersOf());
      const answers = await inOrder(maker, [send, send]);
      expect(statuses(answers)).toEqual(wantedStatuses);
      expect(codes(answers)).toEqual(wantedCodes);
      expect(await maker.now()).toMatchObject({
        money: 95,
        plants: plantCounts({ clover: 3 }),
        items: [bundle],
        ledger: [
          ['debit', 'herbMaking', 5],
          ['credit', 'herbMakingBurn', 5],
        ],
      });
    },
    60000,
  );

  it.each(eitherOrder)(
    'a make and a gather both count (%s)',
    async (_label, reversed) => {
      const maker = await withClover(3);
      const [made, gathered] = await both(maker, reversed, makeBundle(maker, 3), maker.gather);
      const { plants, items, money } = await maker.now();
      expect(gathered.status).toBe(200);
      const cloverFound = gathered.body.data.found.find(({ key }) => key === 'clover')?.quantity ?? 0;
      if (reversed && cloverFound > 0) {
        // The page showed 3 Clover and there are more now: refused, and the gather stays whole.
        expect(codes([made])).toEqual(['stockChanged']);
        expect({ total: sumOf(plants), items, money }).toEqual({ total: 9, items: [], money: 100 });
      } else {
        expect(made.status).toBe(200);
        expect({ total: sumOf(plants), items, money }).toEqual({ total: 6, items: [bundle], money: 95 });
      }
    },
    60000,
  );
});

describe('beside other work on the same player', () => {
  it.each(eitherOrder)(
    'weekly pay claimed during a gather is kept, and so are the plants (%s)',
    async (_label, reversed) => {
      const maker = await player();
      const answers = await both(maker, reversed, maker.gather, () => maker.post('/bank/claim'));
      expect(statuses(answers)).toEqual([200, 200]);
      const { money, plants, settings } = await maker.now();
      expect({ money, total: sumOf(plants) }).toEqual({ money: 100 + weeklyPay, total: 6 });
      expect(typeof settings.lastWeeklyClaimDate).toBe('string');
    },
    60000,
  );

  it.each(eitherOrder)(
    'weekly pay claimed during a make is kept, and so is the item (%s)',
    async (_label, reversed) => {
      const maker = await withClover(3);
      const answers = await both(maker, reversed, makeBundle(maker, 3), () => maker.post('/bank/claim'));
      expect(statuses(answers)).toEqual([200, 200]);
      const { money, items, settings } = await maker.now();
      expect({ money, items }).toEqual({ money: 95 + weeklyPay, items: [bundle] });
      expect(typeof settings.lastWeeklyClaimDate).toBe('string');
    },
    60000,
  );

  it.each(eitherOrder)(
    'a Halter crafted during a make: both items and both fees count (%s)',
    async (_label, reversed) => {
      const craftingMaterials = { leather: 2, cloth: 2, dye: 2, metal: 0, thread: 2 };
      const maker = await withClover(3, { craftingMaterials });
      await prisma.user.update({ where: { id: maker.id }, data: { money: 1000 } });
      const craft = () => maker.post('/crafting/craft', { recipeId: 'basic-halter' });
      const answers = await both(maker, reversed, makeBundle(maker, 3), craft);
      expect(statuses(answers)).toEqual([200, 200]);
      const { items, money } = await maker.now();
      expect(items.sort()).toEqual(['crafted-basic-halter', bundle]);
      expect(money).toBe(1000 - 5 - 75);
    },
    60000,
  );
});

describe('the job or Premium lost while a request waits', () => {
  const lose = {
    'Premium was ended': maker =>
      prisma.premiumMembership.update({ where: { userId: maker.id }, data: { endsAt: new Date() } }),
    'the job was changed': maker => prisma.playerJob.update({ where: { userId: maker.id }, data: { job: 'farrier' } }),
  };
  const work = {
    gather: maker => maker.gather,
    make: maker => makeBundle(maker, 3),
  };

  it.each(Object.keys(lose).flatMap(how => Object.keys(work).map(what => [how, what])))(
    '%s: the waiting %s is refused and nothing moves',
    async (how, what) => {
      const maker = await withClover(3);
      const before = await maker.now();
      const [answer] = await inOrder(maker, [work[what](maker)], () => lose[how](maker));
      expect([answer.status, answer.body.data.code]).toEqual([403, 'notHerbalist']);
      expect(await maker.now()).toEqual(before);
    },
    60000,
  );

  it('Premium that runs out during the wait counts as ended: the clock is read after the lock', async () => {
    const startsAt = new Date('2026-06-01T04:00:00Z');
    const maker = await withClover(3);
    const answers = await inOrder(maker, [maker.gather, makeBundle(maker, 3)], async () => {
      const endsAt = new Date(Date.now() + 50);
      await prisma.premiumMembership.update({ where: { userId: maker.id }, data: { startsAt, endsAt } });
      while (Date.now() <= endsAt.getTime()) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    });
    expect(codes(answers)).toEqual(['notHerbalist', 'notHerbalist']);
    expect(await maker.now()).toMatchObject({ money: 100, plants: plantCounts({ clover: 3 }), items: [] });
  }, 60000);
});
