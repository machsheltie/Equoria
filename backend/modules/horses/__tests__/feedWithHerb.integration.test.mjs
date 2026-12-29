/**
 * An herb or supplement given with a feeding (Equoria-t4ekc.3; owner rulings Q-DESK-959 A to
 * 961 A, 963 A): one per horse per Eastern day, and a refusal uses up neither herb nor feed.
 * POST /api/v1/horses/:id/feed  Body: { herbItemId? }
 *
 * Real database, real HTTP with sign-in and CSRF. The tests of a fixed roll call `feedHorse`, the
 * service the route calls, with their own random numbers.
 */

import { describe, it, expect, afterEach } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { getFeedHealth } from '../../../utils/horseHealth.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { feedHorse } from '../services/horseFeedService.mjs';
import { calculatePregnancyEpigeneticChances } from '../services/pregnancyBonus.mjs';
import { answer, daysAgo, feedRecord, herbPlayers, herbRecord, hungry, markOf } from './helpers/herbPlayers.mjs';

const { player, horse, horseNow, cleanUp } = herbPlayers('TestFixture-t4ekc3');
const inFoal = (extra = {}) => ({ inFoalSinceDate: daysAgo(2), pregnancyFeedingsByTier: {}, ...extra });
const neverGains = () => 0.999;

afterEach(cleanUp, 60000);

/** Refused with this status and code, and neither the inventory nor the horse changed. */
async function expectRefused(owner, mount, send, expected) {
  const before = [await owner.inventoryNow(), await horseNow(mount.id)];
  const res = await send();
  expect(answer(res)).toEqual(expected);
  expect([await owner.inventoryNow(), await horseNow(mount.id)]).toEqual(before);
  return res.body;
}

describe('one of each leaves the inventory, and the day is marked', () => {
  it('in one answer that names both, with the rest left alone', async () => {
    const saddle = { id: 's', itemId: 'dressage-saddle', category: 'saddle', quantity: 1 };
    const owner = await player([
      feedRecord('performance'),
      herbRecord('goldenOatTonic', 'a'),
      saddle,
      herbRecord('goldenOatTonic', 'b'),
    ]);
    const mount = await horse(owner, {
      equippedFeedType: 'performance',
      tack: { saddle: 'dressage-saddle' },
    });

    const res = await owner.feed(mount, 'goldenOatTonic');

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(`Fed ${mount.name} with Performance Feed and Golden Oat Tonic.`);
    expect(res.body.data).toMatchObject({
      remainingUnits: 9,
      herb: { itemId: 'goldenOatTonic', name: 'Golden Oat Tonic' },
    });
    expect(await owner.inventoryNow()).toEqual([
      feedRecord('performance', 9),
      saddle,
      herbRecord('goldenOatTonic', 'b'),
    ]);
    expect((await horseNow(mount.id)).tack).toEqual({ saddle: 'dressage-saddle', herb: markOf() });
    const { settings } = await prisma.user.findUnique({ where: { id: owner.id } });
    expect(settings.tour).toBe('done');
  });

  it('a feeding without one marks nothing, takes no herb and reads as before', async () => {
    const owner = await player([feedRecord(), herbRecord('goldenOatTonic')]);
    const mount = await horse(owner, { tack: null });

    const res = await owner.feed(mount);

    expect(res.status).toBe(200);
    expect(res.body.message).toBe(`Fed ${mount.name} with Basic Feed.`);
    expect(res.body.data).not.toHaveProperty('herb');
    expect(await owner.inventoryNow()).toEqual([feedRecord('basic', 9), herbRecord('goldenOatTonic')]);
    expect((await horseNow(mount.id)).tack).toBeNull();
  });

  it.each([
    ['before', 0],
    ['after', 1],
  ])('with the last unit of feed and the herb %s it in the inventory', async (_where, feedAt) => {
    const others = [herbRecord('sweetCloverBundle'), herbRecord('goldenOatTonic', 'other')];
    const inventory = [...others];
    inventory.splice(feedAt, 0, feedRecord('basic', 1));
    const owner = await player(inventory);
    const mount = await horse(owner, hungry('Bad'));

    const res = await owner.feed(mount, 'sweetCloverBundle');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ remainingUnits: 0, equippedFeedClearedDueToEmpty: true });
    expect(await owner.inventoryNow()).toEqual([others[1]]);
    expect((await horseNow(mount.id)).equippedFeedType).toBeNull();
  });
});

