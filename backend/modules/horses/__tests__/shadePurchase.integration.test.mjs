/**
 * POST /premium-shop/horses/:id/shade (Equoria-li9s4.5): a player buys their horse a new shade
 * for 4 Premium Tokens (Q-DESK-1216), its picture with it (Q-DESK-1212), and the horse's hidden
 * record follows, so its foals do too (Q-DESK-1213).
 *
 * Real Express app, real database, seeded breeds, no mocks. In the races a second client holds a
 * real row lock until every request is seen waiting for it, so the order is made, not hoped for.
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import {
  createBarrierClient,
  holdLock,
  horseRowLock,
  raceBehindLock,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { alignAppearanceShades } from '../../../scripts/align-appearance-shades.mjs';
import { coatImageUrl } from '../services/coatImageService.mjs';
import { premiumShopOpenSetting } from '../../economy/index.mjs';
import { claimHorseOwnershipTx } from '../services/horseOwnershipService.mjs';
import {
  bayGenes,
  buy,
  coat,
  pigmentFits,
  post,
  shadePrice,
  shadeShop,
  stored,
  unpaintedShade,
} from './shadePurchaseTestUtils.mjs';

const shop = shadeShop('TestFixture-li9s45');

// The shop ships closed (Equoria-li9s4.13); these are the tests of what it sells once open.
app.set(premiumShopOpenSetting, true);

const barrierClient = createBarrierClient();

beforeAll(() => barrierClient.$connect());
afterAll(async () => {
  await barrierClient.$disconnect();
  await shop.cleanUp();
}, 60000);

const playerRowLock = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;

/** `after` is `before` in another shade: name, picture and pigment part, and nothing else. */
function expectOnlyTheShadeChanged(before, after, colorName, breedName = 'Morgan') {
  expect(after).toEqual({
    ...before,
    phenotype: { ...before.phenotype, colorName, shade: 'standard' },
    imageUrl: coatImageUrl(breedName, { colorName }),
    appearanceTendencies: {
      ...before.appearanceTendencies,
      pigment: after.appearanceTendencies.pigment,
    },
    updatedAt: after.updatedAt,
  });
}

/** What the shade script of the genetics switch would still correct on this horse. */
const shadeScriptOn = horseId =>
  alignAppearanceShades({ horseIds: [horseId], seed: 'shadePurchaseTestSeedOfThisFileOnly', log: () => {} });

