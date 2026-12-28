/**
 * An outage given back, and that undone, with a Premium member's monthly tokens (Equoria-hoawb.2) -
 * real HTTP, real DB, the Owner's real fresh codes. Nothing is mocked.
 *
 * The time-back only moves the day Premium ends. The token days count from the day it began, so a
 * member is given the same tokens with or without it, once.
 *
 * The applied window (21-23 April 2026) is clear of the other time-back suites' windows. Apply
 * moves every matching row in the shared database, so the suite always undoes what it applied.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { payMembershipTokens } from '../../economy/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, freshCode, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbmtk');
// Noon Eastern is 16:00 UTC in April.
const window = { start: '2026-04-21T12:00', end: '2026-04-23T12:00' };
// The second month's token day, April 22, falls inside the outage.
const startsAt = new Date('2026-03-22T16:00:00.000Z');
const endsAt = new Date('2026-05-22T04:00:00.000Z');
const twoDaysLater = new Date('2026-05-24T04:00:00.000Z');
// Inside the two days given back, and past them.
const [inTheAddedTime, afterIt] = [new Date('2026-05-23T16:00:00.000Z'), new Date('2026-07-20T16:00:00.000Z')];

let owner;
let device;
let userId;

beforeAll(async () => {
  const holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const applied = await prisma.timeBack.findMany({ where: { appliedById: scope() }, select: { id: true } });
    const ids = applied.map(({ id }) => id);
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  userId = (await makeUser('user')).id;
  await prisma.premiumMembership.create({
    data: { userId, level: 2, monthsGiven: 2, tokenPaymentsMade: 1, startsAt, endsAt },
  });
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  for (const { id } of open) {
    await requestFreshCode(owner, 'timeBackUndo');
    const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
    await undoTimeBack({ actor: owner, timeBackId: id, proof });
  }
  stopEmailCapture();
  await cleanup.run();
}, 120_000);

const premiumEnds = async () => (await prisma.premiumMembership.findUnique({ where: { userId } })).endsAt;
const pay = now => payMembershipTokens({ now, userIds: [userId] });
const tokens = async () =>
  (await prisma.premiumTokenEntry.findMany({ where: { userId }, orderBy: { entryNumber: 'asc' } })).map(
    ({ operationKey, change }) => [operationKey, change],
  );
const theOneDay = [['membershipTokens:2026-04-22', 4]];

describe("An outage and a member's monthly tokens", () => {
  it('gives the token day missed in the outage once, and nothing for the time given back or its undo', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const applied = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(applied.status).toBe(200);
    expect(await premiumEnds()).toEqual(twoDaysLater);

    expect(await pay(inTheAddedTime)).toEqual({ paid: 1, errors: 0 });
    expect(await tokens()).toEqual(theOneDay);
    expect(await pay(afterIt)).toEqual({ paid: 0, errors: 0 });

    const undone = await post(
      `${staffApi}/time-back/${applied.body.data.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(undone.status).toBe(200);
    expect(await premiumEnds()).toEqual(endsAt);

    expect(await pay(afterIt)).toEqual({ paid: 0, errors: 0 });
    expect(await tokens()).toEqual(theOneDay);
  }, 120_000);
});
