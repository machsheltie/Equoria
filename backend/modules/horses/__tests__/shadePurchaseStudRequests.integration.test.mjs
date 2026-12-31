/**
 * Buying a stallion another shade ends the stud requests that wait on him (Equoria-wela9).
 *
 * Q-DESK-1282 A: the request ends, costs the asker nothing, and they are told why. It ends in the
 * purchase's own transaction, so there is never a new shade with an old request or the reverse.
 *
 * Real app, real database, no mocks. In the races a second client holds a real row lock until
 * every request is seen waiting for it, so the order is made, not hoped for.
 */

import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { accept, ask, inThisOrder, privateRequest, shadeStud } from '../../../__tests__/helpers/shadeStudFixtures.mjs';
import { premiumShopOpenSetting } from '../../economy/index.mjs';
import { buy, shadePrice, stored } from './shadePurchaseTestUtils.mjs';

// The shop ships closed (Equoria-li9s4.13); these are the tests of what a purchase does once open.
app.set(premiumShopOpenSetting, true);

const stud = shadeStud('TestFixture-wela9wait');
const barrierClient = createBarrierClient();
const fee = 650;
const coins = 5000;

beforeAll(() => barrierClient.$connect());
afterAll(async () => {
  await barrierClient.$disconnect();
  await stud.cleanUp();
}, 60000);

const recordOf = id => prisma.breedingRecord.findUnique({ where: { id } });
const moneyOf = async ({ id }) => Number((await prisma.user.findUnique({ where: { id } })).money);
const coinRowsOf = players => prisma.userTransaction.count({ where: { userId: { in: players.map(({ id }) => id) } } });
const declinesTo = ({ id }) => prisma.notification.findMany({ where: { userId: id, type: 'studRequestDeclined' } });

/** A stallion at private stud, his owner with tokens for two shades. */
async function stallionAtStud(extra) {
  const owner = await stud.player(2 * shadePrice, coins);
  return { owner, stallion: await stud.stallion(owner, privateRequest, { fee, ...extra }) };
}

/** Another player with a mare to bring to him. */
async function asker() {
  const player = await stud.player(0, coins);
  return { player, mare: await stud.mare(player) };
}

const askFor = ({ player, mare }, stallion, color = 'Golden Bay') =>
  ask(player, privateRequest, { stallion, mare, fee, color });

/** Sends the request and answers its id. */
async function requestFor(who, stallion, color) {
  const sent = await askFor(who, stallion, color);
  expect(sent.status).toBe(201);
  return sent.body.data.requestId;
}

/** The request ended by the purchase: free, and its player told once, with the reason. */
async function expectEndedByTheColor(requestId, { player, mare }, stallion) {
  const record = await recordOf(requestId);
  expect(record).toMatchObject({ status: 'DECLINED', declineReason: 'colorChanged' });
  expect(record.resolvedAt).toBeInstanceOf(Date);
  expect((await declinesTo(player)).map(({ payload }) => payload)).toEqual([
    {
      requestId,
      sireName: stallion.name,
      damName: mare.name,
      fee,
      declineReason: 'colorChanged',
    },
  ]);
  expect(await moneyOf(player)).toBe(coins);
  expect(await prisma.horse.findUnique({ where: { id: mare.id } })).toMatchObject({
    inFoalSinceDate: null,
    pregnancySireId: null,
  });
}

