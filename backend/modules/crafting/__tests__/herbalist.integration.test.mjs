/**
 * The Herbalist gathers plants once a day and makes the five items (Equoria-t4ekc.1; owner rulings
 * Q-DESK-956, 959 to 963, 978 and 1136, all A). Real routes, sign-in, CSRF and database. The races
 * are in herbalistRaces.
 */

import { describe, it, expect, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameDateKey } from '../../../utils/gameTime.mjs';
import { getTransactionsForUser } from '../../economy/index.mjs';
import { gatherPlants, HerbalistRefusedError, makeHerb, readHerbalist } from '../services/herbalist.mjs';
import { countsOf, herbalistPlayer, plantCounts } from './helpers/herbalistPlayers.mjs';

const cleanup = createCleanupTracker();
afterEach(() => cleanup.run(), 60000);
const player = start => herbalistPlayer(cleanup, start);

/** The approved numbers, written out here and not read from the code. */
const items = [
  ['sweetCloverBundle', 'Sweet Clover Bundle', 5, { clover: 3 }],
  ['rosehipTreat', 'Rosehip Treat', 5, { rosehip: 2, honey: 1 }],
  ['raspberryLeafBlend', 'Raspberry Leaf Blend', 8, { raspberryLeaf: 3 }],
  ['goldenOatTonic', 'Golden Oat Tonic', 12, { oatSheaf: 2, honey: 1, rosehip: 1 }],
  ['maresGoldMash', "Mare's Gold Mash", 15, { raspberryLeaf: 2, oatSheaf: 2, honey: 1 }],
];
const plantNames = {
  clover: 'Clover',
  rosehip: 'Rosehip',
  raspberryLeaf: 'Raspberry Leaf',
  oatSheaf: 'Oat Sheaf',
  honey: 'Honey',
};
const fivePlants = Object.keys(plantNames);
const sumOf = counts => Object.values(counts).reduce((sum, count) => sum + count, 0);

const notHerbalist = { status: 403, code: 'notHerbalist', message: 'Only a Herbalist can do this.' };
const gatheredToday = {
  status: 409,
  code: 'gatheredToday',
  message: 'You have gathered today. Come back tomorrow.',
};

const expectRefusal = (res, { status, code, message }) =>
  expect({ status: res.status, body: res.body }).toMatchObject({
    status,
    body: { success: false, message, data: { code } },
  });

/** The refusal, and proof that plants, coins, items and ledger are exactly as before. */
async function expectNothingMoved(maker, send, refusal) {
  const before = await maker.now();
  const res = await send();
  expectRefusal(res, refusal);
  expect(await maker.now()).toEqual(before);
  return res;
}

describe('who may do the work', () => {
  const secondAgo = () => ({ startsAt: new Date('2026-06-01T04:00:00Z'), endsAt: new Date(Date.now() - 1000) });

  it.each([
    ['has no job', () => ({ job: null })],
    ['has another job', () => ({ job: 'farrier' })],
    ['was never Premium', () => ({ premium: null })],
    ['was Premium until a second ago', () => ({ premium: secondAgo() })],
  ])(
    'a player who %s can neither gather nor make, and keeps the plants',
    async (_who, start) => {
      const herbPlants = plantCounts({ clover: 3 });
      const maker = await player({ ...start(), settings: { herbPlants, herbGatheredOn: '2026-01-01' } });

      await expectNothingMoved(maker, () => maker.gather(), notHerbalist);
      await expectNothingMoved(maker, () => maker.make('sweetCloverBundle', { clover: 3 }, 5), notHerbalist);

      const { status, body } = await maker.get('/herbalist');
      expect({ status, isHerbalist: body.data.isHerbalist }).toEqual({ status: 200, isHerbalist: false });
      expect(countsOf(body.data.plants)).toEqual(herbPlants);
    },
    60000,
  );

  it('needs a signed-in player, and a CSRF token for both posts', async () => {
    const maker = await player();
    const before = await maker.now();
    expect((await request(app).get('/api/v1/herbalist')).status).toBe(401);
    expect((await maker.postWithoutCsrf('/herbalist/gather')).status).toBe(403);
    expect((await maker.postWithoutCsrf('/herbalist/make')).status).toBe(403);
    expect(await maker.now()).toEqual(before);
  }, 60000);

  it('always means the signed-in player, whoever the request names', async () => {
    const maker = await player();
    const other = await player();
    const before = await other.now();
    expect((await maker.post('/herbalist/gather', { userId: other.id, now: '2020-01-01' })).status).toBe(200);
    expect(sumOf((await maker.now()).plants)).toBe(6);
    expect(await other.now()).toEqual(before);
  }, 60000);
});

