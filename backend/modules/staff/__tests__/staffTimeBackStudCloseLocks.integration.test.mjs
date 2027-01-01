/**
 * Ending one stud request (rejected, cancelled, or an approval that fails) during the apply or the
 * undo of a time-back (Equoria-cv50k, Equoria-gqldp).
 *
 * Each claimed the request first and only then needed the account of the player it tells. Both a
 * time-back and the listing of a stallion take accounts, then horses, then requests, so there were
 * two deadlocks when the player told is the Owner:
 *   - apply holds the Owner's account and waits for the request of a stallion it takes off stud;
 *   - undo holds the Owner's account and waits for the stallion, while unlisting him (or putting
 *     him at Public Stud) holds him and waits for the request.
 * Now the account comes before the request. The last describe is about that account: a request the
 * first read missed is not ended, and one that has already ended locks no account.
 * The fixture purge deletes accounts too, so it takes them before the horses and requests. It
 * is refused during an apply or undo, which may need the account of a horse it already holds.
 *
 * The order is forced, not timed: another connection holds a row that the first request sent
 * reaches, and each next one is sent once the one before it waits.
 *
 * Real HTTP, the Owner's real fresh codes, real DB. Apply moves every matching row in the
 * database, so each time-back is undone (the afterEach undoes one a test left).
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
import { executeScopedPurge } from '../../../scripts/purge-leaked-test-fixtures.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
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
const { makeUser, createdUserIds } = createUserFactory('sttbclose');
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
/** A two-day outage: no whole week in it, so no player is owed anything for it. */
const twoDayWindowBody = { ...windowBody, start: easternWall(toMinute(now - 3 * day)) };
const studFee = 250;
const horseIds = [];

let holdBefore;
let owner;
let device;
let barrierClient;
let breed;

