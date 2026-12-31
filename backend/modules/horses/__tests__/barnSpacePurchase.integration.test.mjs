/**
 * GET and POST /premium-shop/barn-space (Equoria-li9s4.8): one more barn space, kept forever
 * (Q-DESK-616), for 3 Premium Tokens (Q-DESK-1055).
 *
 * Real Express app, real database, no mocks. In the races a second client holds the player's row
 * until every request is seen waiting for it. The failed save is refused by the database itself: a
 * CHECK constraint for that test's own player, dropped again whatever happens. Adding it locks the
 * "User" table, so the file holds the game-wide lock alone.
 *
 * @gameWideLock exclusive
 */

import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, afterEach } from '@jest/globals';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { payMembershipTokens, premiumShopOpenSetting, spendPremiumTokensTx } from '../../economy/index.mjs';
import { grantCustomBarnSlots } from '../services/customBarnService.mjs';
import { buy as buyShade, post, shadeShop } from './shadePurchaseTestUtils.mjs';

// The shop ships closed (Equoria-li9s4.13); these are the tests of what it sells once open.
app.set(premiumShopOpenSetting, true);

/** Q-DESK-1055 A, written out here so that a changed price fails. */
const barnSpacePrice = 3;
/** The largest number the column holds. */
const mostSpaces = 2147483647;
const path = '/premium-shop/barn-space';
const refusingConstraint = 'testFixtureLi9s48NoNewSpace';

const shop = shadeShop('TestFixture-li9s48');
const barrierClient = createBarrierClient();

const dropRefusingConstraint = () =>
  prisma.$executeRawUnsafe(`ALTER TABLE "User" DROP CONSTRAINT IF EXISTS "${refusingConstraint}"`);