describe('a stallion with requests waiting gets another shade', () => {
  it('ends every one of them, free, and tells each player once why', async () => {
    const { owner, stallion } = await stallionAtStud();
    const askers = [await asker(), await asker()];
    const requests = [];
    for (const who of askers) {
      requests.push(await requestFor(who, stallion));
    }

    const answer = await buy(owner, stallion.id, 'Copper Bay');
    expect(answer.status).toBe(200);
    // The whole answer: what was told to other players, or their mares, in it fails here.
    expect(answer.body.data).toEqual({
      horse: {
        id: stallion.id,
        name: stallion.name,
        colorName: 'Copper Bay',
        imageUrl: '/images/breeds/morgan/copperbay.webp',
      },
      balance: shadePrice,
    });

    for (const [index, who] of askers.entries()) {
      await expectEndedByTheColor(requests[index], who, stallion);
    }
    expect(await declinesTo(owner)).toEqual([]);
    expect(await coinRowsOf([owner, ...askers.map(({ player }) => player)])).toBe(0);
    // Both mares are free to be brought to him again, in the color he has now.
    for (const who of askers) {
      expect(await recordOf(await requestFor(who, stallion, 'Copper Bay'))).toMatchObject({
        status: 'PENDING',
      });
    }
  });

  it('leaves the requests for his owner’s other stallion waiting', async () => {
    const { owner, stallion } = await stallionAtStud();
    const other = await stud.stallion(owner, privateRequest, { fee });
    const requestId = await requestFor(await asker(), other);
    expect((await buy(owner, stallion.id, 'Copper Bay')).status).toBe(200);
    expect(await recordOf(requestId)).toMatchObject({ status: 'PENDING', declineReason: null });
  });
});

describe('a purchase that is refused ends no request', () => {
  it.each([
    ['for want of tokens', { tokens: shadePrice - 1, status: 400, code: 'notEnoughTokens' }],
    ['for the wrong price', { price: shadePrice + 1, status: 409, code: 'priceChanged' }],
    ['for a stallion on the sale list', { forSale: true, status: 409, code: 'horseForSale' }],
    ['for a shade he cannot have', { colorName: 'Wild Bay', status: 400, code: 'shadeNotAvailable' }],
  ])('%s', async (_why, { tokens = 10, price, forSale, colorName = 'Copper Bay', status, code }) => {
    const owner = await stud.player(tokens);
    const stallion = await stud.stallion(owner, privateRequest, { fee });
    await requestFor(await asker(), stallion);
    if (forSale) {
      await prisma.horse.update({ where: { id: stallion.id }, data: { forSale, salePrice: 400 } });
    }
    const before = await stud.everything();
    const answer = await buy(owner, stallion.id, colorName, { price });
    expect(answer.status).toBe(status);
    expect(answer.body.data.code).toBe(code);
    expect(await stud.everything()).toEqual(before);
  });
});

it('the same press again charges nothing and leaves a request sent since then waiting', async () => {
  const { owner, stallion } = await stallionAtStud();
  const first = await asker();
  const ended = await requestFor(first, stallion);
  const key = randomUUID();
  const answer = await buy(owner, stallion.id, 'Copper Bay', { key });
  expect(answer.status).toBe(200);
  await expectEndedByTheColor(ended, first, stallion);
  const sentSince = await requestFor(await asker(), stallion, 'Copper Bay');

  const before = await stud.everything();
  const again = await buy(owner, stallion.id, 'Copper Bay', { key });
  expect(again.status).toBe(200);
  expect(again.body).toEqual(answer.body);
  expect(await stud.everything()).toEqual(before);
  expect(await recordOf(sentSince)).toMatchObject({ status: 'PENDING' });
});

describe('the purchase and the yes to a request at the same moment', () => {
  it('the purchase first: the request has ended, nobody pays and the mare is not in foal', async () => {
    const { owner, stallion } = await stallionAtStud();
    const who = await asker();
    const requestId = await requestFor(who, stallion);
    const [purchase, yes] = await inThisOrder(barrierClient, stallion.id, [
      () => buy(owner, stallion.id, 'Copper Bay'),
      () => accept(owner, requestId),
    ]);
    expect(purchase.status).toBe(200);
    expect(yes.status).toBe(409);
    expect(yes.body).toMatchObject({ code: 'requestNotPending' });
    await expectEndedByTheColor(requestId, who, stallion);
    expect(await coinRowsOf([owner, who.player])).toBe(0);
    expect(await moneyOf(owner)).toBe(coins);
  });

  it('the yes first: it stands, paid once, and he gets his new shade', async () => {
    const { owner, stallion } = await stallionAtStud();
    const who = await asker();
    const requestId = await requestFor(who, stallion);
    const [yes, purchase] = await inThisOrder(barrierClient, stallion.id, [
      () => accept(owner, requestId),
      () => buy(owner, stallion.id, 'Copper Bay'),
    ]);
    expect(yes.status).toBe(200);
    expect(purchase.status).toBe(200);
    expect(await recordOf(requestId)).toMatchObject({ status: 'COMPLETED', declineReason: null });
    expect(await declinesTo(who.player)).toEqual([]);
    expect(await moneyOf(who.player)).toBe(coins - fee);
    expect(await moneyOf(owner)).toBe(coins + fee);
    expect(await coinRowsOf([owner, who.player])).toBe(2);
    expect(await prisma.horse.findUnique({ where: { id: who.mare.id } })).toMatchObject({
      pregnancySireId: stallion.id,
    });
    expect(await stored(owner, stallion.id)).toMatchObject({
      balance: shadePrice,
      horse: { phenotype: { colorName: 'Copper Bay' } },
    });
  });
});

