/**
 * Outage time-back apply: the real apply takes the lock on every account owed a weekly task
 * reward in its ascending-id pass (Equoria-m1wpx slice 5 fix round, review blocker B1).
 *
 * staffTimeBackWeeklyRewardLocks tests the two helpers on their own; this one drives the real
 * apply over HTTP, so it fails if the apply stops passing the owed weekly accounts to the lock
 * pass. A second client holds one owed player's account row (FOR NO KEY UPDATE, what a claim
 * holds). The apply must queue on it: the lock pass is the only place that waits on that row,
 * because the owed-row insert needs only a key-share lock, which that hold does not block.
 * Without the weekly accounts in the pass, the apply never queues and the wait times out.
 *
 * Real app, the Owner's real fresh code, real undo, real DB; apply changes every matching row
 * in the shared database, so the time-back is undone.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';

import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import {
  makeWeeklySet,
  removeLeftoverWeeklyFixtures,
  removeWeeklyFixtures,
} from '../../../__tests__/helpers/weeklyTaskFixtures.mjs';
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
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, freshCode, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbwlw');
const APPLY = `${staffApi}/time-back/apply`;
const themeMonthKey = '2020-04';
const weekKey = '2020-04-06';
// The Monday week of 6 April 2020 lies wholly inside this window (clear of every other suite's).
const window = { start: '2020-04-05T12:00', end: '2020-04-14T12:00' };
const memoryCeilingBytes = 1.5 * 1024 * 1024 * 1024;

let holdBefore;
let owner;
let device;
let barrierClient;
let player;
const setIds = [];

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
    ).map(r => r.id);
    await prisma.weeklyRewardOwed.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: { in: ids } } });
    await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
  }, 'time-backs');
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({
    data: { monthKey: themeMonthKey, name: 'TestFixture-wiring', status: 'published', publishedAt: new Date() },
  });
  const set = await makeWeeklySet(prisma, {
    weekKey,
    themeId: theme.id,
    entries: [['trainHorse', 1]],
    unlockCount: 1,
    claimClosesAt: new Date('2020-04-20T05:00:00Z'),
  });
  setIds.push(set.id);

  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  // A long-standing player who never claimed that week: owed it by the apply.
  player = await makeUser('user', { createdAt: new Date('2020-01-05T12:00:00Z') });
  expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
  stopEmailCapture();
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  startEmailCapture();
  try {
    for (const { id } of open) {
      await undo(id).catch(err => console.warn(`[cleanup] undo ${id}: ${err.message}`));
    }
  } finally {
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

beforeEach(() => startEmailCapture());

afterEach(() => {
  stopEmailCapture();
  const { rss } = process.memoryUsage();
  if (rss > memoryCeilingBytes) {
    throw new Error(`test process RSS ${Math.round(rss / 1048576)} MB passed the 1.5 GB guard`);
  }
});

/** Undo a time-back through the service with the Owner's real fresh code. */
async function undo(timeBackId) {
  await requestFreshCode(owner, 'timeBackUndo');
  const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
  return undoTimeBack({ actor: owner, timeBackId, proof });
}

describe('The real apply locks the accounts owed a weekly task reward (Equoria-m1wpx slice 5 B1)', () => {
  it('queues behind a held owed player before it writes, then grants the reward once released', async () => {
    const code = await freshCode(owner, device, 'timeBackApply');
    const sendApply = await preparePost(APPLY, owner, { ...window, code }, device);

    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR NO KEY UPDATE`,
    );
    let applying;
    try {
      applying = Promise.resolve(sendApply());
      // Fails by timeout when the apply does not take the owed player's account in its lock pass.
      await barrier.waitForQueued(1);
      // Nothing is written while it waits.
      expect(await prisma.weeklyRewardOwed.count({ where: { userId: player.id } })).toBe(0);
    } finally {
      await barrier.release();
    }
    const applied = await applying;

    expect(applied.status).toBe(200);
    const owed = await prisma.weeklyRewardOwed.findMany({ where: { userId: player.id } });
    expect(owed.map(row => row.setId)).toEqual([setIds[0]]);
    await undo(applied.body.data.id);
    expect(await prisma.weeklyRewardOwed.count({ where: { userId: player.id } })).toBe(0);
  }, 120_000);
});
