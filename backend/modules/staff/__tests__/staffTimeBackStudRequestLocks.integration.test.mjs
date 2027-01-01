/**
 * Sending a private stud request and the undo of a time-back, where the Owner is one of the
 * request's two players (Equoria-anp42).
 *
 * The request holds both horses and then needs both players' accounts: its row names them. The
 * undo holds the Owner's account, then waits for the horses: a deadlock. Accounts come before
 * horses, so the request takes both accounts first.
 *
 * The order is forced, not timed: another connection holds the higher-id horse, so the request
 * stops there with the lower one. Only then is the undo sent.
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
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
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
const { makeUser, createdUserIds } = createUserFactory('sttbstud');
const day = 86_400_000;
const now = Date.now();
/**
 * A 28-day outage, from 29 days ago to yesterday. Each end says which one it is,
 * for the hour that comes twice when the clocks go back.
 */
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  startOccurrence: 'first',
  end: easternWall(toMinute(now - day)),
  endOccurrence: 'second',
};
const startingMoney = 5000;
const studFee = 250;
const horseIds = [];

let holdBefore;
let owner;
let device;
let barrierClient;
let breed;

/** An adult horse, 10 years old, that was in the game before the outage. */
async function adultHorse(player, sex, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-tbstud-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex,
      age: 10,
      dateOfBirth: gameCalendarDate(new Date(now), -70),
      breedId: breed.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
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
    () =>
      prisma.breedingRecord.deleteMany({
        where: { OR: [{ mareOwnerId: scope() }, { stallionOwnerId: scope() }] },
      }),
    'stud requests',
  );
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.auditLog.deleteMany({ where: { userId: scope() } }), 'audit log');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  breed = await prisma.breed.upsert({
    where: { name: 'Thoroughbred' },
    update: {},
    create: { name: 'Thoroughbred', description: 'Shared test breed' },
  });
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
  owner = await makeUser('owner', { money: startingMoney });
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

const noticeTypesOf = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id }, select: { type: true } })).map(({ type }) => type);

describe('sending a stud request during the undo of a time-back (Equoria-anp42)', () => {
  it.each([
    { who: 'the Owner asks', ownerAsks: true },
    { who: 'the Owner owns the stallion', ownerAsks: false },
  ])(
    '$who: the request and the undo both finish, with one request and one notice',
    async ({ ownerAsks }) => {
      const player = await makeUser('user', { money: startingMoney });
      const [asker, holder] = ownerAsks ? [owner, player] : [player, owner];
      const stallion = await adultHorse(holder, 'Stallion', {
        studStatus: 'At Private Stud',
        studFee,
      });
      const mare = await adultHorse(asker, 'Mare');

      const code = await freshCode(owner, device, 'timeBackApply');
      const applied = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
      expect([applied.status, applied.body.message]).toEqual([200, undefined]);
      for (const horse of [stallion, mare]) {
        const moved = await prisma.horse.findUniqueOrThrow({ where: { id: horse.id } });
        expect(moved.dateOfBirth).not.toEqual(horse.dateOfBirth); // so the undo takes this horse
      }

      const undoCode = await freshCode(owner, device, 'timeBackUndo');
      const sendRequest = await preparePost(`/api/v1/studs/${stallion.id}/requests`, asker, {
        damId: mare.id,
        expectedStudFee: studFee,
      });
      const sendUndo = await preparePost(
        `${staffApi}/time-back/${applied.body.data.id}/undo`,
        owner,
        { code: undoCode },
        device,
      );

      const ownPids = await appPoolSessionPids(prisma);
      // The request takes the lower id first, so it stops at this one holding the other.
      const higherId = Math.max(stallion.id, mare.id);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${higherId} FOR NO KEY UPDATE`,
      );
      let requesting;
      let undoing;
      try {
        requesting = Promise.resolve(sendRequest());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
      } finally {
        await barrier.release();
      }
      const [requested, undone] = await Promise.all([requesting, undoing]);

      expect({
        request: [requested.status, requested.body.message],
        undo: [undone.status, undone.body.message],
      }).toEqual({
        request: [201, expect.stringContaining('Your request was sent')],
        undo: [200, undefined],
      });
      const records = await prisma.breedingRecord.findMany({ where: { sireId: stallion.id } });
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        status: 'PENDING',
        fee: studFee,
        damId: mare.id,
        mareOwnerId: asker.id,
        stallionOwnerId: holder.id,
      });
      expect(await noticeTypesOf(holder)).toEqual(['studRequestReceived']);
      expect(await noticeTypesOf(asker)).toEqual([]);
      for (const horse of [stallion, mare]) {
        const after = await prisma.horse.findUniqueOrThrow({ where: { id: horse.id } });
        expect(after.dateOfBirth).toEqual(horse.dateOfBirth);
      }
    },
    120_000,
  );
});