describe('Golden Oat Tonic', () => {
  it.each([
    ['basic', 0.049, 1],
    ['basic', 0.05, 0],
    ['elite', 0.299, 1],
    ['elite', 0.3, 0],
  ])('%s at a roll of %d gains %i', async (tier, roll, gained) => {
    const owner = await player([feedRecord(tier), herbRecord('goldenOatTonic')]);
    const mount = await horse(owner, { equippedFeedType: tier, precision: 10 });
    const draws = [roll, 0];

    await feedHorse({
      userId: owner.id,
      horseId: mount.id,
      herbItemId: 'goldenOatTonic',
      rng: () => draws.shift(),
    });

    expect((await horseNow(mount.id)).precision).toBe(10 + gained);
    expect(await owner.unitsOf('goldenOatTonic')).toBe(0);
  });
});

describe('Sweet Clover Bundle', () => {
  it.each([
    ['Bad', 'Good'],
    ['Fair', 'Very Good'],
    ['Good', 'Excellent'],
  ])('lifts %s to %s', async (from, to) => {
    const owner = await player([feedRecord(), herbRecord('sweetCloverBundle')]);
    const mount = await horse(owner, hungry(from));
    expect((await owner.feed(mount, 'sweetCloverBundle')).status).toBe(200);
    expect(getFeedHealth(await horseNow(mount.id))).toBe(to);
    expect(await owner.unitsOf('sweetCloverBundle')).toBe(0);
  });

  it.each([
    ['Excellent', 'wellFed', "isn't hungry, so this would do nothing."],
    ['Very Good', 'oneIsEnough', 'One ordinary feeding is enough today.'],
  ])('is refused at %s by hunger, whatever the vet says', async (word, code, words) => {
    const owner = await player([feedRecord(), herbRecord('sweetCloverBundle')]);
    const mount = await horse(owner, { ...hungry(word), lastVettedDate: null });
    const send = () => owner.feed(mount, 'sweetCloverBundle');
    const { message } = await expectRefused(owner, mount, send, { status: 409, code });
    expect(message).toContain(words);
  });
});

describe('Raspberry Leaf Blend and the Mash', () => {
  it.each([
    ['basic', 'raspberryLeafBlend', 5],
    ['performance', 'raspberryLeafBlend', 5],
    ['performancePlus', 'maresGoldMash', 10],
    ['highPerformance', 'maresGoldMash', 5],
  ])('%s with %s stores %i points beside the day', async (tier, herb, points) => {
    const owner = await player([feedRecord(tier), herbRecord(herb)]);
    const mount = await horse(owner, inFoal({ equippedFeedType: tier }));
    expect((await owner.feed(mount, herb)).status).toBe(200);
    expect((await horseNow(mount.id)).pregnancyFeedingsByTier).toEqual({ [tier]: 1, herbPoints: points });
  });

  it.each([
    ['performance', 'raspberryLeafBlend', 'performancePlus'],
    ['highPerformance', 'maresGoldMash', 'elite'],
  ])(
    'seven days of %s with %s are worth seven of %s',
    async (tier, herb, same) => {
      const records = Array.from({ length: 7 }, (_, day) => herbRecord(herb, `h${day}`));
      const owner = await player([feedRecord(tier), ...records]);
      const mount = await horse(owner, inFoal({ equippedFeedType: tier }));
      for (let day = 0; day < 7; day += 1) {
        await feedHorse({ userId: owner.id, horseId: mount.id, herbItemId: herb, rng: neverGains });
        // The next day: her feed clock and the day's mark are yesterday's.
        await prisma.horse.update({
          where: { id: mount.id },
          data: { lastFedDate: daysAgo(1), hungerSince: daysAgo(1), tack: { herb: markOf(1) } },
        });
      }
      const { pregnancyFeedingsByTier } = await horseNow(mount.id);
      expect(pregnancyFeedingsByTier).toEqual({ [tier]: 7, herbPoints: 35 });
      const { feedQuality: _fed, ...given } = calculatePregnancyEpigeneticChances(pregnancyFeedingsByTier);
      const { feedQuality: _same, ...better } = calculatePregnancyEpigeneticChances({ [same]: 7 });
      expect(given).toEqual(better);
      expect(await owner.unitsOf(herb)).toBe(0);
    },
    60000,
  );

  it.each([
    ['not in foal', {}, 'notInFoal'],
    ['her seven days are over', inFoal({ inFoalSinceDate: daysAgo(7) }), 'feedingDaysOver'],
    ['Elite Feed', inFoal({ equippedFeedType: 'elite' }), 'eliteFeed'],
    ['fed earlier today', inFoal({ lastFedDate: new Date(), hungerSince: daysAgo(5) }), 'alreadyCounted'],
  ])('are refused: %s', async (_label, state, code) => {
    const herbs = ['raspberryLeafBlend', 'maresGoldMash'];
    const owner = await player([feedRecord('basic'), feedRecord('elite'), ...herbs.map(herb => herbRecord(herb))]);
    const mount = await horse(owner, state);
    for (const herb of herbs) {
      await expectRefused(owner, mount, () => owner.feed(mount, herb), { status: 409, code });
    }
  });

  it('a feed clock put back to yesterday, as an undone Time Back does, brings no second one', async () => {
    const herb = 'raspberryLeafBlend';
    const owner = await player([feedRecord(), herbRecord(herb, 'a'), herbRecord(herb, 'b')]);
    const mount = await horse(owner, inFoal());
    expect((await owner.feed(mount, herb)).status).toBe(200);
    await prisma.horse.update({
      where: { id: mount.id },
      data: { lastFedDate: daysAgo(1), hungerSince: daysAgo(1) },
    });
    await expectRefused(owner, mount, () => owner.feed(mount, herb), { status: 409, code: 'givenToday' });
    expect((await horseNow(mount.id)).pregnancyFeedingsByTier.herbPoints).toBe(5);
  });
});

