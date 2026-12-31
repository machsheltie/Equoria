/**
 * A time-back and the horses that came into the game after the outage (Equoria-vzc92, owner
 * ruling Q-DESK-1198): only horses already in the game get the lost days back, and only for the
 * days they were here. A horse's arrival is `horses.createdAt`, read on the Eastern calendar.
 *
 * The first window runs from 22:00 ten days ago to 03:00 two days ago: 7 game days, though its
 * two dates are 8 apart. The second runs from 03:00 twenty days ago to 23:00 fifteen days ago:
 * 6 game days, though its dates are 5 apart.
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
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { getHorseAgeYears } from '../../../utils/horseAge.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { parseWindow, previewTimeBack, undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  raceUnderLock,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  freshCode,
  inGameBeforeTheOutage,
  restoreHold,
  snapshotHold,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttblater');
const day = 86_400_000;
const now = Date.now();
const fee = 250;
const horseIds = [];

/** The Eastern date `days` days ago, as 'YYYY-MM-DD'. */
const dayKey = days => gameCalendarDate(new Date(now), -days).toISOString().slice(0, 10);

const firstWindow = { start: `${dayKey(10)}T22:00`, end: `${dayKey(2)}T03:00` };
const secondWindow = { start: `${dayKey(20)}T03:00`, end: `${dayKey(15)}T23:00` };

/** The instant of an Eastern wall time before the first window's end. */
const at = wall => parseWindow({ start: wall, end: firstWindow.end }).start;
const longAgo = new Date(now - 400 * day);

let holdBefore;
let owner;
let device;
let player;
let mareOwner;

