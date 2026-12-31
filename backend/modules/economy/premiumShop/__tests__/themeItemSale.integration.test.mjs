/**
 * The Premium Shop's theme tack (Equoria-li9s4.7): GET and POST /premium-shop/theme-tack. A piece
 * made for this month's theme costs 1 Premium Token and goes into the inventory.
 *
 * Real Express app, real database, no mocks. Only the clock is set by hand (`Date`; every timer
 * stays real), to months far past every other suite's. No theme piece can be sold yet, so the
 * file puts test-only pieces into the catalogue of its own process and takes them out again. In
 * the races a second client holds the player's row until every press is seen waiting for it. One
 * group holds the theme table, so the file holds the game-wide lock alone.
 *
 * @gameWideLock exclusive
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, jest, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../../app.mjs';
import prisma from '../../../../../packages/database/prismaClient.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  openRowLockBarrier,
  raceBehindLock,
  waitForBlockedSessions,
} from '../../../../__tests__/helpers/rowLockBarrier.mjs';
import { schemaRows } from '../../../../__tests__/helpers/schemaRows.mjs';
import { generateTestToken } from '../../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../../tests/helpers/csrfHelper.mjs';
import { grantPremiumTokensTx, spendPremiumTokensTx } from '../../services/premiumTokenLedgerService.mjs';
import { tackInventory } from '../../tackShop/services/tackInventory.mjs';
import { premiumShopOpenSetting } from '../services/premiumShopSwitch.mjs';

// The shop ships closed (Equoria-li9s4.13); these are the tests of what it sells once open.
app.set(premiumShopOpenSetting, true);

const sale = '3111-01';
const next = '3111-02';
const broughtBack = '3111-03';
const draft = '3111-05';
const noTheme = '3111-07';
const months = [sale, next, broughtBack, draft, noTheme];
const midMonth = monthKey => `${monthKey}-15T12:00:00-05:00`;
const lastInstant = '3111-01-31T23:59:59.999-05:00';
const firstInstantAfter = '3111-02-01T00:00:00.000-05:00';

/** Q-DESK-1055 A, written out here so that a changed price fails. */
const themePrice = 1;

const testPiece = (idEnd, category, name, bonus) => ({
  id: `testfixture-li9s47-${idEnd}`,
  category,
  name,
  description: `${name}, a test piece.`,
  cost: 500,
  bonus,
  tier: 'premium',
  disciplines: ['Dressage'],
  monthlyThemeItem: true,
});
const saddle = testPiece('saddle', 'saddle', 'Test Theme Saddle', '+5 Dressage');
const bridle = testPiece('bridle', 'bridle', 'Test Theme Bridle', '+5 Dressage bridle');
const laterBridle = testPiece('later-bridle', 'bridle', 'Test Later Bridle', '+5 Dressage');
const testPieces = [saddle, bridle, laterBridle];

const themeItems = {
  // Beside the two that sell: an ordinary saddle, a theme decoration that does not score yet,
  // and an id the catalogue does not have.
  [sale]: [saddle.id, bridle.id, 'dressage-saddle', 'snowflake-parade-tack', 'noSuchPiece'],
  [next]: [laterBridle.id],
  [broughtBack]: [saddle.id],
  [draft]: [saddle.id],
};
const themeName = monthKey => `TestFixture-li9s47 ${monthKey}`;

const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];
const setClock = instant => jest.setSystemTime(new Date(instant));

const origin = 'http://localhost:3000';
const rows = schemaRows('TestFixture-li9s47');
const barrierClient = createBarrierClient();

/** A player with this many Premium Tokens (from the wallet's own writer) and coins. */
async function newPlayer(tokens, money = 0) {
  const player = await rows.player();
  if (tokens > 0) {
    await prisma.$transaction(tx =>
      grantPremiumTokensTx(tx, {
        userId: player.id,
        amount: tokens,
        source: 'themeSaleTest',
        operationKey: `themeSaleTest:${randomUUID()}`,
      }),
    );
  }
  if (money > 0) {
    await prisma.user.update({ where: { id: player.id }, data: { money } });
  }
  return player;
}

