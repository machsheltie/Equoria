/**
 * Outage time-back, Premium membership and the premium job (Equoria-0p4lt, for Equoria-hoawb.1 and
 * Equoria-1q1bz.1) - real HTTP, real DB, the Owner's real fresh codes. Nothing is mocked.
 *
 * A membership running when the outage began gets the lost time. One given after it began, or one
 * the Owner ended, does not. The wait to change a job stood still too. These are the first moved
 * tables whose key is a player's id, so apply and undo are both checked row by row.
 *
 * The applied window (12-14 May 2026) is clear of the other time-back suites' windows. Apply moves
 * every matching row in the shared database, so the suite always undoes what it applied.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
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
const { makeUser, createdUserIds } = createUserFactory('sttbmaj');
// Noon Eastern is 16:00 UTC in May.
const window = { start: '2026-05-12T12:00', end: '2026-05-14T12:00' };
const [before, during, end, later, muchLater] = [
  '2026-05-10T16:00:00.000Z',
  '2026-05-13T16:00:00.000Z',
  '2026-05-14T16:00:00.000Z',
  '2026-05-20T16:00:00.000Z',
  '2026-06-20T16:00:00.000Z',
].map(text => new Date(text));
const givenBack = date => new Date(date.getTime() + 2 * 24 * 3_600_000);

// Each row of its own player, and the date apply must leave in it.
const memberships = {
  'running past the outage': { startsAt: before, endsAt: later, after: givenBack(later) },
  'running out during the outage': { startsAt: before, endsAt: during, after: givenBack(during) },
  'over before the outage': { startsAt: new Date(before.getTime() - 1000), endsAt: before, after: before },
  'given during the outage': { startsAt: during, endsAt: muchLater, after: muchLater },
  'given after the outage': { startsAt: later, endsAt: muchLater, after: muchLater },
  'ended by the Owner during the outage': { startsAt: before, endsAt: during, endedAt: during, after: during },
};
const jobs = {
  'taken before the outage': { pickedAt: before, after: givenBack(before) },
  'taken during the outage': { pickedAt: during, after: end },
  'taken after the outage': { pickedAt: later, after: later },
};

let holdBefore;
let owner;
let device;
let applied;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const ids = (await prisma.timeBack.findMany({ where: { appliedById: scope() }, select: { id: true } })).map(
      r => r.id,
    );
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
  stopEmailCapture();
  for (const row of Object.values(memberships)) {
    row.userId = (await makeUser('user')).id;
    const { userId, startsAt, endsAt, endedAt } = row;
    await prisma.premiumMembership.create({ data: { userId, level: 1, monthsGiven: 1, startsAt, endsAt, endedAt } });
  }
  for (const row of Object.values(jobs)) {
    row.userId = (await makeUser('user')).id;
    await prisma.playerJob.create({ data: { userId: row.userId, job: 'schemaTestJob', pickedAt: row.pickedAt } });
  }
}, 120_000);

// Safety net: never leave a time-back applied in the shared database.
afterAll(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    select: { id: true },
  });
  if (open.length > 0) {
    startEmailCapture();
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
    stopEmailCapture();
  }
  await cleanup.run();
}, 120_000);

beforeEach(() => startEmailCapture());
afterEach(() => stopEmailCapture());

const text = date => date?.toISOString() ?? null;
const membershipText = ({ startsAt, endsAt, endedAt }) => [startsAt, endsAt, endedAt].map(text);

/** What each membership and job holds now, by its label. */
async function datesNow() {
  const now = {};
  for (const [label, { userId }] of Object.entries(memberships)) {
    now[`membership ${label}`] = membershipText(await prisma.premiumMembership.findUnique({ where: { userId } }));
  }
  for (const [label, { userId }] of Object.entries(jobs)) {
    now[`job ${label}`] = text((await prisma.playerJob.findUnique({ where: { userId } })).pickedAt);
  }
  return now;
}

/** The dates as first written, or as apply must leave them. */
function datesExpected({ applied: moved }) {
  const expected = {};
  for (const [label, row] of Object.entries(memberships)) {
    expected[`membership ${label}`] = membershipText({ ...row, endsAt: moved ? row.after : row.endsAt });
  }
  for (const [label, row] of Object.entries(jobs)) {
    expected[`job ${label}`] = text(moved ? row.after : row.pickedAt);
  }
  return expected;
}

describe('An outage, Premium membership and the premium job', () => {
  it('gives the lost time to a membership running when it began and to the wait to change a job', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;
    expect(await datesNow()).toEqual(datesExpected({ applied: true }));
  }, 120_000);

  it('undo puts every one of them back', async () => {
    expect(applied?.id).toBeDefined();
    const res = await post(
      `${staffApi}/time-back/${applied.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(res.status).toBe(200);
    expect(await datesNow()).toEqual(datesExpected({ applied: false }));
  }, 120_000);
});
// Equoria-hoawb.3: throwaway run by name