describe('buying a new shade', () => {
  it('changes the name, the picture, the tokens and the hidden pigment part, and nothing else', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay', { shade: 'light' });
    const before = await stored(owner, horse.id);
    expect(pigmentFits(before.horse.appearanceTendencies, 'Copper Bay')).toBe(false);
    expect(await shadeScriptOn(horse.id)).toMatchObject({ scanned: 1, alreadyFits: 1 });

    const answer = await buy(owner, horse.id, 'Copper Bay');
    expect(answer.status).toBe(200);
    // The whole answer: a gene, a weight, a shade key or the hidden record in it fails here.
    expect(answer.body).toEqual({
      success: true,
      message: `${horse.name} is now Copper Bay.`,
      data: {
        horse: {
          id: horse.id,
          name: horse.name,
          colorName: 'Copper Bay',
          imageUrl: '/images/breeds/morgan/copperbay.webp',
        },
        balance: 6,
      },
    });

    const after = await stored(owner, horse.id);
    expectOnlyTheShadeChanged(before.horse, after.horse, 'Copper Bay');
    expect(pigmentFits(after.horse.appearanceTendencies, 'Copper Bay')).toBe(true);
    expect(after.balance).toBe(10 - shadePrice);
    expect(after.entries).toBe(before.entries + 1);
    expect(after.birthShade).toEqual({ horseId: horse.id, colorName: 'Golden Bay', shade: 'light' });
    expect(await shadeScriptOn(horse.id)).toMatchObject({ scanned: 1, alreadyFits: 1, toWrite: 0 });
  });

  it('is written in the wallet as horse and color name only, so an honest repeat compares equal', async () => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay');
    expect((await buy(owner, horse.id, 'Honey Bay')).status).toBe(200);
    expect(
      await prisma.premiumTokenEntry.findFirst({
        where: { userId: owner.id, type: 'spend' },
        select: { source: true, change: true, details: true },
      }),
    ).toEqual({
      source: 'horseShade',
      change: -shadePrice,
      details: { horseId: horse.id, colorName: 'Honey Bay' },
    });
  });

  it.each([
    ['Liver Chestnut', 'Light Chestnut'],
    ['Nonfading Black', 'Fading Black'],
    ['Golden Palomino', 'Isabella Palomino'],
    ['Copper Buckskin', 'Buttermilk Buckskin'],
    ['Light Seal Brown', 'Black Seal Brown'],
  ])('a %s can become a %s, hidden record included', async (born, bought) => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, born);
    const before = await stored(owner, horse.id);
    expect(pigmentFits(before.horse.appearanceTendencies, bought)).toBe(false);
    expect((await buy(owner, horse.id, bought)).status).toBe(200);
    const after = await stored(owner, horse.id);
    expectOnlyTheShadeChanged(before.horse, after.horse, bought);
    expect(pigmentFits(after.horse.appearanceTendencies, bought)).toBe(true);
  });

  it('leaves the hidden record of a grey exactly as it was: a grey name says nothing about it', async () => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Dapple Grey');
    const before = await stored(owner, horse.id);
    expect((await buy(owner, horse.id, 'Steel Grey')).status).toBe(200);
    const after = await stored(owner, horse.id);
    expectOnlyTheShadeChanged(before.horse, after.horse, 'Steel Grey');
    expect(after.horse.appearanceTendencies).toEqual(before.horse.appearanceTendencies);
  });

  // Equoria-yew2m (the approved LP dosage plan, R2 and V1): the record is the family's, not the shade's.
  it.each([
    [
      'a grey that carries the leopard gene',
      'Dapple Grey',
      'Steel Grey',
      { G_Gray: 'G/g', LP_LeopardComplex: 'lp/LP' },
    ],
    ['an ordinary horse of a leopard family', 'Golden Bay', 'Copper Bay', { LP_LeopardComplex: 'lp/lp' }],
  ])('keeps the leopard family record of %s', async (_label, born, bought, genes) => {
    const leopardFamily = { version: 1, familyWhite: -0.35 };
    const owner = await shop.player();
    const horse = await shop.horse(owner, born, {
      colorGenotype: { ...bayGenes, ...genes },
      phenotype: { ...coat(born), leopardFamily },
    });
    const before = await stored(owner, horse.id);
    const answer = await buy(owner, horse.id, bought);
    expect(answer.status).toBe(200);
    expect(JSON.stringify(answer.body)).not.toMatch(/leopardFamily|familyWhite/);
    const after = await stored(owner, horse.id);
    expect(after.horse.phenotype.leopardFamily).toEqual(leopardFamily);
    expectOnlyTheShadeChanged(before.horse, after.horse, bought);
  });

  it('keeps the shade of its birth through later purchases, and can go back to it for the same price', async () => {
    const owner = await shop.player(12);
    const horse = await shop.horse(owner, 'Golden Bay', { shade: null });
    const born = { horseId: horse.id, colorName: 'Golden Bay', shade: null };
    for (const [colorName, balance] of [
      ['Copper Bay', 8],
      ['Mahogany Bay', 4],
      ['Golden Bay', 0],
    ]) {
      expect((await buy(owner, horse.id, colorName)).status).toBe(200);
      const now = await stored(owner, horse.id);
      expect(now.birthShade).toEqual(born);
      expect(now.balance).toBe(balance);
      expect(now.horse.phenotype.colorName).toBe(colorName);
      expect(now.horse.imageUrl).toBe(coatImageUrl('Morgan', { colorName }));
      expect(pigmentFits(now.horse.appearanceTendencies, colorName)).toBe(true);
    }
  });
});