it('two owners whose mares wait on each other’s stallions both get their shade at once', async () => {
  // Accounts are held in ascending id. Were a buyer's own row taken first, the second owner here
  // would hold their row and wait for the first one's, and the first the other way round.
  const [first, second] = [
    { owner: await stud.player(shadePrice, coins) },
    { owner: await stud.player(shadePrice, coins) },
  ].sort((a, b) => (a.owner.id < b.owner.id ? -1 : 1));
  for (const side of [first, second]) {
    side.mare = await stud.mare(side.owner);
    side.stallion = await stud.stallion(side.owner, privateRequest, { fee });
  }
  const toSecond = await requestFor({ player: first.owner, mare: first.mare }, second.stallion);
  const toFirst = await requestFor({ player: second.owner, mare: second.mare }, first.stallion);

  const firstAccount = tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${first.owner.id} FOR UPDATE`;
  const barrier = await holdLock(barrierClient, firstAccount);
  const inFlight = [];
  try {
    for (const { owner, stallion } of [first, second]) {
      inFlight.push(buy(owner, stallion.id, 'Copper Bay'));
      await barrier.waitForQueued(inFlight.length);
    }
  } finally {
    await barrier.release();
  }
  const answers = await Promise.all(inFlight);
  expect(answers.map(({ status }) => status)).toEqual([200, 200]);
  await expectEndedByTheColor(toFirst, { player: second.owner, mare: second.mare }, first.stallion);
  await expectEndedByTheColor(toSecond, { player: first.owner, mare: first.mare }, second.stallion);
});

it('a new player asks while the purchase waits: it is refused and free, and a second press works', async () => {
  const { owner, stallion } = await stallionAtStud();
  const early = await asker();
  const late = await asker();
  const earlyRequest = await requestFor(early, stallion);
  const key = randomUUID();
  const [asked, purchase] = await inThisOrder(barrierClient, stallion.id, [
    () => askFor(late, stallion),
    () => buy(owner, stallion.id, 'Copper Bay', { key }),
  ]);
  expect(asked.status).toBe(201);
  expect({ status: purchase.status, body: purchase.body }).toEqual({
    status: 409,
    body: {
      success: false,
      message: 'Someone just asked for this stallion. Try again.',
      data: { code: 'studRequestOwnersChanged' },
    },
  });
  expect(await stored(owner, stallion.id)).toMatchObject({
    balance: 2 * shadePrice,
    entries: 1,
    birthShade: null,
    horse: { phenotype: { colorName: 'Golden Bay' } },
  });
  const lateRequest = asked.body.data.requestId;
  for (const requestId of [earlyRequest, lateRequest]) {
    expect(await recordOf(requestId)).toMatchObject({ status: 'PENDING', declineReason: null });
  }

  expect((await buy(owner, stallion.id, 'Copper Bay', { key })).status).toBe(200);
  await expectEndedByTheColor(earlyRequest, early, stallion);
  await expectEndedByTheColor(lateRequest, late, stallion);
  expect((await stored(owner, stallion.id)).balance).toBe(shadePrice);
});
