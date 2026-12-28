/**
 * A player always has a full week to pay an unpaid groom or rider after the game's message, also
 * when the game was late sending it (owner ruling Q-DESK-1156 A, Equoria-y4oni). And what the job
 * records: no failure for staff let go while it runs, and one row for a failure that repeats.
 *
 * Real DB, real settlement, real Pay and let-go routes. Only the date is set: the weeks run in May
 * and June 2026, by a real run at each named moment. A Sunday without a run is a missed Sunday.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): the let-go races run the job for every player.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import * as grooms from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import * as riders from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { recordPayrollFailure, readPayrollFailures } from '../../modules/staff/services/payrollFailureLog.mjs';
import { subscribeUserEvents } from '../../services/eventBus.mjs';
import { atInstant as at } from '../helpers/atInstant.mjs';
import { createBarrierClient, openRowLockBarrier, waitForBlockedSessions } from '../helpers/rowLockBarrier.mjs';

const prefix = 'TestFixture-fullWeekToPay';
const groomSide = grooms.createGroomPayFixtures(prefix);
const riderSide = riders.createRiderPayFixtures(prefix);
const barrierClient = createBarrierClient();
const startedAt = new Date(Date.now() - 1000);
const minute = 60 * 1000;

/** Eastern midnight of day `day` (0 = Sunday) of pay week `n`; week 0 begins May 3, 2026. */
const dayStart = (n, day = 0) => startOfGameDayIndex(gameDayIndex(new Date('2026-05-03T12:00:00Z')) + 7 * n + day);
/** `hour`:`min` Eastern on that day (no clock change in these weeks). */
const time = (n, day, hour = 0, min = 0) => new Date(dayStart(n, day).getTime() + (hour * 60 + min) * minute);
const sunday = n => time(n, 0, 0, 7);
const key = n => gameDateKey(dayStart(n));
const saturday = n => gameDateKey(dayStart(n, 6));

beforeAll(async () => {
  // The game ran in every week a run here looks at, these and the ones just past.
  const ran = [
    ...Array.from({ length: 14 }, (_, i) => time(i - 6, 1, 12)),
    ...Array.from({ length: 7 }, (_, i) => grooms.dayOf(grooms.weeksAgo(i + 1), 1)),
  ];
  await prisma.cronRunLog.createMany({
    data: ran.map(run => ({ jobName: prefix, startedAt: run, finishedAt: run, status: 'success' })),
  });
});

afterAll(async () => {
  await prisma.cronRunLog.deleteMany({
    where: {
      OR: [
        { jobName: prefix },
        { jobName: { in: ['weeklySalaries', 'payrollFailure'] }, startedAt: { gte: startedAt } },
        { jobName: 'payrollFailure', startedAt: { gte: time(0, 0), lt: time(8, 0) } },
      ],
    },
  });
  await barrierClient.$disconnect();
  await riderSide.cleanup.run();
  await groomSide.cleanup.run();
}, 60000);

const kinds = {
  groom: {
    api: grooms,
    table: 'grooms',
    unpaidNotice: 'groomFeeUnpaid',
    leftNotice: 'groomReleased',
    missed: 'missedInsufficientFunds',
    make: (player, startedOn) => groomSide.makeGroom(player, { startedAt: startedOn }),
    row: grooms.groomRow,
    rows: grooms.payRows,
    hireBackPayload: (groom, payWeek, lastDayToPay) => ({
      groomId: groom.id,
      groomName: groom.name,
      weeklyFee: 100,
      payWeekStart: payWeek.toISOString(),
      canWork: false,
      graceWeeks: 1,
      lastDayToPay,
    }),
  },
  rider: {
    api: riders,
    table: 'riders',
    unpaidNotice: 'riderFeeUnpaid',
    leftNotice: 'riderReleased',
    missed: 'missed',
    make: (player, startedOn) => riderSide.makeRider(player, { hiredAt: startedOn, createdAt: startedOn }),
    row: riders.riderRow,
    rows: riders.payRows,
    hireBackPayload: (rider, payWeek, lastDayToPay) => ({
      riderId: rider.id,
      riderName: `${rider.firstName} ${rider.lastName}`,
      weeklyRate: 200,
      payWeekStart: payWeek.toISOString(),
      canRide: false,
      graceWeeks: 1,
      lastDayToPay,
    }),
  },
};

