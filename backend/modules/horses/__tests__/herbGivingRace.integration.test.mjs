/**
 * Giving an herb when something else happens at the same moment (Equoria-t4ekc.3, .4), and an
 * herb that came from the Feed Shop's shelf.
 *
 * Each race holds a real row lock, sends the requests one at a time so the order they queue in is
 * known, then lets them through. Real routes, sign-in, CSRF, foaling, grooming and database. The
 * shelf is shared by the whole game: this file's good is the Raspberry Leaf Blend.
 */

import { describe, it, expect, beforeAll, afterEach, afterAll } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock, horseRowLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { giveStaffGrowthProfile } from '../../../__tests__/helpers/staffGrowthFixture.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { answer, daysAgo, feedRecord, herbPlayers, herbRecord, hungry, markOf } from './helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-t4ekcRace');
const barrierClient = createBarrierClient();
const blend = 'raspberryLeafBlend';

const done = { status: 200, code: undefined };
const refused = (code, status = 409) => ({ status, code });
const inFoal = { inFoalSinceDate: daysAgo(2), pregnancyFeedingsByTier: {} };

const userRow = id => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR UPDATE`;

/** Hold `lock`, queue the requests in this order, let them run; the answers in the same order. */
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

async function clearShelf() {
  await prisma.shopShelfPiece.deleteMany({ where: { goodId: blend } });
  await prisma.shopShelf.deleteMany({ where: { goodId: blend } });
}

beforeAll(clearShelf, 60000);
afterEach(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearShelf, 'shelf');
  cleanup.add(cleanUp, 'players');
  await cleanup.run();
}, 60000);
afterAll(() => barrierClient.$disconnect());

describe('a mare who foals while her feeding waits', () => {
  it.each([[blend], ['maresGoldMash']])(
    'keeps the feed and the %s, and gets no points',
    async herb => {
      const inventory = [feedRecord('performance'), herbRecord(herb)];
      const owner = await player(inventory);
      const sire = await horse(owner, { sex: 'Stallion' });
      const mare = await horse(owner, {
        equippedFeedType: 'performance',
        // Her seventh day, the last that counts (BF-13-FINAL, Equoria-t7nit).
        inFoalSinceDate: daysAgo(6),
        pregnancySireId: sire.id,
        pregnancyFeedingsByTier: { performance: 6 },
      });

      // The foaling clears her pregnancy, then waits to insert the foal: its sire is held here.
      const held = await holdLock(barrierClient, horseRowLock(sire.id));
      let foaling;
      let feeding;
      try {
        foaling = Promise.allSettled([createFoalFromPregnancy({ damId: mare.id })]);
        await held.waitForQueued(1);
        // The feeding still sees her in foal, until it reaches her held row.
        feeding = Promise.resolve(owner.feed(mare, herb));
        await held.waitForQueued(2);
      } finally {
        await held.release();
      }

      expect((await foaling)[0]).toMatchObject({ status: 'fulfilled' });
      const res = await feeding;
      expect(answer(res)).toEqual(refused('horseChanged'));
      expect(res.body.message).toBe(`${mare.name} just changed. Please try again.`);
      expect(await owner.inventoryNow()).toEqual(inventory);
      const after = await horseNow(mare.id);
      expect(after).toMatchObject({ inFoalSinceDate: null, pregnancyFeedingsByTier: {} });
      expect(after.lastFedDate).toEqual(mare.lastFedDate);
      expect(after.tack).toEqual(mare.tack);
    },
    60000,
  );
});

describe('two presses at once', () => {
  it.each([
    ['one herb left', ['a']],
    ['two herbs left', ['a', 'b']],
  ])(
    'of a feeding with the same herb use one: %s',
    async (_label, ids) => {
      const owner = await player([feedRecord(), ...ids.map(id => herbRecord('goldenOatTonic', id))]);
      const mount = await horse(owner, hungry('Bad'));
      const press = () => owner.feed(mount, 'goldenOatTonic');

      const answers = await inOrder(userRow(owner.id), press, press);

      expect(answers.map(answer)).toEqual([done, refused('givenToday')]);
      expect(await owner.unitsOf('goldenOatTonic')).toBe(ids.length - 1);
      expect(await owner.unitsOf('basic')).toBe(9);
    },
    60000,
  );

  it.each([
    ['one treat left', ['a']],
    ['two treats left', ['a', 'b']],
  ])(
    'of the treat use one: %s',
    async (_label, ids) => {
      const owner = await player(ids.map(id => herbRecord('rosehipTreat', id)));
      const mount = await horse(owner, { bondScore: 10 });
      const press = () => owner.treat(mount);

      const answers = await inOrder(userRow(owner.id), press, press);

      expect(answers.map(answer)).toEqual([done, refused('givenToday')]);
      expect(await owner.unitsOf('rosehipTreat')).toBe(ids.length - 1);
      expect((await horseNow(mount.id)).bondScore).toBe(12);
    },
    60000,
  );

  it.each([[true], [false]])(
    'a treat and a feeding with an herb: the first counts (treat first: %s)',
    async treatFirst => {
      const owner = await player([feedRecord(), herbRecord('goldenOatTonic'), herbRecord('rosehipTreat')]);
      const mount = await horse(owner, { bondScore: 10 });
      const presses = [() => owner.treat(mount), () => owner.feed(mount, 'goldenOatTonic')];

      const answers = await inOrder(userRow(owner.id), ...(treatFirst ? presses : presses.reverse()));

      expect(answers.map(answer)).toEqual([done, refused('givenToday')]);
      const left = [await owner.unitsOf('rosehipTreat'), await owner.unitsOf('goldenOatTonic')];
      expect(left).toEqual(treatFirst ? [0, 1] : [1, 0]);
      expect(await owner.unitsOf('basic')).toBe(treatFirst ? 10 : 9);
      expect((await horseNow(mount.id)).bondScore).toBe(treatFirst ? 12 : 10);
    },
    60000,
  );

  it.each([[true], [false]])(
    'the last one for two horses goes to one (treat: %s)',
    async asTreat => {
      const owner = await player([feedRecord(), herbRecord(asTreat ? 'rosehipTreat' : 'goldenOatTonic')]);
      const mounts = [await horse(owner), await horse(owner)];
      const give = mount => () => (asTreat ? owner.treat(mount) : owner.feed(mount, 'goldenOatTonic'));

      const answers = await inOrder(userRow(owner.id), ...mounts.map(give));

      expect(answers.map(answer)).toEqual([done, refused('herbGone', 404)]);
      expect((await horseNow(mounts[1].id)).tack).toEqual(mounts[1].tack);
      expect(await owner.unitsOf('basic')).toBe(asTreat ? 10 : 9);
    },
    60000,
  );
});

it.each([[true], [false]])(
  'a treat and a grooming both count (treat first: %s)',
  async treatFirst => {
    const owner = await player([herbRecord('rosehipTreat')]);
    const mount = await horse(owner, { bondScore: 10 });
    const groom = await prisma.groom.create({
      data: {
        name: `${mount.name}-groom`,
        personality: 'gentle',
        sessionRate: 40,
        startAge: 20,
        userId: owner.id,
      },
    });
    const cleanup = createCleanupTracker();
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom');
    for (const table of ['groomAssignment', 'groomHorseSynergy', 'groomInteraction']) {
      cleanup.add(() => prisma[table].deleteMany({ where: { groomId: groom.id } }), table);
    }
    try {
      // No hidden growth items (q331): this grooming is exactly +5 bond.
      await giveStaffGrowthProfile(prisma, 'groom', groom.id);
      await prisma.groomAssignment.create({
        data: { groomId: groom.id, foalId: mount.id, userId: owner.id, isActive: true },
      });
      const presses = [() => owner.treat(mount), () => owner.post(`/grooms/care/${mount.id}/groom`)];

      const answers = await inOrder(userRow(owner.id), ...(treatFirst ? presses : presses.reverse()));

      expect(answers.map(res => res.status)).toEqual([200, 200]);
      expect((await horseNow(mount.id)).bondScore).toBe(17);
      expect(await owner.unitsOf('rosehipTreat')).toBe(0);
    } finally {
      await cleanup.run();
    }
  },
  60000,
);

describe('a horse sold at the same moment', () => {
  it.each([
    ['a treat', 'rosehipTreat', owner => mount => owner.treat(mount), 409],
    ['a feeding', 'goldenOatTonic', owner => mount => owner.feed(mount, 'goldenOatTonic'), 404],
  ])(
    '%s is refused and nothing is used up',
    async (_label, herb, give, status) => {
      const inventory = [feedRecord(), herbRecord(herb)];
      const owner = await player(inventory);
      const buyer = await player();
      const mount = await horse(owner, { bondScore: 10 });
      const sold = async tx => {
        await userRow(owner.id)(tx);
        await tx.horse.update({ where: { id: mount.id }, data: { userId: buyer.id } });
      };

      const [res] = await inOrder(sold, () => give(owner)(mount));

      expect(res.status).toBe(status);
      expect(await owner.inventoryNow()).toEqual(inventory);
      const after = await horseNow(mount.id);
      expect(after).toMatchObject({ userId: buyer.id, bondScore: 10 });
      expect([after.tack, after.lastFedDate]).toEqual([mount.tack, mount.lastFedDate]);
    },
    60000,
  );
});

describe("the Feed Shop's shelf", () => {
  const list = owner => owner.post('/shop-shelves/list', { inventoryItemId: `crafted-${blend}` });

  it.each([[true], [false]])(
    'the last one is either listed or given (listed first: %s)',
    async listedFirst => {
      const owner = await player([feedRecord(), herbRecord(blend)]);
      const mare = await horse(owner, inFoal);
      const presses = [() => list(owner), () => owner.feed(mare, blend)];

      const answers = await inOrder(userRow(owner.id), ...(listedFirst ? presses : presses.reverse()));

      const loser = listedFirst ? refused('herbGone', 404) : refused('goodGone', 404);
      expect(answers.map(answer)).toEqual([done, loser]);
      expect(await prisma.shopShelfPiece.count({ where: { goodId: blend } })).toBe(listedFirst ? 1 : 0);
      expect(await owner.unitsOf(blend)).toBe(0);
      expect(await owner.unitsOf('basic')).toBe(listedFirst ? 10 : 9);
      const { pregnancyFeedingsByTier } = await horseNow(mare.id);
      expect(pregnancyFeedingsByTier).toEqual(listedFirst ? {} : { basic: 1, herbPoints: 5 });
    },
    60000,
  );

  it('one bought there, which has no made date, works like a made one', async () => {
    const seller = await player([herbRecord(blend)]);
    const buyer = await player([feedRecord()]);
    const mare = await horse(buyer, inFoal);
    const { pieceId } = (await list(seller)).body.data;
    expect((await buyer.post('/shop-shelves/buy', { pieceId })).status).toBe(200);
    const [, bought] = await buyer.inventoryNow();
    expect(bought.itemId).toBe(blend);
    expect(bought).not.toHaveProperty('craftedAt');

    expect((await buyer.feed(mare, blend)).status).toBe(200);

    expect(await buyer.inventoryNow()).toEqual([feedRecord('basic', 9)]);
    expect(await horseNow(mare.id)).toMatchObject({
      tack: { herb: markOf() },
      pregnancyFeedingsByTier: { basic: 1, herbPoints: 5 },
    });
  }, 60000);
});
