/**
 * A horse sale and the undo of a time-back, where the Owner is the player the sale tells
 * (Equoria-t0962).
 *
 * A sale declines a stallion's pending stud requests and cancels a mare's, and tells the other
 * player. That notice needs the player's account. The sale wrote it while it held the horse; the
 * undo holds the Owner's account, then waits for the horse: a deadlock. Accounts come before
 * horses, so the sale now takes that player's account with the two traders'.
 *
 * The order is forced, not timed: another connection holds the stud request's row, so the sale
 * stops there, with the horse, before it writes the notice. Only then is the undo sent.
 *
 * Real HTTP, the Owner's real fresh codes, real DB. Apply moves every matching row in the
 * database, so each time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route, restoreHold,
 * the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  preparePost,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  inGameBeforeTheOutage,
  restoreHold,
  snapshotHold,
  toMinute,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbsale');
const day = 86_400_000;
const now = Date.now();
/** A 28-day outage, from 29 days ago to yesterday. */
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  end: easternWall(toMinute(now - day)),
};
const startingMoney = 5000;
const salePrice = 1200;
const studFee = 250;
const horseIds = [];

let holdBefore;
let owner;
let device;
let barrierClient;

/** An adult horse, 10 years old, that was in the game before the outage. */
async function adultHorse(player, sex, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbsale-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex,
      age: 10,
      dateOfBirth: gameCalendarDate(new Date(now), -70),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (
      await prisma.timeBack.findMany({
        where: { appliedById: scope(), reversedAt: { not: null } },
        select: { id: true },
      })
    ).map(row => row.id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(
    () => prisma.breedingRecord.deleteMany({ where: { OR: [{ mareOwnerId: scope() }, { stallionOwnerId: scope() }] } }),
    'stud requests',
  );
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: scope() } }), 'ledger rows');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'sales');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: scope() } }), 'audit log');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

// A new Owner each time: one person may ask for only a few codes an hour.
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
});

// Never leave a time-back applied, also when the test failed before its own undo.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  try {
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

const moneyOf = async ({ id }) =>
  Number((await prisma.user.findUniqueOrThrow({ where: { id }, select: { money: true } })).money);
const noticeTypesOf = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id }, select: { type: true } })).map(({ type }) => type);

describe('a horse sale during the undo of a time-back (Equoria-t0962)', () => {
  it.each([
    {
      sold: 'stallion the Owner asked for',
      sex: 'Stallion',
      extra: { studStatus: 'At Private Stud', studFee },
      requestFor: (horse, seller) => ({ sireId: horse.id, mareOwnerId: owner.id, stallionOwnerId: seller.id }),
      ends: { status: 'DECLINED', declineReason: 'stallionSold' },
      ownerIsTold: 'studRequestDeclined',
    },
    {
      sold: "mare with a request at the Owner's stallion",
      sex: 'Mare',
      extra: {},
      requestFor: (horse, seller) => ({ damId: horse.id, mareOwnerId: seller.id, stallionOwnerId: owner.id }),
      ends: { status: 'CANCELLED', declineReason: 'mareTransferred' },
      ownerIsTold: 'studRequestCancelled',
    },
  ])(
    'a $sold: the sale and the undo both finish, and the Owner is told once',
    async ({ sex, extra, requestFor, ends, ownerIsTold }) => {
      const seller = await makeUser('user', { money: startingMoney });
      const buyer = await makeUser('user', { money: startingMoney });
      const horse = await adultHorse(seller, sex, { ...extra, forSale: true, salePrice });

      const code = await freshCode(owner, device, 'timeBackApply');
      const applied = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
      expect([applied.status, applied.body.message]).toEqual([200, undefined]);
      const moved = await prisma.horse.findUniqueOrThrow({ where: { id: horse.id } });
      expect(moved.dateOfBirth).not.toEqual(horse.dateOfBirth); // so the undo takes this horse

      const stud = await prisma.breedingRecord.create({
        data: {
          kind: 'privateStud',
          status: 'PENDING',
          fee: studFee,
          sireName: 'TestFixture sire',
          damName: 'TestFixture dam',
          mareOwnerName: 'TestFixture',
          stallionOwnerName: 'TestFixture',
          ...requestFor(horse, seller),
        },
      });
      const undoCode = await freshCode(owner, device, 'timeBackUndo');
      const sendSale = await preparePost(`/api/v1/marketplace/buy/${horse.id}`, buyer, { price: salePrice });
      const sendUndo = await preparePost(
        `${staffApi}/time-back/${applied.body.data.id}/undo`,
        owner,
        { code: undoCode },
        device,
      );

      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "breeding_records" WHERE "id" = ${stud.id} FOR UPDATE`,
      );
      let selling;
      let undoing;
      try {
        selling = Promise.resolve(sendSale());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
      } finally {
        await barrier.release();
      }
      const [sale, undone] = await Promise.all([selling, undoing]);

      expect({ sale: [sale.status, sale.body.message], undo: [undone.status, undone.body.message] }).toEqual({
        sale: [200, expect.stringContaining('You purchased')],
        undo: [200, undefined],
      });
      const after = await prisma.horse.findUniqueOrThrow({ where: { id: horse.id } });
      expect(after).toMatchObject({ userId: buyer.id, forSale: false, dateOfBirth: horse.dateOfBirth });
      expect(await prisma.horseSale.count({ where: { horseId: horse.id } })).toBe(1);
      expect(await moneyOf(buyer)).toBe(startingMoney - salePrice);
      expect(await moneyOf(seller)).toBe(startingMoney + salePrice);
      expect(await prisma.breedingRecord.findUnique({ where: { id: stud.id } })).toMatchObject(ends);
      expect(await noticeTypesOf(owner)).toEqual([ownerIsTold]);
      expect(await noticeTypesOf(buyer)).toEqual(['horsePurchased']);
      expect(await noticeTypesOf(seller)).toEqual(['horseSold']);
    },
    120_000,
  );
});
