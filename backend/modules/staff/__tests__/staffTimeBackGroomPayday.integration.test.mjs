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

import { jest, describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals';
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
import logger from '../../../utils/logger.mjs';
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
import { holdConnections } from './helpers/holdConnections.mjs';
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

/** Every answer that asks for a second run says until when that finishes this payday. */
const untilTheWeekEnds = /only until its pay week ends, at midnight Eastern between Saturday and Sunday/;

const groomPaydayRoute = `${staffApi}/payroll/grooms/run`;
const owesThisWeek = { spent: 0, rows: ['missedInsufficientFunds'], marked: true };

const setMoney = money => prisma.user.update({ where: { id: player.id }, data: { money } });

/** The lock an undo holds. Queued behind a payday step, it is granted the moment that step ends. */
const undoHoldsBarrier = () =>
  openRowLockBarrier(barrierClient, tx => tx.$executeRaw`SELECT pg_advisory_xact_lock(${barrierKey}::bigint)`);

/** Holds up a groom's marking, which writes the player's notice. A payment writes none. */
const holdNotices = () =>
  openRowLockBarrier(barrierClient, tx => tx.$executeRaw`LOCK TABLE "Notification" IN SHARE MODE`);

const cancelStep = pid => barrierClient.$queryRaw`SELECT pg_cancel_backend(${pid}::int)`;

/**
 * Run the payday until a step of it queues behind `barrier`, queue an undo behind that step, end
 * the step (`endStep`, else by releasing the barrier), and answer what the payday answered while
 * the undo still held the nightly-job barrier.
 */
async function paydayCutOffByUndo(barrier, endStep = async () => {}) {
  let paying;
  let undoing;
  try {
    const sendPayday = await preparePost(groomPaydayRoute, owner, {}, device);
    paying = sendPayday().then(res => res);
    await waitForBlockedSessions(barrierClient, barrier.pid, 1);
    const [step] = await blockedSessionPids(barrierClient, barrier.pid);
    undoing = undoHoldsBarrier();
    await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    await endStep(step);
  } finally {
    await barrier.release();
  }
  const undo = await undoing;
  try {
    return await paying;
  } finally {
    await undo.release();
  }
}

/**
 * Run the payday for this suite's player with its one groom, and stop it between the payment that
 * fails and the marking of the groom: a lock on the grooms, queued behind the payment, is granted
 * the moment that ends. `meanwhile` runs in the transaction that holds it.
 */
async function paydayHeldBeforeMarking(groom, { endPayment = async () => {}, meanwhile, endMarking }) {
  const sendPayday = await preparePost(groomPaydayRoute, owner, {}, device);
  const barrier = await groomRowBarrier(groom);
  let paying;
  let holding;
  try {
    paying = sendPayday().then(res => res);
    await waitForBlockedSessions(barrierClient, barrier.pid, 1);
    const [payment] = await blockedSessionPids(barrierClient, barrier.pid);
    holding = openRowLockBarrier(barrierClient, async tx => {
      await tx.$executeRaw`LOCK TABLE "grooms" IN EXCLUSIVE MODE`;
      await meanwhile?.(tx);
    });
    await waitForBlockedSessions(barrierClient, barrier.pid, 2);
    await endPayment(payment);
  } finally {
    await barrier.release();
  }
  const held = await holding;
  try {
    await waitForBlockedSessions(barrierClient, held.pid, 1);
    if (endMarking) {
      const [marking] = await blockedSessionPids(barrierClient, held.pid);
      await endMarking(marking);
      // Answered while the grooms are still held, so the marking cannot have gone on.
      await paying;
    }
  } finally {
    await held.release();
  }
  return paying;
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
    const logged = jest.spyOn(logger, 'error');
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
    const withStack = logged.mock.calls.filter(
      ([message, details]) => String(message).includes('could not start') && /\n\s+at /.test(details?.stack),
    );
    expect(withStack).toHaveLength(1);

    // The same counts as every other answer. How many players were not reached is not known.
    const again = await post(groomPaydayRoute, owner, {}, device);
    expect(again.status).toBe(200);
    expect(Object.keys(paid.body.data ?? {}).sort()).toEqual(Object.keys(again.body.data).sort());
    expect(paid.body.data).toMatchObject({ processed: 0, successful: 0, totalAmount: 0, notReached: null });
    expect(paid.body.message).toMatch(untilTheWeekEnds);
  }, 120_000);

  it('does not say a player has paid whose only groom was let go before the payment', async () => {
    const { first, second } = await twoPlayersWithAGroom();
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: first.id } }), 'groom let go');
    const lettingGo = await openRowLockBarrier(barrierClient, tx =>
      tx.groom.update({ where: { id: first.id }, data: { userId: null } }),
    );
    const paid = await paydayCutOffByUndo(lettingGo);

    expect([paid.status, paid.body.data]).toMatchObject([503, { successful: 0, skipped: 1, notReached: 1 }]);
    expect(await prisma.groomSalaryPayment.count({ where: { groomId: first.id } })).toBe(0);
    expect(await outcomeFor(second)).toEqual(untouched);
    expect(paid.body.message).not.toMatch(/already paid/i);
    expect(paid.body.message).toMatch(/Skipped: 1\./);
  }, 120_000);

  it('says that a second run finishes this payday only until the pay week ends', async () => {
    const { first, second } = await twoPlayersWithAGroom();
    // The Sunday to come, so the engagement the first payment opens is older than the second week.
    const thisWeek = startOfGameWeek(new Date(now), 0).getTime();
    const sunday = startOfGameWeek(new Date(thisWeek + 7.5 * day), 0).getTime();
    const runAt = time =>
      registerGroomPayrollRun(() =>
        processWeeklySalaries(new Date(time), { userId: { in: [first.userId, second.userId] } }),
      );
    runAt(sunday - 60_000);
    const paid = await paydayCutOffByUndo(await groomRowBarrier(first));
    expect([paid.status, paid.body.data]).toMatchObject([503, { successful: 1, notReached: 1 }]);

    // Two minutes later a new week has begun: the first player pays for it too, and nobody has
    // collected the old week from the second.
    runAt(sunday + 60_000);
    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { successful: 2, skipped: 0 }]);
    const fee = hiredStaffFee(first);
    expect(await outcomeFor(first)).toEqual({ spent: 2 * fee, rows: ['paid', 'paid'], marked: false });
    expect(await outcomeFor(second)).toEqual(paidOnce(second));

    expect(paid.body.message).toMatch(untilTheWeekEnds);
    expect(paid.body.message).toMatch(/After that, a run collects for the new week, also from players who paid/);
    expect(paid.body.message).toMatch(/and older fees a player still owes/);
    // What becomes of the old week depends on the player, so nothing is promised about it.
    expect(paid.body.message).not.toMatch(/week-end check|no coins/);
    expect(paid.body.message).toMatch(/Nobody is charged twice for the same week/);
  }, 120_000);

  it('stops, and says so, when an undo keeps it from marking the groom of a player short of coins', async () => {
    const groom = await makeGroom();
    await setMoney(0);
    const paid = await paydayCutOffByUndo(await groomRowBarrier(groom));

    expect(await markOf('groom', groom.id)).toBeNull();
    expect([paid.status, paid.body.code]).toEqual([503, 'serviceBusy']);
    expect(paid.body.data).toMatchObject({ processed: 0, successful: 0, failed: 0, graced: 0, notReached: 1 });

    // Still short: the second press marks the groom.
    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { failed: 1, graced: 1, notReached: 0 }]);
    await setMoney(startingMoney);
    expect(await outcomeFor(groom)).toEqual(owesThisWeek);
  }, 120_000);

  it('counts a player as not reached when only some of their grooms were marked, then charges once', async () => {
    const first = await makeGroom();
    const second = await makeGroom();
    await setMoney(0);
    const paid = await paydayCutOffByUndo(await holdNotices());

    await setMoney(startingMoney);
    expect([await outcomeFor(first), await outcomeFor(second)]).toEqual([owesThisWeek, untouched]);
    expect([paid.status, paid.body.code]).toEqual([503, 'serviceBusy']);
    expect(paid.body.data).toMatchObject({ processed: 0, failed: 0, graced: 1, notReached: 1 });

    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { successful: 1, notReached: 0 }]);
    const third = await post(groomPaydayRoute, owner, {}, device);
    expect([third.status, third.body.data]).toMatchObject([200, { skipped: 1, totalAmount: 0 }]);
    const spent = hiredStaffFee(first) + hiredStaffFee(second);
    const firstAfter = await outcomeFor(first);
    expect({ ...firstAfter, rows: firstAfter.rows.sort() }).toEqual({
      spent,
      rows: ['arrearsSettled', 'paid'],
      marked: false,
    });
    expect(await outcomeFor(second)).toEqual({ spent, rows: ['paid'], marked: false });
  }, 120_000);

  it('stops, and says so, when an undo keeps it from writing down a payment that broke off', async () => {
    const groom = await makeGroom();
    const paid = await paydayCutOffByUndo(await groomRowBarrier(groom), cancelStep);

    expect(await outcomeFor(groom)).toEqual(untouched);
    expect([paid.status, paid.body.code]).toEqual([503, 'serviceBusy']);
    expect(paid.body.data).toMatchObject({ processed: 0, failed: 0, uncollected: 0, notReached: 1 });
    // A payment can be taken and only its confirmation lost, so the answer must not deny it.
    expect(paid.body.message).not.toMatch(/nothing was collected/);
    expect(paid.body.message).toMatch(/Not reached: 1;.*may not have been collected.*Nobody is charged twice/);

    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { successful: 1, notReached: 0 }]);
    expect(await outcomeFor(groom)).toEqual(paidOnce(groom));
  }, 120_000);

  it('goes on past a groom whose marking broke off, but does not answer "completed"', async () => {
    const { first, second } = await twoPlayersWithAGroom();
    await setMoney(0);
    const sendPayday = await preparePost(groomPaydayRoute, owner, {}, device);
    const barrier = await holdNotices();
    let paid;
    try {
      const paying = sendPayday().then(res => res);
      await waitForBlockedSessions(barrierClient, barrier.pid, 1);
      const [marking] = await blockedSessionPids(barrierClient, barrier.pid);
      await cancelStep(marking);
      paid = await paying;
    } finally {
      await barrier.release();
    }

    expect(await markOf('groom', first.id)).toBeNull();
    expect(await outcomeFor(second)).toEqual(paidOnce(second));
    expect([paid.status, paid.body.code]).toEqual([503, 'serviceBusy']);
    expect(paid.body.data).toMatchObject({ successful: 1, failed: 1, notReached: 0, notMarked: 1 });

    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { skipped: 1, graced: 1, notMarked: 0 }]);
    await setMoney(startingMoney);
    expect(await outcomeFor(first)).toEqual(owesThisWeek);
    expect(await outcomeFor(second)).toEqual(paidOnce(second));
  }, 120_000);

  it('does not count a groom let go before the marking as able to work unpaid', async () => {
    const groom = await makeGroom();
    cleanup.add(() => prisma.groom.deleteMany({ where: { id: groom.id } }), 'groom let go');
    await setMoney(0);
    const paid = await paydayHeldBeforeMarking(groom, {
      meanwhile: tx => tx.groom.update({ where: { id: groom.id }, data: { userId: null } }),
    });

    expect([paid.status, paid.body.data]).toMatchObject([200, { failed: 1, graced: 0, notReached: 0, notMarked: 0 }]);
    expect(await markOf('groom', groom.id)).toBeNull();
  }, 120_000);

  it('does not count a groom marked since an earlier week as able to work unpaid', async () => {
    const feeUnpaidSince = startOfGameWeek(new Date(now - 7 * day), 0);
    const groom = await makeGroom({ feeUnpaidSince });
    await setMoney(0);
    const paid = await paydayHeldBeforeMarking(groom, { endMarking: cancelStep });

    expect([paid.status, paid.body.data]).toMatchObject([200, { failed: 1, graced: 0, notReached: 0, notMarked: 0 }]);
    expect(await markOf('groom', groom.id)).toEqual(feeUnpaidSince);
  }, 120_000);

  it('counts a groom when the payment broke off and writing that down broke off too', async () => {
    const groom = await makeGroom();
    const paid = await paydayHeldBeforeMarking(groom, { endPayment: cancelStep, endMarking: cancelStep });

    expect(await outcomeFor(groom)).toEqual(untouched);
    expect([paid.status, paid.body.code]).toEqual([503, 'serviceBusy']);
    expect(paid.body.data).toMatchObject({ failed: 1, uncollected: 0, graced: 0, notReached: 0, notMarked: 1 });

    const again = await post(groomPaydayRoute, owner, {}, device);
    expect([again.status, again.body.data]).toMatchObject([200, { successful: 1, notMarked: 0 }]);
    expect(await outcomeFor(groom)).toEqual(paidOnce(groom));
  }, 120_000);

  it('logs the stack of a fault before a step starts, but not of a wait that ran out', async () => {
    const groom = await makeGroom();
    const sendFaulty = await preparePost(groomPaydayRoute, owner, {}, device);
    const sendBusy = await preparePost(groomPaydayRoute, owner, {}, device);
    const logged = jest.spyOn(logger, 'error');
    const stacks = () => logged.mock.calls.filter(([, details]) => /\n\s+at /.test(details?.stack)).length;
    const undo = await undoHoldsBarrier();
    const answers = [];
    const stacksAfter = [];
    try {
      const faulty = sendFaulty().then(res => res);
      await waitForBlockedSessions(barrierClient, undo.pid, 1);
      const [starting] = await blockedSessionPids(barrierClient, undo.pid);
      await cancelStep(starting);
      answers.push((await faulty).status);
      stacksAfter.push(stacks());
      answers.push((await sendBusy()).status);
      stacksAfter.push(stacks());
    } finally {
      await undo.release();
    }

    expect({ answers, stacksAfter }).toEqual({ answers: [503, 503], stacksAfter: [1, 1] });
    expect(await outcomeFor(groom)).toEqual(untouched);
  }, 120_000);
});
