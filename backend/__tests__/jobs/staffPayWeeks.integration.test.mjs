/**
 * Unpaid weeks count even when the server missed a Sunday (Equoria-82zoc), with a full week to pay
 * after the message (Q-DESK-1156 A), and a failed pass is recorded and made up (Equoria-qpqb3).
 *
 * Real DB, real scheduled jobs through the real cron service, real hire dates and pay rows, real
 * Pay Groom and Pay Rider routes. The staff here were on the job from long ago or from a named
 * week, and nothing settled those weeks: that is what a missed Sunday leaves behind. A pass is
 * made to fail by the database itself: one row whose date the server cannot read, or one update
 * the database refuses.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): the jobs settle every player's staff.
 *
 * @gameWideLock exclusive
 */

import { describe, it, expect, afterAll } from '@jest/globals';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import prisma from '../../../packages/database/prismaClient.mjs';
import cronJobService from '../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../services/jobs/index.mjs';
import { payWeeksLookedAt, settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { gameDateKey, startOfGameWeek } from '../../utils/gameTime.mjs';
import { atInstant } from '../helpers/atInstant.mjs';
import * as grooms from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import * as riders from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { riderNewcomerWhere } from '../../modules/riders/services/riderPoolNewcomers.mjs';

const { dayOf, ended, keyOf, moneyOf, thisWeek, weeksAgo } = grooms;
const prefix = 'TestFixture-staffPayWeeks';
const groomSide = grooms.createGroomPayFixtures(prefix);
const riderSide = riders.createRiderPayFixtures(prefix);
const weekMs = 7 * 24 * 60 * 60 * 1000;
const startedAt = new Date(Date.now() - 1000);
const timeBackIds = [];
const gameRanJob = `${prefix}-gameRan`;
/** The record a running game leaves: one scheduled run at `at`. */
const gameRan = at =>
  prisma.cronRunLog.create({ data: { jobName: gameRanJob, startedAt: at, finishedAt: at, status: 'success' } });
afterAll(async () => {
  await prisma.timeBack.deleteMany({ where: { id: { in: timeBackIds } } });
  await prisma.cronRunLog.deleteMany({
    where: {
      jobName: { in: ['weeklySalaries', 'staffPayCatchUp', 'payrollFailure'] },
      startedAt: { gte: startedAt },
    },
  });
  await prisma.cronRunLog.deleteMany({ where: { jobName: gameRanJob } });
  // The servers this suite starts fill the riders-for-hire pool.
  await prisma.rider.deleteMany({ where: riderNewcomerWhere });
  await riderSide.cleanup.run();
  await groomSide.cleanup.run();
}, 60000);

/** One scheduled run, exactly as the scheduler makes it. Rejects when the run failed. */
const runJob = jobName => {
  const { run, applyLock, lockKey } = cronJobRegistry.find(job => job.jobName === jobName);
  return cronJobService.runWithHeartbeat(jobName, () => run(cronJobService), { applyLock, lockKey });
};
const sundayJob = () => runJob('weeklySalaries');
const dailyJob = () => runJob('staffPayCatchUp');
const lastRun = jobName => prisma.cronRunLog.findFirst({ where: { jobName }, orderBy: { id: 'desc' } });

/**
 * One real server process, in production mode as on the live site, on this suite's database: it
 * starts, its staff pay run is recorded, and it is stopped.
 */
async function startServerOnce() {
  const { JEST_WORKER_ID: _worker, ...env } = process.env;
  const secret = () => `${randomBytes(48).toString('base64url')}aA1!`;
  const since = (await lastRun('staffPayCatchUp'))?.id ?? 0;
  const child = spawn(process.execPath, ['--max-old-space-size=512', 'backend/server.mjs'], {
    cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'),
    env: {
      ...env,
      NODE_ENV: 'production',
      PORT: '0',
      JWT_SECRET: secret(),
      JWT_REFRESH_SECRET: secret(),
      ALLOWED_ORIGINS: 'https://example.com',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => {
      output += chunk;
    });
  }
  const exited = once(child, 'exit');
  try {
    const deadline = Date.now() + 60000;
    for (;;) {
      const run = await lastRun('staffPayCatchUp');
      if (run && run.id > since) {
        expect(run.status).toBe('success');
        return;
      }
      if (child.exitCode !== null || Date.now() > deadline) {
        throw new Error(`the server never settled staff pay. Its output ended:\n${output.slice(-3000)}`);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  } finally {
    child.kill('SIGKILL');
    await exited;
  }
}

/** `player:week` of each rider hire, whose own pay row the tests leave out of the rows they read. */
const hireWeeks = new Set();

/** The same week-end rule for both kinds of staff, each with its own words for a pay row. */
const kinds = {
  groom: {
    missed: 'missedInsufficientFunds',
    left: 'terminatedNonPayment',
    unpaidNotice: 'groomFeeUnpaid',
    leftNotice: 'groomReleased',
    fee: grooms.weekPrice,
    pass: 'groom pay weeks',
    otherPass: 'rider pay weeks',
    table: 'grooms',
    make: (player, hiredAt) => groomSide.makeGroom(player, { startedAt: hiredAt }),
    row: grooms.groomRow,
    rows: grooms.payRows,
    pay: grooms.pay,
    paidWeek: grooms.paidWeek,
    missedWeek: grooms.missedWeeks,
    toldEachSunday: grooms.toldEachSunday,
  },
  rider: {
    missed: 'missed',
    left: 'releasedNonPayment',
    unpaidNotice: 'riderFeeUnpaid',
    leftNotice: 'riderReleased',
    fee: riders.weekPrice,
    pass: 'rider pay weeks',
    otherPass: 'groom pay weeks',
    table: 'riders',
    make: async (player, hiredAt) => {
      const rider = await riderSide.makeRider(player, { hiredAt, createdAt: hiredAt });
      // A rider's hire writes the pay row of the week it happens in; a groom's writes none.
      const week = weeksAgo(Math.round((thisWeek() - startOfGameWeek(hiredAt, 0)) / weekMs));
      await riders.payRow(player, rider, week, 'paid');
      hireWeeks.add(`${player.id}:${keyOf(week)}`);
      return rider;
    },
    row: riders.riderRow,
    rows: async player =>
      (await riders.payRows(player)).filter(
        ([status, week]) => status !== 'paid' || !hireWeeks.has(`${player.id}:${week}`),
      ),
    pay: riders.pay,
    paidWeek: (player, rider, week) => riders.payRow(player, rider, week, 'paid'),
    missedWeek: riders.missedWeek,
    toldEachSunday: riders.toldEachSunday,
  },
};
const makePlayer = money => groomSide.makePlayer(money);
/** Hired on the Wednesday of the pay week that began `weeks` weeks before this one. */
const hiredInWeek = weeks => dayOf(weeksAgo(weeks), 3);
const noticesOf = async player =>
  (await prisma.notification.findMany({ where: { userId: player.id }, orderBy: { id: 'asc' } })).map(n => n.type);
const stateOf = async (kind, staff) => {
  const { userId, feeUnpaidSince } = await kind.row(staff);
  return { onStaff: userId !== null, unpaidSince: feeUnpaidSince && keyOf(feeUnpaidSince) };
};
const left = { onStaff: false, unpaidSince: null };
const unpaidSince = week => ({ onStaff: true, unpaidSince: keyOf(week) });
const inGoodStanding = { onStaff: true, unpaidSince: null };

describe.each(Object.keys(kinds))('a %s nobody pays', name => {
  const kind = kinds[name];

  it('one ended week unpaid: marked, told once; running again changes nothing', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(2));

    await sundayJob();

    // The run's record says what it did.
    expect((await lastRun('weeklySalaries')).summary.staffPay[`${name}sMarked`]).toBeGreaterThanOrEqual(1);
    const settled = [[kind.missed, keyOf(ended())]];
    expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
    expect(await kind.rows(player)).toEqual(settled);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);

    await dailyJob();
    await sundayJob();
    expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
    expect(await kind.rows(player)).toEqual(settled);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
    expect(await moneyOf(player)).toBe(1000);
  }, 60000);

  it('four Sundays, the job run on each: marked after the first unpaid week, gone after the second', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    const seen = [];
    for (const sunday of [weeksAgo(3), weeksAgo(2), weeksAgo(1), thisWeek()]) {
      const report = await settleStaffPayWeeks(dayOf(sunday, 0), { userId: player.id });
      expect(report.failed).toEqual([]);
      await kind.toldEachSunday(player);
      seen.push(await stateOf(kind, staff));
    }
    expect(seen).toEqual([inGoodStanding, unpaidSince(weeksAgo(3)), left, left]);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice, kind.leftNotice]);
    expect(await moneyOf(player)).toBe(1000);
  }, 60000);

  it('the server missed the Sunday that would have marked it: both weeks are owed, and it stays', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(3));

    await dailyJob();
    await sundayJob();

    expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(2)));
    expect(await kind.rows(player)).toEqual([
      [kind.missed, keyOf(weeksAgo(2))],
      [kind.missed, keyOf(ended())],
    ]);
    // Q-DESK-1156 A (it left at once before): told only now, so the player has a full week to pay.
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
    expect(await moneyOf(player)).toBe(1000);
  }, 60000);

  it('marked on time, then the server missed the next Sundays: it left at the first of them', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(5));
    await kind.missedWeek(player, staff, weeksAgo(4));

    await cronJobService.catchUpStaffPayAtStart();

    expect(await stateOf(kind, staff)).toEqual(left);
    expect(await kind.rows(player)).toEqual([
      ['arrearsWrittenOff', keyOf(weeksAgo(4))],
      [kind.left, keyOf(weeksAgo(3))],
    ]);
    expect(await noticesOf(player)).toEqual([kind.leftNotice]);
  }, 60000);

  it('two servers settling at once settle each week once', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(3));

    const reports = await Promise.all([1, 2].map(() => settleStaffPayWeeks(new Date(), { userId: player.id })));

    expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(2)));
    expect(await kind.rows(player)).toHaveLength(2);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
    const side = name === 'groom' ? 'grooms' : 'riders';
    expect(reports.reduce((sum, report) => sum + report[side].graced, 0)).toBe(1);
  }, 60000);
});