/** A horse born on `born` ('YYYY-MM-DD') that came into the game at `createdAt` (default: now). */
async function horse(sex, born, extra = {}) {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tblater-${uid()}`,
      userId: player.id,
      sex,
      age: Math.max(0, Math.floor((now - Date.parse(born)) / (7 * day))),
      dateOfBirth: new Date(born),
      ...extra,
    }),
  });
  horseIds.push(made.id);
  return made;
}

const reload = async id => {
  const row = await prisma.horse.findUnique({
    where: { id },
    select: { dateOfBirth: true, age: true, sex: true, studStatus: true, studFee: true },
  });
  return { ...row, dateOfBirth: row.dateOfBirth.toISOString().slice(0, 10) };
};

/** Every horse of `named` (name to row), as stored now. */
const reloadAll = async named =>
  Object.fromEntries(await Promise.all(Object.entries(named).map(async ([name, row]) => [name, await reload(row.id)])));

const bornOn = rows => Object.fromEntries(Object.entries(rows).map(([name, row]) => [name, row.dateOfBirth]));

async function preview(body = firstWindow) {
  const res = await get(`${staffApi}/time-back/preview?${new URLSearchParams(body)}`, owner, device);
  expect(res.status).toBe(200);
  const { fields, horsesUnretired } = res.body.data;
  return {
    born: fields['Horse.dateOfBirth'],
    listings: fields['Horse.studStatus'],
    declined: fields['BreedingRecord.declined'],
    unretired: horsesUnretired,
  };
}

/** The preview's horses back below 21, and how many of them did not turn 21 during the outage. */
async function againCounts(body) {
  const res = await get(`${staffApi}/time-back/preview?${new URLSearchParams(body)}`, owner, device);
  expect(res.status).toBe(200);
  const { horsesUnretired, horsesUnretiredOtherwise } = res.body.data;
  return { all: horsesUnretired, otherwise: horsesUnretiredOtherwise };
}

const counts = summary => ({
  born: summary.fields['Horse.dateOfBirth'],
  listings: summary.fields['Horse.studStatus'],
  declined: summary.fields['BreedingRecord.declined'],
  unretired: summary.horsesUnretired,
});

const added = (before, delta) =>
  Object.fromEntries(Object.entries(before).map(([key, value]) => [key, value + delta[key]]));

/** One person gets three codes of a kind per quarter hour: a longer test goes on as a new Owner. */
async function anotherOwner() {
  owner = await makeUser('owner');
  device = await checkIn(owner);
}

async function applyWindow(body = firstWindow) {
  const code = await freshCode(owner, device, 'timeBackApply');
  const res = await post(`${staffApi}/time-back/apply`, owner, { ...body, code }, device);
  expect([res.status, res.body.message]).toEqual([200, undefined]);
  return res.body.data;
}

async function undo(timeBackId) {
  const code = await freshCode(owner, device, 'timeBackUndo');
  const res = await post(`${staffApi}/time-back/${timeBackId}/undo`, owner, { code }, device);
  expect(res.status).toBe(200);
}

/** The Owner's set-age tool: the horse was born `days` days ago (7 days are one year). */
async function setAge(row, days) {
  const res = await post(`/api/v1/admin/horses/${row.id}/set-age`, owner, { gameAge: days / 7 }, device);
  expect([res.status, res.body.success]).toEqual([200, true]);
}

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
  cleanup.add(() => prisma.breedingRecord.deleteMany({ where: { sireId: { in: horseIds } } }), 'stud requests');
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

describe('a time-back and the horses that came after the outage (Q-DESK-1198)', () => {
  it('gives each horse only the days it was in the game; preview, apply and undo agree', async () => {
    const before = await preview();
    const born = dayKey(70);
    const named = {
      longOwned: await horse('Mare', born, { createdAt: longAgo }),
      noArrivalDate: await horse('Mare', born, { createdAt: null }),
      firstNight: await horse('Mare', born, { createdAt: at(`${dayKey(10)}T23:00`) }),
      midway: await horse('Mare', born, { createdAt: at(`${dayKey(5)}T21:00`) }),
      lastDay: await horse('Mare', born, { createdAt: at(`${dayKey(2)}T00:30`) }),
      boughtAfter: await horse('Mare', born),
      foaledInside: await horse('Filly', dayKey(6), { createdAt: at(`${dayKey(6)}T12:00`) }),
      givenYoung: await horse('Filly', dayKey(7), { createdAt: at(`${dayKey(4)}T12:00`) }),
      // 21 now, and 20 again only with enough days back.
      retiredLongOwned: await horse('Mare', dayKey(150), { createdAt: longAgo }),
      retiredMidway: await horse('Mare', dayKey(148), { createdAt: at(`${dayKey(5)}T21:00`) }),
      stillRetiredMidway: await horse('Mare', dayKey(151), { createdAt: at(`${dayKey(5)}T21:00`) }),
      retiredBoughtAfter: await horse('Mare', dayKey(150)),
    };
    const stored = await reloadAll(named);

    const previewed = await preview();
    expect(previewed).toEqual(added(before, { born: 9, listings: 0, declined: 0, unretired: 2 }));
    const applied = await applyWindow();

    expect(counts(applied.summary)).toEqual(previewed);
    const moved = await reloadAll(named);
    expect(bornOn(moved)).toEqual({
      longOwned: dayKey(63),
      noArrivalDate: dayKey(63),
      // Never more than the pause, though eight dates lie between its arrival and the end.
      firstNight: dayKey(63),
      // Arrived at 21:00 Eastern, already the next day in UTC.
      midway: dayKey(67),
      lastDay: born,
      boughtAfter: born,
      foaledInside: dayKey(2),
      givenYoung: dayKey(5),
      retiredLongOwned: dayKey(143),
      retiredMidway: dayKey(145),
      stillRetiredMidway: dayKey(148),
      retiredBoughtAfter: dayKey(150),
    });
    expect(moved.longOwned.age).toBe(9);
    expect(moved.boughtAfter).toEqual(stored.boughtAfter);

    await undo(applied.id);
    expect(await reloadAll(named)).toEqual(stored);
  }, 120_000);

  it('leaves a young stallion bought after or midway at stud, with his request still waiting', async () => {
    const before = await preview();
    const listed = { studStatus: 'At Public Stud', studFee: fee };
    const named = {
      // Three years old; the whole pause would make either of them two.
      boughtAfter: await horse('Stallion', dayKey(21), listed),
      boughtMidway: await horse('Stallion', dayKey(25), { ...listed, createdAt: at(`${dayKey(5)}T21:00`) }),
    };
    const mare = await horse('Mare', dayKey(70), { userId: mareOwner.id });
    const request = await prisma.breedingRecord.create({
      data: {
        kind: 'privateStud',
        status: 'PENDING',
        fee,
        sireId: named.boughtAfter.id,
        damId: mare.id,
        mareOwnerId: mareOwner.id,
        stallionOwnerId: player.id,
        sireName: named.boughtAfter.name,
        damName: mare.name,
        mareOwnerName: 'mare owner',
        stallionOwnerName: 'stud owner',
      },
    });
    const stored = await reloadAll(named);

    const previewed = await preview();
    expect(previewed).toMatchObject({ listings: before.listings, declined: before.declined });
    const applied = await applyWindow();

    expect(counts(applied.summary)).toEqual(previewed);
    expect(await reload(named.boughtAfter.id)).toEqual(stored.boughtAfter);
    expect(await reload(named.boughtMidway.id)).toEqual({
      ...stored.boughtMidway,
      dateOfBirth: dayKey(22),
    });
    expect(await prisma.breedingRecord.findUnique({ where: { id: request.id } })).toMatchObject({
      status: 'PENDING',
    });
    expect(await prisma.notification.count({ where: { userId: mareOwner.id } })).toBe(0);

    await undo(applied.id);
    expect(await reloadAll(named)).toEqual(stored);
  }, 120_000);

  it('a second time-back counts the arrival against its own outage', async () => {
    const born = dayKey(70);
    const named = {
      longOwned: await horse('Mare', born, { createdAt: longAgo }),
      // Half an hour after midnight: before the earlier outage began, on the day it began.
      thatNight: await horse('Mare', born, { createdAt: at(`${dayKey(20)}T00:30`) }),
      betweenTheTwo: await horse('Mare', born, { createdAt: at(`${dayKey(12)}T12:00`) }),
      boughtAfter: await horse('Mare', born),
    };
    const stored = await reloadAll(named);

    const later = await applyWindow(firstWindow);
    const earlier = await applyWindow(secondWindow);

    expect(bornOn(await reloadAll(named))).toEqual({
      longOwned: dayKey(70 - 7 - 6),
      thatNight: dayKey(70 - 7 - 6),
      betweenTheTwo: dayKey(70 - 7),
      boughtAfter: born,
    });
    await undo(earlier.id);
    await undo(later.id);
    expect(await reloadAll(named)).toEqual(stored);
  }, 120_000);

  it.each([
    ['older', 'newer'],
    ['newer', 'older'],
  ])(
    'two outages give the same days back in either order: the %s first',
    async (...order) => {
      const outages = { older: secondWindow, newer: firstWindow };
      const born = dayKey(70);
      const named = {
        longOwned: await horse('Mare', born, { createdAt: longAgo }),
        noArrivalDate: await horse('Mare', born, { createdAt: null }),
        // The newer outage's 7 days would take this birth date from before the older one to inside it.
        bornBefore: await horse('Mare', dayKey(24), { createdAt: at(`${dayKey(24)}T12:00`) }),
        bornBeforeNoArrivalDate: await horse('Mare', dayKey(24), { createdAt: null }),
        // And these from inside the older one to after it.
        foaledInside: await horse('Filly', dayKey(18), { createdAt: at(`${dayKey(18)}T12:00`) }),
        foaledInsideNoArrivalDate: await horse('Filly', dayKey(18), { createdAt: null }),
        boughtInside: await horse('Filly', dayKey(19), { createdAt: at(`${dayKey(17)}T12:00`) }),
        foaledBetween: await horse('Filly', dayKey(13), { createdAt: at(`${dayKey(13)}T12:00`) }),
        boughtBetween: await horse('Filly', dayKey(19), { createdAt: at(`${dayKey(13)}T12:00`) }),
        boughtAfter: await horse('Mare', born),
      };
      const stored = await reloadAll(named);

      const applied = [];
      for (const outage of order) {
        const previewed = await preview(outages[outage]);
        const timeBack = await applyWindow(outages[outage]);
        expect(counts(timeBack.summary)).toEqual(previewed);
        applied.push({ timeBack, after: await reloadAll(named) });
      }

      const moved = applied.at(-1).after;
      expect(bornOn(moved)).toEqual({
        longOwned: dayKey(70 - 6 - 7),
        noArrivalDate: dayKey(70 - 6 - 7),
        bornBefore: dayKey(24 - 6 - 7),
        bornBeforeNoArrivalDate: dayKey(24 - 6 - 7),
        // Three of the older outage's days came after it was born.
        foaledInside: dayKey(18 - 3 - 7),
        foaledInsideNoArrivalDate: dayKey(18 - 3 - 7),
        boughtInside: dayKey(19 - 2 - 7),
        foaledBetween: dayKey(13 - 7),
        boughtBetween: dayKey(19 - 7),
        boughtAfter: born,
      });
      // Grown up (3) thirteen days from now, whichever outage was given back first.
      const grownOn = days => getHorseAgeYears(moved.foaledInside.dateOfBirth, new Date(now + days * day));
      expect([grownOn(12), grownOn(13)]).toEqual([2, 3]);
      expect(moved.bornBefore).toMatchObject({ age: 1, sex: 'Filly' });

      await undo(applied[1].timeBack.id);
      expect(await reloadAll(named)).toEqual(applied[0].after);
      await undo(applied[0].timeBack.id);
      expect(await reloadAll(named)).toEqual(stored);
    },
    120_000,
  );

  it('counts what every later outage gave back, and nothing once the Owner has set the age', async () => {
    const middleWindow = { start: `${dayKey(14)}T03:00`, end: `${dayKey(12)}T03:00` };
    const named = {
      foal: await horse('Filly', dayKey(18), { createdAt: at(`${dayKey(18)}T12:00`) }),
      ageSet: await horse('Filly', dayKey(18), { createdAt: at(`${dayKey(18)}T12:00`) }),
    };
    const newest = await applyWindow(firstWindow);
    expect(bornOn(await reloadAll(named))).toEqual({ foal: dayKey(11), ageSet: dayKey(11) });
    // From here its birth date owes nothing to the newest outage.
    await setAge(named.ageSet, 7);

    // The oldest before the middle one: only the newest outage came after either.
    const oldest = await applyWindow(secondWindow);
    const middle = await applyWindow(middleWindow);

    expect(bornOn(await reloadAll(named))).toEqual({
      foal: dayKey(18 - 3 - 2 - 7),
      ageSet: dayKey(7),
    });
    await undo(middle.id);
    await undo(oldest.id);
    await undo(newest.id);
    expect(bornOn(await reloadAll(named))).toEqual({ foal: dayKey(18), ageSet: dayKey(7) });
  }, 120_000);

  it('after the Owner sets the age, counts only the days given back since, in either order', async () => {
    const middleWindow = { start: `${dayKey(14)}T03:00`, end: `${dayKey(12)}T03:00` };
    const foal = await horse('Filly', dayKey(18), { createdAt: at(`${dayKey(18)}T12:00`) });
    const born = async () => (await reload(foal.id)).dateOfBirth;
    const newest = await applyWindow(firstWindow);
    // The new birth date is inside the middle outage.
    await setAge(foal, 13);

    const middle = await applyWindow(middleWindow);
    expect(await born()).toBe(dayKey(12));
    // The new date is after the oldest outage, and the newest one's days must not move its dates on.
    const oldest = await applyWindow(secondWindow);
    expect(await born()).toBe(dayKey(12));
    await undo(oldest.id);
    await undo(middle.id);
    expect(await born()).toBe(dayKey(13));

    await anotherOwner();
    const oldestFirst = await applyWindow(secondWindow);
    const middleLast = await applyWindow(middleWindow);
    expect(await born()).toBe(dayKey(12));
    await undo(middleLast.id);
    await undo(oldestFirst.id);
    await undo(newest.id);
    expect(await born()).toBe(dayKey(13));
  }, 120_000);

  it('counts nothing from before a set age when an undone time-back fits between the two dates', async () => {
    const oldest = { start: `${dayKey(26)}T03:00`, end: `${dayKey(22)}T03:00` };
    const listed = { studStatus: 'At Public Stud', studFee: fee };
    const sire = await horse('Stallion', dayKey(35), { ...listed, createdAt: longAgo });
    const mare = await horse('Mare', dayKey(70), { userId: mareOwner.id });
    const request = await prisma.breedingRecord.create({
      data: {
        kind: 'privateStud',
        status: 'PENDING',
        fee,
        sireId: sire.id,
        damId: mare.id,
        mareOwnerId: mareOwner.id,
        stallionOwnerId: player.id,
        sireName: sire.name,
        damName: mare.name,
        mareOwnerName: 'mare owner',
        stallionOwnerName: 'stud owner',
      },
    });
    const first = await applyWindow({ start: `${dayKey(20)}T03:00`, end: `${dayKey(13)}T03:00` });
    const second = await applyWindow({ start: `${dayKey(12)}T03:00`, end: `${dayKey(5)}T03:00` });
    expect((await reload(sire.id)).dateOfBirth).toBe(dayKey(21));
    await undo(second.id);
    expect((await reload(sire.id)).dateOfBirth).toBe(dayKey(28));
    // Three years old: the very date the undone time-back had written.
    await setAge(sire, 21);
    const set = await reload(sire.id);
    expect(set).toEqual({ dateOfBirth: dayKey(21), age: 3, sex: 'Stallion', ...listed });

    // Born after the oldest outage, as the Owner has it: nothing to give back.
    const previewed = await preview(oldest);
    const last = await applyWindow(oldest);

    expect(counts(last.summary)).toEqual(previewed);
    expect(await reload(sire.id)).toEqual(set);
    expect(await prisma.breedingRecord.findUnique({ where: { id: request.id } })).toMatchObject({
      status: 'PENDING',
    });
    await undo(last.id);
    await undo(first.id);
    expect(await reload(sire.id)).toEqual(set);
  }, 120_000);

  it('leaves alone an age the Owner set to the very date a time-back wrote: not counted, not undone', async () => {
    const older = { start: `${dayKey(26)}T03:00`, end: `${dayKey(22)}T03:00` };
    const filly = await horse('Mare', dayKey(28), { createdAt: longAgo });
    const untouched = await horse('Mare', dayKey(28), { createdAt: longAgo });
    const newer = await applyWindow({ start: `${dayKey(20)}T03:00`, end: `${dayKey(13)}T03:00` });
    expect((await reload(filly.id)).dateOfBirth).toBe(dayKey(21));
    await setAge(filly, 21);
    await setAge(filly, 21);
    expect(
      await prisma.timeBackChange.count({
        where: { timeBackId: newer.id, rowId: String(filly.id), field: 'birthDateByOwner' },
      }),
    ).toBe(1);

    const last = await applyWindow(older);
    const born = async () => bornOn(await reloadAll({ filly, untouched }));
    expect(await born()).toEqual({ filly: dayKey(21), untouched: dayKey(17) });

    await undo(last.id);
    await undo(newer.id);
    expect(await born()).toEqual({ filly: dayKey(21), untouched: dayKey(28) });
    const { reverseSummary } = await prisma.timeBack.findUnique({ where: { id: newer.id } });
    for (const key of ['Horse.dateOfBirth', 'Horse.age']) {
      expect(reverseSummary.skippedRows[key]).toContain(String(filly.id));
      expect(reverseSummary.skippedRows[key]).not.toContain(String(untouched.id));
    }
  }, 120_000);

  it('still counts an earlier time-back when the one after it was undone out of order', async () => {
    const middleWindow = { start: `${dayKey(14)}T03:00`, end: `${dayKey(12)}T03:00` };
    const lastWindow = { start: `${dayKey(2)}T04:00`, end: `${dayKey(1)}T04:00` };
    const foal = await horse('Filly', dayKey(18), { createdAt: at(`${dayKey(18)}T12:00`) });
    const born = async () => (await reload(foal.id)).dateOfBirth;
    await applyWindow(firstWindow);
    const skipped = await applyWindow(lastWindow);
    const middle = await applyWindow(middleWindow);
    // The middle one moved the date since, so this undo leaves its day on it.
    await undo(skipped.id);
    expect(await born()).toBe(dayKey(8));

    // The later outages still standing gave 7 + 2 days, so the oldest one's dates move on by 9.
    await anotherOwner();
    const oldest = await applyWindow(secondWindow);
    expect(await born()).toBe(dayKey(6));
    await undo(oldest.id);
    expect(await born()).toBe(dayKey(8));
    await undo(middle.id);
  }, 120_000);

  it('counts a horse the older outage makes 20 again when the newer one was given back first', async () => {
    const older = { start: `${dayKey(172)}T03:00`, end: `${dayKey(162)}T03:00` };
    const newer = { start: `${dayKey(160)}T03:00`, end: `${dayKey(140)}T03:00` };
    const before = await preview(older);
    // 25 now: the newer outage's 20 days make it 22, the older one's 10 days then 20.
    const retired = await horse('Mare', dayKey(175), { createdAt: longAgo });
    const first = await applyWindow(newer);
    expect((await reload(retired.id)).age).toBe(22);

    const previewed = await preview(older);
    expect(previewed.unretired).toBe(before.unretired + 1);
    const second = await applyWindow(older);

    expect(counts(second.summary)).toEqual(previewed);
    expect(await reload(retired.id)).toMatchObject({ dateOfBirth: dayKey(145), age: 20 });
    await undo(second.id);
    await undo(first.id);
    expect(await reload(retired.id)).toMatchObject({ dateOfBirth: dayKey(175), age: 25 });
  }, 120_000);

  it('counts a horse born during the older outage that it makes 20 again', async () => {
    const older = { start: `${dayKey(160)}T03:00`, end: `${dayKey(150)}T03:00` };
    const newer = { start: `${dayKey(30)}T03:00`, end: `${dayKey(23)}T03:00` };
    const before = await preview(older);
    const mare = await horse('Mare', dayKey(155), { createdAt: new Date(`${dayKey(155)}T17:00:00.000Z`) });
    const first = await applyWindow(newer);
    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: dayKey(148), age: 21 });

    const previewed = await preview(older);
    expect(previewed.unretired).toBe(before.unretired + 1);
    const second = await applyWindow(older);

    expect(counts(second.summary)).toEqual(previewed);
    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: dayKey(143), age: 20 });
    await undo(second.id);
    await undo(first.id);
    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: dayKey(155), age: 22 });
  }, 120_000);

  it('saves the count of the horses it really moved when an age is set while it runs', async () => {
    const older = { start: `${dayKey(160)}T03:00`, end: `${dayKey(150)}T03:00` };
    const newer = { start: `${dayKey(30)}T03:00`, end: `${dayKey(23)}T03:00` };
    const mare = await horse('Mare', dayKey(154), { createdAt: new Date(`${dayKey(154)}T17:00:00.000Z`) });
    const first = await applyWindow(newer);
    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: dayKey(147), age: 21 });
    // Counted before the race: the mare is one of them (horses of earlier tests are the others).
    const previewed = await preview(older);
    const code = await freshCode(owner, device, 'timeBackApply');

    // The set age queues for the mare first, the time-back behind it; both go when she is let go.
    const [, applied] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${mare.id} FOR NO KEY UPDATE`,
      [
        () => post(`/api/v1/admin/horses/${mare.id}/set-age`, owner, { gameAge: 21 }, device),
        () => post(`${staffApi}/time-back/apply`, owner, { ...older, code }, device),
      ],
    );
    expect([applied.status, applied.body.message]).toEqual([200, undefined]);
    const second = applied.body.data;

    // With her age set after the newer outage, the older one has nothing to move.
    expect(await reload(mare.id)).toMatchObject({ dateOfBirth: dayKey(147), age: 21 });
    expect(counts(second.summary)).toEqual(added(previewed, { born: -1, listings: 0, declined: 0, unretired: -1 }));
    await undo(second.id);
    await undo(first.id);
  }, 120_000);

  it('counts apart the horses back below 21 that did not turn 21 during the outage', async () => {
    const before = await againCounts(firstWindow);
    // Born `born` days ago: it turned 21 `born - 147` days ago. The outage ended 2 days ago.
    const mare = born => horse('Mare', dayKey(born), { createdAt: longAgo });
    const inside = await mare(150);
    const endDay = await mare(149);
    await mare(148); // the day after the end
    await mare(147); // today
    await setAge(await mare(70), 147);

    const after = await againCounts(firstWindow);

    expect(after).toEqual({ all: before.all + 5, otherwise: before.otherwise + 3 });
    const applied = await applyWindow(firstWindow);
    expect(applied.summary.horsesUnretired).toBe(after.all);
    expect(await reloadAll({ inside, endDay })).toMatchObject({ inside: { age: 20 }, endDay: { age: 20 } });
    await undo(applied.id);
  }, 120_000);

  it('counts a birthday on the day after the start, not one on the start day, as turned during', async () => {
    // A past moment to read from, 23:30 Eastern on the outage's last day. 2 May 01:00 to
    // 12 May 23:00 is 11 game days, so a horse that turned 21 just inside goes back below 21.
    const window = { start: '2026-05-02T01:00', end: '2026-05-12T23:00' };
    const readAt = new Date('2026-05-13T03:30:00.000Z');
    const read = async () => {
      const { horsesUnretired, horsesUnretiredOtherwise } = await previewTimeBack(window, readAt);
      return { all: horsesUnretired, otherwise: horsesUnretiredOtherwise };
    };
    const before = await read();
    expect(before.otherwise).toEqual(expect.any(Number));
    await horse('Mare', '2025-12-06', { createdAt: inGameBeforeTheOutage }); // 21 on the start day: left alone
    await horse('Mare', '2025-12-07', { createdAt: inGameBeforeTheOutage }); // the day after
    await horse('Mare', '2025-12-16', { createdAt: inGameBeforeTheOutage }); // the end day

    expect(await read()).toEqual({ all: before.all + 2, otherwise: before.otherwise });
  }, 120_000);

  it('counts a horse born during the older outage apart: it turned 21 long after it', async () => {
    const older = { start: `${dayKey(160)}T03:00`, end: `${dayKey(150)}T03:00` };
    const newer = { start: `${dayKey(30)}T03:00`, end: `${dayKey(23)}T03:00` };
    const mare = await horse('Mare', dayKey(155), { createdAt: new Date(`${dayKey(155)}T17:00:00.000Z`) });
    const first = await applyWindow(newer);

    // Her own share: the count with her in it, less the count once she is young.
    const withHer = await againCounts(older);
    await prisma.horse.update({ where: { id: mare.id }, data: { dateOfBirth: new Date(dayKey(70)) } });
    const without = await againCounts(older);
    expect({ all: withHer.all - without.all, otherwise: withHer.otherwise - without.otherwise }).toEqual({
      all: 1,
      otherwise: 1,
    });
    await undo(first.id);
  }, 120_000);

  it('reads the arrival day on the Eastern calendar across both clock changes', async () => {
    // Born `born`, arrived at `arrived` (UTC). The comment gives the Eastern time.
    const arrivedAt = (born, arrived) => horse('Mare', born, { createdAt: new Date(arrived) });
    const spring = {
      // 7 March 23:30, before the clocks go forward: 4 days of the 11th remain.
      beforeChange: await arrivedAt('2026-01-15', '2026-03-08T04:30:00.000Z'),
      // 8 March 23:30, after: 3.
      afterChange: await arrivedAt('2026-01-15', '2026-03-09T03:30:00.000Z'),
    };
    const autumn = {
      // 31 October 23:30, before the clocks go back: 4 days to the 4th.
      beforeChange: await arrivedAt('2026-09-01', '2026-11-01T03:30:00.000Z'),
      // 1 November 23:30, after: 3.
      changeDay: await arrivedAt('2026-09-01', '2026-11-02T04:30:00.000Z'),
      // 2 November 23:30: 2.
      afterChange: await arrivedAt('2026-09-01', '2026-11-03T04:30:00.000Z'),
    };

    const march = await applyWindow({ start: '2026-03-06T22:00', end: '2026-03-11T03:00' });
    expect(bornOn(await reloadAll(spring))).toEqual({
      beforeChange: '2026-01-19',
      afterChange: '2026-01-18',
    });
    await undo(march.id);

    const november = await applyWindow({ start: '2026-10-30T22:00', end: '2026-11-04T03:00' });
    expect(bornOn(await reloadAll(autumn))).toEqual({
      beforeChange: '2026-09-05',
      changeDay: '2026-09-04',
      afterChange: '2026-09-03',
    });
    await undo(november.id);
  }, 120_000);
});
