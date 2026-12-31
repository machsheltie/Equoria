/**
 * A player uses a grooming product on a horse for seven Eastern days, and the horse reads
 * send the active products (Equoria-ool9i, owner ruling Q-DESK-975 A).
 * POST /api/v1/horses/:id/use-grooming-product  Body: { inventoryItemId }
 *
 * The products are not on sale yet, so each test puts them in the inventory itself.
 * Real database, real HTTP with sign-in and CSRF, real sale and foaling.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { createBarrierClient, holdLock, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { createFoalFromPregnancy } from '../services/foalingService.mjs';
import { calculatePhenotype } from '../services/phenotypeCalculationService.mjs';

const origin = 'http://localhost:3000';
const fixturePrefix = 'TestFixture-ool9i';
const uniq = () => randomBytes(6).toString('hex');
const dayMs = 24 * 60 * 60 * 1000;

const today = () => gameDayIndex(new Date());
/** Noon-ish Eastern, `days` game days ago. */
const daysAgo = days => new Date(startOfGameDayIndex(today() - days).getTime() + dayMs / 2).toISOString();
/** The Eastern date `days` after today. */
const dateIn = days => gameDateKey(startOfGameDayIndex(today() + days));

const names = {
  'coat-oil': 'Coat Oil',
  'mane-tail-conditioner': 'Mane and Tail Conditioner',
  'braiding-bands': 'Braiding Bands',
  whitener: 'Whitener',
};
const product = (itemId, id = `inv-${itemId}`, quantity = 1) => ({
  id,
  itemId,
  category: 'grooming',
  name: names[itemId],
  quantity,
  equippedToHorseId: null,
});
const tackRecord = (itemId, category, horseId = null) => ({
  id: `inv-${itemId}`,
  itemId,
  category,
  name: itemId,
  quantity: 1,
  equippedToHorseId: horseId,
});

const plainLegs = {
  frontLeft: 'none',
  frontRight: 'none',
  hindLeft: 'none',
  hindRight: 'none',
};
const unmarked = { colorName: 'Bay', shade: 'Standard', faceMarking: 'none', legMarkings: plainLegs };

const noPattern = {
  E_Extension: 'e/e',
  A_Agouti: 'A/a',
  Cr_Cream: 'n/n',
  G_Gray: 'g/g',
  Rn_Roan: 'rn/rn',
  W_DominantWhite: 'w/w',
  TO_Tobiano: 'to/to',
  O_FrameOvero: 'n/n',
  SB1_Sabino1: 'n/n',
  SW_SplashWhite: 'n/n',
  LP_LeopardComplex: 'lp/lp',
  PATN1_Pattern1: 'patn1/patn1',
  Prl_Pearl: 'n/n',
  BR1_Brindle1: 'n/n',
};
/** A horse with these genes, the coat the live engine gives them, and no face or leg white. */
const withGenes = genes => {
  const colorGenotype = { ...noPattern, ...genes };
  return {
    colorGenotype,
    phenotype: {
      ...calculatePhenotype(colorGenotype, null),
      faceMarking: 'none',
      legMarkings: plainLegs,
    },
  };
};

