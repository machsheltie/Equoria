/**
 * POST /api/v1/marketplace/buy/:horseId sells the horse as the buyer saw it (Equoria-li9s4.5).
 *
 * A seller can take a listed horse off the market, buy it another shade and list it again at the
 * same price. Owner, sale state and price are then as before, so a buyer whose page was already
 * open paid for one color and got another, and its foals take after the new one. The request now
 * carries the color the listing showed, beside its price.
 *
 * Real app, real database, the real shade purchase, no mocks. The barrier only holds one purchase
 * between its read of the listing and its first write.
 */

import { describe, it, expect, afterAll, afterEach } from '@jest/globals';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { createBarrierClient, raceBehindLock } from './helpers/rowLockBarrier.mjs';
import { premiumShopOpenSetting } from '../modules/economy/premiumShop/services/premiumShopSwitch.mjs';
import { buy as buyShade, post, shadeShop } from '../modules/horses/__tests__/shadePurchaseTestUtils.mjs';
import { __TESTING_ONLY_setMarketplaceRaceBarrier as setRaceBarrier } from '../modules/marketplace/services/marketplaceRaceBarrier.mjs';

// The shop ships closed (Equoria-li9s4.13); these are the tests of what it sells once open.
app.set(premiumShopOpenSetting, true);

const shop = shadeShop('TestFixture-li9s45c');
const price = 400;
const listed = { forSale: true, salePrice: price };
const lockHolder = createBarrierClient();

/** The two refusals a buyer can get when the horse is not sold. Only the first is about its color. */
const colorChanged = {
  success: false,
  code: 'colorChanged',
  message: 'This horse has changed color. Reload the page to see it as it is now.',
};
const listingChanged = { success: false, message: 'This listing changed before your purchase completed' };

afterEach(() => setRaceBarrier(null));
afterAll(async () => {
  await lockHolder.$disconnect();
  await shop.cleanUp();
}, 60000);

const buyHorse = (buyer, horse, body) => post(buyer, `/marketplace/buy/${horse.id}`, body);

/** What the Marketplace shows this player of the horse. */
async function seenBy(buyer, horse) {
  const answer = await post(buyer, `/marketplace/search?forSale=true&atStud=false&horseId=${horse.id}`, undefined, {
    method: 'get',
  });
  expect(answer.status).toBe(200);
  const [row] = answer.body.data.horses;
  return { price: row.sale.price, color: row.color };
}

async function takeOff(seller, horse) {
  const off = await post(seller, `/marketplace/list/${horse.id}`, undefined, { method: 'delete' });
  expect(off.status).toBe(200);
}

async function putOn(seller, horse, newPrice = price) {
  const on = await post(seller, '/marketplace/list', { horseId: horse.id, price: newPrice });
  expect(on.status).toBe(200);
}

async function giveShade(seller, horse, colorName) {
  expect((await buyShade(seller, horse.id, colorName)).status).toBe(200);
}

/** Off the market, another shade, and back on it. */
async function relistInShade(seller, horse, colorName, newPrice = price) {
  await takeOff(seller, horse);
  await giveShade(seller, horse, colorName);
  await putOn(seller, horse, newPrice);
}

async function goldenBayForSale() {
  const seller = await shop.player(10);
  const buyer = await shop.player(0, 1000);
  return { seller, buyer, horse: await shop.horse(seller, 'Golden Bay', listed) };
}

const coins = async ({ id }) =>
  Number((await prisma.user.findUnique({ where: { id }, select: { money: true } })).money);

async function expectNotSold({ seller, buyer, horse }, colorName) {
  const now = await prisma.horse.findUnique({ where: { id: horse.id } });
  expect(now).toMatchObject({ userId: seller.id, forSale: true, phenotype: { colorName } });
  expect(await coins(buyer)).toBe(1000);
  expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(0);
  expect(await prisma.userTransaction.count({ where: { userId: buyer.id } })).toBe(0);
}

/** Runs `meanwhile` while this buyer's purchase stands between its read and its first write. */
async function whileBuying(buyer, press, meanwhile) {
  let reached;
  let open;
  const read = new Promise(resolve => (reached = resolve));
  const gate = new Promise(resolve => (open = resolve));
  setRaceBarrier(async (stage, { buyerId }) => {
    if (stage === 'buyHorse:afterListingRead' && buyerId === buyer.id) {
      reached();
      await gate;
    }
  });
  const sale = Promise.resolve(press());
  try {
    // An answer before the barrier fails here instead of hanging.
    const first = await Promise.race([read.then(() => 'waiting'), sale.then(() => 'answered')]);
    expect(first).toBe('waiting');
    await meanwhile();
  } finally {
    open();
  }
  return sale;
}

