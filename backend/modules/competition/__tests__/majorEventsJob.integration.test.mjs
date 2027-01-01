/**
 * The nightly job that opens Qualifiers and Championships (Equoria-3siaj.7; owner rulings
 * Q-DESK-771 and 1061), as the scheduler runs it: at 00:47 Eastern, under its lock, with its run
 * recorded. What a week holds is in majorEventOpening.
 *
 * Real code and the real database, no mocks. Every week here lies in 2040, which belongs to this
 * file, but for one case on the real clock: it opens the week the test runs in, whose events no
 * other file opens. A run that was killed leaves its shows behind, so they are cleared before each
 * case too.
 */

import { describe, it, expect, beforeEach, afterAll } from '@jest/globals';
import { randomBytes } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';

import { buildDatabaseUrl } from '../../../../packages/database/dbPoolConfig.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import { cronJobRegistry } from '../../../services/jobs/index.mjs';
import { runMajorEvents } from '../../../services/jobs/majorEventsJob.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { checkMemory } from '../../../__tests__/helpers/prestigeRankStore.mjs';
import { blockedSessionPids, createBarrierClient, holdLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { withAdvisoryLock } from '../../../utils/cronLock.mjs';
import { gameDateKey, gameDayIndex, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { scheduledRunDayIndex } from '../rules/conformationShowRules.mjs';
import { majorEventFirstMondays } from '../rules/majorEventRules.mjs';
import { startOfShowWeek } from '../rules/showHostingLimits.mjs';

const jobName = 'majorEvents';
const fixturePrefix = 'TestFixture-3siaj7';
const tag = randomBytes(4).toString('hex');
const suiteStartedAt = new Date(Date.now() - 1000);
const barrierClient = createBarrierClient();

// The real weeks this run can touch: the one it starts in, and the next if it runs past Sunday night.
const suiteWeek = startOfShowWeek(suiteStartedAt);
const realWeeks = [suiteWeek, sameGameClockDaysLater(suiteWeek, 7)];

const msLeftIn = weekStart => sameGameClockDaysLater(weekStart, 7).getTime() - Date.now();

/** The start of the week it is now. In a week's last ten seconds it waits for the next one. */
const weekWithRoom = async () => {
  const weekStart = startOfShowWeek(new Date());
  const left = msLeftIn(weekStart);
  if (left > 10_000) {
    return weekStart;
  }
  await pause(Math.max(left, 0) + 1);
  return startOfShowWeek(new Date());
};

// Monday June 4, 2040, 0:00 and 0:47 Eastern (EDT, UTC-4), and the nights after it.
const firstMonday = new Date('2040-06-04T04:00:00.000Z');
const mondayNight = new Date('2040-06-04T04:47:00.000Z');
const tuesdayNight = new Date('2040-06-05T04:47:00.000Z');
const nextMondayNight = new Date('2040-06-11T04:47:00.000Z');
const nextTuesdayNight = new Date('2040-06-12T04:47:00.000Z');
const weeklyOnly = { weekly: firstMonday, invitational: null };
const noDates = { weekly: null, invitational: null };

const dressageKey = 'qualifier/2040-06-04/ridden/Dressage';
const dressageName = 'Dressage Qualifier, week of June 4, 2040';

const job = cronJobRegistry.find(entry => entry.jobName === jobName);

/** One night's run at `now`, under the job's lock and recorded, as the scheduler makes it. */
const night = (now, firstMondays = weeklyOnly) =>
  cronJobService.runWithHeartbeat(jobName, () => runMajorEvents({ now, firstMondays }), {
    applyLock: job.applyLock,
    lockKey: job.lockKey,
  });

const runRecords = () =>
  prisma.cronRunLog.findMany({
    where: { jobName, startedAt: { gte: suiteStartedAt } },
    orderBy: { id: 'asc' },
  });
const lastRecord = async () => (await runRecords()).at(-1);

const eventSelect = {
  id: true,
  name: true,
  prestigeEventClass: true,
  prestigeOccurrenceKey: true,
  status: true,
  openDate: true,
  closeDate: true,
  runDate: true,
};
const eventsOfMonday = date =>
  prisma.show.findMany({
    where: { prestigeOccurrenceKey: { contains: `/${date}/` } },
    select: eventSelect,
    orderBy: { id: 'asc' },
  });
const eventsOf2040 = () => prisma.show.count({ where: { prestigeOccurrenceKey: { contains: '/2040-' } } });
/** The distinct opening, closing and run times of these shows. */
const timesOf = shows => [...new Set(shows.map(show => `${+show.openDate} ${+show.closeDate} ${+show.runDate}`))];

/** A Dressage Qualifier the way a second server would write it, for a test to hold. */
const otherServersDressage = {
  name: `${fixturePrefix}-other-${tag}`,
  discipline: 'Dressage',
  levelMin: 1,
  levelMax: 999,
  entryFee: 100,
  prize: 0,
  openDate: mondayNight,
  closeDate: nextMondayNight,
  runDate: nextMondayNight,
  prestigeEventClass: 'qualifier',
  prestigeOccurrenceKey: dressageKey,
};

const clearShows = () =>
  prisma.show.deleteMany({
    where: {
      OR: [
        { prestigeOccurrenceKey: { contains: '/2040-' } },
        ...realWeeks.map(week => ({ prestigeOccurrenceKey: { contains: `/${gameDateKey(week)}/` } })),
        { name: { startsWith: `${fixturePrefix}-other-` } },
      ],
    },
  });
const clearRecords = () => prisma.cronRunLog.deleteMany({ where: { jobName, startedAt: { gte: suiteStartedAt } } });

beforeEach(async () => {
  checkMemory();
  await clearShows();
  await clearRecords();
});
afterAll(async () => {
  const cleanup = createCleanupTracker();
  cleanup.add(clearShows, 'shows of 2040');
  cleanup.add(clearRecords, 'run records');
  cleanup.add(() => barrierClient.$disconnect(), 'barrier client');
  await cleanup.run();
}, 60000);

describe('while no first Monday is set', () => {
  it('the game holds no date for any of them', () => {
    // A date here opens events to players. It is a decision of its own (part B of Equoria-3siaj.7).
    expect(majorEventFirstMondays).toEqual(noDates);
  });

  it('the scheduled job runs, is recorded as finished and opens nothing', async () => {
    const thisWeek = gameDateKey(startOfShowWeek(new Date()));

    await cronJobService.runScheduled(job);

    expect(await eventsOfMonday(thisWeek)).toEqual([]);
    const records = await runRecords();
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ status: 'success', summary: { opened: [] }, errorMessage: null });
  });

  it('every night of a week opens nothing', async () => {
    for (let day = 4; day <= 11; day += 1) {
      const now = new Date(Date.UTC(2040, 5, day, 4, 47));
      expect((await runMajorEvents({ now, firstMondays: noDates })).opened).toEqual([]);
    }
    expect(await eventsOf2040()).toBe(0);
  });

  it('a clock that is no date is not taken for one', async () => {
    const thisWeek = await weekWithRoom();
    const { weekStart, opened } = await runMajorEvents({ now: '2040-06-04T04:47:00.000Z', firstMondays: noDates });
    expect(weekStart).toEqual(thisWeek);
    expect(opened).toEqual([]);
  });
});

