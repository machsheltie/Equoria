/**
 * A time-back that takes horses below 3, and its undo (Equoria-wa1ze).
 *
 * Apply: a listed stallion who is under 3 again leaves stud as if his owner had withdrawn
 * him. Undo: a horse's birth date, age, sex and listing go back together or not at all.
 * The window is 28 days (from 29 days ago to yesterday), so a 5-year-old (35 days) is 1.
 *
 * The staff change and the sale that race the undo are forced, not timed: both are held
 * uncommitted on another connection until the undo is seen queued behind their rows.
 *
 * So are the two races with the apply (accounts before horses): another connection holds a
 * mare owner's account, as moving a horse to a barn does, and takes the mare's row only once
 * the apply is seen queued behind that account.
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
import { URLSearchParams } from 'node:url';
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  appPoolSessionPids,
  createBarrierClient,
  holdLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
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
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbyoung');
const day = 86_400_000;
const now = Date.now();
const windowBody = {
  start: easternWall(toMinute(now - 29 * day)),
  end: easternWall(toMinute(now - day)),
};
const fee = 250;
const horseIds = [];

let holdBefore;
let owner;
let device;
let barrierClient;
let accountClient;
let player;
let mareOwner;

const reload = id =>
  prisma.horse.findUnique({
    where: { id },
    select: { dateOfBirth: true, age: true, sex: true, studStatus: true, studFee: true, userId: true },
  });

/** A horse `days` Eastern days old, with the age and listing given. */
async function horse(sex, days, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbyoung-${uid()}`,
      userId: player.id,
      sex,
      age: Math.floor(days / 7),
      dateOfBirth: gameCalendarDate(new Date(now), -days),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

const listedStallion = (days, mode = 'At Public Stud') => horse('Stallion', days, { studStatus: mode, studFee: fee });

/** A pending request for `sire`, as `mareOwnerId`'s own mare asked for it. */
const requestData = (sire, mare) => ({
  kind: 'privateStud',
  status: 'PENDING',
  fee,
  sireId: sire.id,
  damId: mare.id,
  mareOwnerId: mare.userId,
  stallionOwnerId: player.id,
  sireName: sire.name,
  damName: mare.name,
  mareOwnerName: 'mare owner',
  stallionOwnerName: 'stud owner',
});

const requestStates = sireId =>
  prisma.breedingRecord.findMany({ where: { sireId }, select: { status: true }, orderBy: { id: 'asc' } });

const toldCount = userId => prisma.notification.count({ where: { userId, type: 'studRequestDeclined' } });

/** What moving a horse to a barn locks: the player's account, then (`takeHorse`) the horse. */
async function holdAccount(userId, horseId) {
  let held;
  const barrier = await holdLock(accountClient, async tx => {
    held = tx;
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  });
  return {
    ...barrier,
    takeHorse: () => held.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${horseId} FOR UPDATE`,
  };
}

async function previewFields() {
  const query = new URLSearchParams(windowBody).toString();
  const res = await get(`${staffApi}/time-back/preview?${query}`, owner, device);
  expect(res.status).toBe(200);
  return res.body.data.fields;
}

async function prepareApply() {
  const code = await freshCode(owner, device, 'timeBackApply');
  return preparePost(`${staffApi}/time-back/apply`, owner, { ...windowBody, code }, device);
}

async function applyWindow() {
  const res = await (await prepareApply())();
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
  return res.body.data.reverseSummary;
}

beforeAll(async () => {
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  accountClient = createBarrierClient();
  const scope = () => ({ in: createdUserIds });
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  cleanup.add(() => accountClient.$disconnect(), 'account barrier client');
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
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { sireId: { in: horseIds } } }), 'stud requests');
  cleanup.add(() => prisma.horseSale.deleteMany({ where: { horseId: { in: horseIds } } }), 'sales');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.staffActionLog.deleteMany({ where: { actorId: scope() } }), 'action log');
  cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope() } }), 'checkin codes');
  cleanup.add(() => prisma.staffTrustedDevice.deleteMany({ where: { userId: scope() } }), 'devices');
  cleanup.add(() => prisma.refreshToken.deleteMany({ where: { userId: scope() } }), 'refresh tokens');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: scope() } }), 'users');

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
  mareOwner = await makeUser('user');
});

