/**
 * A time-back and the waits that began after the outage did (Equoria-p6lzp, owner ruling
 * Q-DESK-1198: only the days they were here). A wait begun before the outage gets the whole pause,
 * one begun during it the time from its start to the outage's end, one begun after it nothing.
 *
 * The outages run from noon to noon Eastern: the newest 6 to 4 days ago, the middle one 8 to 7,
 * the oldest 12 to 9.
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
const middle = outage(noon(8), noon(7));
const oldest = outage(noon(12), noon(9));

const plus = (date, ms) => new Date(date.getTime() + ms);
const from = (began, { E }) => E.getTime() - began.getTime();
// A Prisma Date is of another realm, which toEqual tells apart.
const iso = date => new Date(date).toISOString();

const roundIds = [];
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
  cleanup.add(() => prisma.hallOfFameRound.deleteMany({ where: { id: { in: roundIds } } }), 'rounds');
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

  /** One horse trained before, during, between or after each of the three outages, and what each gets. */
  const throughThree = () => {
    const began = {
      beforeAll: plus(oldest.S, -12 * hour),
      duringOldest: plus(oldest.S, day),
      afterOldest: plus(oldest.E, 6 * hour),
      duringMiddle: plus(middle.S, 9 * hour),
      afterMiddle: plus(middle.E, 6 * hour),
      duringNewest: plus(newest.S, day),
      afterAll: plus(newest.E, day),
    };
    const lost = (date, { S, E, pause }) => (date <= S ? pause : date >= E ? 0 : E.getTime() - date.getTime());
    const gives = (...outages) =>
      Object.fromEntries(
        Object.entries(began).map(([name, date]) => [name, outages.reduce((sum, given) => sum + lost(date, given), 0)]),
      );
    return { began, gives };
  };

  it.each([
    ['newest', 'oldest', 'middle'],
    ['oldest', 'middle', 'newest'],
    ['middle', 'newest', 'oldest'],
  ])(
    'three outages give the same time back in any order: %s, %s, %s',
    async (...order) => {
      const outages = { newest, middle, oldest };
      const { began, gives } = throughThree();
      const { named, gets } = await trainedAt(began);
      const states = [await trainingNow(named)];
      const applied = [];
      for (let given = 1; given <= order.length; given += 1) {
        applied.push(await applyAsPreviewed(outages[order[given - 1]], ['Horse.trainingCooldown']));
        const soFar = order.slice(0, given).map(name => outages[name]);
        states.push(await trainingNow(named));
        expect(states.at(-1)).toEqual(gets(gives(...soFar)));
      }
      while (applied.length > 0) {
        states.pop();
        await undo(applied.pop());
        expect(await trainingNow(named)).toEqual(states.at(-1));
      }
    },
    120_000,
  );

  it('counts days an undo had to leave in the wait, and none once the horse trains again', async () => {
    const { began, gives } = throughThree();
    // Near enough to the oldest outage's end that the newest's days, left in its wait, carry it past.
    began.lateInOldest = plus(oldest.E, -6 * hour);
    const { named, gets } = await trainedAt(began);
    const again = await trainedAt({ again: began.duringOldest });
    const first = await applyAsPreviewed(newest, ['Horse.trainingCooldown']);
    // Trained again since: its new wait began after every outage.
    const newWait = trainingEnds(plus(newest.E, 2 * day));
    await prisma.horse.update({
      where: { id: again.named.again.id },
      data: { trainingCooldown: newWait },
    });
    const second = await applyAsPreviewed(oldest, ['Horse.trainingCooldown']);
    // The oldest outage's time is on top of the newest's, so undoing the newest leaves those waits.
    await undo(first);
    const third = await applyAsPreviewed(middle, ['Horse.trainingCooldown']);

    const all = gives(newest, middle, oldest);
    const withoutNewest = gives(middle, oldest);
    const wentBack = ['afterOldest', 'duringMiddle', 'afterMiddle', 'duringNewest', 'afterAll'];
    expect(await trainingNow(named)).toEqual(
      gets({ ...all, ...Object.fromEntries(wentBack.map(name => [name, withoutNewest[name]])) }),
    );
    expect(await trainingNow(again.named)).toEqual({ again: iso(newWait) });
    await undo(third);
    await undo(second);
    expect(await trainingNow(again.named)).toEqual({ again: iso(newWait) });
  }, 120_000);

  // Codex, p6lzp-r1: the horse trained on 21 December, the outage of 10 to 20 December was given
  // back and undone, the horse trained on 31 December, then the outage of 23 to 30 December was
  // given back. A time-back applied before this rule moved a wait begun after its outage too.
  it.each([
    ['every horse', false],
    ['this horse and had to leave another', true],
  ])(
    'a change the undo put back for %s is not the beginning of a later wait that ends at the same millisecond',
    async (_whose, leavesAnother) => {
      const earlier = outage(noon(22), noon(12));
      const later = outage(noon(9), noon(2));
      const began = { horse: plus(earlier.E, day) };
      if (leavesAnother) {
        began.another = began.horse;
      }
      const { named, gets } = await trainedAt(began);
      const first = await apply(earlier);
      const movedBy = Object.fromEntries(Object.keys(named).map(name => [name, earlier.pause]));
      const moved = plus(trainingEnds(began.horse), earlier.pause);
      for (const { id } of Object.values(named)) {
        await prisma.timeBackChange.create({
          data: {
            timeBackId: first.id,
            tableName: 'horses',
            rowId: String(id),
            field: 'trainingCooldown',
            oldValue: iso(trainingEnds(began.horse)).slice(0, -1),
            newValue: iso(moved).slice(0, -1),
          },
        });
        await prisma.horse.update({ where: { id }, data: { trainingCooldown: moved } });
      }
      expect(await trainingNow(named)).toEqual(gets(movedBy));
      if (leavesAnother) {
        // No longer the value the time-back wrote, so the undo leaves it.
        await prisma.horse.update({
          where: { id: named.another.id },
          data: { trainingCooldown: plus(moved, hour) },
        });
      }
      await undo(first);
      const { reverseSummary } = await prisma.timeBack.findUnique({ where: { id: first.id } });
      expect(reverseSummary.skipped['Horse.trainingCooldown']).toBe(leavesAnother ? 1 : 0);
      expect((await trainingNow({ horse: named.horse })).horse).toBe(iso(trainingEnds(began.horse)));

      // Trained again after the later outage, a week before the very millisecond of `moved`.
      const again = plus(moved, -7 * day);
      expect(again.getTime()).toBeGreaterThan(later.E.getTime());
      await prisma.horse.update({
        where: { id: named.horse.id },
        data: { trainingCooldown: trainingEnds(again) },
      });
      await applyAsPreviewed(later, ['Horse.trainingCooldown']);
      expect((await trainingNow({ horse: named.horse })).horse).toBe(iso(trainingEnds(again)));
    },
    120_000,
  );

  // The undo lists at most 50 of the horses it left, so a horse missing from a full list may
  // still hold its days. With two days of the newest outage left in them, these waits look as if
  // they began during the middle outage; they began before it.
  it('counts the days an undo left in a wait, also for a horse its full list leaves out', async () => {
    const began = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`horse${index}`, plus(oldest.E, -6 * hour)]),
    );
    const { named, gets } = await trainedAt(began);
    const each = given => gets(Object.fromEntries(Object.keys(began).map(name => [name, given])));
    const first = await apply(newest);
    await apply(oldest);
    await undo(first);
    const { reverseSummary } = await prisma.timeBack.findUnique({ where: { id: first.id } });
    // These 51, and any horse of a test above whose wait the oldest outage moved as well.
    expect(reverseSummary.skipped['Horse.trainingCooldown']).toBeGreaterThanOrEqual(51);
    expect(reverseSummary.skippedRows['Horse.trainingCooldown']).toHaveLength(50);
    expect(await trainingNow(named)).toEqual(each(newest.pause + 6 * hour));

    await applyAsPreviewed(middle, ['Horse.trainingCooldown']);
    expect(await trainingNow(named)).toEqual(each(newest.pause + 6 * hour + middle.pause));
  }, 120_000);
});

