/**
 * Two deadlocks of a time-back with an action that needs one of its rows late (Equoria-qtkfo).
 *
 * Undo against letting a rider go. The undo moves one clock at a time, so a horse with two moved
 * clocks is updated twice, and from the second time on PostgreSQL checks all its foreign keys
 * again: it needs the dam's row too. A dam the time-back recorded nothing of was not held, so the
 * letting go could hold her and wait for the foal. The undo now holds the parents of its horses
 * with them, in one pass, lowest id first.
 *
 * Apply against the Owner's reply to a ticket. Saving the reply holds the Owner's account (its
 * author), and then it took the filer's. The apply takes accounts lowest id first, so a filer
 * whose id sorts before the Owner's came first there. The reply now takes both accounts in that
 * same order, before it writes.
 *
 * The order is forced, not timed: another transaction holds the row both are after, and each
 * request is sent once the one before it waits for that row.
 *
 * Real HTTP, the Owner's real fresh codes, real DB. No mocks. Apply moves every matching row in
 * the database, so each time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route, restoreHold,
 * the jobs hold route, undoTimeBack over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import app from '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fetchCsrf } from '../../../tests/helpers/csrfHelper.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { gameCalendarDate, gameDayIndex, startOfGameDayIndex, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { checkFreshCode, requestFreshCode } from '../services/staffFreshCodeService.mjs';
import { undoTimeBack } from '../services/timeBackService.mjs';
import {
  checkIn,
  cookiesFor,
  createUserFactory,
  ORIGIN,
  post,
  preparePost,
  raceUnderLock,
  removeTicketEmails,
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
const { makeUser, createdUserIds } = createUserFactory('sttblate');
const hour = 3_600_000;
const day = 24 * hour;
const now = Date.now();
const horseIds = [];
const riderIds = [];

let holdBefore;
let owner;
let device;
let breed;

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
  cleanup.add(() => removeTicketEmails({ filedById: scope() }), 'ticket emails');
  cleanup.add(() => prisma.staffTicket.deleteMany({ where: { filedById: scope() } }), 'tickets');
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.userTransaction.deleteMany({ where: { userId: scope() } }), 'ledger rows');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'rider assignments');
  // The foals before their dams.
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds }, damId: { not: null } } }), 'foals');
  cleanup.add(() => prisma.horse.deleteMany({ where: { id: { in: horseIds } } }), 'horses');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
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
}, 120_000);

afterAll(() => cleanup.run(), 120_000);

// A new Owner each time: one person may ask for only a few codes an hour. The Owner's id sorts
// after every filer's here (they start with 0).
beforeEach(async () => {
  startEmailCapture();
  owner = await makeUser('owner', { id: `f${randomUUID().slice(1)}` });
  device = await checkIn(owner);
  // Apply needs the nightly jobs held.
  expect((await post(`${staffApi}/jobs/hold`, owner, {}, device)).status).toBe(200);
}, 60_000);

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
  await restoreHold(holdBefore);
}, 120_000);

/** The outage as the time-back form sends it. */
const windowOf = (start, end) => ({
  start: easternWall(start),
  startOccurrence: 'first',
  end: easternWall(end),
  endOccurrence: 'second',
});

async function prepareApply(window) {
  const code = await freshCode(owner, device, 'timeBackApply');
  return preparePost(`${staffApi}/time-back/apply`, owner, { ...window, code }, device);
}

const answerOf = ({ status, body }) => [status, body.message];