describe('one per horse per Eastern day', () => {
  it.each([[null], [[]], [{}], ['saddle'], [{ herb: 'x', saddle: 'dressage-saddle' }]])(
    'with tack %j: marked, a second refused, and allowed again the next day',
    async tack => {
      const owner = await player([
        feedRecord(),
        herbRecord('goldenOatTonic', 'a'),
        herbRecord('goldenOatTonic', 'b'),
        herbRecord('sweetCloverBundle'),
      ]);
      const mount = await horse(owner, { ...hungry('Bad'), tack });
      expect((await owner.feed(mount, 'goldenOatTonic')).status).toBe(200);
      const kept = tack?.saddle ? { saddle: tack.saddle } : {};
      expect((await horseNow(mount.id)).tack).toEqual({ ...kept, herb: markOf() });
      for (const herb of ['goldenOatTonic', 'sweetCloverBundle']) {
        const send = () => owner.feed(mount, herb);
        const { message } = await expectRefused(owner, mount, send, { status: 409, code: 'givenToday' });
        expect(message).toBe(`${mount.name} has already had an herb or supplement today.`);
      }

      await prisma.horse.update({ where: { id: mount.id }, data: { tack: { herb: markOf(1) } } });
      expect((await owner.feed(mount, 'goldenOatTonic')).status).toBe(200);
      expect((await horseNow(mount.id)).tack).toEqual({ herb: markOf() });
      expect(await owner.unitsOf('goldenOatTonic')).toBe(0);
    },
  );

  it('each horse has its own', async () => {
    const owner = await player([feedRecord(), herbRecord('goldenOatTonic', 'a'), herbRecord('goldenOatTonic', 'b')]);
    const mounts = [await horse(owner), await horse(owner)];
    for (const mount of mounts) {
      expect((await owner.feed(mount, 'goldenOatTonic')).status).toBe(200);
    }
  });

  it('a sale and a change of tack keep the mark', async () => {
    const saddle = {
      id: 'inv-saddle',
      itemId: 'dressage-saddle',
      category: 'saddle',
      name: 'Dressage Saddle',
      quantity: 1,
      equippedToHorseId: null,
    };
    const seller = await player([feedRecord(), herbRecord('goldenOatTonic'), saddle]);
    const buyer = await player([feedRecord(), herbRecord('goldenOatTonic')], { money: 10000 });
    const mount = await horse(seller, hungry('Bad'));
    expect((await seller.feed(mount, 'goldenOatTonic')).status).toBe(200);

    const equipped = await seller.post('/inventory/equip', {
      inventoryItemId: 'inv-saddle',
      horseId: mount.id,
    });
    expect(equipped.status).toBe(200);
    expect((await horseNow(mount.id)).tack).toMatchObject({ herb: markOf(), saddle: expect.anything() });

    await prisma.horse.update({ where: { id: mount.id }, data: { forSale: true, salePrice: 400 } });
    expect((await buyer.post(`/marketplace/buy/${mount.id}`, { price: 400 })).status).toBe(200);
    expect((await horseNow(mount.id)).tack.herb).toEqual(markOf());
    await prisma.horse.update({ where: { id: mount.id }, data: { equippedFeedType: 'basic' } });
    const send = () => buyer.feed(mount, 'goldenOatTonic');
    await expectRefused(buyer, mount, send, { status: 409, code: 'givenToday' });
  });
});

