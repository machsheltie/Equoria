/**
 * The other players a horse sale tells (Equoria-t0962).
 *
 * A sale declines a stallion's pending stud requests and cancels a mare's, and tells the player
 * at the other end of each. staffTimeBackHorseSaleLocks (staff module) proves the deadlock this
 * had with the undo of a time-back. Real HTTP, real DB.
 *
 * The orders are forced, not timed: another connection holds the account a sale takes next, in
 * the lock the sale itself takes, so a stud request (which only needs the account to exist) still
 * goes through while the sale waits.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { subscribeUserEvents } from '../../../services/eventBus.mjs';
import {
  buyHorseHttp,
  makeHorse,
  makePlayer,
  moneyOf,
  registerCleanup,
  requestPrivateStud,
  sharedBreed,
} from './helpers/studBookingFixtures.mjs';

const prefix = 'TestFixture-t0962';
const startingMoney = 5000;
const salePrice = 1200;
const studFee = 250;

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const unsubscribes = [];
/** What each player's open page heard at once, by player id. */
let heard;
let breed;
let barrierClient;

async function player(role) {
  const made = await makePlayer(prefix, role, startingMoney);
  const { id } = made.user;
  userIds.push(id);
  heard.set(id, []);
  unsubscribes.push(subscribeUserEvents(id, ({ type }) => heard.get(id).push(type)));
  return made;
}

async function horse(owner, sex, extra = {}) {
  const made = await makeHorse(prefix, { ownerId: owner.user.id, sex, breedId: breed.id, ...extra });
  horseIds.push(made.id);
  return made;
}

const atPrivateStud = { studStatus: 'At Private Stud', studFee };
const onTheMarket = { forSale: true, salePrice };

async function askForStallion(asker, stallion, mare) {
  const res = await requestPrivateStud(asker.token, stallion.id, { damId: mare.id, expectedStudFee: studFee });
  expect([res.status, res.body.message]).toEqual([201, expect.stringContaining('Your request was sent')]);
}

const endedTypes = ['studRequestDeclined', 'studRequestCancelled'];
const onlyEnded = types => types.filter(type => endedTypes.includes(type));

/** How a player was told that a request ended: in the stored list, and at once on an open page. */
async function toldOf({ user: { id } }) {
  const stored = await prisma.notification.findMany({ where: { userId: id }, select: { type: true } });
  return { stored: onlyEnded(stored.map(({ type }) => type)), live: onlyEnded(heard.get(id)) };
}

/** What must be so after the one purchase that went through. */
async function expectSoldOnce(sold, seller, buyer) {
  const ids = [seller.user.id, buyer.user.id];
  const ledger = await prisma.userTransaction.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, type: true, amount: true },
    orderBy: { id: 'asc' },
  });
  expect(ledger).toEqual([
    { userId: buyer.user.id, type: 'debit', amount: salePrice },
    { userId: seller.user.id, type: 'credit', amount: salePrice },
  ]);
  expect([await moneyOf(buyer.user.id), await moneyOf(seller.user.id)]).toEqual([
    startingMoney - salePrice,
    startingMoney + salePrice,
  ]);
  expect(await prisma.horseSale.count({ where: { horseId: sold.id } })).toBe(1);
  expect(await prisma.horse.findUnique({ where: { id: sold.id } })).toMatchObject({
    userId: buyer.user.id,
    forSale: false,
  });
}

const statusesOf = async where =>
  (await prisma.breedingRecord.findMany({ where, select: { status: true }, orderBy: { id: 'asc' } })).map(
    ({ status }) => status,
  );

