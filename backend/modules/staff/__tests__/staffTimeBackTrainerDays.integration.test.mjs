/**
 * Outage time-back gives trainer care days back exactly like grooming days
 * (Equoria-kst75, Codex round-1211a; owner ruling q383, Q-DESK-594). A trainer day is read from
 * the assignment's startDate and, for an ended assignment, its updatedAt (the day it ended), so
 * both anchors move with the outage. Before this, the outage days still counted as trainer-care
 * days for the Insecure switch-off.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs restoreHold, undoTimeBack, the jobs hold
 * route, the time-back apply route and the jobs release route.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate, gameDayIndex } from '../../../utils/gameTime.mjs';
import { readTrainerGameDays } from '../../traits/index.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  freshCode,
  restoreHold,
  snapshotHold,
  toMinute,
  inGameBeforeTheOutage,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbtrn');
const day = 86_400_000;
const pauseMs = 2 * day;
const plus = (date, ms) => new Date(date.getTime() + ms);

const now = Date.now();
const S = toMinute(now - 3 * day);
const E = toMinute(now - day);
const windowBody = { start: easternWall(S), end: easternWall(E) };
const today = gameDayIndex(new Date(now));
const fromDay = today - 40;

let holdBefore;
let owner;
let player;
let device;
const madeHorses = [];
const madeTrainers = [];
const madeAssignments = [];
let applied;

async function assignedHorse({ startDate, endedAt }) {
  const horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbtrn-${uid()}`,
      sex: 'Filly',
      age: 1,
      dateOfBirth: gameCalendarDate(new Date(now), -30),
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
    }),
  });
  madeHorses.push(horse.id);
  const trainer = await prisma.trainer.create({
    data: {
      userId: player.id,
      firstName: 'Seed',
      lastName: `Trainer${uid()}`,
      personality: 'encouraging',
      speciality: 'Dressage',
    },
  });
  madeTrainers.push(trainer.id);
  const assignment = await prisma.trainerAssignment.create({
    data: {
      trainerId: trainer.id,
      horseId: horse.id,
      userId: player.id,
      startDate,
      isActive: endedAt === undefined,
      ...(endedAt === undefined ? {} : { updatedAt: endedAt }),
    },
  });
  madeAssignments.push(assignment.id);
  return { horse, assignment };
}

const reload = id =>
  prisma.trainerAssignment.findUnique({ where: { id }, select: { startDate: true, updatedAt: true, isActive: true } });
const daysOf = async horseId =>
  [...(await readTrainerGameDays(prisma, horseId, fromDay, today)).keys()].sort((a, b) => a - b);

let active;
let endedBefore;
let endedInWindow;
const starts = {};
const endedBeforeAt = plus(S, -2 * day);
const endedInWindowAt = plus(S, 3_600_000);
const before = {};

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
  cleanup.add(() => prisma.trainerAssignment.deleteMany({ where: { id: { in: madeAssignments } } }), 'assignments');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { id: { in: madeTrainers } } }), 'trainers');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: madeHorses } } }), 'horses');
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
  player = await makeUser('user');

  starts.active = plus(S, -3 * day);
  starts.endedBefore = plus(S, -6 * day);
  starts.endedInWindow = plus(S, -3 * day);
  active = await assignedHorse({ startDate: starts.active });
  endedBefore = await assignedHorse({ startDate: starts.endedBefore, endedAt: endedBeforeAt });
  endedInWindow = await assignedHorse({ startDate: starts.endedInWindow, endedAt: endedInWindowAt });
  for (const [name, row] of Object.entries({ active, endedBefore, endedInWindow })) {
    before[name] = await daysOf(row.horse.id);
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

describe('Outage time-back gives trainer care days back like grooming days (q383)', () => {
  it('moves the assignment anchors so the outage days stop counting as trainer-care days', async () => {
    expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
    const code = await freshCode(owner, device, 'timeBackApply');
    const res = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
    expect(res.status).toBe(200);
    applied = res.body.data;
    expect((await post(`${staffApi}/jobs/release`, owner, {}, device)).status).toBe(200);

    // Still running: the start moves a pause later, so the pause's days are no longer counted.
    expect((await reload(active.assignment.id)).startDate).toEqual(plus(starts.active, pauseMs));
    const activeAfter = await daysOf(active.horse.id);
    expect(activeAfter).toHaveLength(before.active.length - 2);
    expect(activeAfter[0]).toBe(before.active[0] + 2);

    // Ended before the outage: the whole span moves, so the care it gave is kept, not trimmed.
    const earlier = await reload(endedBefore.assignment.id);
    expect(earlier.startDate).toEqual(plus(starts.endedBefore, pauseMs));
    expect(earlier.updatedAt).toEqual(plus(endedBeforeAt, pauseMs));
    const earlierAfter = await daysOf(endedBefore.horse.id);
    expect(earlierAfter).toHaveLength(before.endedBefore.length);
    expect(earlierAfter[0]).toBe(before.endedBefore[0] + 2);

    // Ended inside the outage: the end lands on the window's end, never past it.
    const inside = await reload(endedInWindow.assignment.id);
    expect(inside.startDate).toEqual(plus(starts.endedInWindow, pauseMs));
    expect(inside.updatedAt).toEqual(E);
    const insideAfter = await daysOf(endedInWindow.horse.id);
    expect(insideAfter.at(-1)).toBe(gameDayIndex(E));
  }, 120_000);

  it('undo puts the assignment dates back', async () => {
    expect(applied?.id).toBeDefined();
    const res = await post(
      `${staffApi}/time-back/${applied.id}/undo`,
      owner,
      { code: await freshCode(owner, device, 'timeBackUndo') },
      device,
    );
    expect(res.status).toBe(200);
    expect((await reload(active.assignment.id)).startDate).toEqual(starts.active);
    expect((await reload(endedBefore.assignment.id)).updatedAt).toEqual(endedBeforeAt);
    expect((await reload(endedInWindow.assignment.id)).updatedAt).toEqual(endedInWindowAt);
    expect(await daysOf(endedInWindow.horse.id)).toEqual(before.endedInWindow);
  }, 120_000);
});