describe('GET /herbalist', () => {
  it('names the plants held and the five items with their fees and plants', async () => {
    const maker = await player({ settings: { herbPlants: { honey: 4 } } });
    const { status, body } = await maker.get('/herbalist');
    const named = counts =>
      fivePlants.filter(key => key in counts).map(key => ({ key, name: plantNames[key], quantity: counts[key] }));
    expect({ status, body }).toEqual({
      status: 200,
      body: {
        success: true,
        data: {
          isHerbalist: true,
          gatheredToday: false,
          plants: named(plantCounts({ honey: 4 })),
          items: items.map(([itemId, name, fee, plants]) => ({
            itemId,
            name,
            fee,
            plants: named(plants),
          })),
        },
      },
    });
  }, 60000);

  it.each([
    ['nothing', undefined],
    ['a null', null],
    ['a list', [3, 3, 3]],
    ['counts that are no counts', { clover: '3', rosehip: -2, raspberryLeaf: 1.5, oatSheaf: null, honey: {} }],
  ])(
    'reads %s in place of the plants as none, and the next gather puts it right',
    async (_what, herbPlants) => {
      const maker = await player({ settings: herbPlants === undefined ? {} : { herbPlants } });
      expect(countsOf((await maker.get('/herbalist')).body.data.plants)).toEqual(plantCounts());
      expect((await maker.gather()).status).toBe(200);
      const { plants } = await maker.now();
      expect(Object.keys(plants).sort()).toEqual([...fivePlants].sort());
      expect(sumOf(plants)).toBe(6);
    },
    60000,
  );
});

describe('gathering', () => {
  it('finds 6 plants, names them, and adds them to what is held', async () => {
    const maker = await player({ settings: { herbPlants: plantCounts({ clover: 10 }), bio: 'kept' } });
    const res = await maker.gather();
    expect(res.status).toBe(200);

    const { found, plants, gatheredToday: done } = res.body.data;
    expect(found.every(({ key, name, quantity }) => plantNames[key] === name && quantity > 0)).toBe(true);
    expect(sumOf(countsOf(found))).toBe(6);
    expect(done).toBe(true);

    const after = await maker.now();
    const expected = plantCounts({ clover: 10 });
    for (const { key, quantity } of found) {
      expected[key] += quantity;
    }
    expect(after.plants).toEqual(expected);
    expect(countsOf(plants)).toEqual(expected);
    // Free, and nothing else in the player's settings is touched.
    expect(after).toMatchObject({ money: 100, items: [], ledger: [] });
    expect(after.settings).toEqual({
      inventory: [],
      bio: 'kept',
      herbPlants: expected,
      herbGatheredOn: gameDateKey(new Date()),
    });
    expect((await maker.get('/herbalist')).body.data.gatheredToday).toBe(true);
  }, 60000);

  it('again the same day is refused, and the refusal shows the plants a lost answer would have', async () => {
    const maker = await player();
    const first = await maker.gather();
    const again = await expectNothingMoved(maker, () => maker.gather(), gatheredToday);
    expect(again.body.data.plants).toEqual(first.body.data.plants);
  }, 60000);

  it('draws each plant on its own, the five equally likely', async () => {
    const maker = await player();
    const draws = [0, 0.1999, 0.2, 0.3999, 0.4, 0.5999, 0.6, 0.7999, 0.8, 0.9999, 0.5, 0.5];
    const rng = () => draws.shift();
    await gatherPlants(maker.id, { rng, now: new Date('2026-12-26T17:00:00Z') });
    expect((await maker.now()).plants).toEqual(plantCounts({ clover: 2, rosehip: 2, raspberryLeaf: 2 }));
    await gatherPlants(maker.id, { rng, now: new Date('2026-12-27T17:00:00Z') });
    expect((await maker.now()).plants).toEqual({
      clover: 2,
      rosehip: 2,
      raspberryLeaf: 4,
      oatSheaf: 2,
      honey: 2,
    });
    expect(draws).toEqual([]);
  }, 60000);

  it.each([
    ['in winter', '2026-12-26T05:00:00.000Z', '2026-12-27T05:00:00.000Z'],
    ['in summer', '2027-07-01T04:00:00.000Z', '2027-07-02T04:00:00.000Z'],
    ['when the clocks go forward (23 hours)', '2027-03-14T05:00:00.000Z', '2027-03-15T04:00:00.000Z'],
    ['when the clocks go back (25 hours)', '2027-11-07T04:00:00.000Z', '2027-11-08T05:00:00.000Z'],
  ])(
    'is once per Eastern day, %s',
    async (_when, dayStarts, nextDayStarts) => {
      const starts = new Date(dayStarts);
      const next = new Date(nextDayStarts);
      const lastMoment = new Date(next.getTime() - 1);
      const maker = await player();
      const gather = now => gatherPlants(maker.id, { now });
      const refused = expect.objectContaining({ name: 'HerbalistRefusedError', code: 'gatheredToday' });

      // A gather in the last moment of the day before does not use up this day's.
      await gather(new Date(starts.getTime() - 1));
      await gather(starts);
      await expect(gather(lastMoment)).rejects.toEqual(refused);
      expect((await readHerbalist(maker.id, { now: lastMoment })).gatheredToday).toBe(true);
      expect((await readHerbalist(maker.id, { now: next })).gatheredToday).toBe(false);
      await gather(next);
      expect(sumOf((await maker.now()).plants)).toBe(18);
    },
    60000,
  );
});