describe('nothing is used up', () => {
  it('for anything that is not one of the four, a Rosehip Treat included', async () => {
    const owner = await player([feedRecord(), herbRecord('rosehipTreat'), herbRecord('goldenOatTonic')]);
    const mount = await horse(owner);
    const bad = ['rosehipTreat', 'basic', '', 'constructor', 7, null, true, ['goldenOatTonic'], { a: 1 }];
    for (const herbItemId of bad) {
      const send = () => owner.post(`/horses/${mount.id}/feed`, { herbItemId });
      const { message } = await expectRefused(owner, mount, send, { status: 400, code: 'unknownHerb' });
      expect(message).toBe('There is no such herb.');
    }
  });

  it('for one the player does not hold', async () => {
    const owner = await player([feedRecord(), { ...herbRecord('goldenOatTonic'), quantity: 0 }]);
    const mount = await horse(owner);
    const send = () => owner.feed(mount, 'goldenOatTonic');
    const { message } = await expectRefused(owner, mount, send, { status: 404, code: 'herbGone' });
    expect(message).toBe('You have none of these left.');
  });

  it.each([
    ['fed today', { lastFedDate: new Date() }, 'Already fed today. Try again tomorrow.'],
    ['no feed chosen', { equippedFeedType: null }, 'No feed currently selected.'],
  ])('%s: the plain refusal, with no code', async (_label, state, words) => {
    const owner = await player([feedRecord(), herbRecord('goldenOatTonic')]);
    const mount = await horse(owner, state);
    const send = () => owner.feed(mount, 'goldenOatTonic');
    const body = await expectRefused(owner, mount, send, { status: 400, code: undefined });
    expect(body.message).toContain(words);
    expect(body.data).toBeNull();
  });

  it('out of feed: the feed is taken off, the herb is still there and the day is free', async () => {
    const owner = await player([herbRecord('goldenOatTonic')]);
    const mount = await horse(owner);
    const res = await owner.feed(mount, 'goldenOatTonic');
    expect(answer(res)).toEqual({ status: 400, code: undefined });
    expect(res.body.message).toBe('Out of Basic Feed. Purchase more from the feed shop.');
    expect(await owner.inventoryNow()).toEqual([herbRecord('goldenOatTonic')]);
    expect(await horseNow(mount.id)).toMatchObject({ equippedFeedType: null, tack: {} });
  });

  it('a retired horse, while a retired mare in foal has hers', async () => {
    const owner = await player([feedRecord(), herbRecord('raspberryLeafBlend')]);
    const retired = { dateOfBirth: gameCalendarDate(new Date(), -22 * 7), age: 22 };
    const old = await horse(owner, retired);
    const send = () => owner.feed(old, 'raspberryLeafBlend');
    const { data } = await expectRefused(owner, old, send, { status: 200, code: undefined });
    expect(data.skipped).toBe('retired');

    const mare = await horse(owner, { ...retired, ...inFoal() });
    expect((await owner.feed(mare, 'raspberryLeafBlend')).status).toBe(200);
    expect((await horseNow(mare.id)).pregnancyFeedingsByTier).toEqual({ basic: 1, herbPoints: 5 });
  });

  it("another player's horse, and a horse that is not there", async () => {
    const owner = await player([feedRecord(), herbRecord('goldenOatTonic')]);
    const other = await player();
    const theirs = await horse(other);
    const send = target => () => owner.feed(target, 'goldenOatTonic');
    await expectRefused(owner, theirs, send(theirs), { status: 404, code: undefined });
    await expectRefused(owner, theirs, send({ id: 2147483647 }), { status: 404, code: undefined });
  });
});