const makePlayer = money => groomSide.makePlayer(money);
const settle = (player, instant) =>
  at(instant, async () => {
    const report = await settleStaffPayWeeks(new Date(), { userId: player.id });
    expect(report.failed).toEqual([]);
  });
const noticesOf = player => prisma.notification.findMany({ where: { userId: player.id }, orderBy: { id: 'asc' } });
const typesOf = async player => (await noticesOf(player)).map(notice => notice.type);
const failuresOf = (staffType, staff) =>
  prisma.cronRunLog.findMany({
    where: {
      jobName: 'payrollFailure',
      AND: [
        { summary: { path: ['staffType'], equals: staffType } },
        { summary: { path: ['staffId'], equals: staff.id } },
      ],
    },
    orderBy: { id: 'asc' },
  });

describe.each(Object.keys(kinds))('a %s nobody pays', name => {
  const kind = kinds[name];
  /** Hired on the Wednesday before week 0. */
  const hire = async money => {
    const player = await makePlayer(money);
    return [player, await kind.make(player, time(-1, 3, 12))];
  };
  const onStaff = async staff => (await kind.row(staff)).userId !== null;
  const expectTold = async (player, unpaidWeek, lastDay) => {
    const [notice, ...others] = await noticesOf(player);
    expect(others).toEqual([]);
    expect(notice.type).toBe(kind.unpaidNotice);
    expect(notice.payload).toMatchObject({
      payWeekStart: dayStart(unpaidWeek).toISOString(),
      lastDayToPay: lastDay,
    });
  };

  it('told on the Sunday, as always: it has that week, and leaves the next Sunday', async () => {
    const [player, staff] = await hire();
    await settle(player, sunday(1));
    await expectTold(player, 0, saturday(1));
    await settle(player, time(1, 6, 23, 59));
    expect(await onStaff(staff)).toBe(true);
    await settle(player, sunday(2));
    expect(await onStaff(staff)).toBe(false);
    expect(await typesOf(player)).toEqual([kind.unpaidNotice, kind.leftNotice]);
  }, 60000);

  it.each([
    ['Sunday evening', 0, 20],
    ['Monday', 1, 9],
    ['Tuesday', 2, 0],
    ['Thursday', 4, 15],
    ['Saturday, minutes before the week ends', 6, 23],
  ])(
    'one Sunday missed, told on %s: it stays that Sunday and all the next week, then leaves',
    async (_label, day, hour) => {
      const [player, staff] = await hire();
      await settle(player, time(1, day, hour, 50));
      await expectTold(player, 0, saturday(2));

      await settle(player, sunday(2));
      await settle(player, time(2, 6, 23, 59));
      expect(await onStaff(staff)).toBe(true);
      expect(await kind.rows(player)).toEqual([
        [kind.missed, key(0)],
        [kind.missed, key(1)],
      ]);
      expect(await typesOf(player)).toEqual([kind.unpaidNotice]);

      await settle(player, sunday(3));
      expect(await onStaff(staff)).toBe(false);
      expect(await typesOf(player)).toEqual([kind.unpaidNotice, kind.leftNotice]);
      expect(await grooms.moneyOf(player)).toBe(1000);
    },
    60000,
  );

  it('two Sundays missed, told on a Wednesday: both weeks owed, one message, and the whole next week to pay', async () => {
    const [player, staff] = await hire();
    await settle(player, time(2, 3, 10));
    await expectTold(player, 0, saturday(3));
    expect(await kind.rows(player)).toEqual([
      [kind.missed, key(0)],
      [kind.missed, key(1)],
    ]);

    await settle(player, sunday(3));
    await settle(player, time(3, 6, 23, 59));
    expect(await onStaff(staff)).toBe(true);
    await settle(player, sunday(4));
    expect(await onStaff(staff)).toBe(false);
  }, 60000);

  it('one Sunday missed, told by the next Sunday job: it stays, and has that week to pay', async () => {
    const [player, staff] = await hire();
    await settle(player, sunday(2));
    await expectTold(player, 0, saturday(2));
    expect(await onStaff(staff)).toBe(true);
    await settle(player, time(2, 6, 23, 59));
    expect(await onStaff(staff)).toBe(true);
    await settle(player, sunday(3));
    expect(await onStaff(staff)).toBe(false);
  }, 60000);

  it('paid on the last day the message named: it stays, and every owed week is paid', async () => {
    const [player, staff] = await hire(2000);
    await settle(player, time(1, 4, 15));
    await expectTold(player, 0, saturday(2));
    await settle(player, sunday(2));

    const lastMinute = time(2, 6, 23, 58);
    expect((await at(lastMinute, () => kind.api.payLine(player, staff))).lastDayToPay).toBe(saturday(2));
    const paid = await at(lastMinute, () => kind.api.pay(player, staff));
    expect(paid.status).toBe(200);
    expect(paid.body.data.paid.amount).toBe(3 * kind.api.weekPrice);

    await settle(player, sunday(3));
    expect(await kind.row(staff)).toMatchObject({ userId: player.id, feeUnpaidSince: null });
    expect(await typesOf(player)).toEqual([kind.unpaidNotice]);
    expect(await at(sunday(3), () => kind.api.payLine(player, staff))).not.toHaveProperty('lastDayToPay');
  }, 60000);

  it('this week paid before the Sunday job looked: the message names the next Saturday, and it stays till then', async () => {
    const [player, staff] = await hire();
    expect((await at(time(1, 0, 0, 3), () => kind.api.pay(player, staff))).status).toBe(200);
    await settle(player, sunday(1));
    await expectTold(player, 0, saturday(2));
    await settle(player, sunday(2));
    expect(await onStaff(staff)).toBe(true);
    await settle(player, sunday(3));
    expect(await onStaff(staff)).toBe(false);
  }, 60000);

  it('one that cannot be settled fails every run, but is one row until the failure changes', async () => {
    const [player, staff] = await hire();
    const refuse = `refuseMark_${randomBytes(4).toString('hex')}`;
    const refuseWith = text =>
      prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION "${refuse}"() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION '${text}'; END $$ LANGUAGE plpgsql`);
    const failingRun = instant =>
      at(instant, async () => {
        const { failed } = await settleStaffPayWeeks(new Date(), { userId: player.id });
        expect(failed).toHaveLength(1);
      });
    await refuseWith('marking refused');
    try {
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "${refuse}" BEFORE UPDATE OF "feeUnpaidSince" ON "${kind.table}" FOR EACH ROW
        WHEN (OLD."id" = ${Number(staff.id)}) EXECUTE FUNCTION "${refuse}"()`);
      for (const day of [0, 1, 2, 3]) {
        await failingRun(time(1, day, 0, 17));
      }
      expect(await failuresOf(name, staff)).toHaveLength(1);
      await refuseWith('refused for another reason');
      await failingRun(time(1, 4, 0, 17));
      expect(await failuresOf(name, staff)).toHaveLength(2);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${refuse}" ON "${kind.table}"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${refuse}"()`);
    }
    // Settled at last, on the Friday: the week to pay starts with the message.
    await settle(player, time(1, 5, 0, 17));
    await expectTold(player, 0, saturday(2));
  }, 60000);

  it('let go between the job’s list and its turn: passed over, and no failure is recorded', async () => {
    const first = await kind.make(await makePlayer(), time(-1, 3, 12));
    const player = await makePlayer();
    const staff = await kind.make(player, time(-1, 3, 12));
    const { run, applyLock, lockKey } = cronJobRegistry.find(job => job.jobName === 'weeklySalaries');

    // The job has read everyone and waits for the first player's; the second lets theirs go.
    const barrier = await openRowLockBarrier(barrierClient, tx =>
      tx.$queryRawUnsafe(`SELECT "id" FROM "${kind.table}" WHERE "id" = ${Number(first.id)} FOR UPDATE`),
    );
    let job;
    try {
      job = cronJobService.runWithHeartbeat('weeklySalaries', () => run(cronJobService), { applyLock, lockKey });
      await waitForBlockedSessions(barrierClient, barrier.pid, 1, 15000);
      expect((await kind.api.letGo(player, staff)).status).toBe(200);
    } finally {
      await barrier.release();
    }
    await job;

    const [record] = await prisma.cronRunLog.findMany({
      where: { jobName: 'weeklySalaries' },
      orderBy: { id: 'desc' },
      take: 1,
    });
    expect(record.status).toBe('success');
    expect(await failuresOf(name, staff)).toEqual([]);
    expect(await onStaff(staff)).toBe(false);
    expect(await noticesOf(player)).toEqual([]);
    // The first player's was settled all the same.
    expect((await kind.row(first)).feeUnpaidSince).not.toBeNull();
  }, 60000);
});

describe('the owner’s own payday, short of coins', () => {
  it('does not send a groom away inside the week a late message gave', async () => {
    const player = await makePlayer(10);
    const groom = await groomSide.makeGroom(player, { startedAt: time(-1, 3, 12) });
    const payday = instant => at(instant, () => processWeeklySalaries(new Date(), { userId: player.id }));
    await settle(player, time(1, 4, 15));

    await payday(time(1, 5, 9));
    await settle(player, sunday(2));
    await payday(time(2, 5, 9));
    expect((await grooms.groomRow(groom)).userId).toBe(player.id);
    expect(await grooms.payRows(player)).toEqual([
      ['missedInsufficientFunds', key(0)],
      ['missedInsufficientFunds', key(1)],
      ['missedInsufficientFunds', key(2)],
    ]);

    await settle(player, sunday(3));
    expect((await grooms.groomRow(groom)).userId).toBeNull();
  }, 60000);
});

// Equoria-w3w36: letting go writes the owed week with no message, so hiring back someone still
// owed is when the player is told (Q-DESK-1156 A). Hired and let go by the real routes.
describe.each(Object.keys(kinds))('a %s let go owing and hired back', name => {
  const kind = kinds[name];
  /** In the pool. A groom is listed there once somebody has had and let go of it. */
  const waiting = async () => {
    if (name === 'rider') {
      return riderSide.makeRider();
    }
    const groom = await groomSide.makeGroom();
    await groomSide.engage(await makePlayer(), groom, time(-9, 3, 12), time(-8, 3, 12));
    return groom;
  };
  const onStaff = async staff => (await kind.row(staff)).userId !== null;
  const press = async (route, instant, player, staff) => {
    const { status } = await at(instant, () => kind.api[route](player, staff));
    if (route === 'hire' && status === 201) {
      // The hire's ledger row carries the database's clock, and the job corrects a rider's hire
      // date from it: date it as the hire, as it is in the game.
      await prisma.userTransaction.updateMany({
        where: { userId: player.id, category: { in: ['groomHire', 'riderHire'] }, createdAt: { gte: startedAt } },
        data: { createdAt: instant },
      });
    }
    return status;
  };
  /** Hired on the Wednesday before week 0. */
  const hired = async () => {
    const [player, staff] = [await makePlayer(), await waiting()];
    expect(await press('hire', time(-1, 3, 12), player, staff)).toBe(201);
    return [player, staff];
  };
  const nudgesOf = player => {
    const types = [];
    const stop = subscribeUserEvents(player.id, event => types.push(event.type));
    return { types, stop };
  };
  const histories = [
    ['let go on the Saturday of the unpaid week, before the Sunday run', time(0, 6, 12)],
    ['the Sunday run missed, let go and hired back on the Thursday', time(1, 4, 9)],
  ];

  it.each(histories)(
    '%s: it has the whole next week, then leaves',
    async (_label, letGoAt) => {
      const [player, staff] = await hired();
      expect(await press('letGo', letGoAt, player, staff)).toBe(200);
      expect(await press('hire', time(1, 4, 12), player, staff)).toBe(201);
      await settle(player, sunday(2));
      await settle(player, time(2, 6, 23, 59));
      expect(await onStaff(staff)).toBe(true);
      await settle(player, sunday(3));
      expect(await onStaff(staff)).toBe(false);
    },
    60000,
  );

  it.each(histories)(
    '%s: one message names the week and the last day to pay',
    async (_label, letGoAt) => {
      const [player, staff] = await hired();
      expect(await press('letGo', letGoAt, player, staff)).toBe(200);
      expect(await noticesOf(player)).toEqual([]);
      const nudges = nudgesOf(player);
      try {
        expect(await press('hire', time(1, 4, 12), player, staff)).toBe(201);
      } finally {
        nudges.stop();
      }
      const [notice, ...others] = await noticesOf(player);
      expect(others).toEqual([]);
      expect(notice.type).toBe(kind.unpaidNotice);
      expect(notice.payload).toEqual(kind.hireBackPayload(staff, dayStart(0), saturday(2)));
      expect(nudges.types).toEqual([kind.unpaidNotice]);
      await settle(player, sunday(2));
      expect(await typesOf(player)).toEqual([kind.unpaidNotice]);
    },
    60000,
  );

  it('hired back owing nothing: no message', async () => {
    const [player, staff] = await hired();
    expect((await at(time(0, 1, 12), () => kind.api.pay(player, staff))).status).toBe(200);
    expect(await press('letGo', time(0, 6, 12), player, staff)).toBe(200);
    expect(await press('hire', time(1, 4, 12), player, staff)).toBe(201);
    expect((await kind.row(staff)).feeUnpaidSince).toBeNull();
    expect(await noticesOf(player)).toEqual([]);
  }, 60000);

  it('a hire that fails or has to be retried leaves no message; the one that lands leaves one', async () => {
    const [player, staff] = await hired();
    expect(await press('letGo', time(0, 6, 12), player, staff)).toBe(200);
    // The hire's last steps include its ledger row: the database refuses it, after the debt is read.
    const refuse = `refuseHire_${randomBytes(4).toString('hex')}`;
    const refuseWith = errcode =>
      prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION "${refuse}"() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'hire refused' USING ERRCODE = '${errcode}'; END $$ LANGUAGE plpgsql`);
    const nudges = nudgesOf(player);
    try {
      await refuseWith('P0001');
      try {
        await prisma.$executeRawUnsafe(`
          CREATE TRIGGER "${refuse}" BEFORE INSERT ON "user_transactions" FOR EACH ROW
          WHEN (NEW."userId" = '${player.id}' AND NEW."category" IN ('groomHire', 'riderHire'))
          EXECUTE FUNCTION "${refuse}"()`);
        expect(await press('hire', time(1, 4, 10), player, staff)).toBe(500);
        // A serialization conflict: the player is told to try again.
        await refuseWith('40001');
        expect(await press('hire', time(1, 4, 11), player, staff)).toBe(503);
      } finally {
        await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${refuse}" ON "user_transactions"`);
        await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${refuse}"()`);
      }
      expect(await noticesOf(player)).toEqual([]);
      expect(nudges.types).toEqual([]);
      expect(await onStaff(staff)).toBe(false);

      expect(await press('hire', time(1, 4, 12), player, staff)).toBe(201);
    } finally {
      nudges.stop();
    }
    expect(await typesOf(player)).toEqual([kind.unpaidNotice]);
    expect(nudges.types).toEqual([kind.unpaidNotice]);
  }, 60000);

  it('a hire the database refuses at commit leaves no message and sends no nudge', async () => {
    const [player, staff] = await hired();
    expect(await press('letGo', time(0, 6, 12), player, staff)).toBe(200);
    // Deferred to the commit: every statement of the hire has run, the debt's message among them.
    const refuse = `refuseHireCommit_${randomBytes(4).toString('hex')}`;
    const nudges = nudgesOf(player);
    try {
      try {
        await prisma.$executeRawUnsafe(`
          CREATE FUNCTION "${refuse}"() RETURNS trigger AS $$
          BEGIN RAISE EXCEPTION 'hire refused at commit'; END $$ LANGUAGE plpgsql`);
        await prisma.$executeRawUnsafe(`
          CREATE CONSTRAINT TRIGGER "${refuse}" AFTER INSERT ON "user_transactions"
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
          WHEN (NEW."userId" = '${player.id}' AND NEW."category" IN ('groomHire', 'riderHire'))
          EXECUTE FUNCTION "${refuse}"()`);
        expect(await press('hire', time(1, 4, 10), player, staff)).toBe(500);
      } finally {
        await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${refuse}" ON "user_transactions"`);
        await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${refuse}"()`);
      }
      expect(nudges.types).toEqual([]);
      expect(await noticesOf(player)).toEqual([]);
      expect(await onStaff(staff)).toBe(false);
    } finally {
      nudges.stop();
    }
  }, 60000);
});