describe('making', () => {
  it.each(items)(
    '%s takes exactly its plants and its fee',
    async (itemId, name, fee, plants) => {
      // One more of everything than the recipe takes, so a wrong plant would show.
      const herbPlants = Object.fromEntries(fivePlants.map(key => [key, (plants[key] ?? 0) + 1]));
      const have = Object.fromEntries(Object.keys(plants).map(key => [key, herbPlants[key]]));
      const kept = { id: 'kept', itemId: 'training-saddle', category: 'saddle', quantity: 1 };
      const maker = await player({ settings: { herbPlants, inventory: [kept], herbGatheredOn: '2026-01-01' } });

      const res = await maker.make(itemId, have, fee);
      expect({ status: res.status, body: res.body }).toMatchObject({
        status: 200,
        body: { success: true, message: `You made ${name}!`, data: { newBalance: 100 - fee } },
      });

      const left = plantCounts(Object.fromEntries(fivePlants.map(key => [key, 1])));
      expect(countsOf(res.body.data.plants)).toEqual(left);
      const after = await maker.now();
      expect(after).toMatchObject({
        money: 100 - fee,
        plants: left,
        ledger: [
          ['debit', 'herbMaking', fee],
          ['credit', 'herbMakingBurn', fee],
        ],
      });
      expect(after.settings.herbGatheredOn).toBe('2026-01-01');
      const [first, made, ...more] = after.settings.inventory;
      expect([first, more]).toEqual([kept, []]);
      expect(made).toEqual(res.body.data.item);
      expect(made).toMatchObject({
        id: expect.stringMatching(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/),
        itemId,
        category: 'herb',
        name,
        quantity: 1,
        origin: 'crafted',
        equippedToHorseId: null,
      });
    },
    60000,
  );

  it('two of the same item are two records with their own ids', async () => {
    const maker = await player({ settings: { herbPlants: plantCounts({ clover: 6 }) } });
    await maker.make('sweetCloverBundle', { clover: 6 }, 5);
    await maker.make('sweetCloverBundle', { clover: 3 }, 5);
    const { settings, plants, money } = await maker.now();
    expect(settings.inventory.map(item => item.quantity)).toEqual([1, 1]);
    expect(new Set(settings.inventory.map(item => item.id)).size).toBe(2);
    expect({ plants, money }).toEqual({ plants: plantCounts(), money: 90 });
  }, 60000);

  const onePlantShort = items.flatMap(([itemId, , fee, plants]) =>
    Object.keys(plants).map(short => [itemId, short, fee, { ...plants, [short]: plants[short] - 1 }]),
  );
  it.each(onePlantShort)(
    '%s one %s short is refused and nothing moves',
    async (itemId, _short, fee, have) => {
      const maker = await player({ settings: { herbPlants: plantCounts(have) } });
      const res = await expectNothingMoved(maker, () => maker.make(itemId, have, fee), {
        status: 400,
        code: 'notEnoughPlants',
        message: "You don't have enough plants for that.",
      });
      expect(countsOf(res.body.data.plants)).toEqual(plantCounts(have));
    },
    60000,
  );

  it('with 1 EQ too little nothing moves; with exactly the fee it is made', async () => {
    const start = { settings: { herbPlants: plantCounts({ clover: 3 }) } };
    const poor = await player({ ...start, money: 4 });
    await expectNothingMoved(poor, () => poor.make('sweetCloverBundle', { clover: 3 }, 5), {
      status: 400,
      code: 'insufficientFunds',
      message: 'Not enough EQ for that.',
    });
    const exact = await player({ ...start, money: 5 });
    expect((await exact.make('sweetCloverBundle', { clover: 3 }, 5)).status).toBe(200);
    expect(await exact.now()).toMatchObject({ money: 0, items: ['sweetCloverBundle'] });
  }, 60000);

  it.each([
    ['another price', 4],
    ['no price', undefined],
    ['the price as text', '5'],
  ])(
    'with %s it is refused with the price now, and nothing moves',
    async (_what, price) => {
      const maker = await player({ settings: { herbPlants: plantCounts({ clover: 3 }) } });
      const res = await expectNothingMoved(maker, () => maker.make('sweetCloverBundle', { clover: 3 }, price), {
        status: 409,
        code: 'priceChanged',
        message: 'The price changed. The button shows the new price.',
      });
      expect(res.body.data.currentPrice).toBe(5);
    },
    60000,
  );

  it.each([
    ['fewer than are held', { rosehip: 2, honey: 1 }],
    ['one plant left out', { rosehip: 3 }],
    ['text', { rosehip: '3', honey: '1' }],
    ['a list', [3, 1]],
    ['nothing', undefined],
    ['null', null],
  ])(
    'when the page showed %s it is refused with the plants now, and nothing moves',
    async (_what, have) => {
      const held = plantCounts({ rosehip: 3, honey: 1 });
      const maker = await player({ settings: { herbPlants: held } });
      const res = await expectNothingMoved(maker, () => maker.make('rosehipTreat', have, 5), {
        status: 409,
        code: 'stockChanged',
        message: 'Your plants just changed. Here is what you have now.',
      });
      expect(countsOf(res.body.data.plants)).toEqual(held);
    },
    60000,
  );

  it.each([
    ['Willow Bark', 'willowBarkTonic'],
    ['a feed', 'elite'],
    ['a tack recipe', 'basic-halter'],
    ['a name every object has', 'constructor'],
    ['a list', ['sweetCloverBundle']],
    ['nothing', undefined],
  ])(
    '%s is not something a Herbalist makes',
    async (_what, itemId) => {
      const maker = await player({ settings: { herbPlants: plantCounts({ clover: 9 }) } });
      await expectNothingMoved(maker, () => maker.make(itemId, { clover: 9 }, 5), {
        status: 404,
        code: 'unknownItem',
        message: "That isn't something a Herbalist makes.",
      });
    },
    60000,
  );

  it('is recorded as herbs: one line each in the Bank history, and no piece made at the workshop', async () => {
    const maker = await player({ settings: { herbPlants: plantCounts({ clover: 3, raspberryLeaf: 3 }) } });
    await maker.make('sweetCloverBundle', { clover: 3 }, 5);
    await maker.make('raspberryLeafBlend', { raspberryLeaf: 3 }, 8);

    const { transactions } = await getTransactionsForUser(maker.id);
    expect(transactions.map(({ type, category, amount }) => [type, category, amount]).sort()).toEqual([
      ['debit', 'herbMaking', 5],
      ['debit', 'herbMaking', 8],
    ]);
    expect(await prisma.userTransaction.count({ where: { userId: maker.id, category: 'crafting' } })).toBe(0);
  }, 60000);
});