describe('the Eastern week', () => {
  it('begins at Monday 0:00 Eastern, when it is Monday 4:00 in UTC', async () => {
    expect((await night(new Date('2040-06-04T03:59:59.999Z'))).opened).toEqual([]);
    expect(await eventsOf2040()).toBe(0);

    expect((await night(firstMonday)).opened).toHaveLength(50);
  });

  it('ends at the next Monday 0:00 Eastern: Sunday night opens nothing more', async () => {
    await night(mondayNight);
    expect((await night(new Date('2040-06-11T03:59:59.999Z'))).opened).toEqual([]);
    expect(await eventsOf2040()).toBe(50);

    expect((await night(new Date('2040-06-11T04:00:00.000Z'))).opened).toHaveLength(50);
    expect(await eventsOfMonday('2040-06-11')).toHaveLength(50);
  });

  it.each([
    // March 11, 2040 has 23 hours and November 4 has 25; 0:47 Eastern moves an hour in UTC.
    ['forward', '2040-03-05', '2040-03-05T05:47:00.000Z', '2040-03-12T04:47:00.000Z'],
    ['back', '2040-10-29', '2040-10-29T04:47:00.000Z', '2040-11-05T05:47:00.000Z'],
  ])('closes the next Monday at 0:47, before the shows of that night, when the clocks go %s', async (...week) => {
    const [, monday, opens, closes] = week;
    await night(new Date(opens), { weekly: new Date('2040-01-02T05:00:00.000Z'), invitational: null });

    const shows = await eventsOfMonday(monday);
    expect(shows).toHaveLength(50);
    expect(timesOf(shows)).toEqual([`${Date.parse(opens)} ${Date.parse(closes)} ${Date.parse(closes)}`]);
    expect(scheduledRunDayIndex(shows[0].closeDate)).toBe(gameDayIndex(new Date(closes)));
  });

  it('runs once every night at 0:47 Eastern, under one lock', () => {
    expect(job).toMatchObject({ schedule: '47 0 * * *', applyLock: true, lockKey: 'cronJobService:majorEvents' });
  });
});