describe('a refused purchase charges nothing and changes nothing', () => {
  async function expectRefused(player, horseId, send, status, body) {
    const before = await stored(player, horseId);
    const answer = await send();
    expect({ status: answer.status, body: answer.body }).toMatchObject({ status, body });
    expect(await stored(player, horseId)).toEqual(before);
    return answer;
  }
  const notAvailable = {
    success: false,
    message: 'That shade is not available for this horse.',
    data: { code: 'shadeNotAvailable' },
  };

  it.each([
    ['another color', 'Nonfading Black'],
    ['Wild Bay', 'Wild Bay'],
    ['a made-up name', 'Moonbeam Bay'],
    ['a shade key', 'copper'],
    ['the plain color', 'Bay'],
    ['the shade it has', 'Golden Bay'],
    ['a name the database cannot store', 'Copper Bay\u0000'],
    ['an empty name', ''],
    ['no name', undefined],
    ['a number', 7],
    ['a list', ['Copper Bay']],
    ['an object', { colorName: 'Copper Bay' }],
  ])('for %s', async (_what, colorName) => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay');
    await expectRefused(owner, horse.id, () => buy(owner, horse.id, colorName), 400, notAvailable);
  });

  async function expectShadeRefused({ breedName, born, wanted }) {
    const owner = await shop.player();
    const horse = await shop.horse(owner, born, { breedName });
    await expectRefused(owner, horse.id, () => buy(owner, horse.id, wanted), 400, notAvailable);
  }

  it.each(['Bay', 'Grey'])('for a %s shade that has no picture yet', async color => {
    await expectShadeRefused(await unpaintedShade(color));
  });

  it('for a Wild Bay horse', async () => {
    await expectShadeRefused({ breedName: 'Morgan', born: 'Wild Bay', wanted: 'Golden Bay' });
  });

  it("for another player's horse, answered as one that does not exist", async () => {
    const owner = await shop.player();
    const thief = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay');
    const press = () => buy(thief, horse.id, 'Copper Bay');
    const others = await expectRefused(thief, horse.id, press, 404, { success: false });
    const missing = await buy(thief, 2147483647, 'Copper Bay');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(others.body);
  });

  it('for a horse on the sale list', async () => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay', { forSale: true, salePrice: 400 });
    await expectRefused(owner, horse.id, () => buy(owner, horse.id, 'Copper Bay'), 409, {
      message: `Take ${horse.name} off the sale list first.`,
      data: { code: 'horseForSale' },
    });
  });

  it.each([0, shadePrice - 1])('with %s tokens', async tokens => {
    const owner = await shop.player(tokens);
    const horse = await shop.horse(owner, 'Golden Bay');
    await expectRefused(owner, horse.id, () => buy(owner, horse.id, 'Copper Bay'), 400, {
      data: { code: 'notEnoughTokens' },
    });
  });

  it.each([shadePrice - 1, shadePrice + 1, `${shadePrice}`, null])(
    'when the button showed the price %p, and says the price now',
    async price => {
      const owner = await shop.player();
      const horse = await shop.horse(owner, 'Golden Bay');
      await expectRefused(owner, horse.id, () => buy(owner, horse.id, 'Copper Bay', { price }), 409, {
        data: { code: 'priceChanged', currentPrice: shadePrice },
      });
    },
  );

  it('without a usable key for the press, or without the page’s own token', async () => {
    const owner = await shop.player();
    const horse = await shop.horse(owner, 'Golden Bay');
    const press = options => () => buy(owner, horse.id, 'Copper Bay', options);
    await expectRefused(owner, horse.id, press({ key: null }), 428, { success: false });
    await expectRefused(owner, horse.id, press({ key: 'k'.repeat(101) }), 428, { success: false });
    await expectRefused(owner, horse.id, press({ csrf: false }), 403, { success: false });
  });
});