describe.each(Object.keys(kinds))('a %s whose player pays', name => {
  const kind = kinds[name];

  it('paid every week, or hired last week or this week: nothing changes', async () => {
    const player = await makePlayer();
    const paid = await kind.make(player, hiredInWeek(4));
    for (const weeks of [3, 2, 1]) {
      await kind.paidWeek(player, paid, weeksAgo(weeks));
    }
    const hiredLastWeek = await kind.make(player, hiredInWeek(1));
    const hiredNow = await kind.make(player, new Date());
    const before = await kind.rows(player);

    await sundayJob();
    await dailyJob();

    for (const staff of [paid, hiredLastWeek, hiredNow]) {
      expect(await stateOf(kind, staff)).toEqual(inGoodStanding);
    }
    expect(await kind.rows(player)).toEqual(before);
    expect(await noticesOf(player)).toEqual([]);
  }, 60000);

  it('one old week was missed by the server, every later one paid: owed, never lost, and one press clears it', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    await kind.paidWeek(player, staff, weeksAgo(2));
    await kind.paidWeek(player, staff, ended());

    await dailyJob();

    expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(3)));
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);

    expect((await kind.pay(player, staff)).status).toBe(200);
    expect(await stateOf(kind, staff)).toEqual(inGoodStanding);
    await dailyJob();
    expect(await stateOf(kind, staff)).toEqual(inGoodStanding);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
  }, 60000);

  it('two old weeks missed by the server, a later one paid: both owed, and it stays', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    await kind.paidWeek(player, staff, ended());

    await dailyJob();
    await dailyJob();

    expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(3)));
    expect(await kind.rows(player)).toEqual([
      [kind.missed, keyOf(weeksAgo(3))],
      [kind.missed, keyOf(weeksAgo(2))],
      ['paid', keyOf(ended())],
    ]);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
  }, 60000);

  it('told of the old week only now, and the week just ended is unpaid: this week too costs nothing, the next does', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    await kind.paidWeek(player, staff, weeksAgo(2));

    // Told that Sunday at noon, also when this test runs in the first minutes of a Sunday.
    const late = await atInstant(dayOf(thisWeek(), 0), () => settleStaffPayWeeks(new Date(), { userId: player.id }));
    expect(late.failed).toEqual([]);
    await gameRan(dayOf(thisWeek(), 0));
    expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(3)));
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);

    const nextSunday = await settleStaffPayWeeks(dayOf(weeksAgo(-1), 0), { userId: player.id });
    expect(nextSunday.failed).toEqual([]);
    expect((await stateOf(kind, staff)).onStaff).toBe(true);
    const nextWeeksRun = await gameRan(dayOf(weeksAgo(-1), 0));
    const sundayAfter = await settleStaffPayWeeks(dayOf(weeksAgo(-2), 0), { userId: player.id });
    expect(sundayAfter.failed).toEqual([]);
    await prisma.cronRunLog.delete({ where: { id: nextWeeksRun.id } });
    expect(await stateOf(kind, staff)).toEqual(left);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice, kind.leftNotice]);
  }, 60000);

  it('told of the old week only this week: a first unpaid week after that does not lose it, a second does', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    await kind.paidWeek(player, staff, weeksAgo(2));
    await kind.paidWeek(player, staff, ended());
    await dailyJob();

    await settleStaffPayWeeks(dayOf(weeksAgo(-1), 0), { userId: player.id });
    expect((await stateOf(kind, staff)).onStaff).toBe(true);
    const nextWeeksRun = await gameRan(dayOf(weeksAgo(-1), 0));
    await settleStaffPayWeeks(dayOf(weeksAgo(-2), 0), { userId: player.id });
    await prisma.cronRunLog.delete({ where: { id: nextWeeksRun.id } });
    expect(await stateOf(kind, staff)).toEqual(left);
  }, 60000);

  it('the game was down for whole weeks: nobody could pay them, so they are not charged', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    // It stopped on the Thursday of an unpaid week and came back now.
    const lastRunBefore = await gameRan(dayOf(weeksAgo(3), 4));
    try {
      expect(await prisma.cronRunLog.count({ where: { startedAt: { gte: weeksAgo(2), lt: thisWeek() } } })).toBe(0);

      await cronJobService.catchUpStaffPayAtStart();
      await dailyJob();

      // The week it stopped in was unpaid while it ran; the two after it are nobody's debt.
      expect(await stateOf(kind, staff)).toEqual(unpaidSince(weeksAgo(3)));
      expect(await kind.rows(player)).toEqual([[kind.missed, keyOf(weeksAgo(3))]]);
      expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);
    } finally {
      await prisma.cronRunLog.delete({ where: { id: lastRunBefore.id } });
    }
  }, 60000);

  it('a given-back pause inside the week just ended: the week is still charged', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(2));
    const pause = await prisma.timeBack.create({
      data: {
        windowStart: dayOf(ended(), 2),
        windowEnd: dayOf(ended(), 3),
        pauseSeconds: 24 * 60 * 60,
        appliedById: player.id,
        summary: {},
      },
    });
    timeBackIds.push(pause.id);
    try {
      await sundayJob();
      expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
    } finally {
      await prisma.timeBack.delete({ where: { id: pause.id } });
    }
  }, 60000);

  it('an outage the players were given back is not charged', async () => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    const outage = await prisma.timeBack.create({
      data: {
        windowStart: weeksAgo(3),
        windowEnd: thisWeek(),
        pauseSeconds: 21 * 24 * 60 * 60,
        appliedById: player.id,
        summary: {},
      },
    });
    timeBackIds.push(outage.id);
    try {
      await dailyJob();
      expect(await stateOf(kind, staff)).toEqual(inGoodStanding);
      expect(await noticesOf(player)).toEqual([]);
    } finally {
      await prisma.timeBack.delete({ where: { id: outage.id } });
    }
  }, 60000);
});