// Equoria-w3w36: a fix that did not work must not look as if it did.
describe.each(Object.keys(kinds))('the failure record of a %s', name => {
  const weekStart = dayStart(0);
  const staffId = 2_000_000_000 + randomBytes(3).readUIntBE(0, 3);
  const record = (message, once = true) =>
    recordPayrollFailure({
      staffType: name,
      staffId,
      source: 'weeklySettlement',
      weekStart,
      weekKey: key(0),
      error: new Error(message),
      once,
    });
  const onFile = async () => (await readPayrollFailures(name, staffId)).map(row => row.commitSha).reverse();
  const savedCommitSha = process.env.RAILWAY_GIT_COMMIT_SHA;

  afterAll(async () => {
    if (savedCommitSha === undefined) {
      delete process.env.RAILWAY_GIT_COMMIT_SHA;
    } else {
      process.env.RAILWAY_GIT_COMMIT_SHA = savedCommitSha;
    }
    await prisma.cronRunLog.deleteMany({
      where: { jobName: 'payrollFailure', summary: { path: ['staffId'], equals: staffId } },
    });
  });

  it('is one row per version of the game, also when the error text counts something', async () => {
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
    await record('the timeout was 5000 ms, however 5012 ms passed');
    await record('the timeout was 5000 ms, however 6934 ms passed');
    expect(await onFile()).toEqual([null]);

    process.env.RAILWAY_GIT_COMMIT_SHA = 'aaaa000000000000000000000000000000000001';
    await record('the timeout was 5000 ms, however 5012 ms passed');
    await record('the timeout was 5000 ms, however 7001 ms passed');
    expect(await onFile()).toEqual([null, 'aaaa000000000000000000000000000000000001']);

    process.env.RAILWAY_GIT_COMMIT_SHA = 'bbbb000000000000000000000000000000000002';
    await record('the timeout was 5000 ms, however 5012 ms passed');
    await record('the connection was lost');
    expect(await onFile()).toEqual([
      null,
      'aaaa000000000000000000000000000000000001',
      'bbbb000000000000000000000000000000000002',
      'bbbb000000000000000000000000000000000002',
    ]);
  }, 60000);
});

