/**
 * Undo retires the horses it makes 21 again (Equoria-2eho9).
 *
 * A time-back makes a 21-year-old horse 20 or younger, and its owner may give it a groom, rider
 * and trainer. Undo puts the birth date back, so it releases them as turning 21 does; a mare in
 * foal keeps hers until she foals (owner ruling 2026-10-23). The races are forced, not timed:
 * another connection holds an assignment row that the undo, or the assignment it meets, has yet
 * to reach.
 *
 * Real HTTP, the Owner's real fresh codes, real DB. Apply moves every matching row in the
 * database, so each time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route,
 * restoreHold, the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import request from 'supertest';
import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  appPoolSessionPids,
  blockedSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { gameCalendarDate, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { getHorseAgeYears, liveHorseAgeYears } from '../../../utils/horseAge.mjs';
import { processHorseBirthdays } from '../../../utils/horseAgingSystem.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  ORIGIN,
  checkIn,
  cookiesFor,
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
  restoreHold,
  snapshotHold,
  toMinute,
  inGameBeforeTheOutage,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbretire');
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
let barrierClient;
let player;

const reload = id => prisma.horse.findUnique({ where: { id }, select: { dateOfBirth: true, age: true } });

/** A mare `days` Eastern days old. */
async function horse(days, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbretire-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex: 'Mare',
      age: Math.floor(days / 7),
      dateOfBirth: gameCalendarDate(new Date(now), -days),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

async function applyWindow() {
  const code = await freshCode(owner, device, 'timeBackApply');
  const send = await preparePost(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
  const res = await send();
  expect([res.status, res.body.message]).toEqual([200, undefined]);
  return res.body.data;
}

async function prepareUndo(timeBackId) {
  const code = await freshCode(owner, device, 'timeBackUndo');
  return preparePost(`${staffApi}/time-back/${timeBackId}/undo`, owner, { code }, device);
}

async function undo(timeBackId) {
  const res = await (await prepareUndo(timeBackId))();
  expect(res.status).toBe(200);
}

/** The Owner's undo, given the clock it reads its game day from. */
async function undoOnClock(timeBackId, clock) {
  await requestFreshCode(owner, 'timeBackUndo');
  const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
  const undone = await undoTimeBack({ actor: owner, timeBackId, proof }, clock);
  expect(undone.reversedAt).not.toBeNull();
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
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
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
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

// A new Owner each time: one person may ask for only a few codes an hour.
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
  player = await makeUser('user');
});

/** The player's own request, its CSRF pair fetched now; call the result to send it. */
async function prepareRequest(method, path) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(player) });
  const agent = request(app);
  return () =>
    agent[method](path)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});
}

/** A groom, rider and trainer on the player's staff, on no horse yet. */
async function hireStaff() {
  const name = { firstName: 'TestFixture', lastName: `tbretire-${uid()}`, personality: 'calm' };
  const groom = await prisma.groom.create({
    data: {
      name: `TestFixture-tbretire-${uid()}`,
      personality: 'gentle',
      starLevel: 'rookie',
      startAge: 20,
      userId: player.id,
    },
  });
  const rider = await prisma.rider.create({ data: { ...name, userId: player.id } });
  const trainer = await prisma.trainer.create({
    data: { ...name, speciality: 'Dressage', userId: player.id },
  });
  return { groom, rider, trainer };
}

/** The player assigns them on the real routes. */
async function assign(path, body) {
  const res = await post(path, player, body);
  expect([res.status, res.body.message]).toEqual([201, expect.any(String)]);
}

const assignGroom = (horseId, { groom }) => assign('/api/v1/groom-assignments', { groomId: groom.id, horseId });
const assignRider = (horseId, { rider }) => assign('/api/v1/riders/assignments', { riderId: rider.id, horseId });
const assignTrainer = (horseId, { trainer }) =>
  assign('/api/v1/trainers/assignments', { trainerId: trainer.id, horseId });

async function assignAll(horseId, staff) {
  await assignGroom(horseId, staff);
  await assignRider(horseId, staff);
  await assignTrainer(horseId, staff);
}

/** Which of a horse's assignments stand, and whether the ended groom's has its end date. */
async function staffOn(horseId) {
  const active = { select: { isActive: true } };
  const [grooms, riders, trainers] = await Promise.all([
    prisma.groomAssignment.findMany({
      where: { foalId: horseId },
      select: { isActive: true, endDate: true },
    }),
    prisma.riderAssignment.findMany({ where: { horseId }, ...active }),
    prisma.trainerAssignment.findMany({ where: { horseId }, ...active }),
  ]);
  return {
    grooms: grooms.map(g => ({ isActive: g.isActive, ended: g.endDate !== null })),
    riders: riders.map(r => r.isActive),
    trainers: trainers.map(t => t.isActive),
  };
}