/** What a running game leaves in its rows at `at`, besides the run log; each returns its undo. */
const traces = {
  'a career week added': async (_player, at) => {
    const tick = await prisma.staffCareerTick.create({ data: { staffKind: 'trainer', staffId: 0, tickedAt: at } });
    return () => prisma.staffCareerTick.delete({ where: { id: tick.id } });
  },
  'coins moved': async (player, at) => {
    const data = { userId: player.id, type: 'debit', amount: 1, category: gameRanJob, description: gameRanJob };
    const moved = await prisma.userTransaction.create({ data: { ...data, createdAt: at } });
    return () => prisma.userTransaction.delete({ where: { id: moved.id } });
  },
  'a player request': async (player, at) => {
    const data = { userId: player.id, action: gameRanJob, method: 'POST', path: '/', statusCode: 200, success: true };
    const entry = await prisma.auditLog.create({ data: { ...data, createdAt: at } });
    return () => prisma.auditLog.delete({ where: { id: entry.id } });
  },
};

describe.each(Object.keys(kinds))('a %s in a week the run log says nothing about', name => {
  const kind = kinds[name];

  it.each(Object.keys(traces))(
    '%s that week: the game was up, so the failed week is settled',
    async trace => {
      const player = await makePlayer();
      const staff = await kind.make(player, hiredInWeek(2));
      const lastLogged = await gameRan(dayOf(weeksAgo(2), 4));
      const undo = await traces[trace](player, dayOf(ended(), 3));
      try {
        await dailyJob();
        expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
        expect(await kind.rows(player)).toEqual([[kind.missed, keyOf(ended())]]);
      } finally {
        await undo();
        await prisma.cronRunLog.delete({ where: { id: lastLogged.id } });
      }
    },
    60000,
  );
});