/** A horse of `age` game years (7 days each) that was in the game before the outage. */
async function horseOf(player, sex, age, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `TestFixture-tbclose-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex,
      age,
      dateOfBirth: gameCalendarDate(new Date(now), -7 * age),
      breedId: breed.id,
      healthStatus: 'Good',
      lastFedDate: new Date(),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

const privateStallion = (player, age) => horseOf(player, 'Stallion', age, { studStatus: 'At Private Stud', studFee });

/** The pending request of the mare's owner for him. `client` may be an open transaction. */
const pendingRequest = (sire, stallionOwner, mare, mareOwner, { client = prisma, id } = {}) =>
  client.breedingRecord.create({
    data: {
      id,
      kind: 'privateStud',
      status: 'PENDING',
      fee: studFee,
      sireId: sire.id,
      damId: mare.id,
      sireName: sire.name,
      damName: mare.name,
      mareOwnerId: mareOwner.id,
      mareOwnerName: mareOwner.username,
      stallionOwnerId: stallionOwner.id,
      stallionOwnerName: stallionOwner.username,
    },
  });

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

// A new Owner each time: one person may ask for only a few codes an hour. Nobody here has any
// coins, so an approval fails for want of the stud fee.
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner', { money: 0 });
  device = await checkIn(owner);
});

// Never leave a time-back applied: the first tests here only apply.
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

const makePlayer = () => makeUser('user', { money: 0 });
const readHorse = ({ id }) => prisma.horse.findUniqueOrThrow({ where: { id } });
const readRequest = ({ id }) => prisma.breedingRecord.findUniqueOrThrow({ where: { id } });
const answerOf = ({ status, body }) => [status, body.message];
const noticeTypesOf = async ({ id }) =>
  (await prisma.notification.findMany({ where: { userId: id }, select: { type: true } })).map(({ type }) => type);

async function prepareApply(outage = windowBody) {
  const code = await freshCode(owner, device, 'timeBackApply');
  return preparePost(`${staffApi}/time-back/apply`, owner, { ...outage, code }, device);
}

async function prepareUndo(timeBackId) {
  const code = await freshCode(owner, device, 'timeBackUndo');
  return preparePost(`${staffApi}/time-back/${timeBackId}/undo`, owner, { code }, device);
}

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

/**
 * Send each request once all before it wait behind the barrier. The last one may be answered
 * instead. Then open the barrier and wait for every answer, also when a wait failed: nothing may
 * still run when the clean-up starts. The first failure is the one thrown.
 */
async function sendInOrder(barrierLock, senders) {
  const among = await appPoolSessionPids(prisma);
  const barrier = await holdLock(barrierClient, barrierLock);
  const sent = [];
  const send = async () => {
    for (const sender of senders) {
      let isAnswered = false;
      const settled = () => {
        isAnswered = true;
      };
      const answer = Promise.resolve(sender());
      sent.push(answer);
      answer.then(settled, settled);
      const isLast = sent.length === senders.length;
      const deadline = performance.now() + 15_000;
      const isReady = async () =>
        (isLast && isAnswered) ||
        (await waitForBlockedSessions(barrierClient, barrier.pid, 0, 15_000, { among })) >= sent.length;
      while (!(await isReady())) {
        if (performance.now() > deadline) {
          throw new Error(`Request ${sent.length} of ${senders.length} never waited behind the barrier`);
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    }
  };
  const [worked] = await Promise.allSettled([send()]);
  const [opened] = await Promise.allSettled([barrier.release()]);
  const answers = await Promise.allSettled(sent);
  for (const step of [worked, opened, ...answers]) {
    if (step.status === 'rejected') {
      throw step.reason;
    }
  }
  return answers.map(({ value }) => value);
}

describe('ending a stud request during the apply of a time-back (Equoria-cv50k)', () => {
  it.each([
    {
      action: 'a rejection, the Owner asked',
      verb: 'reject',
      ownerAsked: true,
      answer: [200, undefined],
      closed: { status: 'DECLINED', declineReason: 'rejected' },
      told: { owner: ['studRequestDeclined'], player: [] },
    },
    {
      action: 'a cancellation, the Owner has the stallion',
      verb: 'cancel',
      ownerAsked: false,
      answer: [200, undefined],
      closed: { status: 'CANCELLED', declineReason: 'cancelledByOwner' },
      told: { owner: ['studRequestCancelled'], player: [] },
    },
    {
      action: 'an approval that fails, the Owner asked',
      verb: 'approve',
      ownerAsked: true,
      answer: [409, expect.stringContaining('could not pay')],
      closed: { status: 'DECLINED', declineReason: 'insufficientFunds' },
      told: { owner: ['studRequestDeclined'], player: ['studRequestDeclined'] },
    },
    {
      action: 'an approval that fails, the Owner has the stallion',
      verb: 'approve',
      ownerAsked: false,
      answer: [409, expect.stringContaining('could not pay')],
      closed: { status: 'DECLINED', declineReason: 'insufficientFunds' },
      told: { owner: ['studRequestDeclined'], player: ['studRequestDeclined'] },
    },
  ])(
    '$action: it and the apply both finish, and each player is told once',
    async ({ verb, ownerAsked, answer, closed, told }) => {
      const player = await makePlayer();
      const [asker, holder] = ownerAsked ? [owner, player] : [player, owner];
      // 5 years old, so the 28 days given back make him 1 and take him off stud.
      const stallion = await privateStallion(holder, 5);
      const mare = await horseOf(asker, 'Mare', 10);
      const stud = await pendingRequest(stallion, holder, mare, asker);
      const sendApply = await prepareApply();
      const sendAction = await preparePost(
        `/api/v1/studs/requests/${stud.id}/${verb}`,
        verb === 'cancel' ? asker : holder,
        {},
      );

      // The action stops at the request. The apply takes the accounts and horses it can get.
      const [acted, applied] = await sendInOrder(
        tx => tx.$queryRaw`SELECT "id" FROM "breeding_records" WHERE "id" = ${stud.id} FOR UPDATE`,
        [sendAction, sendApply],
      );

      expect({ action: answerOf(acted), apply: answerOf(applied) }).toEqual({
        action: answer,
        apply: [200, undefined],
      });
      expect(await readRequest(stud)).toMatchObject(closed);
      expect({ owner: await noticeTypesOf(owner), player: await noticeTypesOf(player) }).toEqual(told);
      // The apply did reach him: it was to end this very request.
      expect(await readHorse(stallion)).toMatchObject({ age: 1, studStatus: 'Not at Stud', studFee: 0 });
    },
    120_000,
  );
});

describe('a cancelled request while its stallion leaves Private Stud, during an undo (Equoria-gqldp)', () => {
  it.each([
    {
      action: 'taking him off stud',
      prepare: horse => prepareDelete(`/api/v1/horses/${horse.id}/stud-listing`, owner),
      says: 'unlisted from stud',
      leaves: { studStatus: 'Not at Stud', studFee: 0 },
    },
    {
      action: 'listing him at Public Stud',
      prepare: horse =>
        preparePost(`/api/v1/horses/${horse.id}/stud-listing?modeChange=true`, owner, { mode: 'public' }),
      says: 'listed at stud',
      leaves: { studStatus: 'At Public Stud', studFee },
    },
  ])(
    '$action, the cancellation and the undo all finish, and the request ends once',
    async ({ prepare, says, leaves }) => {
      const player = await makePlayer();
      // Made first, so the undo takes her before the stallion.
      const mare = await horseOf(player, 'Mare', 10);
      const stallion = await privateStallion(owner, 10);
      expect(stallion.id).toBeGreaterThan(mare.id);
      const applied = await (await prepareApply())();
      expect(answerOf(applied)).toEqual([200, undefined]);
      for (const horse of [mare, stallion]) {
        expect((await readHorse(horse)).dateOfBirth).not.toEqual(horse.dateOfBirth); // so the undo takes it
      }
      const stud = await pendingRequest(stallion, owner, mare, player);
      const sendUndo = await prepareUndo(applied.body.data.id);
      const sendCancel = await preparePost(`/api/v1/studs/requests/${stud.id}/cancel`, player, {});
      const sendListing = await prepare(stallion);

      // The undo stops at the mare with the Owner's account, which the cancellation needs.
      const [undone, cancelled, listed] = await sendInOrder(
        tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${mare.id} FOR NO KEY UPDATE`,
        [sendUndo, sendCancel, sendListing],
      );

      expect({ undo: answerOf(undone), cancel: answerOf(cancelled), listing: answerOf(listed) }).toEqual({
        undo: [200, undefined],
        // The cancellation waits without the request, so the listing ends it first.
        cancel: [409, 'This request has already been answered or withdrawn.'],
        listing: [200, expect.stringContaining(says)],
      });
      expect(await readRequest(stud)).toMatchObject({ status: 'DECLINED', declineReason: 'listingChanged' });
      expect({ owner: await noticeTypesOf(owner), player: await noticeTypesOf(player) }).toEqual({
        owner: [],
        player: ['studRequestDeclined'],
      });
      expect(await readHorse(stallion)).toMatchObject({ ...leaves, dateOfBirth: stallion.dateOfBirth });
      expect((await readHorse(mare)).dateOfBirth).toEqual(mare.dateOfBirth);
    },
    120_000,
  );
});

