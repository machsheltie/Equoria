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
 * His owner's later decision (Equoria-bo6o4): listing or unlisting him after the apply leaves a
 * mark, and undo leaves a marked stallion's listing alone. He has his 3rd birthday between the
 * two by a clock moved forward (Date only) for the owner's requests: undo needs the birth date
 * the apply wrote, so the test cannot age him by moving that.
 *
 * Real HTTP, the Owner's real fresh codes, real DB. Apply moves every matching row in the
 * database, so each time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route,
 * restoreHold, the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, jest, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { URLSearchParams } from 'node:url';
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
  horseRowLock,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { generateTestToken } from '../../../tests/helpers/authHelper.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { birthDateForAge } from '../../../utils/horseAge.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  ORIGIN,
  checkIn,
  cookiesFor,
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
  inGameBeforeTheOutage,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbyoung');
const day = 86_400_000;
const now = Date.now();
/** An outage from `from` days ago to `to` days ago. */
const windowOf = (from, to) => ({
  start: easternWall(toMinute(now - from * day)),
  end: easternWall(toMinute(now - to * day)),
});
const windowBody = windowOf(29, 1);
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
      createdAt: inGameBeforeTheOutage,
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

async function prepareApply(body = windowBody) {
  const code = await freshCode(owner, device, 'timeBackApply');
  return preparePost(`${staffApi}/time-back/apply`, owner, { ...body, code }, device);
}

async function applyWindow(body) {
  const res = await (await prepareApply(body))();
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

/** Every timer Prisma and pg rely on stays real; only Date moves. */
const realExceptDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

/** Run `fn` 36 hours on: the next Eastern day or the one after, whatever the clocks do. */
async function afterHisBirthday(fn) {
  jest.useFakeTimers({ now: Date.now() + 1.5 * day, doNotFake: realExceptDate });
  try {
    return await fn();
  } finally {
    jest.useRealTimers();
  }
}

/** The stallion's owner, signed in on the clock as it stands. */
const signedIn = () => ({
  ...player,
  token: generateTestToken({ id: player.id, email: player.email, role: 'user' }),
});

/** His owner's own request, its CSRF pair fetched now: `post` lists him, `delete` takes him off. */
async function prepareStudChange(method, horseId, body, who = signedIn()) {
  const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(who) });
  const agent = request(app);
  return () =>
    agent[method](`/api/v1/horses/${horseId}/stud-listing`)
      .set('Origin', ORIGIN)
      .set('Cookie', csrf.cookieHeader)
      .set('X-CSRF-Token', csrf.csrfToken)
      .send(body);
}

async function changeStud(method, horseId, body, who) {
  const res = await (await prepareStudChange(method, horseId, body, who))();
  expect([res.status, res.body.message]).toEqual([200, expect.stringContaining('listed')]);
}

const list = (horseId, studFee, mode) => changeStud('post', horseId, { studFee, mode });
const unlist = horseId => changeStud('delete', horseId);

/** The marks his owner's decisions left on one time-back. */
const ownerMarks = (timeBackId, horseId) =>
  prisma.timeBackChange.findMany({
    where: { timeBackId, rowId: String(horseId), field: 'studListingByOwner' },
    select: { tableName: true, oldValue: true, newValue: true },
  });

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

/** 3 the day after an apply of the 28-day window: 48 days old today, 20 after it. */
const daysOldBirthdayNext = 48;
const offStud = { studStatus: 'Not at Stud', studFee: 0 };