describe.each(Object.keys(kinds))('a %s nobody paid, around time given back', name => {
  const kind = kinds[name];
  const hour = 60 * 60 * 1000;
  const now = () => new Date();
  // Hired four weeks ago; no Sunday since was settled.
  it.each([
    [
      'an hour in an old week: every week counts',
      () => [[dayOf(weeksAgo(3), 2), new Date(dayOf(weeksAgo(3), 2).getTime() + hour)]],
      now,
      () => [unpaidSince(weeksAgo(3)), [weeksAgo(3), weeksAgo(2), ended()]],
    ],
    [
      'an hour over the Sunday that failed: every week counts',
      () => [[new Date(weeksAgo(2).getTime() - hour / 2), new Date(weeksAgo(2).getTime() + hour / 2)]],
      now,
      () => [unpaidSince(weeksAgo(3)), [weeksAgo(3), weeksAgo(2), ended()]],
    ],
    [
      'Friday to the Wednesday 12 days on: one week given back, the two it touched had 9 days between them',
      () => [[dayOf(weeksAgo(3), 5), dayOf(ended(), 3)]],
      now,
      () => [unpaidSince(weeksAgo(3)), [weeksAgo(3), ended()]],
    ],
    [
      'Wednesday to the Friday 16 days on: two weeks given back, only the last counts',
      () => [[dayOf(weeksAgo(3), 3), dayOf(ended(), 5)]],
      now,
      () => [unpaidSince(ended()), [ended()]],
    ],
    [
      'the same in the week just ended: Wednesday to the Thursday 8 days on, that week does not count',
      () => [[dayOf(weeksAgo(3), 3), dayOf(weeksAgo(2), 4)]],
      () => dayOf(weeksAgo(2), 5),
      () => [inGoodStanding, []],
    ],
    [
      'one outage given back in two parts: no week counts',
      () => [
        [weeksAgo(3), dayOf(weeksAgo(2), 3)],
        [dayOf(weeksAgo(2), 3), thisWeek()],
      ],
      now,
      () => [inGoodStanding, []],
    ],
  ])(
    '%s',
    async (_label, windows, at, expected) => {
      const player = await makePlayer();
      const staff = await kind.make(player, hiredInWeek(4));
      const ids = [];
      try {
        for (const [windowStart, windowEnd] of windows()) {
          const pauseSeconds = (windowEnd - windowStart) / 1000;
          const { id } = await prisma.timeBack.create({
            data: { windowStart, windowEnd, pauseSeconds, appliedById: player.id, summary: {} },
          });
          ids.push(id);
          timeBackIds.push(id);
        }
        expect((await settleStaffPayWeeks(at(), { userId: player.id })).failed).toEqual([]);
        const [state, unpaidWeeks] = expected();
        expect(await stateOf(kind, staff)).toEqual(state);
        expect((await kind.rows(player)).map(([, week]) => week)).toEqual(unpaidWeeks.map(keyOf));
      } finally {
        await prisma.timeBack.deleteMany({ where: { id: { in: ids } } });
      }
    },
    60000,
  );
});

