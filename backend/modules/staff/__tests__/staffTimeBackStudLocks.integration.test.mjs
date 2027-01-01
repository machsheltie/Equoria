/**
 * Listing a stallion at stud, taking him off and the Owner's set-age, each during the undo of a
 * time-back (Equoria-uk236).
 *
 * Each ends the stallion's pending stud requests and tells the mare's owner, which needs that
 * player's account. They did it while they held the horse; the undo holds the Owner's account,
 * then waits for the horse: a deadlock when the Owner is the player told. Set-age writes the horse
 * several times, and from the second time on PostgreSQL checks all its foreign keys again, so it
 * also needs the accounts of the horse's owner and breeder. Accounts come before horses, so each
 * now takes them all first.
 *
 * The order is forced, not timed: another connection holds a row that the first of the two
 * reaches with half its locks, and only then is the other one sent.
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
import request from 'supertest';
import app from '../../../app.mjs';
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
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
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
 * A 28-day outage, from 29 days ago to yesterday. The occurrences say which of a time the clocks
 * repeat is meant, should this run 1 or 29 days after they went back; otherwise they are ignored.
 */
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  startOccurrence: 'first',
  end: easternWall(toMinute(now - day)),
  endOccurrence: 'second',
};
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
      name: `TestFixture-tbstud-${uid()}`,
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

const noticeTypesOf = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id }, select: { type: true } })).map(({ type }) => type);

/** DELETE, its CSRF pair fetched now; call the result to send it. */
async function prepareDelete(url, user) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(user) });
  return () =>
    request(app)
      .delete(url)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send({});
}

/** Apply the outage over HTTP; gives the time-back's number. */
async function applyOutage() {
  const code = await freshCode(owner, device, 'timeBackApply');
  const applied = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
  expect([applied.status, applied.body.message]).toEqual([200, undefined]);
  return applied.body.data.id;
}

/** The undo, ready to send. */
async function prepareUndo(timeBackId) {
  const code = await freshCode(owner, device, 'timeBackUndo');
  return preparePost(`${staffApi}/time-back/${timeBackId}/undo`, owner, { code }, device);
}

const prepareSetAge = (horse, gameAge) =>
  preparePost(`/api/v1/admin/horses/${horse.id}/set-age`, owner, { gameAge }, device);

const readHorse = ({ id }) => prisma.horse.findUniqueOrThrow({ where: { id } });

/** The apply moved his birth date, so the undo takes this horse. */
async function expectMoved(horse) {
  expect((await readHorse(horse)).dateOfBirth).not.toEqual(horse.dateOfBirth);
}

/** Send `first`; once it waits behind the barrier send `second`; once both wait let them go. */
async function sendInOrder(barrierLock, first, second) {
  const ownPids = await appPoolSessionPids(prisma);
  const barrier = await holdLock(barrierClient, barrierLock);
  const sent = [];
  try {
    for (const send of [first, second]) {
      sent.push(Promise.resolve(send()));
      await waitForBlockedSessions(barrierClient, barrier.pid, sent.length, 15_000, { among: ownPids });
    }
  } finally {
    await barrier.release();
  }
  return Promise.all(sent);
}

const answerOf = ({ status, body }) => [status, body.message];
/** The birth date that a set-age says it wrote. */
const birthDateSetBy = ({ body }) => /dateOfBirth: (\S+)\)/.exec(body.message)[1];
const dateOnly = date => date.toISOString().split('T')[0];

