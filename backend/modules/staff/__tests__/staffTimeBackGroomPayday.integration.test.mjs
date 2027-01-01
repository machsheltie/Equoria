/**
 * The Owner's manual groom payday beside an undo of time given back (Equoria-8f5wr).
 *
 * An undo takes grooms in more than one pass: the unpaid marks first, and later the grooms of
 * the horses it makes 21 again. The payday takes all of a player's grooms in id order. Run
 * together, the undo could hold a later groom and want an earlier one the payday held. The
 * payday now waits for the undo behind the nightly-job barrier.
 *
 * The race is forced, not timed: another connection holds the rider the undo reaches between
 * its two groom passes. The payday is the Owner's real route, registered for this suite's own
 * players only: an unscoped run collects from every player in the shared database.
 *
 * Real HTTP, the Owner's real fresh codes, real DB, nothing mocked. Apply moves every matching
 * row in the database, so the time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route,
 * restoreHold, the jobs hold route, undoTimeBack over every player's rows, and LOCK TABLE on
 * the grooms.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
// Loading the app registers the real payday, which afterEach puts back.
import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import { getPoolConfig } from '../../../../packages/database/dbPoolConfig.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from '../../../__tests__/helpers/deleteUsersInLockOrder.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import {
  blockedSessionPids,
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDateKey, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { jobNameToLockKey } from '../../../utils/cronLock.mjs';
import { hiredStaffFee } from '../../../constants/staffLevels.mjs';
import { processWeeklySalaries } from '../../grooms/index.mjs';
import { runGroomPayroll } from '../controllers/staffPayrollController.mjs';
import { groomPayrollRun, registerGroomPayrollRun } from '../services/groomPayrollPort.mjs';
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
  restoreHold,
  snapshotHold,
  toMinute,
  inGameBeforeTheOutage,
} from './helpers/timeBackFixtures.mjs';

const cleanup = createCleanupTracker();
const { makeUser, createdUserIds } = createUserFactory('sttbpayday');
const day = 86_400_000;
const now = Date.now();
const startingMoney = 100_000;
const suiteStart = new Date(now);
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
let realPayday;

beforeAll(async () => {
  holdBefore = await snapshotHold();
  barrierClient = createBarrierClient();
  realPayday = groomPayrollRun();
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
    () =>
      prisma.cronRunLog.deleteMany({
        where: { jobName: 'payrollFailure', startedAt: { gte: suiteStart } },
      }),
    'payroll failures',
  );
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: scope() } }), 'notifications');
  cleanup.add(() => prisma.groomSalaryPayment.deleteMany({ where: { userId: scope() } }), 'groom pay');
  cleanup.add(() => prisma.groom.deleteMany({ where: { userId: scope() } }), 'grooms');
  cleanup.add(() => prisma.rider.deleteMany({ where: { userId: scope() } }), 'riders');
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

beforeEach(async () => {
  startEmailCapture();
  player = await makeUser('user', { money: startingMoney });
  const userId = player.id;
  registerGroomPayrollRun(() => processWeeklySalaries(new Date(), { userId }));
});

// Never leave a time-back applied, also when the test failed before its own undo.
afterEach(async () => {
  registerGroomPayrollRun(realPayday);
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

const makeGroom = extra =>
  prisma.groom.create({
    data: {
      name: `TestFixture-tbpayday-${uid()}`,
      personality: 'gentle',
      starLevel: 'rookie',
      startAge: 20,
      userId: player.id,
      ...extra,
    },
  });

/** A 21-year-old mare, whom the 28-day window makes 17. */
async function oldMare() {
  const made = await prisma.horse.create({
    data: await testHorseData(prisma, {
      name: `TestFixture-tbpayday-${uid()}`,
      userId: player.id,
      createdAt: inGameBeforeTheOutage,
      sex: 'Mare',
      age: 21,
      dateOfBirth: gameCalendarDate(new Date(now), -150),
    }),
  });
  horseIds.push(made.id);
  return made;
}

const barrierKey = jobNameToLockKey('nightlyJobBarrier');

