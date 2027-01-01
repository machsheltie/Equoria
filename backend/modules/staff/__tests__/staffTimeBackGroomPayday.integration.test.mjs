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
 * player only: an unscoped run collects from every player in the shared database.
 *
 * Real HTTP, the Owner's real fresh codes, real DB, nothing mocked. Apply moves every matching
 * row in the database, so the time-back is undone (the afterEach undoes one a failed test left).
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the time-back apply route,
 * restoreHold, the jobs hold route, undoTimeBack over every player's rows.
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
  createBarrierClient,
  openRowLockBarrier,
  waitForBlockedSessions,
} from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { gameCalendarDate, gameDateKey, startOfGameWeek } from '../../../utils/gameTime.mjs';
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
let paydaysStarted;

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
  paydaysStarted = 0;
  const userId = player.id;
  registerGroomPayrollRun(() => {
    paydaysStarted += 1;
    return processWeeklySalaries(new Date(), { userId });
  });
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
    let open;
    const gate = new Promise(resolve => {
      open = resolve;
    });
    const holding = [];
    const held = Array.from({ length: getPoolConfig(process.env).connection_limit }, () => {
      let entered;
      holding.push(
        new Promise(resolve => {
          entered = resolve;
        }),
      );
      return prisma.$transaction(
        async tx => {
          await tx.$queryRaw`SELECT 1`;
          entered();
          await gate;
        },
        { maxWait: 20_000, timeout: 60_000 },
      );
    });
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
      await Promise.all(holding);
      await runGroomPayroll({ staff: { id: owner.id } }, res, error => {
        failure = error;
      });
    } finally {
      open();
      await Promise.all(held);
    }

    expect(failure).toBeNull();
    expect([answered.status, answered.body?.code]).toEqual([503, 'serviceBusy']);
    expect(paydaysStarted).toBe(0);
  }, 90_000);
});
