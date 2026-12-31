/**
 * The Premium Shop is closed until Stacey opens it (Equoria-li9s4.13; Q-DESK-621): the page says
 * Coming soon, so the server sells nothing either. The three token purchases are refused with one
 * answer before anything can change; what the page reads stays open; tokens already held stay.
 *
 * Everything here runs on the switch as it ships, except where a test opens the shop itself.
 * Each purchase is one that an open shop would take, so a refusal is the switch and nothing else.
 *
 * Real Express app, real database, no mocks.
 */

import { randomUUID } from 'node:crypto';
import { jest, describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import { fetchCsrf } from '../tests/helpers/csrfHelper.mjs';
import { premiumShopOpenSetting } from '../modules/economy/premiumShop/services/premiumShopSwitch.mjs';
import { tackInventory } from '../modules/economy/tackShop/services/tackInventory.mjs';
import { post, shadePrice, shadeShop } from '../modules/horses/__tests__/shadePurchaseTestUtils.mjs';

const origin = 'http://localhost:3000';
const month = '3113-04';
const piece = {
  id: 'testfixture-li9s413-saddle',
  category: 'saddle',
  name: 'Test Closed Shop Saddle',
  description: 'Test Closed Shop Saddle, a test piece.',
  cost: 500,
  bonus: '+5 Dressage',
  tier: 'premium',
  disciplines: ['Dressage'],
  monthlyThemeItem: true,
};
const closed = {
  status: 409,
  body: {
    success: false,
    message: 'The Premium Shop is not open yet.',
    data: { code: 'premiumShopClosed' },
  },
};

const shop = shadeShop('TestFixture-li9s413');

const removeTheme = async () => {
  await prisma.seasonalThemeItem.deleteMany({ where: { theme: { monthKey: month } } });
  await prisma.seasonalTheme.deleteMany({ where: { monthKey: month } });
};

beforeAll(async () => {
  tackInventory.push(piece);
  await removeTheme();
  await prisma.seasonalTheme.create({
    data: {
      monthKey: month,
      name: `TestFixture-li9s413 ${month}`,
      status: 'published',
      publishedAt: new Date(),
      items: { create: [{ itemId: piece.id }] },
    },
  });
}, 60000);

afterAll(async () => {
  try {
    await removeTheme();
    await shop.cleanUp();
  } finally {
    tackInventory.splice(tackInventory.indexOf(piece), 1);
  }
}, 60000);

// The theme is on sale in its own month only, so the clock stands there.
beforeEach(() => {
  jest.useFakeTimers({
    now: new Date(`${month}-15T12:00:00-04:00`),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
});
afterEach(() => {
  jest.useRealTimers();
  // Back to the switch as it ships.
  app.set(premiumShopOpenSetting, undefined);
  const { rss } = process.memoryUsage();
  if (rss > 1.5 * 1024 * 1024 * 1024) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

/** A player who could pay for any of the three, and a horse that has another shade to take. */
async function customer() {
  const player = await shop.player(10, 900);
  const horse = await shop.horse(player, 'Golden Bay');
  return { player, horse };
}

/** The three purchases, each as the shop's own button sends it. */
const purchases = [
  {
    what: 'theme tack',
    path: () => '/premium-shop/theme-tack',
    body: { itemId: piece.id, price: 1 },
    tokens: 1,
  },
  {
    what: 'a barn space',
    path: () => '/premium-shop/barn-space',
    body: { price: 3 },
    tokens: 3,
  },
  {
    what: 'a shade',
    path: horse => `/premium-shop/horses/${horse.id}/shade`,
    body: { colorName: 'Copper Bay', price: shadePrice },
    tokens: shadePrice,
  },
];

const press = ({ player, horse }, { path, body }, key = randomUUID()) =>
  post(player, path(horse), body, { headers: { 'Idempotency-Key': key } });

/** Everything any of the three purchases could change, read fresh. */
async function stored({ player, horse }) {
  const { updatedAt: _updatedAt, ...user } = await prisma.user.findUnique({
    where: { id: player.id },
  });
  return {
    // Coins, barn spaces and the inventory (in settings) are all on the player.
    user,
    horse: await prisma.horse.findUnique({ where: { id: horse.id } }),
    birthShade: await prisma.horseBirthShade.findUnique({ where: { horseId: horse.id } }),
    entries: await prisma.premiumTokenEntry.findMany({
      where: { userId: player.id },
      orderBy: { entryNumber: 'asc' },
    }),
  };
}

const seen = ({ status, body }) => ({ status, body });

describe('the closed Premium Shop', () => {
  it.each(purchases)('refuses to sell $what and changes nothing', async purchase => {
    const who = await customer();
    const before = await stored(who);

    expect(seen(await press(who, purchase))).toEqual(closed);

    expect(await stored(who)).toEqual(before);
  });

  it.each(purchases)('refuses $what again under the same key', async purchase => {
    const who = await customer();
    const before = await stored(who);
    const key = randomUUID();

    expect(seen(await press(who, purchase, key))).toEqual(closed);
    expect(seen(await press(who, purchase, key))).toEqual(closed);

    expect(await stored(who)).toEqual(before);
    expect(await prisma.premiumTokenEntry.count({ where: { operationKey: { endsWith: key } } })).toBe(0);
  });

  // The refusal writes nothing under the key, so the press is still good on the day the shop opens.
  it.each(purchases)('sells $what once the shop is opened, to the same press', async purchase => {
    const who = await customer();
    const key = randomUUID();
    expect(seen(await press(who, purchase, key))).toEqual(closed);

    app.set(premiumShopOpenSetting, true);
    expect((await press(who, purchase, key)).status).toBe(200);

    const { entries } = await stored(who);
    expect(entries.at(-1).balanceAfter).toBe(10 - purchase.tokens);
  });

  it.each(purchases)('tells a visitor who is not signed in to sign in before $what', async ({ path, body }) => {
    const who = await customer();
    const before = await stored(who);
    // With the page's own token, so that only the sign-in is missing.
    const { csrfToken, cookieHeader } = await fetchCsrf(app, { origin });

    const answer = await request(app)
      .post(`/api/v1${path(who.horse)}`)
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .set('Idempotency-Key', randomUUID())
      .send(body);

    expect(answer.status).toBe(401);
    expect(await stored(who)).toEqual(before);
  });

  it('still shows what it will offer, and the tokens a player holds', async () => {
    const { player, horse } = await customer();
    const look = path => post(player, path, undefined, { method: 'get' });

    const tack = await look('/premium-shop/theme-tack');
    expect(tack.status).toBe(200);
    expect(tack.body.data.items.map(item => item.itemId)).toEqual([piece.id]);
    expect(tack.body.data.balance).toBe(10);

    const barn = await look('/premium-shop/barn-space');
    expect(barn.status).toBe(200);
    expect(barn.body.data.price).toBe(3);

    const shades = await look(`/premium-shop/horses/${horse.id}/shades`);
    expect(shades.status).toBe(200);
    expect(shades.body.data.shades.map(shade => shade.colorName)).toContain('Copper Bay');
  });
});