describe('a horse that got another shade after the buyer looked', () => {
  it('is not sold at the same price, and the next look sells it', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const seen = await seenBy(buyer, horse);
    expect(seen).toEqual({ price, color: 'Golden Bay' });
    await relistInShade(seller, horse, 'Copper Bay');

    const refused = await buyHorse(buyer, horse, seen);
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({
      success: false,
      code: 'colorChanged',
      message: 'This horse has changed color. Reload the page to see it as it is now.',
    });
    await expectNotSold({ seller, buyer, horse }, 'Copper Bay');

    const again = await seenBy(buyer, horse);
    expect(again).toEqual({ price, color: 'Copper Bay' });
    expect((await buyHorse(buyer, horse, again)).status).toBe(200);
    expect(await coins(buyer)).toBe(1000 - price);
    const sold = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(sold).toMatchObject({ userId: buyer.id, phenotype: { colorName: 'Copper Bay' } });
  });

  it('is refused for its price first and then for its color, when both changed', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    await relistInShade(seller, horse, 'Copper Bay', 500);
    const first = await buyHorse(buyer, horse, { price, color: 'Golden Bay' });
    expect(first.status).toBe(409);
    expect(first.body).toMatchObject({ code: 'priceChanged', data: { currentPrice: 500 } });
    const second = await buyHorse(buyer, horse, { price: 500, color: 'Golden Bay' });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('colorChanged');
    await expectNotSold({ seller, buyer, horse }, 'Copper Bay');
  });

  it.each([
    ['with the color', { price, color: 'Golden Bay' }],
    ['from an old page without it', { price }],
  ])('during the purchase itself, sent %s: refused, nothing charged', async (_what, body) => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const answer = await whileBuying(
      buyer,
      () => buyHorse(buyer, horse, body),
      () => relistInShade(seller, horse, 'Copper Bay'),
    );
    expect(answer.status).toBe(409);
    expect(answer.body).toEqual(colorChanged);
    await expectNotSold({ seller, buyer, horse }, 'Copper Bay');
  });

  it('is sold when it got its shown shade back during the purchase', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const answer = await whileBuying(
      buyer,
      () => buyHorse(buyer, horse, { price, color: 'Golden Bay' }),
      async () => {
        await relistInShade(seller, horse, 'Copper Bay');
        await relistInShade(seller, horse, 'Golden Bay');
      },
    );
    expect(answer.status).toBe(200);
    expect(await coins(buyer)).toBe(1000 - price);
  });
});

describe('a purchase refused because something else about the listing changed meanwhile', () => {
  it.each([
    ['taken off the market', takeOff],
    [
      'taken off the market and given another shade, not listed again',
      async (seller, horse) => {
        await takeOff(seller, horse);
        await giveShade(seller, horse, 'Copper Bay');
      },
    ],
    [
      'listed again at another price',
      async (seller, horse) => {
        await takeOff(seller, horse);
        await putOn(seller, horse, 500);
      },
    ],
    [
      'sold to someone else',
      async (_seller, horse) => {
        const other = await shop.player(0, 1000);
        expect((await buyHorse(other, horse, { price, color: 'Golden Bay' })).status).toBe(200);
      },
    ],
  ])('%s: the answer says nothing of a color', async (_what, meanwhile) => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const answer = await whileBuying(
      buyer,
      () => buyHorse(buyer, horse, { price, color: 'Golden Bay' }),
      () => meanwhile(seller, horse),
    );
    expect(answer.status).toBe(409);
    expect(answer.body).toEqual(listingChanged);
    expect(await coins(buyer)).toBe(1000);
  });
});

describe('a purchase that does not say which color it saw (a page opened before this change)', () => {
  it('is refused for a horse that has ever got another shade', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    await relistInShade(seller, horse, 'Copper Bay');
    const answer = await buyHorse(buyer, horse, { price });
    expect(answer.status).toBe(409);
    expect(answer.body.code).toBe('colorChanged');
    await expectNotSold({ seller, buyer, horse }, 'Copper Bay');
  });

  it('is refused when the horse got another shade and its first one back during the purchase', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const answer = await whileBuying(
      buyer,
      () => buyHorse(buyer, horse, { price }),
      async () => {
        await relistInShade(seller, horse, 'Copper Bay');
        await relistInShade(seller, horse, 'Golden Bay');
      },
    );
    expect(answer.status).toBe(409);
    expect(answer.body).toEqual(colorChanged);
    await expectNotSold({ seller, buyer, horse }, 'Golden Bay');
  });

  // A condition inside the claim's own UPDATE would miss this: after a wait for the row, PostgreSQL
  // reads the horse again but other tables as they were when the statement began.
  it('is refused when the birth shade is kept while the purchase waits for the horse', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const [answer] = await raceBehindLock(
      lockHolder,
      async tx => {
        await tx.horse.update({ where: { id: horse.id }, data: { forSale: true } });
        await tx.horseBirthShade.create({
          data: { horseId: horse.id, colorName: 'Golden Bay', shade: 'standard' },
        });
      },
      [() => buyHorse(buyer, horse, { price })],
    );
    expect(answer.status).toBe(409);
    expect(answer.body).toEqual(colorChanged);
    await expectNotSold({ seller, buyer, horse }, 'Golden Bay');
  });

  it('is served when the horse was only listed again during the purchase', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const answer = await whileBuying(
      buyer,
      () => buyHorse(buyer, horse, { price }),
      async () => {
        await takeOff(seller, horse);
        await putOn(seller, horse);
      },
    );
    expect(answer.status).toBe(200);
  });

  it('is served for a horse that still has the shade it was born with', async () => {
    const { buyer, horse } = await goldenBayForSale();
    expect((await buyHorse(buyer, horse, { price })).status).toBe(200);
  });
});

describe('the color a purchase says it saw', () => {
  it.each([
    ['a number', 7],
    ['a list', ['Golden Bay']],
    ['an object', { colorName: 'Golden Bay' }],
  ])('is refused when it is %s', async (_what, color) => {
    const { seller, buyer, horse } = await goldenBayForSale();
    expect((await buyHorse(buyer, horse, { price, color })).status).toBe(400);
    await expectNotSold({ seller, buyer, horse }, 'Golden Bay');
  });

  it('is null for a horse the Marketplace shows without a color, and only for such a horse', async () => {
    const { seller, buyer, horse } = await goldenBayForSale();
    const refused = await buyHorse(buyer, horse, { price, color: null });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('colorChanged');
    await expectNotSold({ seller, buyer, horse }, 'Golden Bay');

    await prisma.horse.update({ where: { id: horse.id }, data: { phenotype: {} } });
    const seen = await seenBy(buyer, horse);
    expect(seen).toEqual({ price, color: null });
    expect((await buyHorse(buyer, horse, seen)).status).toBe(200);
  });
});