describe.each(Object.keys(kinds))('a %s in the week the clocks change', name => {
  const kind = kinds[name];

  it.each([
    ['back, 25-hour Sunday', '2026-11-08T05:07:00Z', ['2026-10-25T04:00:00.000Z', '2026-11-01T04:00:00.000Z']],
    ['forward, 23-hour Sunday', '2026-03-15T04:07:00Z', ['2026-03-01T05:00:00.000Z', '2026-03-08T05:00:00.000Z']],
  ])(
    '%s: Eastern weeks, marked then gone',
    async (_label, sunday, weekStarts) => {
      const player = await makePlayer();
      // Hired the Wednesday before the first of the two weeks.
      const staff = await kind.make(player, new Date(new Date(weekStarts[0]).getTime() - 4 * 24 * 60 * 60 * 1000));

      const justBefore = new Date(new Date(sunday).getTime() - 10 * 60 * 1000);
      expect((await settleStaffPayWeeks(justBefore, { userId: player.id })).failed).toEqual([]);
      expect((await stateOf(kind, staff)).unpaidSince).toBe(gameDateKey(new Date(weekStarts[0])));
      await kind.toldEachSunday(player);
      expect((await settleStaffPayWeeks(new Date(sunday), { userId: player.id })).failed).toEqual([]);

      expect(await stateOf(kind, staff)).toEqual(left);
      const model = name === 'groom' ? prisma.groomSalaryPayment : prisma.riderSalaryPayment;
      const dates = await model.findMany({
        where: { userId: player.id, status: { not: 'paid' } },
        orderBy: { paymentDate: 'asc' },
        select: { paymentDate: true },
      });
      expect(dates.map(row => row.paymentDate.toISOString())).toEqual(weekStarts);
    },
    60000,
  );
});