describe('the undo of a time-back while a rider of a foal and its dam is let go (Equoria-qtkfo)', () => {
  const longAgo = new Date(now - 10 * day);

  /** An adult mare in the game before the outage, with no clock from before it but those given. */
  async function mare(player, extra = {}) {
    const made = await prisma.horse.create({
      data: await testHorseData(prisma, {
        ...fixtureColor(),
        name: `TestFixture-tblate-${uid()}`,
        userId: player.id,
        createdAt: inGameBeforeTheOutage,
        sex: 'Mare',
        age: 10,
        dateOfBirth: gameCalendarDate(new Date(now), -70),
        breedId: breed.id,
        healthStatus: 'Good',
        lastFedDate: new Date(now),
        ...extra,
      }),
    });
    horseIds.push(made.id);
    return made;
  }

  it('a foal with two moved clocks and a dam with none: both finish', async () => {
    const player = await makeUser('user');
    const dam = await mare(player);
    const foal = await mare(player, { damId: dam.id, lastGroomed: longAgo, lastShod: longAgo });
    const later = await mare(player, { lastGroomed: longAgo });
    expect(dam.id).toBeLessThan(foal.id); // so the letting go takes the dam first
    expect(foal.id).toBeLessThan(later.id); // so the undo holds the foal while it waits for this one
    const rider = await prisma.rider.create({
      data: {
        firstName: 'TestFixture',
        lastName: `tblate-${uid()}`,
        personality: 'calm',
        userId: player.id,
        startAge: 20,
      },
    });
    riderIds.push(rider.id);
    for (const horseId of [dam.id, foal.id]) {
      await prisma.riderAssignment.create({ data: { riderId: rider.id, horseId, userId: player.id } });
    }

    // Under a day, so no birth date moves.
    const start = toMinute(now - 2 * day);
    const applied = await (await prepareApply(windowOf(start, new Date(start.getTime() + 6 * hour))))();
    expect(answerOf(applied)).toEqual([200, undefined]);
    const timeBackId = applied.body.data.id;
    const moved = ({ id }) =>
      prisma.timeBackChange.count({ where: { timeBackId, tableName: 'horses', rowId: String(id) } });
    expect([await moved(dam), await moved(foal), await moved(later)]).toEqual([0, 2, 1]);

    const code = await freshCode(owner, device, 'timeBackUndo');
    const sendUndo = await preparePost(`${staffApi}/time-back/${timeBackId}/undo`, owner, { code }, device);
    const csrf = await fetchCsrf(app, { origin: ORIGIN, extraCookies: cookiesFor(player) });
    const letGo = () =>
      request(app)
        .delete(`/api/v1/riders/${rider.id}/dismiss`)
        .set('Origin', ORIGIN)
        .set('Cookie', csrf.cookieHeader)
        .set('X-CSRF-Token', csrf.csrfToken)
        .send({});

    const [undone, left] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT "id" FROM "horses" WHERE "id" = ${later.id} FOR NO KEY UPDATE`,
      [sendUndo, letGo],
    );

    expect({ undo: answerOf(undone), leaving: answerOf(left) }).toEqual({
      undo: [200, undefined],
      leaving: [200, expect.anything()],
    });
    const after = await prisma.horse.findUniqueOrThrow({ where: { id: foal.id } });
    expect([after.lastGroomed, after.lastShod, after.damId]).toEqual([longAgo, longAgo, dam.id]);
    expect(await prisma.riderAssignment.count({ where: { riderId: rider.id, isActive: true } })).toBe(0);
  }, 120_000);
});

describe("the Owner's reply to a ticket while the Owner applies a time-back (Equoria-qtkfo)", () => {
  // A whole bank week well back, clear of the other time-back suites' windows.
  const thisWeek = gameDayIndex(startOfGameWeek(new Date(), 0));
  const week = { start: startOfGameDayIndex(thisWeek - 77), end: startOfGameDayIndex(thisWeek - 70) };

  it('a filer who is owed that week and sorts before the Owner: both finish', async () => {
    const filer = await makeUser('moderator', {
      id: `0${randomUUID().slice(1)}`,
      createdAt: new Date(week.start.getTime() - day),
    });
    const ticket = await prisma.staffTicket.create({
      data: {
        filedById: filer.id,
        targetType: 'user',
        targetId: filer.id,
        category: 'Needs the admin',
        note: 'A moderator report',
      },
    });
    const body = `Looking into it ${uid()}`;
    const sendApply = await prepareApply(windowOf(week.start, week.end));
    const sendReply = await preparePost(`${staffApi}/tickets/${ticket.id}/replies`, owner, { body }, device);

    const [applied, replied] = await raceUnderLock(
      tx => tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${filer.id} FOR NO KEY UPDATE`,
      [sendApply, sendReply],
    );

    expect({ apply: answerOf(applied), reply: answerOf(replied) }).toEqual({
      apply: [200, undefined],
      reply: [201, undefined],
    });
    const { settings } = await prisma.user.findUniqueOrThrow({ where: { id: filer.id } });
    expect(settings.owedWeeklyClaims).toEqual([
      { timeBackId: applied.body.data.id, weekStart: week.start.toISOString() },
    ]);
    const replies = await prisma.staffTicketReply.findMany({ where: { ticketId: ticket.id } });
    expect(replies.map(r => [r.authorId, r.body])).toEqual([[owner.id, body]]);
    expect(await prisma.notification.count({ where: { userId: filer.id, type: 'staffTicketUpdate' } })).toBe(1);
  }, 120_000);
});