describe('undo never overrides what his owner decided since (Equoria-bo6o4)', () => {
  it('leaves a stallion off stud when his owner listed him and took him off since', async () => {
    const stallion = await listedStallion(daysOldBirthdayNext);
    const applied = await applyWindow();
    expect(await reload(stallion.id)).toMatchObject({ age: 2, sex: 'Colt', ...offStud });
    await afterHisBirthday(async () => {
      await list(stallion.id, 400, 'private');
      await unlist(stallion.id);
    });

    const summary = await undo(applied.id);

    // His birth date, age and sex go back; the listing does not.
    expect(await reload(stallion.id)).toEqual({
      dateOfBirth: stallion.dateOfBirth,
      age: 6,
      sex: 'Stallion',
      ...offStud,
      userId: player.id,
    });
    expect(summary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }, 120_000);

  it('keeps the kind of stud and the fee his owner chose since, and marks him once', async () => {
    const stallion = await listedStallion(daysOldBirthdayNext);
    const untouched = await listedStallion(daysOldBirthdayNext);
    const applied = await applyWindow();
    expect(await ownerMarks(applied.id, stallion.id)).toEqual([]);
    await afterHisBirthday(async () => {
      await list(stallion.id, 400, 'private');
      expect(await ownerMarks(applied.id, stallion.id)).toHaveLength(1);
      await list(stallion.id, 450, 'private');
    });
    expect(await ownerMarks(applied.id, stallion.id)).toEqual([
      { tableName: 'horses', oldValue: null, newValue: true },
    ]);
    expect(await ownerMarks(applied.id, untouched.id)).toEqual([]);

    const summary = await undo(applied.id);

    expect(await reload(stallion.id)).toMatchObject({ age: 6, studStatus: 'At Private Stud', studFee: 450 });
    expect(await reload(untouched.id)).toMatchObject({ age: 6, studStatus: 'At Public Stud', studFee: fee });
    expect(summary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }, 120_000);

  it('two time-backs: undoing the later brings back the newer listing, undoing the earlier changes nothing', async () => {
    const stallion = await listedStallion(34); // 20 days old after the first, 6 after the second
    const first = await applyWindow(windowOf(29, 15));
    expect(await reload(stallion.id)).toMatchObject({ age: 2, ...offStud });
    await afterHisBirthday(() => list(stallion.id, 400, 'private'));
    await prisma.horse.update({ where: { id: stallion.id }, data: { age: 3 } }); // that night's pass
    const second = await applyWindow(windowOf(15, 1));
    expect(await reload(stallion.id)).toMatchObject({ age: 0, ...offStud });
    const ownersListing = { studStatus: 'At Private Stud', studFee: 400 };

    const secondSummary = await undo(second.id);
    expect(await reload(stallion.id)).toMatchObject({ age: 3, ...ownersListing });
    expect(secondSummary.skippedRows['Horse.studStatus']).toBeUndefined();

    const firstSummary = await undo(first.id);
    expect(await reload(stallion.id)).toMatchObject({ dateOfBirth: stallion.dateOfBirth, ...ownersListing });
    expect(firstSummary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }, 120_000);

  it('an undo that holds its time-back and waits for him, and his owner taking him off, both finish', async () => {
    const stallion = await listedStallion(35);
    const applied = await applyWindow();
    const sendUnlist = await prepareStudChange('delete', stallion.id);
    const sendUndo = await prepareUndo(applied.id);
    const ownPids = await appPoolSessionPids(prisma);
    const barrier = await holdLock(barrierClient, horseRowLock(stallion.id));
    let unlisting;
    let undoing;
    try {
      // The owner's request is first in line for him; the undo, its time-back row taken, is next.
      // So he goes to the request, which then marks the time-back the waiting undo holds.
      unlisting = Promise.resolve(sendUnlist());
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
      undoing = Promise.resolve(sendUndo());
      await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
    } finally {
      await barrier.release();
    }
    const [unlisted, undone] = await Promise.all([unlisting, undoing]);

    expect([unlisted.status, undone.status]).toEqual([200, 200]);
    expect(await reload(stallion.id)).toMatchObject({ age: 5, sex: 'Stallion', ...offStud });
    expect(undone.body.data.reverseSummary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }, 120_000);
});

/**
 * The buyer never gets the seller's listing and a listing of the buyer's own is his to get back,
 * whichever of the sale and the time-back began first. Each order is forced by a row another
 * connection holds; the purchase is the real route throughout.
 *
 * Undo compares two dates, each written while its transaction holds the horse. A sale's is not the
 * start of its transaction, as the column's own default would be: Prisma fills it in when the row
 * is written, after the purchase has taken the horse. Dated at the start, the first two fail.
 */
describe('a sale that meets the time-back itself (Equoria-mcazm)', () => {
  const price = 400;
  const listedForSale = () =>
    horse('Stallion', 35, { studStatus: 'At Public Stud', studFee: fee, forSale: true, salePrice: price });
  const buy = stallion => Promise.resolve(post(`/api/v1/marketplace/buy/${stallion.id}`, mareOwner, { price }));

  /** Undo, and what must be so when the listing the time-back ended was the seller's. */
  async function undoLeavesHimOffStud(applied, stallion) {
    expect(await reload(stallion.id)).toMatchObject({ age: 1, ...offStud, userId: mareOwner.id });
    const summary = await undo(applied.id);
    expect(await reload(stallion.id)).toEqual({
      dateOfBirth: stallion.dateOfBirth,
      age: 5,
      sex: 'Stallion',
      ...offStud,
      userId: mareOwner.id,
    });
    expect(summary.skippedRows['Horse.studStatus']).toEqual([String(stallion.id)]);
  }

  beforeEach(() => prisma.user.update({ where: { id: mareOwner.id }, data: { money: 1000 } }));

  it('a purchase that waited for the horse while time was given back', async () => {
    const stallion = await listedForSale();
    const other = await horse('Mare', 70);
    const session = await prisma.trainingLog.create({
      data: { horseId: other.id, discipline: 'Dressage', trainedAt: new Date(now - 40 * day) },
    });
    const sendApply = await prepareApply();
    const ownPids = await appPoolSessionPids(prisma);
    // The time-back moves training sessions once it holds the horses, so it stops here with him.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "training_logs" WHERE "id" = ${session.id} FOR UPDATE`,
    );
    let applying;
    let buying;
    try {
      applying = Promise.resolve(sendApply());
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
      buying = buy(stallion);
      await waitForBlockedSessions(barrierClient, barrier.pid, 2, 15_000, { among: ownPids });
    } finally {
      await barrier.release();
    }
    const [applied, bought] = await Promise.all([applying, buying]);
    expect([applied.status, bought.status]).toEqual([200, 200]);

    await undoLeavesHimOffStud(applied.body.data, stallion);
  }, 120_000);

  it('a purchase that began before the time-back and finished after it', async () => {
    const stallion = await listedForSale();
    const ownPids = await appPoolSessionPids(prisma);
    // The purchase has read the listing and waits to pay the seller. The row is held as another
    // payment holds it (NO KEY): the time-back's writes to his horse still look the seller up.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${player.id} FOR NO KEY UPDATE`,
    );
    let buying;
    let applied;
    try {
      buying = buy(stallion);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
      applied = await applyWindow();
      expect(await reload(stallion.id)).toMatchObject({ age: 1, ...offStud, userId: player.id });
    } finally {
      await barrier.release();
    }
    expect((await buying).status).toBe(200);

    await undoLeavesHimOffStud(applied, stallion);
  }, 120_000);

  it('a purchase and a listing by the buyer, both before the time-back reached the horse', async () => {
    const stallion = await listedForSale();
    await prisma.premiumMembership.create({
      data: {
        userId: owner.id,
        level: 1,
        startsAt: new Date(now - 60 * day),
        endsAt: new Date(now + 60 * day),
        monthsGiven: 4,
      },
    });
    const sendApply = await prepareApply();
    const ownPids = await appPoolSessionPids(prisma);
    // Memberships move before any horse is taken, so the time-back has begun and holds no horse.
    const barrier = await holdLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "userId" FROM "premium_memberships" WHERE "userId" = ${owner.id} FOR UPDATE`,
    );
    let applying;
    try {
      applying = Promise.resolve(sendApply());
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15_000, { among: ownPids });
      expect((await buy(stallion)).status).toBe(200);
      await changeStud('post', stallion.id, { studFee: 450, mode: 'private' }, mareOwner);
    } finally {
      await barrier.release();
    }
    const applied = await applying;
    expect(applied.status).toBe(200);
    expect(await reload(stallion.id)).toMatchObject({ age: 1, ...offStud, userId: mareOwner.id });

    const summary = await undo(applied.body.data.id);

    expect(await reload(stallion.id)).toMatchObject({
      age: 5,
      studStatus: 'At Private Stud',
      studFee: 450,
      userId: mareOwner.id,
    });
    expect(summary.skippedRows['Horse.studStatus']).toBeUndefined();
  }, 120_000);
});