describe('a night that was missed', () => {
  it("Monday's: Tuesday opens the whole week, for seven full days, and the next Monday opens its own", async () => {
    expect((await night(tuesdayNight)).opened).toHaveLength(50);
    expect(timesOf(await eventsOfMonday('2040-06-04'))).toEqual([
      `${+tuesdayNight} ${+nextTuesdayNight} ${+nextTuesdayNight}`,
    ]);

    expect((await night(nextMondayNight)).opened).toHaveLength(50);
    expect(await eventsOf2040()).toBe(100);
  });

  it("a whole week's: that week stays shut, and only the new one opens", async () => {
    expect((await night(nextMondayNight)).opened).toHaveLength(50);
    expect(await eventsOfMonday('2040-06-04')).toEqual([]);
    expect(await eventsOfMonday('2040-06-11')).toHaveLength(50);
  });
});

describe('a job that runs twice', () => {
  it('opens each event once; its record keeps the numbers and names of what it opened, and no more', async () => {
    await night(mondayNight);
    const shows = await eventsOfMonday('2040-06-04');
    expect(shows).toHaveLength(50);
    const first = await lastRecord();
    expect(first).toMatchObject({ status: 'success', electionsOpened: null });
    const byId = (a, b) => a.id - b.id;
    expect([...first.summary.opened].sort(byId)).toEqual(shows.map(({ id, name }) => ({ id, name })));

    await night(mondayNight);
    await night(tuesdayNight);
    expect(await eventsOfMonday('2040-06-04')).toEqual(shows);
    expect((await runRecords()).map(({ status, summary }) => [status, summary.opened.length])).toEqual([
      ['success', 50],
      ['success', 0],
      ['success', 0],
    ]);
  });

  it('on two servers at once: the second is recorded as skipped, and one set opens', async () => {
    // The first run is held in the middle of its week, on an event a third session is writing.
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: otherServersDressage }));
    const running = night(mondayNight);
    try {
      await barrier.waitForQueued(1);
      expect(await night(mondayNight)).toBeNull();
      expect((await lastRecord()).status).toBe('skipped-locked');
    } finally {
      await barrier.release();
    }

    expect((await running).opened).toHaveLength(49);
    expect(await eventsOfMonday('2040-06-04')).toHaveLength(50);
    expect((await runRecords()).map(({ status }) => status).sort()).toEqual(['skipped-locked', 'success']);
  });

  it('twice at once without the lock still opens one set', async () => {
    const week = { now: mondayNight, firstMondays: weeklyOnly };
    const runs = await Promise.all([runMajorEvents(week), runMajorEvents(week)]);

    expect(runs.flatMap(({ opened }) => opened)).toHaveLength(50);
    expect(await eventsOfMonday('2040-06-04')).toHaveLength(50);
  });
});

