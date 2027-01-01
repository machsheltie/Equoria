/**
 * A purchase that starts over buys from the same seller or not at all (Equoria-t0962).
 *
 * A stud request that arrives while a purchase runs makes the purchase roll back and start over. If
 * another player buys the horse in between, and offers it again at the same price and in the same
 * color, the second start must refuse: the buyer pressed the button on the first seller's listing.
 * Real HTTP, real DB.
 *
 * The order is forced, not timed. The other player's sale is one transaction that queues for the
 * horses table while the first start is under way, so PostgreSQL gives it the table the moment that
 * start rolls back, and the second start cannot read the horse until the sale is committed. It is
 * written directly: a second request would have to read the table it holds.
 *
 * Game-wide suite lock exclusive (Equoria-ngxha): holds LOCK TABLE on horses.
 *
 * @gameWideLock exclusive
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

const prefix = 'TestFixture-t0962-newSeller';
const startingMoney = 5000;
const salePrice = 1200;
const studFee = 250;

const cleanup = createCleanupTracker();
const userIds = [];
const horseIds = [];
const unsubscribes = [];
/** What the open pages of all the players heard at once, as [role, type]. */
const heard = [];
let barrierClient;

async function player(role) {
  const made = await makePlayer(prefix, role, startingMoney);
  userIds.push(made.user.id);
  unsubscribes.push(subscribeUserEvents(made.user.id, ({ type }) => heard.push([role, type])));
  return made;
}

/** The other player's whole sale, and the horse offered again at the same price. */
async function sellAndOfferAgain(tx, horse, seller, newSeller) {
  await tx.$executeRaw`LOCK TABLE "horses" IN ACCESS EXCLUSIVE MODE`;
  await tx.user.update({ where: { id: newSeller.user.id }, data: { money: { decrement: salePrice } } });
  await tx.user.update({ where: { id: seller.user.id }, data: { money: { increment: salePrice } } });
  await tx.breedingRecord.updateMany({ where: { sireId: horse.id }, data: { status: 'DECLINED' } });
  await tx.horseSale.create({
    data: {
      horseId: horse.id,
      sellerId: seller.user.id,
      buyerId: newSeller.user.id,
      salePrice,
      horseName: horse.name,
    },
  });
  await tx.horse.update({
    where: { id: horse.id },
    data: { userId: newSeller.user.id, forSale: true, salePrice },
  });
}

beforeAll(() => {
  barrierClient = createBarrierClient();
});

afterAll(() => barrierClient.$disconnect());

beforeEach(() => {
  userIds.length = 0;
  horseIds.length = 0;
  heard.length = 0;
  registerCleanup(cleanup, { userIds, horseIds });
});

afterEach(async () => {
  unsubscribes.splice(0).forEach(unsubscribe => unsubscribe());
  await cleanup.run();
});

describe('a purchase that starts over (Equoria-t0962)', () => {
  it('refuses when another player has bought the horse and offers it at the same price', async () => {
    const seller = await player('seller');
    const buyer = await player('buyer');
    const newSeller = await player('newSeller');
    const asker = await player('asker');
    const { id: breedId } = await sharedBreed();
    const stallion = await makeHorse(prefix, {
      ownerId: seller.user.id,
      sex: 'Stallion',
      breedId,
      studStatus: 'At Private Stud',
      studFee,
      forSale: true,
      salePrice,
    });
    horseIds.push(stallion.id);
    const mare = await makeHorse(prefix, { ownerId: asker.user.id, sex: 'Mare', breedId });
    horseIds.push(mare.id);

    // The purchase waits for this account once it has read the horse and its pending requests.
    const sellerHeld = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${seller.user.id} FOR NO KEY UPDATE`,
    );
    let buying;
    let otherSale;
    try {
      buying = buyHorseHttp(buyer.token, stallion.id, salePrice);
      await sellerHeld.waitForQueued(1);
      const asked = await requestPrivateStud(asker.token, stallion.id, {
        damId: mare.id,
        expectedStudFee: studFee,
      });
      expect([asked.status, asked.body.message]).toEqual([201, expect.stringContaining('Your request was sent')]);
      otherSale = barrierClient.$transaction(tx => sellAndOfferAgain(tx, stallion, seller, newSeller), {
        timeout: 60_000,
      });
      // The other sale waits for the purchase, which waits for the seller's account.
      await sellerHeld.waitForQueued(2);
    } finally {
      await sellerHeld.release();
      await otherSale;
    }
    const sale = await buying;

    expect([sale.status, sale.body]).toEqual([
      409,
      { success: false, message: 'This listing changed before your purchase completed' },
    ]);

    // Only the other player's sale has happened.
    expect(await prisma.horse.findUnique({ where: { id: stallion.id } })).toMatchObject({
      userId: newSeller.user.id,
      forSale: true,
      salePrice,
    });
    expect([
      await moneyOf(seller.user.id),
      await moneyOf(buyer.user.id),
      await moneyOf(newSeller.user.id),
      await moneyOf(asker.user.id),
    ]).toEqual([startingMoney + salePrice, startingMoney, startingMoney - salePrice, startingMoney]);
    expect(await prisma.userTransaction.count({ where: { userId: { in: userIds } } })).toBe(0);
    expect(await prisma.horseSale.findMany({ where: { horseId: stallion.id }, select: { buyerId: true } })).toEqual([
      { buyerId: newSeller.user.id },
    ]);

    // The one notice is the stud request's own, to the player who had the stallion then.
    expect(
      await prisma.notification.findMany({ where: { userId: { in: userIds } }, select: { userId: true } }),
    ).toEqual([{ userId: seller.user.id }]);
    expect(heard.filter(([role]) => role !== 'seller')).toEqual([]);
    expect(heard.filter(([, type]) => ['horseSold', 'horsePurchased'].includes(type))).toEqual([]);
  }, 60_000);
});
