/**
 * A horse that turned 21 takes no new staff however long the nightly pass was held (Equoria-5ql72).
 *
 * Owner rulings: horses retire at 21, one real week is one game year, and a retired horse is
 * given no new groom, rider or trainer unless she is in foal (2026-10-23). The nightly pass owns
 * the stored age, so while the jobs are held it falls behind the birth date. One birthday behind
 * already counted; from the second on, the stored 20 was believed again. Three ways in:
 *  1. the jobs are held for a week or more past the 21st birthday;
 *  2. an outage's days are taken back the day before that birthday, and the jobs stay held;
 *  3. they are taken back on the birthday itself, and the jobs stay held.
 *
 * Real HTTP on every door that gives a horse staff, the Owner's real fresh codes, real DB. Apply
 * moves every matching row in the database, so each time-back is undone (the afterEach undoes one
 * a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route,
 * restoreHold, the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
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
const { makeUser, createdUserIds } = createUserFactory('stoverdue');
const day = 86_400_000;
const now = Date.now();
/** A 28-day outage, from 29 days ago to yesterday. */
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  end: easternWall(toMinute(now - day)),
};
const horseIds = [];

let holdBefore;
let owner;
let device;
let player;

/** A mare `days` Eastern days old whose stored age the nightly pass last wrote as `age`. */
async function horse(days, age, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-overdue-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex: 'Mare',
      age,
      dateOfBirth: gameCalendarDate(new Date(now), -days),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

/** The Owner's undo, whose game day is the one `daysAgo` days back. */
async function undoDaysAgo(timeBackId, daysAgo) {
  await requestFreshCode(owner, 'timeBackUndo');
  const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
  const then = sameGameClockDaysLater(new Date(now), -daysAgo);
  const undone = await undoTimeBack({ actor: owner, timeBackId, proof }, () => then);
  expect(undone.reversedAt).not.toBeNull();
}

/** The player asks for a new groom, rider and trainer, then to hire a trainer onto the horse. */
async function askForNewStaff(horseId) {
  const name = { firstName: 'TestFixture', lastName: `overdue-${uid()}`, personality: 'calm' };
  const groom = await prisma.groom.create({
    data: {
      name: `TestFixture-overdue-${uid()}`,
      personality: 'gentle',
      startAge: 20,
      userId: player.id,
    },
  });
  const rider = await prisma.rider.create({ data: { ...name, userId: player.id } });
  const trainer = await prisma.trainer.create({
    data: { ...name, speciality: 'Dressage', userId: player.id },
  });
  const marketplaceId = `overdue-${uid()}`;
  const offer = {
    ...name,
    marketplaceId,
    speciality: 'Dressage',
    skillLevel: 'expert',
    sessionRate: 50,
    bio: 'overdue birthday fixture',
  };
  await prisma.staffMarketplaceState.create({
    data: { userId: player.id, staffType: 'trainer', offers: [offer], refreshCount: 0 },
  });
  const requests = {
    groom: ['/api/v1/groom-assignments', { groomId: groom.id, horseId }],
    rider: ['/api/v1/riders/assignments', { riderId: rider.id, horseId }],
    trainer: ['/api/v1/trainers/assignments', { trainerId: trainer.id, horseId }],
    hiredTrainer: ['/api/v1/trainers/marketplace/hire', { marketplaceId, horseId }],
  };
  const answers = {};
  for (const [kind, [path, body]] of Object.entries(requests)) {
    const res = await post(path, player, body);
    answers[kind] = [res.status, res.body.code];
  }
  return answers;
}

/** How many of the horse's groom, rider and trainer assignments stand. */
const standing = async horseId => [
  await prisma.groomAssignment.count({ where: { foalId: horseId, isActive: true } }),
  await prisma.riderAssignment.count({ where: { horseId, isActive: true } }),
  await prisma.trainerAssignment.count({ where: { horseId, isActive: true } }),
];

const everyDoor = answer => ({
  groom: answer,
  rider: answer,
  trainer: answer,
  hiredTrainer: answer,
});
const refusedAsRetired = everyDoor([400, 'horseRetired']);
const given = everyDoor([201, undefined]);

beforeAll(async () => {
  holdBefore = await snapshotHold();
  const scope = () => ({ in: createdUserIds });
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
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.staffMarketplaceState.deleteMany({ where: { userId: scope() } }), 'trainer offers');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: scope() } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: scope() } }), 'riders');
  cleanup.add(() => prisma.trainer.deleteMany({ where: { userId: scope() } }), 'trainers');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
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

// Never leave a time-back applied, also when the test failed before its own undo.
afterEach(async () => {
  const open = await prisma.timeBack.findMany({
    where: { appliedById: { in: createdUserIds }, reversedAt: null },
    orderBy: { id: 'desc' },
    select: { id: true },
  });
  try {
    for (const { id } of open) {
      await undoDaysAgo(id, 0);
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

beforeEach(async () => {
  startEmailCapture();
  player = await makeUser('user');
  // Level 5: room for the trainer already on the staff and the one hired.
  await prisma.user.update({ where: { id: player.id }, data: { level: 5 } });
});

describe('a horse past 21 takes no new staff while the nightly pass is held (Equoria-5ql72)', () => {
  it.each([
    { held: 'on the day it turned 21', days: 147, storedAge: 20 },
    { held: 'on the last day of that week', days: 153, storedAge: 20 },
    { held: 'a week after it turned 21', days: 154, storedAge: 20 },
    { held: 'five weeks after it turned 21', days: 182, storedAge: 20 },
    { held: 'a week after it turned 21, the pass held since it was 15', days: 154, storedAge: 15 },
  ])(
    'refuses it $held',
    async ({ days, storedAge }) => {
      const old = await horse(days, storedAge);

      expect(await askForNewStaff(old.id)).toEqual(refusedAsRetired);
      expect(await standing(old.id)).toEqual([0, 0, 0]);
      expect(await prisma.trainer.count({ where: { userId: player.id } })).toBe(1);
    },
    120_000,
  );

  it.each([
    { undone: 'the day before its 21st birthday', daysAgo: 8 },
    { undone: 'on its 21st birthday', daysAgo: 7 },
  ])(
    'refuses it a week after that birthday where a time-back was undone $undone',
    async ({ daysAgo }) => {
      // A new Owner each time: one person may ask for only a few codes an hour.
      owner = await makeUser('owner');
      device = await checkIn(owner);
      const old = await horse(154, 20);
      const code = await freshCode(owner, device, 'timeBackApply');
      const send = await preparePost(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
      const applied = await send();
      expect([applied.status, applied.body.message]).toEqual([200, undefined]);

      await undoDaysAgo(applied.body.data.id, daysAgo);

      const after = await prisma.horse.findUniqueOrThrow({ where: { id: old.id } });
      expect([after.dateOfBirth, after.age]).toEqual([old.dateOfBirth, 20]);
      expect(await askForNewStaff(old.id)).toEqual(refusedAsRetired);
      expect(await standing(old.id)).toEqual([0, 0, 0]);
    },
    120_000,
  );

  it.each([
    {
      kind: 'a mare of 22 still in foal',
      days: 154,
      storedAge: 20,
      extra: { inFoalSinceDate: new Date(now - day) },
    },
    { kind: 'a horse of 20 whose stored age is years behind', days: 146, storedAge: 15, extra: {} },
  ])(
    'still gives new staff to $kind',
    async ({ days, storedAge, extra }) => {
      const mare = await horse(days, storedAge, extra);

      expect(await askForNewStaff(mare.id)).toEqual(given);
      expect(await standing(mare.id)).toEqual([1, 1, 1]);
    },
    120_000,
  );
});
