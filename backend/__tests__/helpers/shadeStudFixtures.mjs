/**
 * Stallions at stud whose owners can buy them another shade, and mares to bring to them
 * (Equoria-wela9). Real app, real database, no mocks: the shade is bought, the booking sent and
 * the request answered through the real endpoints.
 */

import prisma from '../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from './failLoudCleanup.mjs';
import { holdLock, horseRowLock } from './rowLockBarrier.mjs';
import { studStatuses } from '../../constants/schema.mjs';
import { birthDateForAge } from '../../utils/horseAge.mjs';
import { registerCleanup } from '../../modules/breeding/__tests__/helpers/studBookingFixtures.mjs';
import { buy, post, shadeShop } from '../../modules/horses/__tests__/shadePurchaseTestUtils.mjs';

/** One press of the shop's button for a new shade. */
export { buy };

/** The two ways to bring a mare to another player's stallion. */
export const publicBooking = {
  studStatus: studStatuses.public,
  path: 'bookings',
  done: 200,
  listAs: 'public',
};
export const privateRequest = {
  studStatus: studStatuses.private,
  path: 'requests',
  done: 201,
  listAs: 'private',
};

/** Her words (Q-DESK-1281), written out here so that a changed word fails. */
export const colorChangedAnswer = {
  success: false,
  code: 'colorChanged',
  message:
    'This stallion has changed color since you opened his page, so take another look before you book.',
};

/** One press of the button. `color` left out sends none, as a page opened before this change does. */
export const ask = (player, mode, { stallion, mare, fee = 0, color }) =>
  post(player, `/studs/${stallion.id}/${mode.path}`, {
    damId: mare.id,
    expectedStudFee: fee,
    ...(color !== undefined && { color }),
  });

export const accept = (player, requestId) =>
  post(player, `/studs/requests/${requestId}/approve`, {});

/**
 * Starts the presses one by one behind the horse's real row lock, each only when the one before
 * is seen waiting, so they get it in this order. Answers in the same order.
 */
export async function inThisOrder(barrierClient, horseId, presses) {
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

/** Holds `lock` until `press` is seen waiting for it and `during` has finished. */
export async function whileItWaits(barrierClient, lock, press, during) {
  const barrier = await holdLock(barrierClient, lock);
  let inFlight;
  try {
    inFlight = Promise.resolve(press());
    await barrier.waitForQueued(1);
    await during();
  } finally {
    await barrier.release();
  }
  return inFlight;
}

export function shadeStud(prefix) {
  const shop = shadeShop(prefix);
  const { ids } = shop.rows;
  const fitToBreed = () => ({
    dateOfBirth: birthDateForAge(5),
    age: 5,
    healthStatus: 'Good',
    lastFedDate: new Date(),
  });

  return {
    player: shop.player,
    /** A stallion at stud in `mode`, in the shade he was born with. */
    stallion: (owner, { studStatus }, { colorName = 'Golden Bay', fee = 0, ...extra } = {}) =>
      shop.horse(owner, colorName, {
        ...fitToBreed(),
        sex: 'Stallion',
        studStatus,
        studFee: fee,
        ...extra,
      }),
    mare: owner => shop.horse(owner, 'Golden Bay', { ...fitToBreed(), sex: 'Mare' }),
    /** Everything of this file's players that a booking, a request or a purchase could change. */
    async everything() {
      const players = { in: ids.users };
      const byId = { orderBy: { id: 'asc' } };
      return {
        players: await prisma.user.findMany({ where: { id: players }, ...byId }),
        horses: await prisma.horse.findMany({ where: { id: { in: ids.horses } }, ...byId }),
        birthShades: await prisma.horseBirthShade.findMany({
          where: { horseId: { in: ids.horses } },
          orderBy: { horseId: 'asc' },
        }),
        breedings: await prisma.breedingRecord.findMany({
          where: { sireId: { in: ids.horses } },
          ...byId,
        }),
        notifications: await prisma.notification.findMany({ where: { userId: players }, ...byId }),
        coins: await prisma.userTransaction.findMany({ where: { userId: players }, ...byId }),
        tokens: await prisma.premiumTokenEntry.findMany({ where: { userId: players }, ...byId }),
      };
    },
    async cleanUp() {
      const cleanup = createCleanupTracker();
      registerCleanup(cleanup, { userIds: ids.users, horseIds: ids.horses });
      await cleanup.run();
    },
  };
}