describe('the same press again', () => {
  it('twice at once is one purchase, and both answers say so', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const key = randomUUID();
    const press = () => buy(owner, horse.id, 'Copper Bay', { key });
    const answers = await raceBehindLock(barrierClient, playerRowLock(owner.id), [press, press]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(answers[0].body).toEqual(answers[1].body);
    expect(await stored(owner, horse.id)).toMatchObject({
      balance: 6,
      entries: 2,
      birthShade: { colorName: 'Golden Bay' },
      horse: { phenotype: { colorName: 'Copper Bay' } },
    });
  });

  it('for another shade or another horse is refused', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const other = await shop.horse(owner, 'Golden Bay');
    const key = randomUUID();
    expect((await buy(owner, horse.id, 'Copper Bay', { key })).status).toBe(200);
    for (const [horseId, colorName] of [
      [horse.id, 'Honey Bay'],
      [other.id, 'Copper Bay'],
    ]) {
      const before = await stored(owner, horseId);
      const answer = await buy(owner, horseId, colorName, { key });
      expect(answer.status).toBe(409);
      expect(answer.body.data).toEqual({ code: 'operationKeyReused' });
      expect(await stored(owner, horseId)).toEqual(before);
    }
  });

  it('long after, changes nothing: not the later shade, not the tokens, whatever the button shows by then', async () => {
    const owner = await shop.player(8);
    const horse = await shop.horse(owner, 'Golden Bay');
    const key = randomUUID();
    expect((await buy(owner, horse.id, 'Copper Bay', { key })).status).toBe(200);
    expect((await buy(owner, horse.id, 'Honey Bay')).status).toBe(200);
    await prisma.horse.update({ where: { id: horse.id }, data: { forSale: true, salePrice: 400 } });
    const before = await stored(owner, horse.id);
    const again = await buy(owner, horse.id, 'Copper Bay', { key, price: shadePrice + 1 });
    expect(again.status).toBe(200);
    expect(again.body.data).toMatchObject({ horse: { colorName: 'Honey Bay' }, balance: 0 });
    expect(await stored(owner, horse.id)).toEqual(before);
  });

  it('by another player with the same key is a purchase of their own', async () => {
    const key = randomUUID();
    for (const player of [await shop.player(4), await shop.player(4)]) {
      const horse = await shop.horse(player, 'Golden Bay');
      expect((await buy(player, horse.id, 'Copper Bay', { key })).status).toBe(200);
      expect((await stored(player, horse.id)).balance).toBe(0);
    }
  });
});

describe('two purchases at once', () => {
  /** Both presses wait for the player's row before either may go on. */
  const bothAtOnce = (owner, horse, [first, second]) =>
    raceBehindLock(barrierClient, playerRowLock(owner.id), [
      () => buy(owner, horse.id, first),
      () => buy(owner, horse.id, second),
    ]);
  const statusesOf = answers => answers.map(({ status }) => status).sort();

  it('of two shades are two purchases, and the birth shade is still the one it was born with', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const answers = await bothAtOnce(owner, horse, ['Copper Bay', 'Mahogany Bay']);
    expect(statusesOf(answers)).toEqual([200, 200]);
    const after = await stored(owner, horse.id);
    expect(after).toMatchObject({ balance: 2, entries: 3, birthShade: { colorName: 'Golden Bay' } });
    // The later one is worn, whole: its name, its picture and its hidden part.
    const worn = answers.find(({ body }) => body.data.balance === 2).body.data.horse;
    expect(['Copper Bay', 'Mahogany Bay']).toContain(worn.colorName);
    expect(after.horse).toMatchObject({
      phenotype: { colorName: worn.colorName },
      imageUrl: worn.imageUrl,
    });
    expect(pigmentFits(after.horse.appearanceTendencies, worn.colorName)).toBe(true);
  });

  it('with tokens for one: one is bought, the other refused', async () => {
    const owner = await shop.player(2 * shadePrice - 1);
    const horse = await shop.horse(owner, 'Golden Bay');
    const answers = await bothAtOnce(owner, horse, ['Copper Bay', 'Mahogany Bay']);
    expect(statusesOf(answers)).toEqual([200, 400]);
    expect(answers.find(({ status }) => status === 400).body.data.code).toBe('notEnoughTokens');
    expect(await stored(owner, horse.id)).toMatchObject({ balance: shadePrice - 1, entries: 2 });
  });

  it('of the same shade: the second finds the horse wearing it and is not charged', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const answers = await bothAtOnce(owner, horse, ['Copper Bay', 'Copper Bay']);
    expect(statusesOf(answers)).toEqual([200, 400]);
    expect(await stored(owner, horse.id)).toMatchObject({ balance: 6, entries: 2 });
  });
});