describe('one press of Make, named by its key', () => {
  const start = { settings: { herbPlants: plantCounts({ clover: 3 }) } };
  const madeOnce = { money: 95, items: ['sweetCloverBundle'] };
  const press = (maker, key, have) => maker.make('sweetCloverBundle', have, 5, { 'Idempotency-Key': key });

  it('sent again after more plants came makes nothing more, even when the count is the same again', async () => {
    const maker = await player(start);
    const key = randomUUID();
    await press(maker, key, { clover: 3 });
    await gatherPlants(maker.id, { rng: () => 0 });
    await prisma.$executeRaw`UPDATE "User"
      SET "settings" = jsonb_set("settings", '{herbPlants,clover}', '3') WHERE "id" = ${maker.id}`;

    const again = await press(maker, key, { clover: 3 });
    expect({ status: again.status, data: again.body.data }).toMatchObject({ status: 200, data: { newBalance: 95 } });
    expect(again.body.data.item).toBeUndefined();
    expect(await maker.now()).toMatchObject({ ...madeOnce, plants: plantCounts({ clover: 3 }) });
  }, 60000);

  it('is answered as made after the job, the EQ and the plants are gone', async () => {
    const maker = await player(start);
    const key = randomUUID();
    await press(maker, key, { clover: 3 });
    await prisma.playerJob.delete({ where: { userId: maker.id } });
    expect((await press(maker, key, { clover: 3 })).status).toBe(200);
    expect(await maker.now()).toMatchObject(madeOnce);
  }, 60000);

  it('a refused press leaves its key free, and an empty key is refused', async () => {
    const maker = await player(start);
    const key = randomUUID();
    expect((await press(maker, key, { clover: 2 })).status).toBe(409);
    expect((await press(maker, '', { clover: 3 })).status).toBe(428);
    expect((await press(maker, 'k'.repeat(101), { clover: 3 })).status).toBe(428);
    expect((await press(maker, key, { clover: 3 })).status).toBe(200);
    expect(await maker.now()).toMatchObject(madeOnce);
  }, 60000);

  it('belongs to one player: the same key from another player makes their own', async () => {
    const [first, second] = [await player(start), await player(start)];
    const key = randomUUID();
    expect((await press(first, key, { clover: 3 })).status).toBe(200);
    const res = await press(second, key, { clover: 3 });
    expect({ status: res.status, itemId: res.body.data.item?.itemId }).toEqual({
      status: 200,
      itemId: 'sweetCloverBundle',
    });
    for (const maker of [first, second]) {
      expect(await maker.now()).toMatchObject({ ...madeOnce, plants: plantCounts() });
    }
  }, 60000);

  it('belongs to one herb: the same key makes a second herb too', async () => {
    const maker = await player({ settings: { herbPlants: plantCounts({ clover: 3, raspberryLeaf: 3 }) } });
    const key = randomUUID();
    expect((await press(maker, key, { clover: 3 })).status).toBe(200);
    const res = await maker.make('raspberryLeafBlend', { raspberryLeaf: 3 }, 8, { 'Idempotency-Key': key });
    expect({ status: res.status, itemId: res.body.data.item?.itemId }).toEqual({
      status: 200,
      itemId: 'raspberryLeafBlend',
    });
    expect(await maker.now()).toMatchObject({
      money: 87,
      plants: plantCounts(),
      items: ['sweetCloverBundle', 'raspberryLeafBlend'],
    });
  }, 60000);
});