/** The sessions of this database that hold the nightly-job barrier. */
const barrierHolders = async () =>
  (
    await barrierClient.$queryRaw`
      SELECT "pid" FROM pg_locks
      WHERE "locktype" = 'advisory' AND "granted" AND "objsubid" = 1
        AND "database" = (SELECT "oid" FROM pg_database WHERE "datname" = current_database())
        AND (("classid"::bigint << 32) | "objid"::bigint) = ${barrierKey}::bigint`
  ).map(row => row.pid);

/** Hold `count` of the app's own pooled connections, as jobs and requests do. */
function holdConnections(count) {
  let open;
  const gate = new Promise(resolve => {
    open = resolve;
  });
  const entered = [];
  const held = Array.from({ length: count }, () => {
    let enter;
    entered.push(
      new Promise(resolve => {
        enter = resolve;
      }),
    );
    return prisma.$transaction(
      async tx => {
        await tx.$queryRaw`SELECT 1`;
        enter();
        await gate;
      },
      { maxWait: 40_000, timeout: 60_000 },
    );
  });
  const ended = Promise.all(held);
  return {
    ready: Promise.race([Promise.all(entered), ended]),
    async release() {
      open();
      await ended;
    },
  };
}

const groomRowBarrier = groom =>
  openRowLockBarrier(barrierClient, tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groom.id} FOR UPDATE`);

/** What a payday did to one player's one groom. */
async function outcomeFor(groom) {
  const { money } = await prisma.user.findUnique({
    where: { id: groom.userId },
    select: { money: true },
  });
  const rows = await prisma.groomSalaryPayment.findMany({
    where: { groomId: groom.id },
    select: { status: true },
  });
  const marked = (await markOf('groom', groom.id)) !== null;
  return { spent: startingMoney - money, rows: rows.map(row => row.status), marked };
}
const untouched = { spent: 0, rows: [], marked: false };
const paidOnce = groom => ({ spent: hiredStaffFee(groom), rows: ['paid'], marked: false });

/** This suite's player and another, each with one groom; the payday reaches them in this order. */
async function twoPlayersWithAGroom() {
  const other = await makeUser('user', { money: startingMoney });
  const first = await makeGroom();
  const second = await makeGroom({ userId: other.id });
  registerGroomPayrollRun(() => processWeeklySalaries(new Date(), { userId: { in: [player.id, other.id] } }));
  return { first, second };
}

const markOf = async (model, id) =>
  (await prisma[model].findUnique({ where: { id }, select: { feeUnpaidSince: true } })).feeUnpaidSince;

describe("The Owner's groom payday beside an undo of time given back (Equoria-8f5wr)", () => {
  it('lets both finish, and pays every groom once', async () => {
    // A groom pay week starts on Sunday (groomPayWeek.mjs).
    const unpaidSince = startOfGameWeek(new Date(now - 14 * day), 0);
    const earlier = await makeGroom();
    const later = await makeGroom({ feeUnpaidSince: unpaidSince });
    const fee = hiredStaffFee(later);
    await prisma.groomSalaryPayment.create({
      data: {
        groomId: later.id,
        userId: player.id,
        amount: fee,
        paymentDate: unpaidSince,
        weekKey: gameDateKey(unpaidSince),
        paymentType: 'weeklySalary',
        status: 'missedInsufficientFunds',
      },
    });
    const rider = await prisma.rider.create({
      data: {
        firstName: 'TestFixture',
        lastName: `tbpayday-${uid()}`,
        personality: 'calm',
        userId: player.id,
        feeUnpaidSince: unpaidSince,
      },
    });
    const mare = await oldMare();

    const applyCode = await freshCode(owner, device, 'timeBackApply');
    const applied = await post(`${staffApi}/time-back/apply`, owner, { ...windowBody, code: applyCode }, device);
    expect([applied.status, applied.body.message]).toEqual([200, undefined]);
    expect((await markOf('groom', later.id)) > unpaidSince).toBe(true);
    expect((await markOf('rider', rider.id)) > unpaidSince).toBe(true);
    // The mare is under 21 again, so the earlier groom can be hers; the undo takes it back.
    const assigned = await post('/api/v1/groom-assignments', player, {
      groomId: earlier.id,
      horseId: mare.id,
    });
    expect([assigned.status, assigned.body.message]).toEqual([201, expect.any(String)]);

    const undoCode = await freshCode(owner, device, 'timeBackUndo');
    const sendUndo = await preparePost(
      `${staffApi}/time-back/${applied.body.data.id}/undo`,
      owner,
      { code: undoCode },
      device,
    );
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);

    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
    );
    let undoing;
    let paying;
    try {
      // The undo has put the later groom's mark back and waits for the rider.
      undoing = sendUndo().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      // The payday queues behind the undo.
      paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    } finally {
      await barrier.release();
    }
    const [undone, paid] = await Promise.all([undoing, paying]);

    expect({
      undo: [undone.status, undone.body.message],
      payday: [paid.status, paid.body.data?.errors],
    }).toEqual({ undo: [200, undefined], payday: [200, []] });
    expect(paid.body.data).toMatchObject({ successful: 1, failed: 0, totalAmount: 3 * fee });
    const rows = await prisma.groomSalaryPayment.findMany({
      where: { userId: player.id },
      select: { groomId: true, status: true, amount: true },
      orderBy: [{ groomId: 'asc' }, { status: 'asc' }],
    });
    expect(rows).toEqual([
      { groomId: earlier.id, status: 'paid', amount: fee },
      { groomId: later.id, status: 'arrearsSettled', amount: fee },
      { groomId: later.id, status: 'paid', amount: fee },
    ]);
    const { money } = await prisma.user.findUnique({
      where: { id: player.id },
      select: { money: true },
    });
    expect(money).toBe(startingMoney - 3 * fee);
    expect(await markOf('groom', later.id)).toBeNull();
    expect(await markOf('rider', rider.id)).toEqual(unpaidSince);
    expect(await prisma.groomAssignment.count({ where: { foalId: mare.id, isActive: true } })).toBe(0);
  }, 120_000);

  it('answers 503 and collects nothing when it cannot start', async () => {
    const groom = await makeGroom();
    const busy = holdConnections(getPoolConfig(process.env).connection_limit);
    const answered = {};
    const res = {
      status(code) {
        answered.status = code;
        return this;
      },
      json(body) {
        answered.body = body;
        return this;
      },
    };
    let failure = null;
    try {
      await busy.ready;
      await runGroomPayroll({ staff: { id: owner.id } }, res, error => {
        failure = error;
      });
    } finally {
      await busy.release();
    }

    expect(failure).toBeNull();
    expect([answered.status, answered.body?.code]).toEqual([503, 'serviceBusy']);
    expect(await outcomeFor(groom)).toEqual(untouched);
  }, 90_000);

  it('keeps an undo out of a payment under way, whatever other connection is lost', async () => {
    const groom = await makeGroom();
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    const barrier = await groomRowBarrier(groom);
    let paying;
    let undoCouldStart;
    try {
      paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      const [payment] = await blockedSessionPids(barrierClient, barrier.pid);
      const others = (await barrierHolders()).filter(pid => pid !== payment);
      for (const pid of others) {
        await barrierClient.$queryRaw`SELECT pg_terminate_backend(${pid}::int, 5000)`;
      }
      // How an undo asks for the barrier (jobHoldService.excludeJobRunsTx).
      const [{ taken }] =
        await barrierClient.$queryRaw`SELECT pg_try_advisory_xact_lock(${barrierKey}::bigint) AS taken`;
      undoCouldStart = taken;
    } finally {
      await barrier.release();
    }
    const paid = await paying;

    expect({ undoCouldStart, status: paid.status, errors: paid.body.data?.errors }).toEqual({
      undoCouldStart: false,
      status: 200,
      errors: [],
    });
    expect(await outcomeFor(groom)).toEqual(paidOnce(groom));
  }, 120_000);

  it('needs one database connection, so it pays beside two long jobs', async () => {
    const groom = await makeGroom();
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    const busy = holdConnections(getPoolConfig(process.env).connection_limit - 1);
    let paid;
    try {
      await busy.ready;
      paid = await sendPayday();
    } finally {
      await busy.release();
    }

    expect([paid.status, paid.body.data?.errors]).toEqual([200, []]);
    expect(await outcomeFor(groom)).toEqual(paidOnce(groom));
  }, 120_000);

  it('stops at a player it has no connection for, marks nobody unpaid, and says so', async () => {
    const { first, second } = await twoPlayersWithAGroom();
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    const barrier = await groomRowBarrier(first);
    let paying;
    let busy;
    try {
      paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      // All of the pool: the last of these waits for the first player's payment to end.
      busy = holdConnections(getPoolConfig(process.env).connection_limit);
    } finally {
      await barrier.release();
    }
    // The connections come back once the payday has answered, or else long after it gave up on one.
    let giveUp;
    await Promise.race([
      paying,
      new Promise(resolve => {
        giveUp = setTimeout(resolve, 20_000);
      }),
    ]);
    clearTimeout(giveUp);
    await busy.release();
    const paid = await paying;

    expect({
      first: await outcomeFor(first),
      second: await outcomeFor(second),
      answer: [paid.status, paid.body.code],
    }).toEqual({ first: paidOnce(first), second: untouched, answer: [503, 'serviceBusy'] });
    expect(paid.body.data).toMatchObject({ processed: 1, successful: 1, failed: 0, notReached: 1 });
    expect(paid.body.message).toMatch(/paid: 1\..*Not reached: 1;/);

    const again = await post(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { successful: 1, skipped: 1, notReached: 0 }]);
    expect(await outcomeFor(first)).toEqual(paidOnce(first));
    expect(await outcomeFor(second)).toEqual(paidOnce(second));
  }, 120_000);

  it('stops at a player whose turn an undo holds up too long, and marks nobody unpaid', async () => {
    const { first, second } = await twoPlayersWithAGroom();
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    const barrier = await groomRowBarrier(first);
    let paying;
    let undoing;
    try {
      paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      // The lock an undo holds, queued so that it gets it the moment the first payment ends.
      undoing = openRowLockBarrier(
        barrierClient,
        tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${barrierKey}::bigint)`,
      );
      await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    } finally {
      await barrier.release();
    }
    const undo = await undoing;
    let paid;
    try {
      paid = await paying;
    } finally {
      await undo.release();
    }

    expect({
      first: await outcomeFor(first),
      second: await outcomeFor(second),
      answer: [paid.status, paid.body.code],
    }).toEqual({ first: paidOnce(first), second: untouched, answer: [503, 'serviceBusy'] });
    expect(paid.body.data).toMatchObject({ successful: 1, failed: 0, notReached: 1 });
    const failures = await prisma.cronRunLog.count({
      where: {
        jobName: 'payrollFailure',
        startedAt: { gte: suiteStart },
        summary: { path: ['staffId'], equals: second.id },
      },
    });
    expect(failures).toBe(0);
  }, 120_000);

  it('answers 503, not "completed", when it cannot read whose grooms to pay', async () => {
    const groom = await makeGroom();
    const sendPayday = await preparePost(`${staffApi}/payroll/grooms/run`, owner, {}, device);
    const barrier = await openRowLockBarrier(
      barrierClient,
      tx => tx.$executeRaw`LOCK TABLE "grooms" IN ACCESS EXCLUSIVE MODE`,
    );
    let paying;
    try {
      paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      const [reading] = await blockedSessionPids(barrierClient, barrier.pid);
      await barrierClient.$queryRaw`SELECT pg_cancel_backend(${reading}::int)`;
      await paying;
    } finally {
      await barrier.release();
    }
    const paid = await paying;

    expect([paid.status, paid.body.success, paid.body.code]).toEqual([503, false, 'serviceBusy']);
    expect(await outcomeFor(groom)).toEqual(untouched);
  }, 120_000);
});