it("no answer that carries the horse holds the day's mark or the points", async () => {
  const owner = await player([feedRecord('performance'), herbRecord('raspberryLeafBlend'), herbRecord('rosehipTreat')]);
  const visitor = await player();
  const mount = await horse(owner, inFoal({ equippedFeedType: 'performance', tack: { saddle: 'x' } }));
  const answers = {
    feed: await owner.feed(mount, 'raspberryLeafBlend'),
    list: await owner.get('/horses'),
    horse: await owner.get(`/horses/${mount.id}`),
    overview: await owner.get(`/horses/${mount.id}/overview`),
    visit: await visitor.get(`/horses/${mount.id}/visit`),
    herbs: await owner.get(`/horses/${mount.id}/herbs`),
  };
  for (const [name, res] of Object.entries(answers)) {
    expect([name, res.status]).toEqual([name, 200]);
    const sent = JSON.stringify(res.body);
    const leaked = ['herbPoints', 'givenOn'].filter(key => sent.includes(key));
    expect([name, leaked]).toEqual([name, []]);
  }
  expect(answers.feed.body.data.horse.pregnancyFeedingsByTier).toEqual({ performance: 1 });
  expect(answers.overview.body.data).toMatchObject({
    tack: { saddle: 'x' },
    pregnancyFeedingsByTier: { performance: 1 },
  });
  // The answers were trimmed, not the horse.
  expect(await horseNow(mount.id)).toMatchObject({
    tack: { saddle: 'x', herb: markOf() },
    pregnancyFeedingsByTier: { performance: 1, herbPoints: 5 },
  });
});

describe('GET /horses/:id/herbs', () => {
  const all = ['sweetCloverBundle', 'rosehipTreat', 'raspberryLeafBlend', 'goldenOatTonic', 'maresGoldMash'];

  it('lists what the owner holds in the shelf order, each with why it cannot be given', async () => {
    const owner = await player([
      ...[...all].reverse().map(herb => herbRecord(herb)),
      { id: 'shelf-1', itemId: 'goldenOatTonic', category: 'herb', name: 'Golden Oat Tonic', quantity: 2 },
      feedRecord(),
    ]);
    const mount = await horse(owner, { bondScore: 100 });

    const res = await owner.get(`/horses/${mount.id}/herbs`);

    expect(res.status).toBe(200);
    expect(res.body.data.givenToday).toBe(false);
    expect(res.body.data.herbs.map(({ itemId, count, how, refusal }) => [itemId, count, how, refusal?.code])).toEqual([
      ['sweetCloverBundle', 1, 'feeding', 'wellFed'],
      ['rosehipTreat', 1, 'treat', 'bondFull'],
      ['raspberryLeafBlend', 1, 'feeding', 'notInFoal'],
      ['goldenOatTonic', 3, 'feeding', undefined],
      ['maresGoldMash', 1, 'feeding', 'notInFoal'],
    ]);
    expect(res.body.data.herbs[3]).toEqual({
      itemId: 'goldenOatTonic',
      name: 'Golden Oat Tonic',
      line: 'Given with a feeding, it makes a stat gain a little likelier that time.',
      count: 3,
      how: 'feeding',
      refusal: null,
    });
    expect(res.body.data.herbs[2].refusal.message).toBe('Only a mare in foal can have this.');
  });

  it('says so once the horse has had one, also when none are left', async () => {
    const owner = await player([herbRecord('goldenOatTonic')]);
    const mount = await horse(owner, { tack: { herb: markOf() } });
    const read = async () => (await owner.get(`/horses/${mount.id}/herbs`)).body.data;
    expect(await read()).toMatchObject({ givenToday: true, herbs: [{ refusal: { code: 'givenToday' } }] });
    await owner.setInventory([]);
    expect(await read()).toEqual({ givenToday: true, herbs: [] });
  });

  it("is the owner's alone", async () => {
    const mount = await horse(await player());
    expect((await (await player()).get(`/horses/${mount.id}/herbs`)).status).toBe(404);
  });
});