describe('use a grooming product on a horse (Equoria-ool9i)', () => {
  const cleanup = createCleanupTracker();
  const barrierClient = createBarrierClient();
  let players;
  let owner;
  let horse;

  beforeAll(() => barrierClient.$connect());
  afterAll(() => barrierClient.$disconnect());

  async function makePlayer(label, money = 0) {
    const tag = uniq();
    const user = await prisma.user.create({
      data: {
        emailVerified: true,
        username: `${fixturePrefix}-${label}-${tag}`.slice(0, 30),
        email: `${fixturePrefix}-${label}-${tag}@example.com`,
        password: 'irrelevant-not-a-login-test',
        firstName: 'Grooming',
        lastName: 'Player',
        money,
        settings: {},
      },
    });
    players.push(user.id);
    return { ...user, token: generateTestToken({ id: user.id, email: user.email, role: 'user' }) };
  }

  const makeHorse = async (userId, data = {}) =>
    prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `${fixturePrefix} ${uniq()}`,
        sex: 'Mare',
        dateOfBirth: gameCalendarDate(new Date(), -6 * 7),
        age: 6,
        userId,
        healthStatus: 'Excellent',
        ...data,
      }),
    });

  const post = async (player, path, body = {}, { csrf = true } = {}) => {
    const c = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${player.token}`] });
    const req = request(app)
      .post(`/api/v1${path}`)
      .set('Authorization', `Bearer ${player.token}`)
      .set('Origin', origin)
      .set('Cookie', c.cookieHeader);
    return (csrf ? req.set('X-CSRF-Token', c.csrfToken) : req).send(body);
  };
  const get = (player, path) =>
    request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${player.token}`).set('Origin', origin);
  const use = (inventoryItemId, { player = owner, horseId = horse.id, ...options } = {}) =>
    post(player, `/horses/${horseId}/use-grooming-product`, { inventoryItemId }, options);

  const setInventory = (inventory, userId = owner.id) =>
    prisma.user.update({ where: { id: userId }, data: { settings: { inventory } } });
  const inventoryOf = async (userId = owner.id) =>
    (await prisma.user.findUnique({ where: { id: userId }, select: { settings: true } })).settings.inventory;
  const setHorse = data => prisma.horse.update({ where: { id: horse.id }, data });
  const tackOf = async (id = horse.id) =>
    (await prisma.horse.findUnique({ where: { id }, select: { tack: true } })).tack;

  beforeEach(async () => {
    players = [];
    const mine = field => ({ where: { [field]: { in: players } } });
    cleanup.add(() => prisma.notification.deleteMany(mine('userId')), 'notifications');
    cleanup.add(() => prisma.horseSale.deleteMany(mine('sellerId')), 'horseSales');
    cleanup.add(() => prisma.horse.deleteMany({ where: { dam: mine('userId').where } }), 'foals');
    cleanup.add(() => prisma.horse.deleteMany(mine('userId')), 'horses');
    cleanup.add(() => prisma.userTransaction.deleteMany(mine('userId')), 'userTransactions');
    cleanup.add(() => prisma.user.deleteMany(mine('id')), 'users');
    owner = await makePlayer('own');
    horse = await makeHorse(owner.id, { phenotype: unmarked });
  }, 60000);

  afterEach(() => cleanup.run(), 30000);

  /** Refused with this status, and neither the inventory nor the horse changed. */
  async function expectRefused(send, status) {
    const before = [await inventoryOf(), await prisma.horse.findUnique({ where: { id: horse.id } })];
    const res = await send();
    expect(res.status).toBe(status);
    expect(await inventoryOf()).toEqual(before[0]);
    expect(await prisma.horse.findUnique({ where: { id: horse.id } })).toEqual(before[1]);
    return res.body.message;
  }

  it('1. one use takes one unit, writes the instant, and leaves everything else alone', async () => {
    const worn = {
      saddle: 'dressage-saddle',
      decorations: ['show-ribbon'],
      glitterSpray: { sprayedAt: daysAgo(1) },
    };
    await setHorse({
      tack: { ...worn, groomingProducts: { braidingBands: { usedAt: daysAgo(2) } } },
    });
    const others = [product('coat-oil', 'inv-second'), tackRecord('show-ribbon', 'decorative', horse.id)];
    await prisma.user.update({
      where: { id: owner.id },
      data: { settings: { inventory: [product('coat-oil', 'inv-first', 2), ...others], tour: 'done' } },
    });
    const rowBefore = await prisma.horse.findUnique({ where: { id: horse.id } });
    const sentAt = Date.now();

    const res = await use('inv-first');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      horseId: horse.id,
      groomingProduct: {
        itemId: 'coat-oil',
        name: 'Coat Oil',
        line: 'Coat: gleaming',
        lastDay: dateIn(6),
      },
    });
    const lastDay = new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${dateIn(6)}T12:00:00Z`));
    expect(res.body.message).toBe(
      `${horse.name}'s coat is gleaming. It counts in Conformation Shows judged through ${lastDay}.`,
    );

    const settings = (await prisma.user.findUnique({ where: { id: owner.id } })).settings;
    expect(settings).toEqual({
      inventory: [product('coat-oil', 'inv-first', 1), ...others],
      tour: 'done',
    });
    const {
      tack,
      updatedAt: _after,
      ...row
    } = await prisma.horse.findUnique({
      where: { id: horse.id },
    });
    const { tack: tackBefore, updatedAt: _before, ...before } = rowBefore;
    const { usedAt } = tack.groomingProducts.coatOil;
    expect(usedAt).toBe(new Date(usedAt).toISOString());
    expect(new Date(usedAt).getTime()).toBeGreaterThanOrEqual(sentAt);
    expect(new Date(usedAt).getTime()).toBeLessThanOrEqual(Date.now());
    expect(tack).toEqual({
      ...tackBefore,
      groomingProducts: { ...tackBefore.groomingProducts, coatOil: { usedAt } },
    });
    // Nothing else on the horse moves: no health, bond or date (no stress or health effect).
    expect(row).toEqual(before);

    // The last unit of a record takes the record away.
    await setHorse({ tack: worn });
    expect((await use('inv-first')).status).toBe(200);
    expect(await inventoryOf()).toEqual(others);
  });

  it('2. the same product is refused while it lasts, and works on the seventh day after', async () => {
    await setInventory([product('coat-oil'), product('mane-tail-conditioner')]);
    await setHorse({ tack: { groomingProducts: { coatOil: { usedAt: daysAgo(6) } } } });
    const message = await expectRefused(() => use('inv-coat-oil'), 400);
    expect(message).toContain('Coat Oil');
    // A different product has its own week.
    expect((await use('inv-mane-tail-conditioner')).status).toBe(200);

    await setHorse({ tack: { groomingProducts: { coatOil: { usedAt: daysAgo(7) } } } });
    const again = await use('inv-coat-oil');
    expect(again.status).toBe(200);
    expect(again.body.data.groomingProduct.lastDay).toBe(dateIn(6));
    expect(await inventoryOf()).toEqual([]);
  });

  describe('3. at the same moment', () => {
    const userRowLock = tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`;

    it.each([
      ['two separate records', [product('coat-oil', 'inv-a'), product('coat-oil', 'inv-b')], ['inv-a', 'inv-b']],
      ['one record of two', [product('coat-oil', 'inv-a', 2)], ['inv-a', 'inv-a']],
    ])('two uses of %s consume one unit', async (_label, inventory, ids) => {
      await setInventory(inventory);
      const results = await raceBehindLock(
        barrierClient,
        userRowLock,
        ids.map(id => () => use(id)),
      );
      expect(results.map(r => r.status).sort()).toEqual([200, 409]);
      const left = await inventoryOf();
      expect(left.reduce((sum, record) => sum + record.quantity, 0)).toBe(1);
      expect(Object.keys((await tackOf()).groomingProducts)).toEqual(['coatOil']);
    });

    it('a product another request put on while this one waited is refused, unit kept', async () => {
      await setInventory([product('coat-oil')]);
      const usedAt = new Date().toISOString();
      const barrier = await holdLock(barrierClient, async tx => {
        await userRowLock(tx);
        await tx.horse.update({
          where: { id: horse.id },
          data: { tack: { groomingProducts: { coatOil: { usedAt } } } },
        });
      });
      const sent = Promise.resolve(use('inv-coat-oil'));
      try {
        await barrier.waitForQueued(1);
      } finally {
        await barrier.release();
      }
      expect((await sent).status).toBe(400);
      expect(await inventoryOf()).toEqual([product('coat-oil')]);
      expect(await tackOf()).toEqual({ groomingProducts: { coatOil: { usedAt } } });
    });

    it('a horse sold while the use waits: 409, unit kept, the horse untouched', async () => {
      const buyer = await makePlayer('buy');
      await setInventory([product('coat-oil')]);
      const barrier = await holdLock(barrierClient, async tx => {
        await userRowLock(tx);
        await tx.horse.update({ where: { id: horse.id }, data: { userId: buyer.id } });
      });
      const sent = Promise.resolve(use('inv-coat-oil'));
      try {
        await barrier.waitForQueued(1);
      } finally {
        await barrier.release();
      }
      expect((await sent).status).toBe(409);
      expect(await inventoryOf()).toEqual([product('coat-oil')]);
      expect((await tackOf())?.groomingProducts).toBeUndefined();
    });
  });

  describe('4. Whitener needs white you can see', () => {
    it.each([
      ['a face marking', { ...unmarked, faceMarking: 'star' }],
      ['a leg marking', { ...unmarked, legMarkings: { ...plainLegs, hindLeft: 'sock' } }],
      ['Body White', { ...unmarked, advancedMarkings: { bodyWhitePresent: true } }],
    ])('works with only %s', async (_label, phenotype) => {
      await setInventory([product('whitener')]);
      await setHorse({ phenotype });
      expect((await use('inv-whitener')).status).toBe(200);
      expect(await inventoryOf()).toEqual([]);
    });

    // Q-DESK-1135 A: a white coat pattern that can be seen is white you can see.
    it.each([
      ['a Tobiano', { E_Extension: 'E/e', TO_Tobiano: 'TO/to' }],
      ['a Sabino', { SB1_Sabino1: 'SB1/n' }],
      ['two splash genes', { SW_SplashWhite: 'SW1/SW1' }],
    ])('works on %s with no face or leg white', async (_label, genes) => {
      await setInventory([product('whitener')]);
      await setHorse(withGenes(genes));
      expect((await use('inv-whitener')).status).toBe(200);
      expect(await inventoryOf()).toEqual([]);
    });

    // The page names these coats as white patterns, whatever genes are under the name.
    it.each([
      'Blanket',
      'Snowcap',
      'Leopard',
      'Near Leopard',
      'Peacock Leopard',
      'Fewspot Leopard',
      'Moderate Snowflake Leopard',
      'Dominant White Sabino',
    ])('works on a horse called %s with no face or leg white', async colorName => {
      await setInventory([product('whitener')]);
      await setHorse({ phenotype: { ...unmarked, colorName }, colorGenotype: noPattern });
      expect((await use('inv-whitener')).status).toBe(200);
      expect(await inventoryOf()).toEqual([]);
    });

    it('is refused in the same words for every horse without it, whatever it carries', async () => {
      await setInventory([product('whitener')]);
      const horses = {
        plain: { phenotype: unmarked },
        carriesFrame: {
          phenotype: { ...unmarked, hasFrameOvero: true },
          colorGenotype: { O_FrameOvero: 'O/n' },
        },
        carriesOneSplash: withGenes({ SW_SplashWhite: 'SW1/n' }),
        tobianoOnANearlyWhiteCoat: withGenes({ Cr_Cream: 'Cr/Cr', TO_Tobiano: 'TO/to' }),
        otherMarkings: {
          phenotype: {
            ...unmarked,
            advancedMarkings: {
              bodyWhitePresent: false,
              bloodyShoulderPresent: true,
              snowflakePresent: true,
              frostPresent: true,
            },
          },
        },
        greyHidingALeopard: {
          phenotype: { ...unmarked, colorName: 'Dapple Grey', isGrey: true, isAppaloosa: true },
          colorGenotype: { ...noPattern, G_Gray: 'G/g', LP_LeopardComplex: 'LP/LP' },
        },
        noLegsRecorded: { phenotype: { colorName: 'Bay' } },
        unreadable: { phenotype: { faceMarking: 3, legMarkings: 'white', advancedMarkings: [] } },
      };
      for (const data of Object.values(horses)) {
        await setHorse(data);
        expect(await expectRefused(() => use('inv-whitener'), 400)).toBe(
          `Whitener brightens white you can see on a horse, and ${horse.name} has none.`,
        );
      }
    });
  });

  it("5. refuses another player's horse, a missing horse, a missing product and a bad request", async () => {
    const other = await makePlayer('oth');
    const theirs = await makeHorse(other.id);
    await setInventory([product('coat-oil'), tackRecord('glitter-spray', 'decorative')]);
    await expectRefused(() => use('inv-coat-oil', { horseId: theirs.id }), 404);
    expect(await tackOf(theirs.id)).toEqual(theirs.tack);
    await expectRefused(() => use('inv-coat-oil', { horseId: 2147483647 }), 404);
    await expectRefused(() => use('inv-nope'), 404);
    // Something else in the inventory is not a grooming product.
    await expectRefused(() => use('inv-glitter-spray'), 404);
    for (const bad of [undefined, '', '   ', 7, { id: 'inv-coat-oil' }, ['inv-coat-oil']]) {
      await expectRefused(() => use(bad), 400);
    }
    await expectRefused(() => use('inv-coat-oil', { csrf: false }), 403);
  });

  it('a request with no item is refused in words a player can read', async () => {
    const res = await use(undefined);
    expect(res.status).toBe(400);
    expect(res.body.errors.map(error => error.msg)).toEqual(['Choose a grooming product to use.']);
  });

  it('6. a sold horse keeps the treatment, and the seller keeps the unused products', async () => {
    const buyer = await makePlayer('buy', 10000);
    await setInventory([product('coat-oil', 'inv-a'), product('coat-oil', 'inv-b')]);
    expect((await use('inv-a')).status).toBe(200);
    const { groomingProducts } = await tackOf();
    await setHorse({ forSale: true, salePrice: 400 });

    expect((await post(buyer, `/marketplace/buy/${horse.id}`, { price: 400 })).status).toBe(200);
    expect((await tackOf()).groomingProducts).toEqual(groomingProducts);
    expect(await inventoryOf()).toEqual([product('coat-oil', 'inv-b')]);
    const read = await get(buyer, `/horses/${horse.id}`);
    expect(read.body.data.groomingProducts.map(p => p.name)).toEqual(['Coat Oil']);
  });

  it('7. a foal can be treated, and the newborn of a treated mare has nothing on it', async () => {
    const foalOwned = await makeHorse(owner.id, { age: 0, dateOfBirth: gameCalendarDate(new Date(), -2) });
    const sire = await makeHorse(owner.id, { sex: 'Stallion' });
    await setInventory([product('coat-oil', 'inv-a'), product('coat-oil', 'inv-b')]);
    expect((await use('inv-a', { horseId: foalOwned.id })).status).toBe(200);
    expect((await use('inv-b')).status).toBe(200);

    const mare = await prisma.horse.findUnique({ where: { id: horse.id } });
    await setHorse({
      breedId: sire.breedId ?? mare.breedId,
      inFoalSinceDate: new Date(Date.now() - 8 * dayMs),
      pregnancySireId: sire.id,
      pregnancyFeedingsByTier: {},
    });
    await createFoalFromPregnancy({ damId: horse.id });
    const born = await prisma.horse.findFirst({ where: { damId: horse.id } });
    expect(born).not.toBeNull();
    expect(born.tack?.groomingProducts).toBeUndefined();
    const read = await get(owner, `/horses/${born.id}`);
    expect(read.body.data.groomingProducts).toEqual([]);
  });

  it('8. Equip refuses a product, and the Equip list leaves it out', async () => {
    await setInventory([product('coat-oil'), tackRecord('dressage-saddle', 'saddle')]);
    await expectRefused(
      () => post(owner, '/inventory/equip', { inventoryItemId: 'inv-coat-oil', horseId: horse.id }),
      400,
    );
    const list = await get(owner, `/horses/${horse.id}/equippable`);
    expect(list.status).toBe(200);
    expect(list.body.data.tack.map(i => i.itemId)).toEqual(['dressage-saddle']);
    // The Inventory page still lists it, under its own word.
    const inventory = await get(owner, '/inventory');
    const listed = inventory.body.data.items.find(i => i.itemId === 'coat-oil');
    expect(listed.categoryLabel).toBe('Grooming');
  });

  describe('9. what the reads send', () => {
    const lateUse = () => new Date(startOfGameDayIndex(today()).getTime() - 30 * 60 * 1000).toISOString();
    let stored;

    beforeEach(async () => {
      stored = {
        // 11:30 pm Eastern yesterday, which is already today in UTC.
        coatOil: { usedAt: lateUse() },
        maneTailConditioner: { usedAt: daysAgo(6) },
        braidingBands: { usedAt: daysAgo(7) },
        whitener: { usedAt: 'not a date' },
      };
      await setHorse({
        tack: { saddle: 'dressage-saddle', decorations: ['show-ribbon'], groomingProducts: stored },
      });
    });

    it('the owner gets the active products and their last Eastern day', async () => {
      const res = await get(owner, `/horses/${horse.id}`);
      expect(res.body.data.groomingProducts).toEqual([
        { itemId: 'coat-oil', name: 'Coat Oil', line: 'Coat: gleaming', lastDay: dateIn(5) },
        {
          itemId: 'mane-tail-conditioner',
          name: 'Mane and Tail Conditioner',
          line: 'Mane and tail: silky',
          lastDay: dateIn(0),
        },
      ]);
    });

    it('a visitor and the overview get the lines alone', async () => {
      const lines = ['Coat: gleaming', 'Mane and tail: silky'];
      const visitor = await makePlayer('vis');
      const visit = await get(visitor, `/horses/${horse.id}/visit`);
      expect(visit.status).toBe(200);
      expect(visit.body.data.groomingLines).toEqual(lines);
      const overview = await get(owner, `/horses/${horse.id}/overview`);
      expect(overview.body.data.groomingLines).toEqual(lines);
      // The worn tack is still there.
      expect(overview.body.data.tack).toEqual({
        saddle: 'dressage-saddle',
        decorations: ['show-ribbon'],
      });
    });

    it('no answer that carries the horse sends a stored key or date', async () => {
      await setInventory([
        { ...tackRecord('basic', 'feed'), id: 'feed-basic', quantity: 5 },
        tackRecord('show-ribbon', 'decorative', horse.id),
      ]);
      await setHorse({ equippedFeedType: 'basic', lastFedDate: null });
      const visitor = await makePlayer('vis');
      const answers = {
        list: await get(owner, '/horses'),
        horse: await get(owner, `/horses/${horse.id}`),
        overview: await get(owner, `/horses/${horse.id}/overview`),
        visit: await get(visitor, `/horses/${horse.id}/visit`),
        inventory: await get(owner, '/inventory'),
        feed: await post(owner, `/horses/${horse.id}/feed`),
        decoration: await post(owner, '/tack-shop/unequip-decoration', {
          horseId: horse.id,
          itemId: 'show-ribbon',
        }),
      };
      for (const [name, res] of Object.entries(answers)) {
        expect([name, res.status]).toEqual([name, 200]);
        const sent = JSON.stringify(res.body);
        const leaked = ['usedAt', ...Object.keys(stored), stored.coatOil.usedAt].filter(text =>
          sent.includes(`"${text}"`),
        );
        expect([name, leaked]).toEqual([name, []]);
      }
      // The answers were trimmed, not the horse.
      expect((await tackOf()).groomingProducts).toEqual(stored);
    });

    it('a horse without products sends an empty list', async () => {
      await setHorse({ tack: {} });
      const res = await get(owner, `/horses/${horse.id}`);
      expect(res.body.data.groomingProducts).toEqual([]);
    });
  });

  describe('only a whole number of 1 or more can be used', () => {
    it.each([
      ['0', 0],
      ['negative', -1],
      ['the text "2"', '2'],
      ['1.5', 1.5],
      ['null', null],
    ])('a record with quantity %s is refused and nothing is written', async (_label, quantity) => {
      await setInventory([{ ...product('coat-oil'), quantity }]);
      const message = await expectRefused(() => use('inv-coat-oil'), 404);
      expect(message).toBe('That grooming product is not in your inventory.');
    });

    const { quantity: _one, ...noQuantity } = product('coat-oil');
    it.each([
      ['no quantity field means one', noQuantity, []],
      ['quantity 1 is used up', product('coat-oil'), []],
      ['quantity 2 leaves one', product('coat-oil', 'inv-coat-oil', 2), [product('coat-oil')]],
    ])('%s', async (_label, record, left) => {
      await setInventory([record]);
      expect((await use('inv-coat-oil')).status).toBe(200);
      expect(await inventoryOf()).toEqual(left);
      expect((await tackOf()).groomingProducts.coatOil.usedAt).toEqual(expect.any(String));
    });
  });
});