/** Each row's `fields` now, as ISO text, by its label. */
async function datesNow(model, named, fields) {
  const found = {};
  for (const [name, { id }] of Object.entries(named)) {
    const row = await prisma[model].findUnique({ where: { id } });
    found[name] = fields.map(field => iso(row[field]));
  }
  return found;
}

describe('a time-back and the shows, votes and pennants begun later', () => {
  const { S, E, pause } = newest;
  const starts = {
    before: plus(S, -day),
    asItBegan: S,
    during: plus(S, 10 * hour),
    asItEnded: E,
    after: plus(E, day),
  };
  const lost = {
    before: pause,
    asItBegan: pause,
    during: E.getTime() - starts.during.getTime(),
    asItEnded: 0,
    after: 0,
  };

  it('moves the dates of a show by the time it was open during the outage or before', async () => {
    const closes = date => plus(date, 10 * day);
    const show = (openDate, closeDate, status = 'open') =>
      rows.show({ openDate, closeDate, runDate: plus(closeDate, hour), status });
    const named = { noOpenDate: await show(null, closes(starts.after)) };
    const expected = { noOpenDate: closes(starts.after).getTime() + pause };
    for (const [name, date] of Object.entries(starts)) {
      named[name] = await show(date, closes(date));
      expected[name] = closes(date).getTime() + lost[name];
    }
    named.finished = await show(starts.before, closes(starts.before), 'completed');
    expected.finished = closes(starts.before).getTime();
    const stored = await datesNow('show', named, ['openDate', 'closeDate', 'runDate']);

    const applied = await applyAsPreviewed(newest, ['Show.closeDate', 'Show.runDate']);

    expect(await datesNow('show', named, ['closeDate', 'runDate'])).toEqual(
      Object.fromEntries(Object.entries(expected).map(([name, close]) => [name, [iso(close), iso(close + hour)]])),
    );
    await undo(applied);
    expect(await datesNow('show', named, ['openDate', 'closeDate', 'runDate'])).toEqual(stored);
  }, 120_000);

  it('moves a club vote and a Hall of Fame round the same way, and one still to open whole', async () => {
    const leader = await rows.player();
    const club = await rows.club(leader.id);
    const ahead = new Date(now + day);
    const elections = {};
    const rounds = {};
    const expected = {};
    for (const [name, startsAt] of Object.entries({ ...starts, ahead })) {
      const data = { startsAt, endsAt: plus(startsAt, 10 * day) };
      const status = name === 'ahead' ? 'upcoming' : 'open';
      elections[name] = await prisma.clubElection.create({
        data: { ...data, clubId: club.id, position: 'president', status },
      });
      rounds[name] = await prisma.hallOfFameRound.create({ data });
      roundIds.push(rounds[name].id);
      const gets = name === 'ahead' ? pause : lost[name];
      // One opened during the outage opens as it ended; one open before it stays open.
      const opens = { during: E, ahead: plus(ahead, pause) }[name] ?? startsAt;
      expected[name] = [iso(opens), iso(plus(data.endsAt, gets))];
    }
    const both = ['startsAt', 'endsAt'];
    const read = async () => [
      await datesNow('clubElection', elections, both),
      await datesNow('hallOfFameRound', rounds, both),
    ];
    const stored = await read();

    const applied = await applyAsPreviewed(newest, [
      'ClubElection.startsAt',
      'ClubElection.endsAt',
      'HallOfFameRound.startsAt',
      'HallOfFameRound.endsAt',
    ]);

    expect(await read()).toEqual([expected, expected]);
    await undo(applied);
    expect(await read()).toEqual(stored);
  }, 120_000);

  // The first quarter of 2026 ended as 1 April began: its pennants could be made from then on.
  it.each([
    ['before the quarter was over', '2026-03-10T12:00', '2026-03-12T12:00', 0],
    ['across its last night', '2026-03-30T12:00', '2026-04-02T12:00', 36 * hour],
    ['after it was over', '2026-04-10T12:00', '2026-04-12T12:00', 48 * hour],
  ])(
    'gives the last day for pennants the time an outage %s took',
    async (_when, start, end, gets) => {
      const closesAt = new Date('2026-07-01T04:00:00.000Z');
      const named = {
        quarter: await rows.prestigeQuarter(null, '2026-Q1', {
          closesAt,
          namedAt: new Date('2026-04-01T14:00:00.000Z'),
        }),
      };
      const applied = await applyAsPreviewed(outage(start, end), ['ClubPrestigeQuarter.closesAt']);
      expect(await datesNow('clubPrestigeQuarter', named, ['closesAt'])).toEqual({
        quarter: [iso(plus(closesAt, gets))],
      });
      await undo(applied);
      expect(await datesNow('clubPrestigeQuarter', named, ['closesAt'])).toEqual({
        quarter: [iso(closesAt)],
      });
    },
    120_000,
  );
});