describe('an herb in the inventory', () => {
  it('is called Herb, cannot be worn, and is not offered for a horse', async () => {
    const maker = await player({ settings: { herbPlants: plantCounts({ clover: 3 }) } });
    await maker.make('sweetCloverBundle', { clover: 3 }, 5);
    const horse = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: 'TestFixture-t4ekc1-horse',
        sex: 'Mare',
        dateOfBirth: new Date('2020-01-01T00:00:00Z'),
        age: 6,
        userId: maker.id,
      }),
    });

    const { items: owned } = (await maker.get('/inventory')).body.data;
    expect(owned.map(({ name, categoryLabel }) => [name, categoryLabel])).toEqual([['Sweet Clover Bundle', 'Herb']]);

    const listed = await maker.get(`/horses/${horse.id}/equippable`);
    expect({ status: listed.status, data: listed.body.data }).toEqual({ status: 200, data: { tack: [], feed: [] } });

    const before = await maker.now();
    const worn = await maker.post('/inventory/equip', { inventoryItemId: owned[0].id, horseId: horse.id });
    expect([worn.status, worn.body.message]).toEqual([400, 'That item is not tack and cannot be put on a horse.']);
    expect(await maker.now()).toEqual(before);
    const { tack } = await prisma.horse.findUnique({ where: { id: horse.id }, select: { tack: true } });
    expect(Object.keys(tack ?? {})).not.toContain('herb');
  }, 60000);
});

describe('the service itself', () => {
  it('refuses by the same rule at the moment Premium ends', async () => {
    const endsAt = new Date('2027-01-10T05:00:00Z');
    const maker = await player({
      premium: { startsAt: new Date('2026-06-01T04:00:00Z'), endsAt },
      settings: { herbPlants: plantCounts({ clover: 6 }) },
    });
    const bundle = clover => ({ userId: maker.id, itemId: 'sweetCloverBundle', have: { clover }, price: 5 });
    await makeHerb(bundle(6), { now: new Date(endsAt.getTime() - 1) });
    const error = await makeHerb(bundle(3), { now: endsAt }).catch(reason => reason);
    expect(error).toBeInstanceOf(HerbalistRefusedError);
    expect(error.code).toBe('notHerbalist');
    await expect(gatherPlants(maker.id, { now: endsAt })).rejects.toMatchObject({ code: 'notHerbalist' });
    expect(await maker.now()).toMatchObject({ money: 95, plants: plantCounts({ clover: 3 }) });
  }, 60000);
});