describe('a horse that leaves, or is put up for sale, during the purchase', () => {
  /** Starts the presses one by one behind the horse's row lock, so they get it in this order. */
  async function inThisOrder(horseId, presses) {
    const barrier = await holdLock(barrierClient, horseRowLock(horseId));
    const inFlight = [];
    try {
      for (const press of presses) {
        inFlight.push(Promise.resolve(press()));
        await barrier.waitForQueued(inFlight.length);
      }
    } finally {
      await barrier.release();
    }
    return Promise.all(inFlight);
  }
  const listed = { forSale: true, salePrice: 400 };

  it('sold a moment before: the seller is not charged and the buyer gets the horse as it looked', async () => {
    const seller = await shop.player(10);
    const buyer = await shop.player(10, 1000);
    const horse = await shop.horse(seller, 'Golden Bay', listed);
    const before = await stored(seller, horse.id);
    const [sale, purchase] = await inThisOrder(horse.id, [
      () => post(buyer, `/marketplace/buy/${horse.id}`, { price: 400 }),
      () => buy(seller, horse.id, 'Copper Bay'),
    ]);
    expect(sale.status).toBe(200);
    // Not "take it off the sale list": the purchase has seen the new owner.
    expect(purchase.status).toBe(409);
    expect(purchase.body.data).toEqual({ code: 'horseGone' });
    const after = await stored(seller, horse.id);
    expect(after).toMatchObject({ balance: 10, entries: 1, birthShade: null });
    expect(after.horse.userId).toBe(buyer.id);
    expect(after.horse.phenotype).toEqual(before.horse.phenotype);
    expect(after.horse.imageUrl).toBe(before.horse.imageUrl);
    expect(after.horse.appearanceTendencies).toEqual(before.horse.appearanceTendencies);
  });

  it('the purchase a moment before the sale: refused, and the sale goes through', async () => {
    const seller = await shop.player(10);
    const buyer = await shop.player(10, 1000);
    const horse = await shop.horse(seller, 'Golden Bay', listed);
    const [purchase, sale] = await inThisOrder(horse.id, [
      () => buy(seller, horse.id, 'Copper Bay'),
      () => post(buyer, `/marketplace/buy/${horse.id}`, { price: 400 }),
    ]);
    expect(purchase.status).toBe(409);
    expect(purchase.body.data).toEqual({ code: 'horseForSale' });
    expect(sale.status).toBe(200);
    const after = await stored(seller, horse.id);
    expect(after).toMatchObject({ balance: 10, entries: 1, birthShade: null });
    expect(after.horse).toMatchObject({ userId: buyer.id, phenotype: { colorName: 'Golden Bay' } });
  });

  it('handed over while the purchase waits: refused, nothing charged', async () => {
    const owner = await shop.player(10);
    const next = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const handOver = tx => claimHorseOwnershipTx(tx, { horseId: horse.id, fromUserId: owner.id, toUserId: next.id });
    const [purchase] = await raceBehindLock(barrierClient, handOver, [() => buy(owner, horse.id, 'Copper Bay')]);
    expect(purchase.status).toBe(409);
    expect(purchase.body.data).toEqual({ code: 'horseGone' });
    const after = await stored(owner, horse.id);
    expect(after).toMatchObject({ balance: 10, entries: 1, birthShade: null });
    expect(after.horse).toMatchObject({ userId: next.id, phenotype: { colorName: 'Golden Bay' } });
  });

  it('handed over while the purchase is being made: paid, and it leaves in the new shade', async () => {
    const owner = await shop.player(10);
    const next = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const [purchase, moved] = await inThisOrder(horse.id, [
      () => buy(owner, horse.id, 'Copper Bay'),
      () =>
        prisma.$transaction(
          tx => claimHorseOwnershipTx(tx, { horseId: horse.id, fromUserId: owner.id, toUserId: next.id }),
          { timeout: 30000 },
        ),
    ]);
    expect(purchase.status).toBe(200);
    expect(moved).toBe(1);
    const after = await stored(owner, horse.id);
    expect(after).toMatchObject({ balance: 6, birthShade: { colorName: 'Golden Bay' } });
    expect(after.horse).toMatchObject({ userId: next.id, phenotype: { colorName: 'Copper Bay' } });
  });

  it('put on the sale list while the purchase waits: refused, nothing charged', async () => {
    const owner = await shop.player(10);
    const horse = await shop.horse(owner, 'Golden Bay');
    const list = tx => tx.horse.update({ where: { id: horse.id }, data: listed });
    const [purchase] = await raceBehindLock(barrierClient, list, [() => buy(owner, horse.id, 'Copper Bay')]);
    expect(purchase.status).toBe(409);
    expect(purchase.body.data).toEqual({ code: 'horseForSale' });
    expect(await stored(owner, horse.id)).toMatchObject({
      balance: 10,
      entries: 1,
      birthShade: null,
      horse: { ...listed, phenotype: { colorName: 'Golden Bay' } },
    });
  });
});