describe('a time-back that takes horses below 3 (Equoria-wa1ze)', () => {
  it('ends the stud listing and declines its requests; undo brings the listing back, not the requests', async () => {
    const young = await listedStallion(35, 'At Private Stud');
    const still = await listedStallion(70); // 10 years old, 6 after the time-back
    const mare = await horse('Mare', 70, { userId: mareOwner.id });
    const request = await prisma.breedingRecord.create({
      data: {
        kind: 'privateStud',
        status: 'PENDING',
        fee,
        sireId: young.id,
        damId: mare.id,
        mareOwnerId: mareOwner.id,
        stallionOwnerId: player.id,
        sireName: young.name,
        damName: mare.name,
        mareOwnerName: 'mare owner',
        stallionOwnerName: 'stud owner',
      },
    });
    const before = await Promise.all([young.id, still.id].map(reload));

    const applied = await applyWindow();

    expect(await reload(young.id)).toMatchObject({ age: 1, sex: 'Colt', studStatus: 'Not at Stud', studFee: 0 });
    expect(await reload(still.id)).toMatchObject({ age: 6, sex: 'Stallion', studStatus: 'At Public Stud' });
    expect(applied.summary.fields['Horse.studStatus']).toBeGreaterThanOrEqual(1);
    const declined = { status: 'DECLINED', declineReason: 'listingChanged' };
    expect(await prisma.breedingRecord.findUnique({ where: { id: request.id } })).toMatchObject(declined);
    const told = await prisma.notification.findMany({ where: { userId: mareOwner.id } });
    expect(told).toEqual([
      expect.objectContaining({
        type: 'studRequestDeclined',
        payload: expect.objectContaining({ requestId: request.id, declineReason: 'listingChanged' }),
      }),
    ]);

    await undo(applied.id);
    expect(await Promise.all([young.id, still.id].map(reload))).toEqual(before);
    expect(await prisma.breedingRecord.findUnique({ where: { id: request.id } })).toMatchObject(declined);
  }, 120_000);

  it('the preview counts the listings that end and the requests declined, and the apply does the same', async () => {
    const counts = fields => [fields['Horse.studStatus'], fields['BreedingRecord.declined']];
    const before = counts(await previewFields());
    const young = await listedStallion(35, 'At Private Stud');
    const still = await listedStallion(70, 'At Private Stud'); // 6 after the time-back
    await listedStallion(28); // no request
    for (const sire of [young, young, still]) {
      const mare = await horse('Mare', 70, { userId: mareOwner.id });
      await prisma.breedingRecord.create({ data: requestData(sire, mare) });
    }

    const after = counts(await previewFields());

    expect(after).toEqual([before[0] + 2, before[1] + 2]);
    expect(await reload(young.id)).toMatchObject({ studStatus: 'At Private Stud', studFee: fee }); // reads only
    expect(await requestStates(young.id)).toEqual([{ status: 'PENDING' }, { status: 'PENDING' }]);
    const applied = await applyWindow();
    expect(counts(applied.summary.fields)).toEqual(after);
    expect(await requestStates(young.id)).toEqual([{ status: 'DECLINED' }, { status: 'DECLINED' }]);
    expect(await requestStates(still.id)).toEqual([{ status: 'PENDING' }]);
    await undo(applied.id);
  }, 120_000);

  it('apply waits for a mare owner’s account before it takes any horse, so both finish', async () => {
    const young = await listedStallion(35, 'At Private Stud');
    const mare = await horse('Mare', 70, { userId: mareOwner.id });
    await prisma.breedingRecord.create({ data: requestData(young, mare) });
    const sendApply = await prepareApply();
    const ownPids = await appPoolSessionPids(prisma);
    const account = await holdAccount(mareOwner.id, mare.id);
    let applying;
    try {
      applying = Promise.resolve(sendApply());
      await waitForBlockedSessions(barrierClient, account.pid, 1, 15_000, { among: ownPids });
      await account.takeHorse();
    } finally {
      await account.release();
    }
    const res = await applying;
    expect([res.status, res.body.message]).toEqual([200, undefined]);
    expect(await requestStates(young.id)).toEqual([{ status: 'DECLINED' }]);
    expect(await toldCount(mareOwner.id)).toBe(1);
  }, 120_000);

  it('a request sent after the accounts were locked makes apply start again, account first', async () => {
    const lateOwner = await makeUser('user');
    const young = await listedStallion(35, 'At Private Stud');
    const mare = await horse('Mare', 70, { userId: mareOwner.id });
    // Stored at the age she has after the time-back, so apply writes her row only once: a second
    // write of a row makes Postgres check its owner's account, a wait this test is not about.
    const lateMare = await horse('Mare', 70, { userId: lateOwner.id, age: 6 });
    await prisma.breedingRecord.create({ data: requestData(young, mare) });
    const sendApply = await prepareApply();
    const ownPids = await appPoolSessionPids(prisma);
    // What sending a request does: pin the stallion, then write the request.
    const sending = await holdLock(barrierClient, async tx => {
      await tx.horse.update({ where: { id: young.id }, data: { studFee: fee } });
      await tx.breedingRecord.create({ data: requestData(young, lateMare) });
    });
    let account;
    let applying;
    try {
      applying = Promise.resolve(sendApply());
      await waitForBlockedSessions(barrierClient, sending.pid, 1, 15_000, { among: ownPids });
      // Queued behind the request, which references that account, so it has it as soon as
      // the request commits.
      const taking = holdAccount(lateOwner.id, lateMare.id);
      await waitForBlockedSessions(barrierClient, sending.pid, 2);
      await sending.release();
      account = await taking;
      await waitForBlockedSessions(barrierClient, account.pid, 1, 15_000, { among: ownPids });
      await account.takeHorse();
    } finally {
      await sending.release();
      await account?.release();
    }
    const res = await applying;
    expect([res.status, res.body.message]).toEqual([200, undefined]);
    expect(await requestStates(young.id)).toEqual([{ status: 'DECLINED' }, { status: 'DECLINED' }]);
    expect(await Promise.all([mareOwner.id, lateOwner.id].map(toldCount))).toEqual([1, 1]);
    expect(await prisma.timeBack.count({ where: { appliedById: owner.id } })).toBe(1);
  }, 120_000);

  it('undo leaves sex and age alone where staff set the age since', async () => {
    const mare = await horse('Mare', 35);
    const stallion = await listedStallion(35);
    const applied = await applyWindow();
    expect(await reload(mare.id)).toMatchObject({ age: 1, sex: 'Filly' });
    // What the Owner's set-age tool writes for age 2.
    const setTo2 = { dateOfBirth: birthDateForAge(2), age: 2 };
    await prisma.horse.updateMany({ where: { id: { in: [mare.id, stallion.id] } }, data: setTo2 });

    const summary = await undo(applied.id);

    expect(await reload(mare.id)).toMatchObject({ ...setTo2, sex: 'Filly' });
    expect(await reload(stallion.id)).toMatchObject({ ...setTo2, sex: 'Colt', studStatus: 'Not at Stud', studFee: 0 });
    for (const key of ['Horse.dateOfBirth', 'Horse.age', 'Horse.sex']) {
      expect(summary.skippedRows[key]).toEqual(expect.arrayContaining([String(mare.id), String(stallion.id)]));
    }
    expect(summary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }, 120_000);

  it('undo after a nightly pass gives the age of the restored birth date, and leaves turning 21 to the pass', async () => {
    const mare = await horse('Mare', 35);
    const elder = await horse('Mare', 147, { age: 20 }); // her 21st birthday is not stored yet
    const applied = await applyWindow();
    expect(await reload(mare.id)).toMatchObject({ age: 1, sex: 'Filly' });
    expect(await reload(elder.id)).toMatchObject({ age: 17 });
    // The passes of the next week: one birthday each.
    await prisma.horse.update({ where: { id: mare.id }, data: { age: 2 } });
    await prisma.horse.update({ where: { id: elder.id }, data: { age: 18 } });

    await undo(applied.id);

    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: mare.dateOfBirth, age: 5, sex: 'Mare' });
    expect(await reload(elder.id)).toMatchObject({ dateOfBirth: elder.dateOfBirth, age: 20, sex: 'Mare' });
  }, 120_000);

  it('undo queued behind a staff change and a sale sees both', async () => {
    const mare = await horse('Mare', 35);
    const sold = await listedStallion(35);
    const applied = await applyWindow();
    const setTo1 = { dateOfBirth: birthDateForAge(1.5), age: 1 };
    const sendUndo = await prepareUndo(applied.id);
    const ownPids = await appPoolSessionPids(prisma);
    const barrier = await holdLock(barrierClient, async tx => {
      await tx.horse.update({ where: { id: mare.id }, data: setTo1 });
      // What a purchase writes: the new owner, the sale, no listing.
      await tx.horse.update({
        where: { id: sold.id },
        data: { userId: mareOwner.id, studStatus: 'Not at Stud', studFee: 0 },
      });
      await tx.horseSale.create({
        data: { horseId: sold.id, sellerId: player.id, buyerId: mareOwner.id, salePrice: 1, horseName: sold.name },
      });
    });
    let undoing;
    try {
      undoing = Promise.resolve(sendUndo());
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
    } finally {
      await barrier.release();
    }
    const res = await undoing;
    expect(res.status).toBe(200);

    expect(await reload(mare.id)).toMatchObject({ ...setTo1, sex: 'Filly' });
    // His age is given back to whoever owns him; the seller's listing is not.
    expect(await reload(sold.id)).toEqual({
      dateOfBirth: sold.dateOfBirth,
      age: 5,
      sex: 'Stallion',
      studStatus: 'Not at Stud',
      studFee: 0,
      userId: mareOwner.id,
    });
    expect(res.body.data.reverseSummary.skippedRows['Horse.studStatus']).toEqual([String(sold.id)]);
  }, 120_000);
});