/** A signed-in request. `headers` with an undefined value are left out. */
async function send(player, method, path, body, { headers = {}, csrf = true } = {}) {
  const token = generateTestToken({ id: player.id, email: player.email, role: 'user' });
  const fetched = await fetchCsrf(app, { origin, extraCookies: [`accessToken=${token}`] });
  const client = request(app);
  const call = client[method](`/api/v1${path}`)
    .set('Authorization', `Bearer ${token}`)
    .set('Origin', origin)
    .set('Cookie', fetched.cookieHeader);
  if (csrf) {
    call.set('X-CSRF-Token', fetched.csrfToken);
  }
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined) {
      call.set(name, value);
    }
  }
  return call.send(body);
}

async function removeThemes() {
  const where = { monthKey: { in: months } };
  await prisma.seasonalThemeItem.deleteMany({ where: { theme: where } });
  await prisma.seasonalTheme.deleteMany({ where });
}

beforeAll(async () => {
  tackInventory.push(...testPieces);
  await barrierClient.$connect();
  await removeThemes();
  for (const [monthKey, itemIds] of Object.entries(themeItems)) {
    await prisma.seasonalTheme.create({
      data: {
        monthKey,
        name: themeName(monthKey),
        status: monthKey === draft ? 'draft' : 'published',
        ...(monthKey !== draft && { publishedAt: new Date() }),
        items: { create: itemIds.map(itemId => ({ itemId })) },
      },
    });
  }
}, 60000);