describe("ending a stallion's stud requests during the undo of a time-back (Equoria-uk236)", () => {
  it.each([
    {
      action: 'listing him at Public Stud',
      prepare: (horse, player) =>
        preparePost(`/api/v1/horses/${horse.id}/stud-listing?modeChange=true`, player, { mode: 'public' }),
      says: 'listed at stud',
      leaves: { studStatus: 'At Public Stud', studFee, sex: 'Stallion' },
    },
    {
      action: 'taking him off stud',
      prepare: (horse, player) => prepareDelete(`/api/v1/horses/${horse.id}/stud-listing`, player),
      says: 'unlisted from stud',
      leaves: { studStatus: 'Not at Stud', studFee: 0, sex: 'Stallion' },
    },
    {
      action: 'the Owner setting his age below 3',
      prepare: horse => prepareSetAge(horse, 2),
      says: 'set to game age 2',
      leaves: { studStatus: 'Not at Stud', studFee: 0, sex: 'Colt', age: 2 },
      setsAge: true,
    },
  ])(
    '$action and the undo both finish, and the Owner who asked for him is told once',
    async ({ prepare, says, leaves, setsAge = false }) => {
      const player = await makeUser('user');
      const horse = await adultHorse(player, 'Stallion', { studStatus: 'At Private Stud', studFee });
      const timeBackId = await applyOutage();
      await expectMoved(horse);
      const stud = await prisma.breedingRecord.create({
        data: {
          kind: 'privateStud',
          status: 'PENDING',
          fee: studFee,
          sireId: horse.id,
          sireName: 'TestFixture sire',
          damName: 'TestFixture dam',
          mareOwnerId: owner.id,
          mareOwnerName: 'TestFixture',
          stallionOwnerId: player.id,
          stallionOwnerName: 'TestFixture',
        },
      });
      const sendUndo = await prepareUndo(timeBackId);
      const sendAction = await prepare(horse, player);

      // The action stops at the request, with the horse, before it writes the notice.
      const [acted, undone] = await sendInOrder(
        tx => tx.$queryRaw`SELECT "id" FROM "breeding_records" WHERE "id" = ${stud.id} FOR UPDATE`,
        sendAction,
        sendUndo,
      );

      expect({ action: answerOf(acted), undo: answerOf(undone) }).toEqual({
        action: [200, expect.stringContaining(says)],
        undo: [200, undefined],
      });
      const after = await readHorse(horse);
      expect(after).toMatchObject({ userId: player.id, ...leaves });
      // An age the Owner set stays; any other birth date goes back.
      expect(dateOnly(after.dateOfBirth)).toBe(setsAge ? birthDateSetBy(acted) : dateOnly(horse.dateOfBirth));
      expect(await prisma.breedingRecord.findUnique({ where: { id: stud.id } })).toMatchObject({
        status: 'DECLINED',
        declineReason: 'listingChanged',
      });
      expect(await noticeTypesOf(owner)).toEqual(['studRequestDeclined']);
      expect(await noticeTypesOf(player)).toEqual([]);
    },
    120_000,
  );
});

describe('setting the age of a horse the Owner has or bred during the undo of a time-back (Equoria-uk236)', () => {
  it.each([
    { whose: 'owned by the Owner', people: () => ({ keeper: owner, extra: {} }) },
    {
      whose: "bred by the Owner and now a player's",
      people: player => ({ keeper: player, extra: { breederId: owner.id } }),
    },
  ])(
    'a horse $whose: the undo and set-age both finish',
    async ({ people }) => {
      const player = await makeUser('user');
      // Made first, so the undo takes it before the other one.
      const earlier = await adultHorse(player, 'Mare');
      const { keeper, extra } = people(player);
      const horse = await adultHorse(keeper, 'Mare', extra);
      expect(horse.id).toBeGreaterThan(earlier.id);
      const timeBackId = await applyOutage();
      await expectMoved(earlier);
      await expectMoved(horse);
      const sendUndo = await prepareUndo(timeBackId);
      const sendSetAge = await prepareSetAge(horse, 12);

      // The undo stops at the earlier horse, with the Owner's account, before the other horse.
      const [undone, aged] = await sendInOrder(
        tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${earlier.id} FOR NO KEY UPDATE`,
        sendUndo,
        sendSetAge,
      );

      expect({ undo: answerOf(undone), setAge: answerOf(aged) }).toEqual({
        undo: [200, undefined],
        setAge: [200, expect.stringContaining('set to game age 12')],
      });
      expect((await readHorse(earlier)).dateOfBirth).toEqual(earlier.dateOfBirth);
      const after = await readHorse(horse);
      expect(after).toMatchObject({ userId: keeper.id, age: 12, sex: 'Mare' });
      expect(dateOnly(after.dateOfBirth)).toBe(birthDateSetBy(aged));
    },
    120_000,
  );
});