describe('a request that changes between its first read and its claim (Equoria-cv50k)', () => {
  it.each([
    { action: 'a rejection, the Owner asked', verb: 'reject', ownerAsked: true },
    { action: 'a cancellation, the Owner has the stallion', verb: 'cancel', ownerAsked: false },
  ])(
    '$action: a request the first read missed is not ended, as no account was locked for it',
    async ({ verb, ownerAsked }) => {
      const player = await makePlayer();
      const [asker, holder] = ownerAsked ? [owner, player] : [player, owner];
      const stallion = await privateStallion(holder, 5);
      const mare = await horseOf(asker, 'Mare', 10);
      const [{ id }] = await prisma.$queryRaw`
        SELECT nextval(pg_get_serial_sequence('breeding_records', 'id'))::int AS "id"`;
      const sendAction = await preparePost(
        `/api/v1/studs/requests/${id}/${verb}`,
        verb === 'cancel' ? asker : holder,
        {},
      );

      // The request is written but not committed, so a read misses it. The table lock lets reads
      // through and stops an update, which then sees the request once it is committed.
      const [acted] = await sendInOrder(
        async tx => {
          await pendingRequest(stallion, holder, mare, asker, { client: tx, id });
          await tx.$executeRaw`LOCK TABLE "breeding_records" IN SHARE MODE`;
        },
        [sendAction],
      );

      expect(answerOf(acted)).toEqual([404, 'Request not found']);
      expect(await readRequest({ id })).toMatchObject({ status: 'PENDING', declineReason: null });
      expect({ owner: await noticeTypesOf(owner), player: await noticeTypesOf(player) }).toEqual({
        owner: [],
        player: [],
      });
    },
    120_000,
  );

  // Nothing in the game changes the players of a request. The claim must not depend on that.
  it('a cancellation ends only a request that still names the player whose account it locked', async () => {
    const player = await makePlayer();
    const other = await makePlayer();
    const stallion = await privateStallion(owner, 5);
    const mare = await horseOf(player, 'Mare', 10);
    const stud = await pendingRequest(stallion, owner, mare, player);
    const sendCancel = await preparePost(`/api/v1/studs/requests/${stud.id}/cancel`, player, {});

    // The cancellation has read the request and waits for the account of the Owner.
    const [cancelled] = await sendInOrder(
      async tx => {
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`;
        await tx.breedingRecord.update({ where: { id: stud.id }, data: { stallionOwnerId: other.id } });
      },
      [sendCancel],
    );

    expect(answerOf(cancelled)).toEqual([409, 'This request has already been answered or withdrawn.']);
    expect(await readRequest(stud)).toMatchObject({ status: 'PENDING', declineReason: null });
    expect({ owner: await noticeTypesOf(owner), other: await noticeTypesOf(other) }).toEqual({ owner: [], other: [] });
  }, 120_000);

  it('a failed approval whose request has already ended does not wait for an account a time-back holds', async () => {
    const player = await makePlayer();
    const stallion = await privateStallion(player, 5);
    const mare = await horseOf(owner, 'Mare', 10);
    const stud = await pendingRequest(stallion, player, mare, owner);
    const sendApproval = await preparePost(`/api/v1/studs/requests/${stud.id}/approve`, player, {});
    const among = await appPoolSessionPids(prisma);
    const barriers = [];
    const hold = async lock => {
      const barrier = await holdLock(barrierClient, lock);
      barriers.push(barrier);
      return barrier;
    };
    let answer;

    const approveLate = async () => {
      // As an undo does for as long as it runs.
      const account = await hold(tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${owner.id} FOR UPDATE`);
      // The approval reads the pending request, then stops at the horses while he is taken off stud.
      const unlisting = await hold(async tx => {
        await tx.$executeRaw`LOCK TABLE "horses" IN ACCESS EXCLUSIVE MODE`;
        await tx.horse.update({ where: { id: stallion.id }, data: { studStatus: 'Not at Stud', studFee: 0 } });
        await tx.breedingRecord.update({
          where: { id: stud.id },
          data: { status: 'DECLINED', declineReason: 'listingChanged', resolvedAt: new Date() },
        });
      });
      let isAnswered = false;
      const settled = () => {
        isAnswered = true;
      };
      answer = Promise.resolve(sendApproval());
      answer.then(settled, settled);
      await waitForBlockedSessions(barrierClient, unlisting.pid, 1, 15_000, { among });
      await unlisting.release();
      const deadline = performance.now() + 15_000;
      while (performance.now() < deadline) {
        if (isAnswered) {
          return 'answered while the account is held';
        }
        if ((await waitForBlockedSessions(barrierClient, account.pid, 0, 15_000, { among })) > 0) {
          return 'waits for the account';
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw new Error('The approval was neither answered nor seen waiting for the account');
    };
    // Open both barriers and let the approval finish, also when a step failed.
    const [worked] = await Promise.allSettled([approveLate()]);
    const opened = await Promise.allSettled(barriers.map(barrier => barrier.release()));
    const [answered] = await Promise.allSettled([answer]);
    for (const step of [worked, ...opened, answered]) {
      if (step.status === 'rejected') {
        throw step.reason;
      }
    }

    expect(worked.value).toBe('answered while the account is held');
    expect(answerOf(answered.value)).toEqual([409, 'This request has already been answered or withdrawn.']);
    expect(await readRequest(stud)).toMatchObject({ status: 'DECLINED', declineReason: 'listingChanged' });
    expect({ owner: await noticeTypesOf(owner), player: await noticeTypesOf(player) }).toEqual({
      owner: [],
      player: [],
    });
  }, 120_000);
});

describe('a cancellation during the fixture purge of the player it tells (Equoria-cv50k)', () => {
  async function arrange() {
    const [asker, holder] = [await makePlayer(), await makePlayer()];
    const stallion = await privateStallion(holder, 5);
    const mare = await horseOf(asker, 'Mare', 10);
    const asked = await pendingRequest(stallion, holder, mare, asker);
    return {
      holder,
      stallion,
      asked,
      sendCancel: await preparePost(`/api/v1/studs/requests/${asked.id}/cancel`, asker, {}),
      // Only this case's own fixtures, never the script's matcher.
      sendPurge: () => executeScopedPurge([holder.id], [stallion.id]),
      requestLock: tx => tx.$queryRaw`SELECT "id" FROM "breeding_records" WHERE "id" = ${asked.id} FOR UPDATE`,
    };
  }

  it('the cancellation holds the account: the purge waits for it before it touches a horse', async () => {
    const { holder, stallion, asked, sendCancel, sendPurge, requestLock } = await arrange();

    // The third sender looks, while the purge waits, whether the stallion is still free.
    const [cancelled, purged, free] = await sendInOrder(requestLock, [
      sendCancel,
      sendPurge,
      () => barrierClient.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${stallion.id} FOR UPDATE SKIP LOCKED`,
    ]);

    expect(free).toEqual([{ id: stallion.id }]);
    expect(cancelled.status).toBe(200);
    expect(purged).toEqual({ deletedUsers: 1 });
    expect(await readRequest(asked)).toMatchObject({ status: 'CANCELLED', sireId: null, stallionOwnerId: null });
    expect(await prisma.user.count({ where: { id: holder.id } })).toBe(0);
  }, 120_000);

  it('the purge is there first: the cancellation waits for it, with no deadlock', async () => {
    const { holder, asked, sendCancel, sendPurge, requestLock } = await arrange();

    const [purged, cancelled] = await sendInOrder(requestLock, [sendPurge, sendCancel]);

    expect(purged).toEqual({ deletedUsers: 1 });
    expect(cancelled.status).toBe(409);
    expect(await readRequest(asked)).toMatchObject({ status: 'PENDING', sireId: null, stallionOwnerId: null });
    expect(await prisma.user.count({ where: { id: holder.id } })).toBe(0);
  }, 120_000);
});

describe('the fixture purge of a horse that a time-back is moving (Equoria-cv50k)', () => {
  // The apply and the undo each write this horse twice, and the second write needs his owner's
  // account, which neither took: he has no request, no tack date and is owed nothing.
  async function arrange() {
    const holder = await makePlayer();
    // Born 35 days ago: 5 years old, and 4 once two days are given back. Fed during the outage, so that moves too.
    const horse = await horseOf(holder, 'Stallion', 5, { lastFedDate: new Date(now - 2 * day) });
    return { holder, horse, sendPurge: () => executeScopedPurge([holder.id], [horse.id]) };
  }

  /** The time-back stops at the horse; then the purge, whose refusal is its answer. */
  const raceBehindHorse = ({ horse, sendPurge }, sendTimeBack) =>
    sendInOrder(
      tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horse.id} FOR NO KEY UPDATE`,
      [sendTimeBack, () => sendPurge().catch(error => error.message)],
    );

  const horseFieldsMoved = async (timeBackId, { id }) =>
    (
      await prisma.timeBackChange.findMany({
        where: { timeBackId, tableName: 'horses', rowId: String(id) },
        select: { field: true },
      })
    ).map(({ field }) => field);

  const countLeft = async ({ holder, horse }) => [
    await prisma.horse.count({ where: { id: horse.id } }),
    await prisma.user.count({ where: { id: holder.id } }),
  ];

  /** Refused with nothing deleted; run again after the time-back, it purges. */
  async function expectRefusedThenPurged(refused, fixture) {
    expect(refused).toMatch(/nightly job is running, or the game is giving back lost days.*nothing was deleted/is);
    expect(await countLeft(fixture)).toEqual([1, 1]);
    expect(await fixture.sendPurge()).toEqual({ deletedUsers: 1 });
    expect(await countLeft(fixture)).toEqual([0, 0]);
  }

  it('during an apply: the purge is refused and deletes nothing, and the apply finishes', async () => {
    const fixture = await arrange();
    const sendApply = await prepareApply(twoDayWindowBody);

    const [applied, refused] = await raceBehindHorse(fixture, sendApply);

    expect(answerOf(applied)).toEqual([200, undefined]);
    // The apply did write him more than once.
    expect(await horseFieldsMoved(applied.body.data.id, fixture.horse)).toEqual(
      expect.arrayContaining(['dateOfBirth', 'age']),
    );
    await expectRefusedThenPurged(refused, fixture);
  }, 120_000);

  it('during an undo: the purge is refused and deletes nothing, and the undo finishes', async () => {
    const fixture = await arrange();
    const applied = await (await prepareApply(twoDayWindowBody))();
    expect(answerOf(applied)).toEqual([200, undefined]);
    // Both are put back, one after the other.
    expect(await horseFieldsMoved(applied.body.data.id, fixture.horse)).toEqual(
      expect.arrayContaining(['dateOfBirth', 'lastFedDate']),
    );
    const sendUndo = await prepareUndo(applied.body.data.id);

    const [undone, refused] = await raceBehindHorse(fixture, sendUndo);

    expect(answerOf(undone)).toEqual([200, undefined]);
    await expectRefusedThenPurged(refused, fixture);
  }, 120_000);
});