afterAll(async () => {
  try {
    await removeThemes();
    // Their wallet rows go with them.
    await rows.cleanUp();
  } finally {
    await barrierClient.$disconnect();
    for (const piece of testPieces) {
      const index = tackInventory.indexOf(piece);
      if (index >= 0) {
        tackInventory.splice(index, 1);
      }
    }
  }
}, 60000);

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(midMonth(sale)), doNotFake: realExceptDate });
});
afterEach(() => {
  jest.useRealTimers();
  const { rss } = process.memoryUsage();
  if (rss > 1.5 * 1024 * 1024 * 1024) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

/** One press of the button. `key: null` sends none; `price` is what the button showed. */
const buy = (player, itemId, { key = randomUUID(), price = themePrice, csrf } = {}) =>
  send(
    player,
    'post',
    '/premium-shop/theme-tack',
    { itemId, price },
    { csrf, headers: { 'Idempotency-Key': key ?? undefined } },
  );

const list = player => send(player, 'get', '/premium-shop/theme-tack');

/** Everything a purchase could change, read fresh. */
async function stored(player) {
  const user = await prisma.user.findUnique({
    where: { id: player.id },
    select: { settings: true, money: true },
  });
  const entries = await prisma.premiumTokenEntry.findMany({
    where: { userId: player.id },
    orderBy: { entryNumber: 'asc' },
  });
  return {
    settings: user.settings,
    money: user.money,
    inventory: user.settings?.inventory ?? [],
    entries,
    balance: entries.at(-1)?.balanceAfter ?? 0,
  };
}

// The words hold for a repeat too: the piece may have been used or sold since.
const boughtAnswer = (piece, balance) => ({
  success: true,
  message: `You bought ${piece.name}.`,
  data: { item: { itemId: piece.id, name: piece.name }, balance },
});
/** A repeat for a piece the catalogue no longer has: its name is gone with it. */
const goneAnswer = (piece, balance) => ({
  success: true,
  message: 'You bought that piece.',
  data: { item: { itemId: piece.id, name: null }, balance },
});
const keyUsedForSomethingElse = {
  success: false,
  message: 'That request was already used for something else.',
  data: { code: 'operationKeyReused' },
};

/** Run with these pieces out of the catalogue, as after a release that took them out. */
async function withoutPieces(pieces, run) {
  for (const piece of pieces) {
    expect(tackInventory).toContain(piece);
    tackInventory.splice(tackInventory.indexOf(piece), 1);
  }
  try {
    return await run();
  } finally {
    tackInventory.push(...pieces);
  }
}

/** Run while the release gate refuses this piece. */
async function whileUnreleasable(piece, run) {
  const { category } = piece;
  piece.category = 'decorative';
  try {
    return await run();
  } finally {
    piece.category = category;
  }
}
const notOnSale = {
  success: false,
  message: 'That piece is not on sale now. Please reload the Premium Shop.',
  data: { code: 'themeItemNotOnSale' },
};

async function expectRefused(player, send, status, body) {
  const before = await stored(player);
  const answer = await send();
  expect({ status: answer.status, body: answer.body }).toMatchObject({ status, body });
  expect(await stored(player)).toEqual(before);
  return answer;
}

const listed = (piece, categoryLabel) => ({
  itemId: piece.id,
  name: piece.name,
  description: piece.description,
  category: piece.category,
  categoryLabel,
  bonus: piece.bonus,
  price: themePrice,
});

describe('the pieces on sale', () => {
  it('are this month’s theme pieces that score, at 1 token each, with the player’s tokens', async () => {
    const player = await newPlayer(3);
    const answer = await list(player);
    expect(answer.status).toBe(200);
    // The whole answer: the ordinary saddle, the snowflake piece and the unknown id are not in it.
    expect(answer.body).toEqual({
      success: true,
      data: {
        theme: { monthKey: sale, name: themeName(sale) },
        items: [listed(saddle, 'Saddle'), listed(bridle, 'Bridle')],
        balance: 3,
      },
    });
  });

  it.each([
    ['a month with no theme', noTheme],
    ['a month whose theme is still a draft', draft],
  ])('are none in %s, and no theme is named', async (_what, monthKey) => {
    const player = await newPlayer(0);
    setClock(midMonth(monthKey));
    const answer = await list(player);
    expect(answer.status).toBe(200);
    expect(answer.body.data).toEqual({ theme: null, items: [], balance: 0 });
  });

  it('change at 00:00 Eastern on the 1st', async () => {
    const player = await newPlayer(0);
    setClock(lastInstant);
    expect((await list(player)).body.data.theme.monthKey).toBe(sale);
    setClock(firstInstantAfter);
    expect((await list(player)).body.data).toMatchObject({
      theme: { monthKey: next },
      items: [{ itemId: laterBridle.id }],
    });
  });

  it('are not for a visitor who is not signed in', async () => {
    const answer = await request(app).get('/api/v1/premium-shop/theme-tack');
    expect(answer.status).toBe(401);
  });
});

describe('buying a theme piece', () => {
  it('takes 1 token and puts one record in the inventory, with where it came from', async () => {
    const player = await newPlayer(3, 900);
    const kept = { id: 'kept-1', itemId: 'dressage-bridle', equippedToHorseId: null };
    await prisma.user.update({
      where: { id: player.id },
      data: { settings: { inventory: [kept], other: { left: 'alone' } } },
    });

    const answer = await buy(player, saddle.id);
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual(boughtAnswer(saddle, 2));

    const after = await stored(player);
    const [, spend] = after.entries;
    expect(after.entries).toHaveLength(2);
    expect(spend).toMatchObject({
      type: 'spend',
      source: 'themeItem',
      change: -themePrice,
      balanceAfter: 2,
      details: { itemId: saddle.id },
    });
    expect(after.settings).toEqual({
      inventory: [
        kept,
        {
          id: `premiumShop-${spend.id}`,
          itemId: saddle.id,
          category: 'saddle',
          name: saddle.name,
          bonus: saddle.bonus,
          quantity: 1,
          origin: 'premiumShop',
          originRef: String(spend.id),
          equippedToHorseId: null,
          equippedToHorseName: null,
        },
      ],
      other: { left: 'alone' },
    });
    expect(after.money).toBe(900);
  });

  it('sells from the first instant of the month to the last, and again when a later theme brings the piece back', async () => {
    const player = await newPlayer(3);
    for (const [instant, balance] of [
      ['3111-01-01T00:00:00.000-05:00', 2],
      [lastInstant, 1],
      [midMonth(broughtBack), 0],
    ]) {
      setClock(instant);
      const answer = await buy(player, saddle.id);
      expect(answer.body).toEqual(boughtAnswer(saddle, balance));
    }
    expect((await stored(player)).inventory).toHaveLength(3);
  });

  it('is not for a visitor who is not signed in, and nothing is written', async () => {
    const key = randomUUID();
    // With the page's own token, so that only the sign-in is missing.
    const { csrfToken, cookieHeader } = await fetchCsrf(app, { origin });
    const answer = await request(app)
      .post('/api/v1/premium-shop/theme-tack')
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .set('Idempotency-Key', key)
      .send({ itemId: saddle.id, price: themePrice });
    expect(answer.status).toBe(401);
    expect(await prisma.premiumTokenEntry.count({ where: { operationKey: `themeItem:${key}` } })).toBe(0);
  });

  it('does not put the piece in the Tack Shop', async () => {
    const player = await newPlayer(1, 900);
    expect((await buy(player, saddle.id)).status).toBe(200);
    await expectRefused(player, () => send(player, 'post', '/tack-shop/purchase', { itemId: saddle.id }), 404, {
      success: false,
      message: 'That item is not sold in the shop',
    });
    const shelf = await send(player, 'get', '/tack-shop/inventory');
    expect(shelf.status).toBe(200);
    expect(shelf.body.data.items.map(item => item.id)).not.toContain(saddle.id);
  });
});

describe('a refused purchase costs nothing and changes nothing', () => {
  it.each([
    ['an ordinary saddle the theme lists', 'dressage-saddle'],
    ['a theme decoration that does not score yet', 'snowflake-parade-tack'],
    ['an id the theme lists and the catalogue does not have', 'noSuchPiece'],
    ['a theme piece of another month', laterBridle.id],
    ['an unknown id', 'testfixture-li9s47-nothing'],
    ['an id the database cannot store', `${saddle.id}\u0000`],
    ['a very long id', 'a'.repeat(101)],
    ['an empty id', ''],
    ['no id', undefined],
    ['a number', 7],
    ['a list', [saddle.id]],
    ['an object', { itemId: saddle.id }],
  ])('for %s', async (_what, itemId) => {
    const player = await newPlayer(5);
    await expectRefused(player, () => buy(player, itemId), 409, notOnSale);
  });

  it.each([
    ['a month whose theme is still a draft', midMonth(draft)],
    ['a month with no theme', midMonth(noTheme)],
    ['00:00 Eastern on the 1st, when the month is over', firstInstantAfter],
  ])('in %s', async (_what, instant) => {
    const player = await newPlayer(5);
    setClock(instant);
    await expectRefused(player, () => buy(player, saddle.id), 409, notOnSale);
  });

  // With no tokens: a wallet that was asked to take one would say so instead.
  it('for an id that names no piece, before the wallet would take anything', async () => {
    const player = await newPlayer(0);
    await expectRefused(player, () => buy(player, 7), 409, notOnSale);
    await expectRefused(player, () => buy(player, 'testfixture-li9s47-nothing'), 409, notOnSale);
    await withoutPieces([saddle], () => expectRefused(player, () => buy(player, saddle.id), 409, notOnSale));
  });

  it('with no tokens', async () => {
    const player = await newPlayer(0);
    await expectRefused(player, () => buy(player, saddle.id), 400, {
      success: false,
      message: 'There are not enough Premium Tokens for that.',
      data: { code: 'notEnoughTokens' },
    });
  });

  it.each([0, themePrice + 1, `${themePrice}`, null, undefined])(
    'when the button showed the price %p, and says the price now',
    async price => {
      const player = await newPlayer(5);
      // `price: undefined` would take buy()'s default, so the body is sent as it is.
      const press = () =>
        send(
          player,
          'post',
          '/premium-shop/theme-tack',
          { itemId: saddle.id, price },
          { headers: { 'Idempotency-Key': randomUUID() } },
        );
      await expectRefused(player, press, 409, {
        success: false,
        message: 'The price changed. The button shows the new price.',
        data: { code: 'priceChanged', currentPrice: themePrice },
      });
    },
  );

  it('without a usable key for the press, or without the page’s own token', async () => {
    const player = await newPlayer(5);
    const press = options => () => buy(player, saddle.id, options);
    await expectRefused(player, press({ key: null }), 428, { success: false });
    await expectRefused(player, press({ key: 'k'.repeat(101) }), 428, { success: false });
    await expectRefused(player, press({ csrf: false }), 403, { success: false });
  });

  it('when the piece cannot be saved after the token was taken', async () => {
    const player = await newPlayer(5);
    // The record is named after the ledger row. Take the names of the rows to come.
    const [{ last }] = await prisma.$queryRaw`
      SELECT nextval(pg_get_serial_sequence('"PremiumTokenEntry"', 'id'))::int AS last`;
    const inventory = Array.from({ length: 500 }, (_, index) => ({
      id: `premiumShop-${last + index + 1}`,
    }));
    await prisma.user.update({ where: { id: player.id }, data: { settings: { inventory } } });
    await expectRefused(player, () => buy(player, saddle.id), 500, {
      success: false,
      message: 'Internal server error',
    });
  });
});

describe('the same press again', () => {
  it('answers as bought and writes nothing, long after the month, whatever has happened since', async () => {
    const player = await newPlayer(3);
    const key = randomUUID();
    const first = await buy(player, saddle.id, { key });
    expect(first.body).toEqual(boughtAnswer(saddle, 2));
    const again = await buy(player, saddle.id, { key });
    expect(again.body).toEqual(boughtAnswer(saddle, 2));

    expect((await buy(player, bridle.id)).status).toBe(200);
    // The piece has left the inventory, the month is over, and the button shows another price.
    const { settings } = await stored(player);
    await prisma.user.update({
      where: { id: player.id },
      data: { settings: { ...settings, inventory: [] } },
    });
    setClock(midMonth(noTheme));
    const before = await stored(player);
    const late = await buy(player, saddle.id, { key, price: themePrice + 1 });
    expect(late.status).toBe(200);
    expect(late.body).toEqual(boughtAnswer(saddle, 1));
    expect(await stored(player)).toEqual(before);
  });

  it.each([
    ['has left the catalogue', run => withoutPieces([saddle], run), goneAnswer],
    ['no longer passes the release gate', run => whileUnreleasable(saddle, run), boughtAnswer],
  ])('answers as bought when the piece %s', async (_what, meanwhile, expected) => {
    const player = await newPlayer(1);
    const key = randomUUID();
    expect((await buy(player, saddle.id, { key })).body).toEqual(boughtAnswer(saddle, 0));
    // The month is over and the button shows another price as well.
    setClock(midMonth(noTheme));
    const before = await stored(player);
    const late = await meanwhile(() => buy(player, saddle.id, { key, price: themePrice + 1 }));
    expect({ status: late.status, body: late.body }).toEqual({
      status: 200,
      body: expected(saddle, 0),
    });
    expect(await stored(player)).toEqual(before);
  });

  it.each([
    ['both are in the catalogue', []],
    ['the piece bought has left the catalogue', [saddle]],
    ['the other piece has left the catalogue', [bridle]],
    ['both have left the catalogue', [saddle, bridle]],
  ])('for another piece is refused when %s', async (_what, gone) => {
    const player = await newPlayer(3);
    const key = randomUUID();
    expect((await buy(player, saddle.id, { key })).status).toBe(200);
    await withoutPieces(gone, () =>
      expectRefused(player, () => buy(player, bridle.id, { key }), 409, keyUsedForSomethingElse),
    );
  });

  it.each([
    ['is in the catalogue', []],
    ['has left the catalogue', [saddle]],
  ])('for another kind of purchase is refused when the piece %s', async (_what, gone) => {
    const player = await newPlayer(3);
    const key = randomUUID();
    // The wallet's own writer, under the name this key has here.
    await prisma.$transaction(tx =>
      spendPremiumTokensTx(tx, {
        userId: player.id,
        price: themePrice,
        source: 'themeSaleTest',
        operationKey: `themeItem:${key}`,
        details: { itemId: saddle.id },
      }),
    );
    await withoutPieces(gone, () =>
      expectRefused(player, () => buy(player, saddle.id, { key }), 409, keyUsedForSomethingElse),
    );
  });

  it('by another player with the same key is a purchase of their own', async () => {
    const key = randomUUID();
    for (const player of [await newPlayer(1), await newPlayer(1)]) {
      expect((await buy(player, saddle.id, { key })).body).toEqual(boughtAnswer(saddle, 0));
      expect((await stored(player)).inventory).toHaveLength(1);
    }
  });
});

describe('presses at the same time', () => {
  const playerRowLock = userId => tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  /** Both presses wait for the player's row before either may go on. */
  const bothAtOnce = (player, presses) => raceBehindLock(barrierClient, playerRowLock(player.id), presses);
  const statusesOf = answers => answers.map(({ status }) => status).sort();

  it('with one key are one purchase, and both answers say so', async () => {
    const player = await newPlayer(3);
    const key = randomUUID();
    const press = () => buy(player, saddle.id, { key });
    const answers = await bothAtOnce(player, [press, press]);
    expect(answers.map(({ body }) => body)).toEqual([boughtAnswer(saddle, 2), boughtAnswer(saddle, 2)]);
    const after = await stored(player);
    expect(after.entries).toHaveLength(2);
    expect(after.inventory).toHaveLength(1);
  });

  it('with two keys are two copies for two tokens, and neither copy is lost', async () => {
    const player = await newPlayer(3);
    const press = () => buy(player, saddle.id);
    const answers = await bothAtOnce(player, [press, press]);
    expect(statusesOf(answers)).toEqual([200, 200]);
    const after = await stored(player);
    expect(after.balance).toBe(1);
    expect(after.inventory.map(record => record.id).sort()).toEqual(
      after.entries
        .filter(entry => entry.type === 'spend')
        .map(entry => `premiumShop-${entry.id}`)
        .sort(),
    );
    expect(after.inventory).toHaveLength(2);
  });

  it('with tokens for one: one is bought, the other refused', async () => {
    const player = await newPlayer(1);
    const answers = await bothAtOnce(player, [() => buy(player, saddle.id), () => buy(player, bridle.id)]);
    expect(statusesOf(answers)).toEqual([200, 400]);
    expect(answers.find(({ status }) => status === 400).body.data.code).toBe('notEnoughTokens');
    const after = await stored(player);
    expect(after.balance).toBe(0);
    expect(after.entries).toHaveLength(2);
    expect(after.inventory).toHaveLength(1);
  });

  it('that wait past midnight on the last day of the month are refused and cost nothing', async () => {
    const player = await newPlayer(3);
    const before = await stored(player);
    setClock(lastInstant);
    const barrier = await holdLock(barrierClient, playerRowLock(player.id));
    let inFlight;
    try {
      inFlight = Promise.resolve(buy(player, saddle.id));
      await barrier.waitForQueued(1);
      setClock(firstInstantAfter);
    } finally {
      await barrier.release();
    }
    const answer = await inFlight;
    expect({ status: answer.status, body: answer.body }).toEqual({ status: 409, body: notOnSale });
    expect(await stored(player)).toEqual(before);
  });
});

// A release can take a piece out of the catalogue while the server before it is still saving a
// purchase of it. Here the first press is held inside its own transaction, after the token was
// taken and before it commits: it reads the theme there, and the test holds the theme table.
describe('the same press again while the first is still being saved, the piece gone', () => {
  const themeTableLock = tx => tx.$executeRaw`LOCK TABLE "SeasonalTheme" IN ACCESS EXCLUSIVE MODE`;

  /** The answers of the first press and of a repeat that was seen waiting for it. */
  async function repeatWhileSaving(player, key) {
    // Only the app's own sessions are counted as presses.
    const among = await appPoolSessionPids(prisma);
    const barrier = await openRowLockBarrier(barrierClient, themeTableLock);
    const queued = count => waitForBlockedSessions(barrierClient, barrier.pid, count, 15000, { among });
    let first;
    let repeat;
    try {
      first = Promise.resolve(buy(player, saddle.id, { key }));
      await queued(1);
      // The piece is back before the first press goes on: it is the server that still has it.
      await withoutPieces([saddle], async () => {
        repeat = Promise.resolve(buy(player, saddle.id, { key }));
        const early = await Promise.race([queued(2).then(() => null), repeat]);
        expect(early && { status: early.status, body: early.body }).toBeNull();
      });
    } finally {
      await barrier.release();
      await Promise.allSettled([first, repeat]);
    }
    return Promise.all([first, repeat]);
  }

  it('waits, and answers as bought once the first is saved: one charge, one piece', async () => {
    const player = await newPlayer(3);
    const [first, repeat] = await repeatWhileSaving(player, randomUUID());
    expect({ status: first.status, body: first.body }).toEqual({ status: 200, body: boughtAnswer(saddle, 2) });
    expect({ status: repeat.status, body: repeat.body }).toEqual({ status: 200, body: goneAnswer(saddle, 2) });
    const after = await stored(player);
    expect(after.entries).toHaveLength(2);
    expect(after.balance).toBe(2);
    expect(after.inventory).toHaveLength(1);
  });

  it('waits, and is refused when the first is rolled back: nothing is charged', async () => {
    const player = await newPlayer(3);
    // The record is named after the ledger row. Take the names of the rows to come, so that the
    // first press fails when it saves the piece.
    const [{ last }] = await prisma.$queryRaw`
      SELECT nextval(pg_get_serial_sequence('"PremiumTokenEntry"', 'id'))::int AS last`;
    const inventory = Array.from({ length: 500 }, (_, index) => ({ id: `premiumShop-${last + index + 1}` }));
    await prisma.user.update({ where: { id: player.id }, data: { settings: { inventory } } });
    const before = await stored(player);

    const [first, repeat] = await repeatWhileSaving(player, randomUUID());
    expect(first.status).toBe(500);
    expect({ status: repeat.status, body: repeat.body }).toEqual({ status: 409, body: notOnSale });
    expect(await stored(player)).toEqual(before);
  });
});