describe('a night that fails in the middle', () => {
  it('is recorded as failed, leaves whole events only, and the next night opens the missing one', async () => {
    // Hold the event's key, then cancel the write that waits for it: a real database failure.
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: otherServersDressage }));
    const outcome = night(mondayNight).then(
      () => null,
      error => error,
    );
    try {
      await barrier.waitForQueued(1);
      const [writer] = await blockedSessionPids(prisma, barrier.pid);
      await prisma.$queryRaw`SELECT pg_cancel_backend(${writer}::int)`;
      expect((await outcome)?.message).toContain(dressageName);
    } finally {
      await barrier.release();
      await prisma.show.deleteMany({ where: { name: otherServersDressage.name } });
    }

    const record = await lastRecord();
    expect(record).toMatchObject({ status: 'error', summary: null });
    expect(record.errorMessage).toContain(dressageName);
    const opened = await eventsOfMonday('2040-06-04');
    expect(opened).toHaveLength(49);
    expect(timesOf(opened)).toEqual([`${+mondayNight} ${+nextMondayNight} ${+nextMondayNight}`]);
    expect(new Set(opened.map(({ status }) => status))).toEqual(new Set(['open']));

    expect((await night(tuesdayNight)).opened.map(({ name }) => name)).toEqual([dressageName]);
    const whole = await eventsOfMonday('2040-06-04');
    expect(whole).toHaveLength(50);
    expect(whole.slice(0, 49)).toEqual(opened);
    expect(whole[49]).toMatchObject({ prestigeOccurrenceKey: dressageKey, closeDate: nextTuesdayNight });
  });
});

describe('a night the database is slow', () => {
  it('gives every event seven days from its own opening, in the week the run began', async () => {
    // On the real clock, as the scheduler runs it: an event held in the middle delays those after it.
    // The held event and the run must belong to one week. Taking the lock can last seconds, so the
    // week is looked at again once it is held, and the event is held anew when that week is over.
    let weekStart;
    let monday;
    let barrier;
    do {
      if (barrier) {
        await barrier.release();
        await clearShows();
      }
      weekStart = await weekWithRoom();
      monday = gameDateKey(weekStart);
      const heldKey = `qualifier/${monday}/ridden/Dressage`;
      barrier = await holdLock(barrierClient, tx =>
        tx.show.create({ data: { ...otherServersDressage, prestigeOccurrenceKey: heldKey } }),
      );
    } while (msLeftIn(weekStart) < 5_000);
    const running = runMajorEvents({ firstMondays: { weekly: weekStart, invitational: null } });
    let releasedAt;
    try {
      await barrier.waitForQueued(1);
    } finally {
      releasedAt = Date.now();
      await barrier.release();
    }
    const { opened } = await running;

    const stored = new Map((await eventsOfMonday(monday)).map(show => [show.id, show]));
    expect(stored.size).toBe(50);
    const shows = opened.map(({ id }) => stored.get(id));
    expect(shows).toHaveLength(49);
    // Dressage is the 12th discipline of the week: 11 events opened before the wait.
    expect(shows.slice(0, 11).every(({ openDate }) => openDate.getTime() <= releasedAt)).toBe(true);
    expect(shows.slice(11).filter(({ openDate }) => openDate.getTime() < releasedAt)).toEqual([]);
    for (const { openDate, closeDate, runDate } of shows) {
      expect(closeDate).toEqual(sameGameClockDaysLater(openDate, 7));
      expect(runDate).toEqual(closeDate);
    }
  });

  it('a write that stays blocked is given up, so another locked job gets its connection', async () => {
    const pool = new URL(buildDatabaseUrl(process.env.DATABASE_URL, process.env)).searchParams;
    expect(pool.get('connection_limit')).toBe('3');
    // Held until the other job has finished: only the opener itself can end its wait.
    const barrier = await holdLock(barrierClient, tx => tx.show.create({ data: otherServersDressage }));
    const outcome = night(mondayNight).then(
      () => null,
      error => error,
    );
    try {
      await barrier.waitForQueued(1);
      // As the club election job of 0:48 does: a lock of its own, then a query on another connection.
      const otherJob = await withAdvisoryLock(`${fixturePrefix}-otherJob-${tag}`, () =>
        prisma.clubElection.count({ where: { startsAt: { lte: new Date(0) } } }),
      );
      expect(otherJob).toEqual({ acquired: true, result: 0 });
      expect((await outcome)?.message).toContain(dressageName);
    } finally {
      await barrier.release();
      await prisma.show.deleteMany({ where: { name: otherServersDressage.name } });
    }

    expect(await lastRecord()).toMatchObject({ status: 'error', summary: null });
    expect(await eventsOfMonday('2040-06-04')).toHaveLength(49);
    expect((await night(tuesdayNight)).opened.map(({ name }) => name)).toEqual([dressageName]);
  }, 90_000);
});
// title probe
