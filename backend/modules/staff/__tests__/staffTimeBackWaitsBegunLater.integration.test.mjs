/**
 * A time-back and the waits that began after the outage did (Equoria-p6lzp, owner ruling
 * Q-DESK-1198: only the days they were here). A wait begun before the outage gets the whole pause,
 * one begun during it the time from its start to the outage's end, one begun after it nothing.
 *
 * The outage runs from noon to noon Eastern, 6 to 4 days ago.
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
import { schemaRows } from '../../../__tests__/helpers/schemaRows.mjs';
import { gameCalendarDate } from '../../../utils/gameTime.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { parseWindow, undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  createUserFactory,
  get,
  post,
  staffApi,
  startEmailCapture,
  stopEmailCapture,
} from './helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  freshCode,
  inGameBeforeTheOutage,
  restoreHold,
  snapshotHold,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbwaits');
const rows = schemaRows('TestFixture-tbwaits');
const hour = 3_600_000;
const day = 24 * hour;
const now = Date.now();

/** An outage by its Eastern wall times: the request's `body`, its two instants and its length. */
function outage(start, end) {
  const { start: S, end: E, pauseMs } = parseWindow({ start, end });
  return { body: { start, end }, S, E, pause: pauseMs };
}

/** Noon Eastern `days` days ago, as the time-back form sends it. */
const noon = days => `${gameCalendarDate(new Date(now), -days).toISOString().slice(0, 10)}T12:00`;
const newest = outage(noon(6), noon(4));

const plus = (date, ms) => new Date(date.getTime() + ms);
const from = (began, { E }) => E.getTime() - began.getTime();
// A Prisma Date is of another realm, which toEqual tells apart.
const iso = date => new Date(date).toISOString();

let holdBefore;
let owner;
let device;

const trainingEnds = began => plus(began, 7 * day);

/** A horse trained at `began`: it may train again exactly seven days later. */
const trained = began => rows.horse({ createdAt: inGameBeforeTheOutage, trainingCooldown: trainingEnds(began) });

/** When each horse of `named` may train again now. */
async function trainingNow(named) {
  const found = {};
  for (const [name, { id }] of Object.entries(named)) {
    const row = await prisma.horse.findUnique({ where: { id }, select: { trainingCooldown: true } });
    found[name] = iso(row.trainingCooldown);
  }
  return found;
}

/** Horses trained at each `began`, and `gets`: when each may train again after so much time back. */
async function trainedAt(began) {
  const named = {};
  for (const [name, date] of Object.entries(began)) {
    named[name] = await trained(date);
  }
  const gets = given =>
    Object.fromEntries(Object.entries(began).map(([name, date]) => [name, iso(plus(trainingEnds(date), given[name]))]));
  return { named, gets };
}

/** The fields' counts a preview shows now. */
async function preview({ body }) {
  const res = await get(`${staffApi}/time-back/preview?${new URLSearchParams(body)}`, owner, device);
  expect(res.status).toBe(200);
  return res.body.data.fields;
}

async function apply({ body }) {
  const code = await freshCode(owner, device, 'timeBackApply');
  const res = await post(`${staffApi}/time-back/apply`, owner, { ...body, code }, device);
  expect([res.status, res.body.message]).toEqual([200, undefined]);
  return res.body.data;
}

async function undo({ id }) {
  const code = await freshCode(owner, device, 'timeBackUndo');
  const res = await post(`${staffApi}/time-back/${id}/undo`, owner, { code }, device);
  expect([res.status, res.body.message]).toEqual([200, undefined]);
}

/** Apply after its preview, which must count the same rows for each of `keys`. */
async function applyAsPreviewed(given, keys) {
  const pick = fields => Object.fromEntries(keys.map(key => [key, fields[key]]));
  const previewed = pick(await preview(given));
  const applied = await apply(given);
  expect(pick(applied.summary.fields)).toEqual(previewed);
  return { id: applied.id, counts: previewed };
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
  cleanup.add(() => rows.cleanUp(), 'rows');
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
    if (open.length > 0) {
      owner = await makeUser('owner');
    }
    for (const { id } of open) {
      await requestFreshCode(owner, 'timeBackUndo');
      const proof = await checkFreshCode(owner, 'timeBackUndo', actionCodesFor(owner.email).at(-1));
      await undoTimeBack({ actor: owner, timeBackId: id, proof });
    }
  } finally {
    stopEmailCapture();
  }
}, 120_000);

// A new Owner each time: one person may ask for only a few codes a quarter hour.
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner');
  device = await checkIn(owner);
});

describe('a time-back and the wait to train again (Q-DESK-1198)', () => {
  it('gives a wait only the time it lost to the outage; preview, apply and undo agree', async () => {
    const { S, E, pause } = newest;
    const before = await preview(newest);
    const began = {
      over: plus(S, -8 * day),
      before: plus(S, -day),
      asItBegan: S,
      during: plus(S, 10 * hour),
      asItEnded: E,
      after: plus(E, day),
    };
    const { named, gets } = await trainedAt(began);
    const stored = await trainingNow(named);

    const applied = await applyAsPreviewed(newest, ['Horse.trainingCooldown']);

    expect(await trainingNow(named)).toEqual(
      gets({ over: 0, before: pause, asItBegan: pause, during: from(began.during, newest), asItEnded: 0, after: 0 }),
    );
    expect(applied.counts['Horse.trainingCooldown']).toBe(before['Horse.trainingCooldown'] + 3);
    await undo(applied);
    expect(await trainingNow(named)).toEqual(stored);
  }, 120_000);
});