beforeAll(async () => {
  await barrierClient.$connect();
  await dropRefusingConstraint();
}, 60000);
afterAll(async () => {
  await barrierClient.$disconnect();
  const players = { in: shop.rows.ids.users };
  await prisma.staffActionLog.deleteMany({ where: { targetId: players } });
  await prisma.customBarn.deleteMany({ where: { userId: players } });
  await shop.cleanUp();
}, 60000);
afterEach(() => {
  const { rss } = process.memoryUsage();
  if (rss > 1.5 * 1024 * 1024 * 1024) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

async function playerWith({ tokens = 0, spaces = 0, money = 0 } = {}) {
  const player = await shop.player(tokens, money);
  if (spaces > 0) {
    await setSpaces(player, spaces);
  }
  return player;
}
const setSpaces = (player, customBarnSlots) =>
  prisma.user.update({ where: { id: player.id }, data: { customBarnSlots } });

/** A press with exactly this body. `key: null` sends none. */
const press = (player, body, { key = randomUUID(), csrf } = {}) =>
  post(player, path, body, { csrf, headers: { 'Idempotency-Key': key ?? undefined } });
/** One press of the button. */
const buy = (player, options) => press(player, { price: barnSpacePrice }, options);
const look = player => post(player, path, undefined, { method: 'get' });
const makeBarn = (player, name) => post(player, '/custom-barns', { name });
/** The roster the barns screen reads to offer a new barn. */
const roster = player => post(player, '/custom-barns', undefined, { method: 'get' });
const staffGrant = (player, amount) =>
  grantCustomBarnSlots({
    actor: { id: player.id, role: 'owner' },
    targetUserId: player.id,
    amount,
    reason: 'li9s4.8 test grant',
  });

/** Everything a purchase could change, read fresh. */
async function stored(player) {
  const { updatedAt: _updatedAt, ...user } = await prisma.user.findUnique({ where: { id: player.id } });
  const entries = await prisma.premiumTokenEntry.findMany({
    where: { userId: player.id },
    orderBy: { entryNumber: 'asc' },
  });
  return {
    user,
    entries,
    spends: entries.filter(({ type }) => type === 'spend'),
    spaces: user.customBarnSlots,
    balance: entries.at(-1)?.balanceAfter ?? 0,
    barns: await prisma.customBarn.count({ where: { userId: player.id } }),
    staffActions: await prisma.staffActionLog.count({ where: { targetId: player.id } }),
  };
}

const seen = ({ status, body }) => ({ status, body });
// The words hold for a repeat too: they say what was bought, not what the player has now.
const bought = (spaces, balance) => ({
  status: 200,
  body: { success: true, message: 'You bought one more barn space.', data: { spaces, balance } },
});
const refused = (status, code, message) => ({
  status,
  body: { success: false, message, data: { code } },
});
const notEnoughTokens = refused(400, 'notEnoughTokens', 'There are not enough Premium Tokens for that.');
const atTheLimit = refused(400, 'barnSpaceLimit', 'You cannot have any more barn spaces.');
const keyUsedForSomethingElse = refused(409, 'operationKeyReused', 'That request was already used for something else.');

async function expectRefused(player, send, expected) {
  const before = await stored(player);
  expect(seen(await send())).toMatchObject(expected);
  expect(await stored(player)).toEqual(before);
}

describe('the barn space offer', () => {
  it('is the price, the spaces the player has and how many have a barn', async () => {
    const player = await playerWith({ spaces: 2 });
    expect((await makeBarn(player, 'Show String')).status).toBe(201);
    expect(seen(await look(player))).toEqual({
      status: 200,
      body: { success: true, data: { price: barnSpacePrice, spaces: 2, used: 1 } },
    });
  });

  it('and a press both say so when the signed-in player is gone', async () => {
    const player = await playerWith();
    await prisma.user.delete({ where: { id: player.id } });
    const gone = refused(404, 'playerNotFound', 'That player could not be found.');
    expect(seen(await look(player))).toEqual(gone);
    expect(seen(await buy(player))).toEqual(gone);
  });

  it('is not for a visitor who is not signed in', async () => {
    expect((await request(app).get(`/api/v1${path}`)).status).toBe(401);
  });
});

describe('buying a barn space', () => {
  it('takes 3 tokens and adds one space, and nothing else', async () => {
    const player = await playerWith({ tokens: 5, spaces: 4, money: 900 });
    const before = await stored(player);
    expect(seen(await buy(player))).toEqual(bought(5, 2));

    const after = await stored(player);
    expect(after.spends).toHaveLength(1);
    expect(after.spends[0]).toMatchObject({
      source: 'barnSpace',
      change: -barnSpacePrice,
      balanceAfter: 2,
      details: {},
    });
    expect(after).toEqual({
      ...before,
      user: { ...before.user, customBarnSlots: 5 },
      entries: [...before.entries, after.spends[0]],
      spends: after.spends,
      spaces: 5,
      balance: 2,
    });
  });

  it('gives a space a barn can be made in, and again after that barn is deleted', async () => {
    const player = await playerWith({ tokens: 3 });
    expect((await makeBarn(player, 'Too Early')).status).toBe(403);
    expect((await roster(player)).body.data.slots).toBe(0);
    expect((await buy(player)).status).toBe(200);
    expect((await roster(player)).body.data).toMatchObject({ slots: 1, barns: [] });
    const made = await makeBarn(player, 'Young Stock');
    expect(made.status).toBe(201);
    expect((await makeBarn(player, 'One Too Many')).status).toBe(403);

    const removed = await post(player, `/custom-barns/${made.body.data.id}`, undefined, { method: 'delete' });
    expect(removed.status).toBe(200);
    expect((await makeBarn(player, 'Sales Prospects')).status).toBe(201);
    expect((await look(player)).body.data).toEqual({ price: barnSpacePrice, spaces: 1, used: 1 });
  });

  it('is one space for 3 tokens, whatever else the request says', async () => {
    const player = await playerWith({ tokens: 10 });
    const body = { price: barnSpacePrice, quantity: 5, amount: 5, spaces: 50, customBarnSlots: 50 };
    expect(seen(await press(player, body))).toEqual(bought(1, 7));
    expect(await stored(player)).toMatchObject({ spaces: 1, balance: 7 });
  });

  it('can fill the last space there is', async () => {
    const player = await playerWith({ tokens: 3, spaces: mostSpaces - 1 });
    expect(seen(await buy(player))).toEqual(bought(mostSpaces, 0));
  });
});

describe('a refused purchase costs nothing and changes nothing', () => {
  it('with 2 tokens', async () => {
    const player = await playerWith({ tokens: 2 });
    await expectRefused(player, () => buy(player), notEnoughTokens);
  });

  it('for a member whose tokens do not reach: membership gives no barn space', async () => {
    const player = await playerWith();
    const now = new Date();
    const day = 24 * 60 * 60 * 1000;
    await prisma.premiumMembership.create({
      data: {
        userId: player.id,
        level: 1,
        startsAt: new Date(now.getTime() - day),
        endsAt: new Date(now.getTime() + 27 * day),
        monthsGiven: 1,
      },
    });
    expect(await payMembershipTokens({ now, userIds: [player.id] })).toEqual({ paid: 1, errors: 0 });
    expect((await look(player)).body.data).toEqual({ price: barnSpacePrice, spaces: 0, used: 0 });
    expect((await makeBarn(player, 'Members Only')).status).toBe(403);
    await expectRefused(player, () => buy(player), notEnoughTokens);
  });

  it.each([0, barnSpacePrice - 1, barnSpacePrice + 1, `${barnSpacePrice}`, null, undefined])(
    'when the button showed the price %p, and says the price now',
    async price => {
      const player = await playerWith({ tokens: 9 });
      await expectRefused(player, () => press(player, { price }), {
        status: 409,
        body: {
          success: false,
          message: 'The price changed. The button shows the new price.',
          data: { code: 'priceChanged', currentPrice: barnSpacePrice },
        },
      });
    },
  );

  it('without a usable key for the press, or without the page’s own token', async () => {
    const player = await playerWith({ tokens: 5 });
    await expectRefused(player, () => buy(player, { key: null }), { status: 428 });
    await expectRefused(player, () => buy(player, { key: 'k'.repeat(101) }), { status: 428 });
    await expectRefused(player, () => buy(player, { csrf: false }), { status: 403 });
  });

  it('for a visitor who is not signed in', async () => {
    const key = randomUUID();
    const origin = 'http://localhost:3000';
    // With the page's own token, so that only the sign-in is missing.
    const { csrfToken, cookieHeader } = await fetchCsrf(app, { origin });
    const answer = await request(app)
      .post(`/api/v1${path}`)
      .set('Origin', origin)
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrfToken)
      .set('Idempotency-Key', key)
      .send({ price: barnSpacePrice });
    expect(answer.status).toBe(401);
    expect(await prisma.premiumTokenEntry.count({ where: { operationKey: { endsWith: key } } })).toBe(0);
  });

  it('when the player has as many spaces as the game can count', async () => {
    const player = await playerWith({ tokens: 5, spaces: mostSpaces });
    await expectRefused(player, () => buy(player), atTheLimit);
  });

  it('when the space cannot be saved after the tokens were taken; the same press then still buys', async () => {
    const player = await playerWith({ tokens: 5 });
    const key = randomUUID();
    try {
      // NOT VALID: no existing row is checked.
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "User" ADD CONSTRAINT "${refusingConstraint}"
           CHECK ("id" <> '${player.id}' OR "customBarnSlots" = 0) NOT VALID`,
      );
      await expectRefused(player, () => buy(player, { key }), {
        status: 500,
        body: { success: false, message: 'Internal server error' },
      });
    } finally {
      await dropRefusingConstraint();
    }
    expect(seen(await buy(player, { key }))).toEqual(bought(1, 2));
  });
});

describe('the same press again', () => {
  it('answers as bought and writes nothing, also with no tokens left and another price shown', async () => {
    const player = await playerWith({ tokens: 3 });
    const key = randomUUID();
    expect(seen(await buy(player, { key }))).toEqual(bought(1, 0));
    const before = await stored(player);
    expect(seen(await buy(player, { key }))).toEqual(bought(1, 0));
    expect(seen(await press(player, { price: barnSpacePrice + 1 }, { key }))).toEqual(bought(1, 0));
    expect(await stored(player)).toEqual(before);
  });

  it('answers with the spaces and tokens the player has by then', async () => {
    const player = await playerWith({ tokens: 9 });
    const key = randomUUID();
    expect(seen(await buy(player, { key }))).toEqual(bought(1, 6));
    expect((await buy(player)).status).toBe(200);
    await staffGrant(player, 4);
    const before = await stored(player);
    expect(seen(await buy(player, { key }))).toEqual(bought(6, 3));
    expect(await stored(player)).toEqual(before);
  });

  it('answers as bought when it bought the last space there is', async () => {
    const player = await playerWith({ tokens: 6, spaces: mostSpaces - 1 });
    const key = randomUUID();
    expect((await buy(player, { key })).status).toBe(200);
    const before = await stored(player);
    expect(seen(await buy(player, { key }))).toEqual(bought(mostSpaces, 3));
    expect(await stored(player)).toEqual(before);
  });

  it.each([
    ['from another part of the game', 'barnSpaceTest', {}],
    ['that says something else', 'barnSpace', { itemId: 'other' }],
  ])('is refused when its key names a purchase %s', async (_what, source, details) => {
    const player = await playerWith({ tokens: 9 });
    const key = randomUUID();
    // The wallet's own writer, under the name this key has here.
    await prisma.$transaction(tx =>
      spendPremiumTokensTx(tx, {
        userId: player.id,
        price: barnSpacePrice,
        source,
        operationKey: `barnSpace:${key}`,
        details,
      }),
    );
    await expectRefused(player, () => buy(player, { key }), keyUsedForSomethingElse);
  });

  it('by another player with the same key is a purchase of their own', async () => {
    const key = randomUUID();
    for (const player of [await playerWith({ tokens: 3 }), await playerWith({ tokens: 3 })]) {
      expect(seen(await buy(player, { key }))).toEqual(bought(1, 0));
      expect((await stored(player)).spends).toHaveLength(1);
    }
  });
});

describe('at the same time', () => {
  /** Every request waits for the player's row before any may go on. */
  const allAtOnce = (player, sends) =>
    raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR UPDATE`,
      sends,
    );
  const byStatus = (a, b) => a.status - b.status;

  it('two presses with one key are one space for 3 tokens, and both answers say so', async () => {
    const player = await playerWith({ tokens: 9 });
    const key = randomUUID();
    const answers = await allAtOnce(player, [() => buy(player, { key }), () => buy(player, { key })]);
    expect(answers.map(seen)).toEqual([bought(1, 6), bought(1, 6)]);
    const after = await stored(player);
    expect(after).toMatchObject({ spaces: 1, balance: 6 });
    expect(after.spends).toHaveLength(1);
  });

  it('two presses with two keys are two spaces for 6 tokens', async () => {
    const player = await playerWith({ tokens: 6 });
    const answers = await allAtOnce(player, [() => buy(player), () => buy(player)]);
    expect(answers.map(seen).sort((a, b) => b.body.data.balance - a.body.data.balance)).toEqual([
      bought(1, 3),
      bought(2, 0),
    ]);
    expect(await stored(player)).toMatchObject({ spaces: 2, balance: 0 });
  });

  it('two presses with tokens for one: one is bought, the other refused', async () => {
    const player = await playerWith({ tokens: 5 });
    const answers = await allAtOnce(player, [() => buy(player), () => buy(player)]);
    expect(answers.map(seen).sort(byStatus)).toEqual([bought(1, 2), notEnoughTokens]);
    expect(await stored(player)).toMatchObject({ spaces: 1, balance: 2 });
  });

  it('two presses for the last space there is: one is bought, the other refused and not charged', async () => {
    const player = await playerWith({ tokens: 9, spaces: mostSpaces - 1 });
    const answers = await allAtOnce(player, [() => buy(player), () => buy(player)]);
    expect(answers.map(seen).sort(byStatus)).toEqual([bought(mostSpaces, 6), atTheLimit]);
    expect(await stored(player)).toMatchObject({ spaces: mostSpaces, balance: 6 });
  });

  it('a gift of spaces from staff and a press both count', async () => {
    const player = await playerWith({ tokens: 3, spaces: 1 });
    const [, answer] = await allAtOnce(player, [() => staffGrant(player, 5), () => buy(player)]);
    expect(answer.status).toBe(200);
    expect(await stored(player)).toMatchObject({ spaces: 7, balance: 0, staffActions: 1 });
  });

  it('a barn made and a press: the barn uses the old space, the new one stays free', async () => {
    const player = await playerWith({ tokens: 3, spaces: 1 });
    const answers = await allAtOnce(player, [() => makeBarn(player, 'Broodmares'), () => buy(player)]);
    expect(answers.map(({ status }) => status)).toEqual([201, 200]);
    expect((await look(player)).body.data).toEqual({ price: barnSpacePrice, spaces: 2, used: 1 });
  });

  it('a space and a horse’s new shade with one key are two purchases when the tokens reach', async () => {
    const player = await playerWith({ tokens: 7 });
    const horse = await shop.horse(player, 'Golden Bay');
    const key = randomUUID();
    const answers = await allAtOnce(player, [
      () => buy(player, { key }),
      () => buyShade(player, horse.id, 'Copper Bay', { key }),
    ]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    const after = await stored(player);
    expect(after).toMatchObject({ spaces: 1, balance: 0 });
    expect(after.spends.map(({ source }) => source).sort()).toEqual(['barnSpace', 'horseShade']);
  });

  it('a space and a horse’s new shade with tokens for one: only the one paid for happens', async () => {
    const player = await playerWith({ tokens: 6 });
    const horse = await shop.horse(player, 'Golden Bay');
    const [space, shade] = await allAtOnce(player, [() => buy(player), () => buyShade(player, horse.id, 'Copper Bay')]);
    expect([space.status, shade.status].sort()).toEqual([200, 400]);
    const after = await stored(player);
    const { phenotype } = await prisma.horse.findUnique({ where: { id: horse.id } });
    expect(after.spends).toHaveLength(1);
    expect({ spaces: after.spaces, balance: after.balance, color: phenotype.colorName }).toEqual(
      space.status === 200
        ? { spaces: 1, balance: 3, color: 'Golden Bay' }
        : { spaces: 0, balance: 2, color: 'Copper Bay' },
    );
  });
});