// Equoria-w3w36: one row is one failure. Ids and times are not what failed; codes and words are.
describe('what makes two payroll failures one', () => {
  const newStaffId = () => 2_000_000_000 + randomBytes(3).readUIntBE(0, 3);
  /** The messages on file after each of these failed, in turn, for one groom. */
  const onFileAfter = async messages => {
    const staffId = newStaffId();
    for (const message of messages) {
      await recordPayrollFailure({
        staffType: 'groom',
        staffId,
        source: 'weeklySettlement',
        weekStart: dayStart(0),
        weekKey: key(0),
        error: new Error(message),
        once: true,
      });
    }
    return (await readPayrollFailures('groom', staffId)).map(row => row.message).reverse();
  };

  it.each([
    ['an error code in a name', 'Database error P2002', 'Database error P2003'],
    ['a database code given as one', 'Raw query failed. Code: `23505`.', 'Raw query failed. Code: `23503`.'],
    ['a quoted database code', 'PostgresError { code: "40001" }', 'PostgresError { code: "57014" }'],
    ['a database code with a letter', 'transaction failed: 40P01', 'transaction failed: 23P01'],
  ])(
    '%s tells them apart',
    async (_label, first, second) => {
      expect(await onFileAfter([first, second])).toEqual([first, second]);
    },
    60000,
  );

  it('messages that differ only past what is shown are two, and each is one', async () => {
    const start = 'the pay could not be settled. '.repeat(80);
    const shown = start.slice(0, 2000);
    const [first, second] = [`${start}The groom is missing.`, `${start}The player is missing.`];
    expect(await onFileAfter([first, second, first, second])).toEqual([shown, shown]);
  }, 60000);

  it('ids and times do not tell them apart', async () => {
    const report = (id, userId, stamp, passed) =>
      `Rider ${id} of user ${userId} not settled at ${stamp}: timeout 5000ms, ${passed} ms passed`;
    const first = report(4471, '3f9a1c2b-7d4e-4a10-9b3c-1234567890ab', '2026-06-01T04:00:00.123Z', 5012);
    const second = report(9, 'c04be77d-1a2f-4c9e-8d55-0fedcba98765', '2026-06-02T23:59:59-04:00', 6934);
    expect(await onFileAfter([first, second])).toEqual([first]);
  }, 60000);
});