/** Hold a player's account in the lock a sale takes. */
const holdAccount = ({ user: { id } }) =>
  holdLock(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${id} FOR NO KEY UPDATE`);

/**
 * Buy the horse while each of `requests` is sent in turn: each after the purchase has read the
 * pending requests, and before it has the horse.
 * @param {Array<{ asker: object, send: () => Promise<void> }>} requests `asker`: whose account the
 *   purchase must take next, once it knows of the request
 */
async function buyWhileAsked(buyer, seller, sold, requests) {
  let held = await holdAccount(seller);
  let buying;
  try {
    buying = buyHorseHttp(buyer.token, sold.id, salePrice);
    for (const { asker, send } of requests) {
      await held.waitForQueued(1);
      await send();
      const next = await holdAccount(asker);
      await held.release();
      held = next;
    }
  } finally {
    await held.release();
  }
  return buying;
}

beforeAll(() => {
  barrierClient = createBarrierClient();
});

afterAll(() => barrierClient.$disconnect());

beforeEach(async () => {
  userIds.length = 0;
  horseIds.length = 0;
  heard = new Map();
  registerCleanup(cleanup, { userIds, horseIds });
  breed = await sharedBreed();
});

afterEach(async () => {
  unsubscribes.splice(0).forEach(unsubscribe => unsubscribe());
  await cleanup.run();
});

describe('a horse sale and the other players it tells (Equoria-t0962)', () => {
  it('a sold stallion: the player whose request it declined hears it at once', async () => {
    const [seller, buyer, asker] = [await player('seller'), await player('buyer'), await player('asker')];
    const stallion = await horse(seller, 'Stallion', { ...atPrivateStud, ...onTheMarket });
    await askForStallion(asker, stallion, await horse(asker, 'Mare'));

    const sale = await buyHorseHttp(buyer.token, stallion.id, salePrice);

    expect(sale.status).toBe(200);
    expect(await toldOf(asker)).toEqual({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] });
  }, 60_000);

  it('a stallion asked for while the purchase runs: bought once, the request declined, told once', async () => {
    const [seller, buyer, asker] = [await player('seller'), await player('buyer'), await player('asker')];
    const stallion = await horse(seller, 'Stallion', { ...atPrivateStud, ...onTheMarket });
    const mare = await horse(asker, 'Mare');

    const sale = await buyWhileAsked(buyer, seller, stallion, [
      { asker, send: () => askForStallion(asker, stallion, mare) },
    ]);

    expect([sale.status, sale.body.data?.newBalance]).toEqual([200, startingMoney - salePrice]);
    await expectSoldOnce(stallion, seller, buyer);
    expect(await statusesOf({ sireId: stallion.id })).toEqual(['DECLINED']);
    expect(await toldOf(asker)).toEqual({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] });
  }, 60_000);

  it('a mare whose owner asks for a stallion while the purchase runs: bought once, the request cancelled, told once', async () => {
    const [seller, buyer, studOwner] = [await player('seller'), await player('buyer'), await player('studOwner')];
    const mare = await horse(seller, 'Mare', onTheMarket);
    const stallion = await horse(studOwner, 'Stallion', atPrivateStud);

    const sale = await buyWhileAsked(buyer, seller, mare, [
      { asker: studOwner, send: () => askForStallion(seller, stallion, mare) },
    ]);

    expect([sale.status, sale.body.data?.newBalance]).toEqual([200, startingMoney - salePrice]);
    await expectSoldOnce(mare, seller, buyer);
    expect(await statusesOf({ damId: mare.id })).toEqual(['CANCELLED']);
    expect(await toldOf(studOwner)).toEqual({ stored: ['studRequestCancelled'], live: ['studRequestCancelled'] });
  }, 60_000);

  it('a mare asked for while the purchase runs: the sale waits for the stallion owner without holding her', async () => {
    const [seller, buyer, studOwner] = [await player('seller'), await player('buyer'), await player('studOwner')];
    const mare = await horse(seller, 'Mare', onTheMarket);
    const stallion = await horse(studOwner, 'Stallion', atPrivateStud);
    const sellerHeld = await holdAccount(seller);
    let studOwnerHeld;
    let buying;
    try {
      buying = buyHorseHttp(buyer.token, mare.id, salePrice);
      await sellerHeld.waitForQueued(1);
      await askForStallion(seller, stallion, mare);
      // FOR UPDATE, so that the notice's foreign key waits here too, not only the account pass.
      studOwnerHeld = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${studOwner.user.id} FOR UPDATE`,
      );
      await sellerHeld.release();
      await studOwnerHeld.waitForQueued(1);

      // NOWAIT fails at once if the waiting sale holds the mare.
      await expect(
        barrierClient.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${mare.id} FOR NO KEY UPDATE NOWAIT`,
      ).resolves.toEqual([{ id: mare.id }]);
    } finally {
      await sellerHeld.release();
      await studOwnerHeld?.release();
    }
    const sale = await buying;

    expect(sale.status).toBe(200);
    await expectSoldOnce(mare, seller, buyer);
    expect(await statusesOf({ damId: mare.id })).toEqual(['CANCELLED']);
  }, 60_000);

  it.each([
    { newRequests: 4, outcome: 'still goes through, and tells each player once' },
    { newRequests: 5, outcome: 'gives up, and has changed nothing' },
  ])(
    'a purchase that meets $newRequests new requests, one each time it starts, $outcome',
    async ({ newRequests }) => {
      const [seller, buyer] = [await player('seller'), await player('buyer')];
      const stallion = await horse(seller, 'Stallion', { ...atPrivateStud, ...onTheMarket });
      const requests = [];
      for (let n = 0; n < newRequests; n += 1) {
        const asker = await player(`asker${n}`);
        const mare = await horse(asker, 'Mare');
        requests.push({ asker, send: () => askForStallion(asker, stallion, mare) });
      }

      const sale = await buyWhileAsked(buyer, seller, stallion, requests);

      const told = [];
      for (const { asker } of requests) {
        told.push(await toldOf(asker));
      }
      if (newRequests === 4) {
        expect(sale.status).toBe(200);
        await expectSoldOnce(stallion, seller, buyer);
        expect(await statusesOf({ sireId: stallion.id })).toEqual(Array(4).fill('DECLINED'));
        expect(told).toEqual(Array(4).fill({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] }));
        return;
      }
      expect([sale.status, sale.body.message]).toEqual([
        503,
        'The marketplace is busy right now, please retry in a moment.',
      ]);
      expect(told).toEqual(Array(5).fill({ stored: [], live: [] }));
      expect(await statusesOf({ sireId: stallion.id })).toEqual(Array(5).fill('PENDING'));
      expect(await prisma.horse.findUnique({ where: { id: stallion.id } })).toMatchObject({
        userId: seller.user.id,
        ...onTheMarket,
        ...atPrivateStud,
      });
      expect([await moneyOf(buyer.user.id), await moneyOf(seller.user.id)]).toEqual([startingMoney, startingMoney]);
      expect(await prisma.userTransaction.count({ where: { userId: { in: userIds } } })).toBe(0);
      expect(await prisma.horseSale.count({ where: { horseId: stallion.id } })).toBe(0);
    },
    90_000,
  );

  it('two sales, each telling a trader of the other: both go through', async () => {
    const made = [await player('a'), await player('b'), await player('c'), await player('d')];
    // By id, the order the accounts are taken in.
    const [first, second, third, fourth] = made.sort((a, b) => (a.user.id < b.user.id ? -1 : 1));
    const upper = await horse(third, 'Stallion', { ...atPrivateStud, ...onTheMarket });
    const lower = await horse(first, 'Stallion', { ...atPrivateStud, ...onTheMarket });
    await askForStallion(first, upper, await horse(first, 'Mare'));
    await askForStallion(third, lower, await horse(third, 'Mare'));

    // The upper sale stops at the last account. Had it not taken the first one yet, it would want
    // it from the lower sale, which would by then be waiting for the third.
    const held = await holdAccount(fourth);
    let sales;
    try {
      const upperSale = buyHorseHttp(fourth.token, upper.id, salePrice);
      await held.waitForQueued(1);
      const lowerSale = buyHorseHttp(second.token, lower.id, salePrice);
      await held.waitForQueued(2);
      sales = [upperSale, lowerSale];
    } finally {
      await held.release();
    }
    const [upperSale, lowerSale] = await Promise.all(sales);

    expect([upperSale.status, lowerSale.status]).toEqual([200, 200]);
    expect(await toldOf(first)).toEqual({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] });
    expect(await toldOf(third)).toEqual({ stored: ['studRequestDeclined'], live: ['studRequestDeclined'] });
  }, 60_000);
});