/** The player's request that puts one of their staff on a horse. */
const newStaffRequests = {
  groom: ({ groom }, horseId) => ['/api/v1/groom-assignments', { groomId: groom.id, horseId, replacePrimary: true }],
  rider: ({ rider }, horseId) => ['/api/v1/riders/assignments', { riderId: rider.id, horseId }],
  trainer: ({ trainer }, horseId) => ['/api/v1/trainers/assignments', { trainerId: trainer.id, horseId }],
};
const answer = res => [res.status, res.body.code];
const refusedAsRetired = [400, 'horseRetired'];

const noneGiven = { grooms: [], riders: [], trainers: [] };
const allStanding = { grooms: [{ isActive: true, ended: false }], riders: [true], trainers: [true] };
const allEnded = { grooms: [{ isActive: false, ended: true }], riders: [false], trainers: [false] };

describe('undo retires the horses it makes 21 again (Equoria-2eho9)', () => {
  // 150 days old is 21; the 28-day window takes it to 122 days, 17.
  const retiredDays = 150;

  it('ends the groom, rider and trainer given to a horse while it was under 21 again', async () => {
    const old = await horse(retiredDays);
    const applied = await applyWindow();
    expect(await reload(old.id)).toMatchObject({ age: 17 });
    await assignAll(old.id, await hireStaff());
    expect(await staffOn(old.id)).toEqual(allStanding);

    await undo(applied.id);

    expect(await reload(old.id)).toMatchObject({ dateOfBirth: old.dateOfBirth, age: 21 });
    expect(await staffOn(old.id)).toEqual(allEnded);
  }, 120_000);

  it('releases them too where a nightly pass aged the horse in between', async () => {
    const old = await horse(retiredDays);
    const applied = await applyWindow();
    await assignAll(old.id, await hireStaff());
    await prisma.horse.update({ where: { id: old.id }, data: { age: 18 } });

    await undo(applied.id);

    expect(await reload(old.id)).toMatchObject({ dateOfBirth: old.dateOfBirth, age: 21 });
    expect(await staffOn(old.id)).toEqual(allEnded);
  }, 120_000);

  // The nightly pass had stopped years before the time-back, so the stored age is years behind
  // the birth date, until the undo puts that back and the age that goes with it.
  it.each([
    { missed: 'the age the time-back gives it, so no age change is recorded', storedAge: 17 },
    { missed: 'an older one, which the time-back lowers', storedAge: 19 },
  ])(
    'releases them and stores the age 21 where the stored age was still $missed',
    async ({ storedAge }) => {
      const old = await horse(retiredDays, { age: storedAge });
      const applied = await applyWindow();
      expect(await reload(old.id)).toMatchObject({ age: 17 });
      await assignAll(old.id, await hireStaff());

      await undo(applied.id);

      expect(await reload(old.id)).toMatchObject({ dateOfBirth: old.dateOfBirth, age: 21 });
      expect(await staffOn(old.id)).toEqual(allEnded);
    },
    120_000,
  );

  // No nightly pass records the age between the undo and the new assignment.
  it.each(Object.entries(newStaffRequests))(
    'refuses a new %s after the undo of a horse whose stored age was years behind',
    async (_kind, requestFor) => {
      const old = await horse(retiredDays, { age: 19 });
      const applied = await applyWindow();
      await undo(applied.id);

      const [path, body] = requestFor(await hireStaff(), old.id);
      const res = await post(path, player, body);

      expect(answer(res)).toEqual(refusedAsRetired);
      expect(await staffOn(old.id)).toEqual(noneGiven);
    },
    120_000,
  );

  it.each([
    // Left one behind: the coming night's pass records this birthday, and until then it counts.
    { situation: 'turns 21 that day', days: 147, storedAge: 19, agedSinceTo: null, age: 20 },
    { situation: 'is 22 and was aged by a pass in between', days: 155, storedAge: 22, agedSinceTo: 19, age: 22 },
  ])(
    'refuses new staff after the undo of a horse that $situation',
    async ({ days, storedAge, agedSinceTo, age }) => {
      const old = await horse(days, { age: storedAge });
      const applied = await applyWindow();
      if (agedSinceTo !== null) {
        await prisma.horse.update({ where: { id: old.id }, data: { age: agedSinceTo } });
      }
      await undo(applied.id);

      const [path, body] = newStaffRequests.trainer(await hireStaff(), old.id);
      const res = await post(path, player, body);

      expect(answer(res)).toEqual(refusedAsRetired);
      expect(await reload(old.id)).toMatchObject({ dateOfBirth: old.dateOfBirth, age });
    },
    120_000,
  );

  // Day 146, 20, when the undo decides; day 147, 21, for everybody after its commit.
  const eve = sameGameClockDaysLater(new Date(now), -1);
  const today = new Date(now);
  const midnightAfterTheFirstRead = () => {
    const times = [eve];
    return () => times.shift() ?? today;
  };

  it.each([
    { when: 'while it runs', clock: midnightAfterTheFirstRead },
    { when: 'before it commits, all its steps done', clock: () => () => eve },
  ])(
    'the eve of a 21st birthday, midnight passing $when: no new staff, and the nightly pass releases the old',
    async ({ clock }) => {
      const old = await horse(147, { age: 19 });
      const applied = await applyWindow();
      await assignAll(old.id, await hireStaff());

      await undoOnClock(applied.id, clock());

      const refusals = {};
      for (const [kind, requestFor] of Object.entries(newStaffRequests)) {
        const [path, body] = requestFor(await hireStaff(), old.id);
        refusals[kind] = answer(await post(path, player, body));
      }
      expect(refusals).toEqual({ groom: refusedAsRetired, rider: refusedAsRetired, trainer: refusedAsRetired });

      await processHorseBirthdays({ horseIds: [old.id] });

      expect(await reload(old.id)).toEqual({ dateOfBirth: old.dateOfBirth, age: 21 });
      expect(await staffOn(old.id)).toEqual(allEnded);
    },
    120_000,
  );

  it('leaves horses whose stored age was years behind their true age, that day and the next', async () => {
    const tomorrow = sameGameClockDaysLater(today, 1);
    const made = [];
    for (const days of [20, 21, 22, 34, 35, 36, 139, 140, 143, 146, 147, 148, 154]) {
      made.push([days, await horse(days, { age: Math.max(Math.floor(days / 7) - 3, 0) })]);
    }
    const applied = await applyWindow();

    await undoOnClock(applied.id, () => today);

    const read = [];
    const truth = [];
    for (const [days, { id, dateOfBirth }] of made) {
      const after = await reload(id);
      expect(after.dateOfBirth).toEqual(dateOfBirth);
      read.push([days, liveHorseAgeYears(after, today), liveHorseAgeYears(after, tomorrow)]);
      truth.push([days, getHorseAgeYears(dateOfBirth, today), getHorseAgeYears(dateOfBirth, tomorrow)]);
    }
    expect(read).toEqual(truth);
  }, 120_000);

  it('a stud listing ended while the stored age was still under 3 stays ended', async () => {
    const stallion = await horse(22, { age: 2, sex: 'Stallion', studStatus: 'At Public Stud', studFee: 250 });
    const applied = await applyWindow();

    await undoOnClock(applied.id, () => today);

    const { studStatus, studFee } = await prisma.horse.findUniqueOrThrow({ where: { id: stallion.id } });
    expect({ studStatus, studFee }).toEqual({ studStatus: 'Not at Stud', studFee: 0 });
  }, 120_000);

  it('still gives new staff to a mare in foal whose stored age was years behind', async () => {
    const mare = await horse(retiredDays, { age: 19, inFoalSinceDate: new Date(now - day / 2) });
    const applied = await applyWindow();
    await undo(applied.id);

    await assignAll(mare.id, await hireStaff());

    expect(await staffOn(mare.id)).toEqual(allStanding);
  }, 120_000);

  it.each(Object.entries(newStaffRequests))(
    'refuses a new %s whose assignment was waiting for the horse while the undo ran',
    async (_kind, requestFor) => {
      const old = await horse(retiredDays, { age: 19 });
      const applied = await applyWindow();
      await assignAll(old.id, await hireStaff());
      const ride = await prisma.riderAssignment.findFirstOrThrow({ where: { horseId: old.id } });
      const [path, body] = requestFor(await hireStaff(), old.id);
      const sendAssign = await preparePost(path, player, body);
      const sendUndo = await prepareUndo(applied.id);

      // The undo is held where it ends the horse's rider: it has the horse, its age written.
      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "id" = ${ride.id} FOR UPDATE`,
      );
      let undoing;
      let assigning;
      let waitingForTheHorse;
      try {
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        const [undoPid] = await blockedSessionPids(barrierClient, barrier.pid);
        assigning = Promise.resolve(sendAssign());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
        waitingForTheHorse = await barrierClient.$queryRaw`
          SELECT pid::int AS pid FROM pg_stat_activity
          WHERE ${undoPid}::int = ANY (pg_blocking_pids(pid)) AND query LIKE '%FROM "horses"%FOR UPDATE%'`;
      } finally {
        await barrier.release();
      }
      const [undone, assigned] = await Promise.all([undoing, assigning]);

      expect(waitingForTheHorse).toHaveLength(1);
      expect([undone.status, answer(assigned)]).toEqual([200, refusedAsRetired]);
      expect(await staffOn(old.id)).toEqual(allEnded);
    },
    120_000,
  );

  it('leaves a mare in foal her staff', async () => {
    const mare = await horse(retiredDays, {
      inFoalSinceDate: new Date(now - day / 2),
    });
    const applied = await applyWindow();
    await assignAll(mare.id, await hireStaff());

    await undo(applied.id);

    expect(await reload(mare.id)).toMatchObject({ age: 21 });
    expect(await staffOn(mare.id)).toEqual(allStanding);
  }, 120_000);

  it('leaves a horse that is still under 21 after the undo its staff', async () => {
    const younger = await horse(140); // 20; 112 days, 16, after the time-back
    const applied = await applyWindow();
    await assignAll(younger.id, await hireStaff());

    await undo(applied.id);

    expect(await reload(younger.id)).toMatchObject({ age: 20 });
    expect(await staffOn(younger.id)).toEqual(allStanding);
  }, 120_000);

  it.each([
    {
      kind: 'groom',
      assignKind: assignGroom,
      letGo: ({ groom }) => ['post', `/api/v1/grooms/${groom.id}/release`],
      standing: ids => prisma.groomAssignment.count({ where: { foalId: { in: ids }, isActive: true } }),
      pausedAt: 'first',
    },
    {
      kind: 'trainer',
      assignKind: assignTrainer,
      letGo: ({ trainer }) => ['delete', `/api/v1/trainers/${trainer.id}/dismiss`],
      standing: ids => prisma.trainerAssignment.count({ where: { horseId: { in: ids }, isActive: true } }),
      pausedAt: 'second',
    },
  ])(
    'a $kind on two of those horses, let go during the undo: both finish',
    async ({ assignKind, letGo, standing, pausedAt }) => {
      const first = await horse(retiredDays);
      const second = await horse(retiredDays);
      const applied = await applyWindow();
      const staff = await hireStaff();
      // The second horse's assignment is the older row, so one statement ending both takes it
      // first, while the undo releases the first horse first.
      await assignKind(second.id, staff);
      await assignKind(first.id, staff);
      // A horse's rider is ended after its groom and before its trainer. Held there, the undo
      // has ended this staff member's first assignment and not the second.
      const paused = { first, second }[pausedAt];
      await assignRider(paused.id, staff);
      const ride = await prisma.riderAssignment.findFirstOrThrow({ where: { horseId: paused.id } });
      const sendLetGo = await prepareRequest(...letGo(staff));
      const sendUndo = await prepareUndo(applied.id);

      // Held between the undo's two releases of this staff member.
      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "id" = ${ride.id} FOR UPDATE`,
      );
      let undoing;
      let lettingGo;
      try {
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        lettingGo = Promise.resolve(sendLetGo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
      } finally {
        await barrier.release();
      }
      const [undone, gone] = await Promise.all([undoing, lettingGo]);

      expect([undone.status, gone.status]).toEqual([200, 200]);
      expect(await standing([first.id, second.id])).toBe(0);
    },
    120_000,
  );

  it.each([
    {
      kind: 'groom',
      letGo: ({ groom }) => ['post', `/api/v1/grooms/${groom.id}/release`],
      standing: id => prisma.groomAssignment.count({ where: { foalId: id, isActive: true } }),
    },
    {
      kind: 'trainer',
      letGo: ({ trainer }) => ['delete', `/api/v1/trainers/${trainer.id}/dismiss`],
      standing: id => prisma.trainerAssignment.count({ where: { horseId: id, isActive: true } }),
    },
  ])(
    'a $kind whose assignment the undo restores, let go during the undo: both finish',
    async ({ letGo, standing }) => {
      // 21 during the outage, the nightly pass not yet run: its staff are still on it.
      const old = await horse(retiredDays, { age: 20 });
      const staff = await hireStaff();
      const since = { userId: player.id, startDate: inGameBeforeTheOutage };
      await prisma.groomAssignment.create({
        data: { ...since, groomId: staff.groom.id, foalId: old.id, createdAt: inGameBeforeTheOutage },
      });
      await prisma.trainerAssignment.create({
        data: { ...since, trainerId: staff.trainer.id, horseId: old.id },
      });
      // An ended assignment only its end day moves (it started after the window): the undo
      // restores that day after the start days above, and is held there.
      const { trainer: former } = await hireStaff();
      const ended = await prisma.trainerAssignment.create({
        data: {
          trainerId: former.id,
          horseId: old.id,
          userId: player.id,
          isActive: false,
          startDate: new Date(),
          updatedAt: inGameBeforeTheOutage,
        },
      });
      const applied = await applyWindow();
      const sendLetGo = await prepareRequest(...letGo(staff));
      const sendUndo = await prepareUndo(applied.id);

      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(
        barrierClient,
        tx => tx.$queryRaw`SELECT "id" FROM "trainer_assignments" WHERE "id" = ${ended.id} FOR UPDATE`,
      );
      let undoing;
      let lettingGo;
      try {
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        lettingGo = Promise.resolve(sendLetGo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
      } finally {
        await barrier.release();
      }
      const [undone, gone] = await Promise.all([undoing, lettingGo]);

      expect([undone.status, gone.status]).toEqual([200, 200]);
      expect(await standing(old.id)).toBe(0);
    },
    120_000,
  );

  it.each([
    {
      kind: 'groom',
      assignKind: assignGroom,
      path: '/api/v1/groom-assignments',
      body: ({ groom }, horseId) => ({ groomId: groom.id, horseId, replacePrimary: true }),
      model: 'groomAssignment',
      staffKey: 'groomId',
      horseKey: 'foalId',
      lockRow: id => tx => tx.$queryRaw`SELECT "id" FROM "groom_assignments" WHERE "id" = ${id} FOR UPDATE`,
    },
    {
      kind: 'rider',
      assignKind: assignRider,
      path: '/api/v1/riders/assignments',
      body: ({ rider }, horseId) => ({ riderId: rider.id, horseId }),
      model: 'riderAssignment',
      staffKey: 'riderId',
      horseKey: 'horseId',
      lockRow: id => tx => tx.$queryRaw`SELECT "id" FROM "rider_assignments" WHERE "id" = ${id} FOR UPDATE`,
    },
    {
      kind: 'trainer',
      assignKind: assignTrainer,
      path: '/api/v1/trainers/assignments',
      body: ({ trainer }, horseId) => ({ trainerId: trainer.id, horseId }),
      model: 'trainerAssignment',
      staffKey: 'trainerId',
      horseKey: 'horseId',
      lockRow: id => tx => tx.$queryRaw`SELECT "id" FROM "trainer_assignments" WHERE "id" = ${id} FOR UPDATE`,
    },
  ])(
    'the Owner gives a $kind of theirs another horse during their undo: both finish',
    async ({ kind, assignKind, path, body, model, staffKey, horseKey, lockRow }) => {
      player = owner; // the Owner plays too, and the undo holds their account
      const old = await horse(retiredDays);
      const applied = await applyWindow();
      // Here only since the time-back, so the undo does not hold it.
      const other = await horse(70, { createdAt: new Date() });
      const staff = await hireStaff();
      const before = await hireStaff();
      await assignKind(old.id, staff);
      await assignKind(other.id, before);
      const replaced = await prisma[model].findFirstOrThrow({ where: { [horseKey]: other.id } });
      const sendAssign = await preparePost(path, owner, body(staff, other.id));
      const sendUndo = await prepareUndo(applied.id);

      // The assignment is held where it ends the other horse's present one: it has that horse
      // and the staff member, and has yet to write its own row, which names the Owner.
      const ownPids = await appPoolSessionPids(prisma);
      const barrier = await holdLock(barrierClient, lockRow(replaced.id));
      let assigning;
      let undoing;
      try {
        assigning = Promise.resolve(sendAssign());
        await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
        undoing = Promise.resolve(sendUndo());
        await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
      } finally {
        await barrier.release();
      }
      const [assigned, undone] = await Promise.all([assigning, undoing]);

      expect([assigned.status, undone.status]).toEqual([201, 200]);
      const standing = await prisma[model].findMany({
        where: { [horseKey]: { in: [old.id, other.id] }, isActive: true },
        select: { [staffKey]: true, [horseKey]: true },
      });
      expect(standing).toEqual([{ [staffKey]: staff[kind].id, [horseKey]: other.id }]);
    },
    120_000,
  );
});
