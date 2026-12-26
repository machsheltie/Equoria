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

import { describe, it, expect, jest, beforeAll, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import * as grooms from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import * as riders from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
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
async function at(instant, work) {
  jest.useFakeTimers({ now: instant, doNotFake: realExceptDate });
  try {
    return await work();
  } finally {
    jest.useRealTimers();
  }
}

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