describe('a server that starts', () => {
  it('settles the weeks it missed, takes no money, and a restart changes nothing', async () => {
    const player = await makePlayer();
    const groom = await kinds.groom.make(player, hiredInWeek(3));
    const rider = await kinds.rider.make(player, hiredInWeek(3));
    const everything = async () => [
      await stateOf(kinds.groom, groom),
      await stateOf(kinds.rider, rider),
      await kinds.groom.rows(player),
      await kinds.rider.rows(player),
      (await noticesOf(player)).sort(),
      await moneyOf(player),
    ];

    await startServerOnce();
    const settled = await everything();
    const bothWeeks = kind => [weeksAgo(2), ended()].map(week => [kind.missed, keyOf(week)]);
    expect(settled).toEqual([
      unpaidSince(weeksAgo(2)),
      unpaidSince(weeksAgo(2)),
      bothWeeks(kinds.groom),
      bothWeeks(kinds.rider),
      ['groomFeeUnpaid', 'riderFeeUnpaid'],
      1000,
    ]);

    await startServerOnce();
    expect(await everything()).toEqual(settled);
  }, 180000);
});

describe.each(Object.keys(kinds))('a %s pass that fails (Equoria-qpqb3)', name => {
  const kind = kinds[name];
  const other = kinds[name === 'groom' ? 'rider' : 'groom'];

  it('its staff cannot be read: the other staff are settled, the run is an error naming it, and the next run settles it', async () => {
    const player = await makePlayer();
    const unread = await kind.make(player, hiredInWeek(3));
    const read = await other.make(player, hiredInWeek(3));
    const broken = await kind.make(player, new Date());
    // A date no server can read: the whole list of staff fails to load.
    await prisma.$executeRawUnsafe(
      `UPDATE "${kind.table}" SET "feeUnpaidSince" = 'infinity' WHERE "id" = ${Number(broken.id)}`,
    );
    try {
      await expect(sundayJob()).rejects.toThrow(kind.pass);
    } finally {
      await prisma.$executeRawUnsafe(
        `UPDATE "${kind.table}" SET "feeUnpaidSince" = NULL WHERE "id" = ${Number(broken.id)}`,
      );
    }

    const failedRun = await lastRun('weeklySalaries');
    expect(failedRun.status).toBe('error');
    expect(failedRun.errorMessage).toContain(kind.pass);
    expect(failedRun.errorMessage).not.toContain(kind.otherPass);
    expect(await stateOf(other, read)).toEqual(unpaidSince(weeksAgo(2)));
    expect(await stateOf(kind, unread)).toEqual(inGoodStanding);
    expect(await kind.rows(player)).toEqual([]);

    await dailyJob();

    expect((await lastRun('staffPayCatchUp')).status).toBe('success');
    expect(await stateOf(kind, unread)).toEqual(unpaidSince(weeksAgo(2)));
    expect(await kind.rows(player)).toEqual([
      [kind.missed, keyOf(weeksAgo(2))],
      [kind.missed, keyOf(ended())],
    ]);
    expect((await noticesOf(player)).sort()).toEqual([kind.unpaidNotice, other.unpaidNotice].sort());
    expect(await stateOf(kind, broken)).toEqual(inGoodStanding);
  }, 60000);

  it('one of them cannot be settled: none of its weeks is, the rest are, and the next run finishes', async () => {
    const player = await makePlayer();
    // Told long ago, and paid a later week since: owed for one more week, then it leaves.
    const refused = await kind.make(player, hiredInWeek(5));
    await kind.missedWeek(player, refused, weeksAgo(4));
    await kind.paidWeek(player, refused, weeksAgo(2));
    const settled = await kind.make(player, hiredInWeek(2));
    const trigger = `refuseSettling_${randomBytes(4).toString('hex')}`;
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$
      BEGIN RAISE EXCEPTION 'settling refused'; END $$ LANGUAGE plpgsql`);
    try {
      // Refuses the second step, when it would leave: the first step must not stay behind.
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER "${trigger}" BEFORE UPDATE OF "userId" ON "${kind.table}" FOR EACH ROW
        WHEN (OLD."id" = ${Number(refused.id)}) EXECUTE FUNCTION "${trigger}"()`);
      await expect(dailyJob()).rejects.toThrow(kind.pass);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${trigger}" ON "${kind.table}"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${trigger}"()`);
    }

    expect((await lastRun('staffPayCatchUp')).status).toBe('error');
    const [recorded] = await prisma.cronRunLog.findMany({
      where: { jobName: 'payrollFailure', startedAt: { gte: startedAt } },
      orderBy: { id: 'desc' },
      take: 1,
    });
    expect(recorded.summary).toMatchObject({ staffId: refused.id, userId: player.id, weekKey: keyOf(ended()) });
    expect(await stateOf(kind, refused)).toEqual(unpaidSince(weeksAgo(4)));
    expect((await kind.rows(player)).map(([, week]) => week)).not.toContain(keyOf(weeksAgo(3)));
    expect(await stateOf(kind, settled)).toEqual(unpaidSince(ended()));
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice]);

    await dailyJob();
    expect(await stateOf(kind, refused)).toEqual(left);
    expect(await noticesOf(player)).toEqual([kind.unpaidNotice, kind.leftNotice]);
  }, 60000);
});

describe.each(Object.keys(kinds))('a %s whose unpaid mark a time-back moved onto the week just ended', name => {
  const kind = kinds[name];
  /** An older debt, its pay row moved too when `moved`; the week just ended is unpaid. */
  const markMoved = async (moved = false) => {
    const player = await makePlayer();
    const staff = await kind.make(player, hiredInWeek(4));
    await kind.paidWeek(player, staff, weeksAgo(3));
    if (moved) {
      await kind.paidWeek(player, staff, weeksAgo(2));
    }
    await kind.missedWeek(player, staff, moved ? ended() : weeksAgo(2));
    await prisma[name].update({ where: { id: staff.id }, data: { feeUnpaidSince: ended() } });
    return [player, staff];
  };
  const owedWeeks = async player =>
    (await kind.rows(player)).filter(([status]) => status === kind.missed).map(([, week]) => week);

  it.each([
    ['the player could pay that week: it is owed too', false, false, () => [weeksAgo(2), ended()]],
    ['the time-back covers that week: it is free', false, true, () => [weeksAgo(2)]],
    ['the pay row was moved with the mark: owed once', true, false, () => [ended()]],
  ])(
    '%s',
    async (_label, moved, covered, owed) => {
      const [player, staff] = await markMoved(moved);
      const window = { windowStart: ended(), windowEnd: thisWeek(), pauseSeconds: 604800, summary: {} };
      const data = covered ? [{ ...window, appliedById: player.id }] : [];
      await prisma.timeBack.createMany({ data });
      try {
        await dailyJob();
        await dailyJob();
        expect(await owedWeeks(player)).toEqual(owed().map(keyOf));
        expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
        expect((await kind.pay(player, staff)).status).toBe(200);
        expect(await moneyOf(player)).toBe(1000 - kind.fee * (owed().length + 1));
        await dailyJob();
        expect(await owedWeeks(player)).toEqual([]);
        expect(await stateOf(kind, staff)).toEqual(inGoodStanding);
        expect(await noticesOf(player)).toEqual([]);
      } finally {
        await prisma.timeBack.deleteMany({ where: { appliedById: player.id } });
      }
    },
    60000,
  );

  it('it stays through that week and leaves when the next one is unpaid too', async () => {
    const [player, staff] = await markMoved();
    await dailyJob();
    expect(await stateOf(kind, staff)).toEqual(unpaidSince(ended()));
    await settleStaffPayWeeks(dayOf(weeksAgo(-1), 0), { userId: player.id });
    expect(await stateOf(kind, staff)).toEqual(left);
  }, 60000);
});

describe('a rider marked for a week that has no pay row (a time-back moved its mark)', () => {
  it('is not charged that week again once the debt is paid', async () => {
    const player = await makePlayer();
    const rider = await kinds.rider.make(player, hiredInWeek(4));
    await riders.payRow(player, rider, weeksAgo(3), 'missed');
    await kinds.rider.paidWeek(player, rider, weeksAgo(2));
    await prisma.rider.update({ where: { id: rider.id }, data: { feeUnpaidSince: ended() } });

    await dailyJob();
    expect((await riders.pay(player, rider)).body.data.paid.amount).toBe(600);
    await dailyJob();

    expect(await stateOf(kinds.rider, rider)).toEqual(inGoodStanding);
    expect(await noticesOf(player)).toEqual([]);
  }, 60000);
});

it('hire dates that cannot be corrected: the run is an error naming them, and riders are settled for the last week only', async () => {
  const player = await makePlayer();
  const rider = await kinds.rider.make(player, hiredInWeek(3));
  const trigger = `refuseHireDates_${randomBytes(4).toString('hex')}`;
  await prisma.$executeRawUnsafe(`
    CREATE FUNCTION "${trigger}"() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'hire dates refused'; END $$ LANGUAGE plpgsql`);
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER "${trigger}" BEFORE UPDATE OF "hiredAt" ON "riders" FOR EACH STATEMENT
      EXECUTE FUNCTION "${trigger}"()`);
    await expect(sundayJob()).rejects.toThrow('rider hire dates');
  } finally {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS "${trigger}" ON "riders"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS "${trigger}"()`);
  }
  expect((await lastRun('weeklySalaries')).status).toBe('error');
  expect(await stateOf(kinds.rider, rider)).toEqual(unpaidSince(ended()));

  // The next run writes the older week down too. The mark, and the player's one notice, stay.
  await dailyJob();
  expect(await stateOf(kinds.rider, rider)).toEqual(unpaidSince(ended()));
  expect(await kinds.rider.rows(player)).toEqual([
    ['missed', keyOf(weeksAgo(2))],
    ['missed', keyOf(ended())],
  ]);
  expect(await noticesOf(player)).toEqual(['riderFeeUnpaid']);
}, 60000);

it('an old hire week with no pay row is not charged to the rider’s player', async () => {
  const player = await makePlayer();
  const rider = await riderSide.makeRider(player, { hiredAt: hiredInWeek(3) });
  await riders.payRow(player, rider, weeksAgo(2), 'paid');
  await riders.payRow(player, rider, ended(), 'paid');
  await dailyJob();
  expect(await stateOf(kinds.rider, rider)).toEqual(inGoodStanding);
}, 60000);

it('a groom with no record of its hire owes the week just ended, not the ones before it', async () => {
  const player = await makePlayer();
  const groom = await groomSide.makeGroom(null, { userId: player.id });
  await dailyJob();
  expect(await stateOf(kinds.groom, groom)).toEqual(unpaidSince(ended()));
  expect(await kinds.groom.rows(player)).toEqual([[kinds.groom.missed, keyOf(ended())]]);
}, 60000);

it('looks back over six ended weeks, and no further', async () => {
  const player = await makePlayer();
  const groom = await groomSide.makeGroom(player);
  for (let weeks = payWeeksLookedAt; weeks > 0; weeks--) {
    await grooms.paidWeek(player, groom, weeksAgo(weeks));
  }
  await dailyJob();
  expect(payWeeksLookedAt).toBe(6);
  expect(await stateOf(kinds.groom, groom)).toEqual(inGoodStanding);
}, 60000);
