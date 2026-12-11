/**
 * Outage time-back and the weekly reward's claim deadline (Equoria-m1wpx, Q-DESK-581 A) -
 * real HTTP, real DB, the Owner's real fresh codes. Nothing is mocked.
 *
 * A reward waiting to be claimed (its week has started) gets the lost time added to its
 * deadline; a future week's set keeps its deadline, which stays tied to its own week.
 *
 * The applied window (7-14 April 2026) is clear of the other time-back suites' windows.
 * Apply moves every matching row in the shared database, so the suite always undoes what it
 * applied.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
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
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';
import { actionCodesFor, freshCode, restoreHold, snapshotHold } from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbwtd');
const themeMonthKey = '2026-04';
const window = { start: '2026-04-07T12:00', end: '2026-04-14T12:00' };
// The outage covers one whole week, so every deadline that moves moves by exactly 7 days.
const week = 7 * 24 * 3_600_000;
// Week of Monday 6 April had started when the outage began (Tuesday 7 April); the week of
// Monday 13 April had not.
const startedClose = new Date('2026-04-20T12:00:00.000Z');
const futureClose = new Date('2026-04-27T12:00:00.000Z');

let holdBefore;
let owner;
let device;
let applied;
let startedSet;
let futureSet;
const setIds = [];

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
  cleanup.add(() => removeWeeklyFixtures(prisma, { setIds, themeMonthKey }), 'weeklyFixtures');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  await removeLeftoverWeeklyFixtures(prisma, themeMonthKey);
  const theme = await prisma.seasonalTheme.create({ data: { monthKey: themeMonthKey, name: 'TestFixture-tb-wtd' } });
  const entries = [['trainHorse', 1]];
  startedSet = await makeWeeklySet(prisma, { weekKey: '2026-04-06', themeId: theme.id, entries, unlockCount: 1 });
  setIds.push(startedSet.id);
  futureSet = await makeWeeklySet(prisma, { weekKey: '2026-04-13', themeId: theme.id, entries, unlockCount: 1 });
  setIds.push(futureSet.id);
  await prisma.weeklyTaskSet.update({ where: { id: startedSet.id }, data: { claimClosesAt: startedClose } });
  await prisma.weeklyTaskSet.update({ where: { id: futureSet.id }, data: { claimClosesAt: futureClose } });

  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  stopEmailCapture();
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

describe('An outage and the weekly reward claim deadline', () => {
  it('adds the lost time to a waiting reward and leaves a future week alone', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;

    const started = await prisma.weeklyTaskSet.findUnique({ where: { id: startedSet.id } });
    expect(started.claimClosesAt).toEqual(new Date(startedClose.getTime() + week));
    const future = await prisma.weeklyTaskSet.findUnique({ where: { id: futureSet.id } });
    expect(future.claimClosesAt).toEqual(futureClose);
  }, 120_000);

  it('undo puts the waiting reward back', async () => {
    expect(applied?.id).toBeDefined();
    const res = await post(
      `${staffApi}/time-back/${applied.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(res.status).toBe(200);
    const started = await prisma.weeklyTaskSet.findUnique({ where: { id: startedSet.id } });
    expect(started.claimClosesAt).toEqual(startedClose);
  }, 120_000);
});
