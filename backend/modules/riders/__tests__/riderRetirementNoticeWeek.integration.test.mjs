/**
 * A rider's one-week retirement notice is a whole week, however often the weekly
 * job runs (Equoria-kf5im; owner ruling q58, 2026-10-23, Equoria-or2ua).
 *
 * The weekly pass retired any rider past their hidden age who had a notice, however
 * recent. A second run in the same game week therefore retired a rider told seconds
 * before. The week is counted in Eastern calendar days, so a run late after an outage
 * and the 23- and 25-hour days count the same as any other.
 *
 * Real database, no mocks. The dated cases set the clock (Date only) by hand; timers
 * and the database keep running.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs processRiderRetirement and
 * the weekly retirement job over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import retirementJob from '../../../services/jobs/riderTrainerRetirementJob.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { createBarrierClient, raceBehindLock } from '../../../__tests__/helpers/rowLockBarrier.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { processRiderRetirement } from '../index.mjs';

const prefix = `TestFixture-kf5im-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();
const riderIds = [];
let suiteStart;
let player;
let horse;
let rider;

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

/** A rider on the player's horse, already past their retirement age: 85 game-years, due at 45. */
async function makeRider(noticeSentAt = null) {
  const row = await prisma.rider.create({
    data: {
      userId: player.id,
      firstName: prefix,
      lastName: `Rider-${randomBytes(4).toString('hex')}`,
      personality: 'daring',
      startAge: 25,
      careerWeeks: 60,
      riderRetirementSchedule: { create: { retirementAge: 45, noticeSentAt } },
    },
  });
  riderIds.push(row.id);
  await prisma.riderAssignment.create({
    data: { riderId: row.id, horseId: horse.id, userId: player.id, isActive: true },
  });
  return row;
}

beforeAll(async () => {
  suiteStart = new Date();
  // In the order they run: what points at a row goes before the row.
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: player.id } }), 'notices');
  cleanup.add(() => prisma.riderAssignment.deleteMany({ where: { riderId: { in: riderIds } } }), 'assignments');
  cleanup.add(() => prisma.rider.deleteMany({ where: { id: { in: riderIds } } }), 'riders');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: player.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: player.id } }), 'player');
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: { jobName: retirementJob.jobName, startedAt: { gte: suiteStart } },
      }),
    'run logs',
  );
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      username: prefix,
      email: `${prefix}@example.com`,
      password: 'not-a-login',
      firstName: 'Rider',
      lastName: 'Holder',
    },
  });
  horse = await prisma.horse.create({
    data: await testHorseData(prisma, {
      ...fixtureColor(),
      name: `${prefix}-horse`,
      sex: 'Mare',
      dateOfBirth: new Date('2019-06-15'),
      age: 6,
      userId: player.id,
      healthStatus: 'Excellent',
    }),
  });
}, 60000);

beforeEach(async () => {
  rider = await makeRider();
});
afterEach(() => jest.useRealTimers());
afterAll(() => barrierClient.$disconnect());
afterAll(() => cleanup.run(), 60000);

/** What the player has: is the rider still working, still on the horse, and how many notices came. */
async function stateOf({ id }) {
  const [row, onHorse, notices] = await Promise.all([
    prisma.rider.findUniqueOrThrow({ where: { id }, select: { retired: true } }),
    prisma.riderAssignment.count({ where: { riderId: id, isActive: true } }),
    prisma.notification.findMany({ where: { userId: player.id, type: 'riderRetiring' } }),
  ]);
  return {
    retired: row.retired,
    onHorse,
    notices: notices.filter(n => n.payload?.riderId === id).length,
  };
}

const working = { retired: false, onHorse: 1, notices: 1 };
const gone = { retired: true, onHorse: 0, notices: 1 };

/** The weekly pass as it runs at `instant`. */
async function passAt(instant) {
  jest.useFakeTimers({ now: new Date(instant), doNotFake: realExceptDate });
  try {
    return await processRiderRetirement();
  } finally {
    jest.useRealTimers();
  }
}

/** One scheduled run: the registry entry, through the cron service, under the job lock. */
const runJob = () =>
  cronJobService.runWithHeartbeat(retirementJob.jobName, () => retirementJob.run(cronJobService), {
    applyLock: retirementJob.applyLock,
    lockKey: retirementJob.lockKey,
  });

describe('a second run in the same game week (Equoria-kf5im)', () => {
  it('the scheduled job run twice: one notice, and the rider stays', async () => {
    await runJob();
    expect(await stateOf(rider)).toEqual(working);

    // Told a week ago, so due now: proves the second run did its work.
    const due = await makeRider(sameGameClockDaysLater(new Date(), -7));
    await runJob();
    expect((await stateOf(due)).retired).toBe(true);
    expect(await stateOf(rider)).toEqual(working);
  }, 60000);

  it('two passes at the same moment, then a third: one notice, and the rider stays', async () => {
    const passes = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "riders" WHERE "id" = ${rider.id} FOR UPDATE`,
      [processRiderRetirement, processRiderRetirement],
    );
    expect(passes.filter(pass => pass.noticedIds.includes(rider.id))).toHaveLength(1);
    expect(await stateOf(rider)).toEqual(working);

    const third = await processRiderRetirement();
    expect(third.retiredIds).not.toContain(rider.id);
    expect(await stateOf(rider)).toEqual(working);
  }, 60000);
});

describe('the week is seven Eastern calendar days (Equoria-kf5im)', () => {
  /** Run the pass at each instant and compare what the player has after it. */
  async function expectAfterEach(steps) {
    for (const [instant, expected] of steps) {
      await passAt(instant);
      expect({ instant, ...(await stateOf(rider)) }).toEqual({ instant, ...expected });
    }
  }

  it('the normal next week: told on Monday, retired the next Monday, even by a run that starts a little sooner', async () => {
    await expectAfterEach([
      ['2027-01-11T09:30:02-05:00', working],
      ['2027-01-17T23:59:59-05:00', working],
      ['2027-01-18T09:30:00-05:00', gone],
    ]);
  }, 60000);

  it('a late run after an outage: told on Thursday, kept on Monday, retired the Monday after', async () => {
    await expectAfterEach([
      ['2027-01-14T15:00:00-05:00', working],
      ['2027-01-18T09:30:00-05:00', working],
      ['2027-01-25T09:30:00-05:00', gone],
    ]);
  }, 60000);

  it('an outage over the next Monday: the late run retires a rider told more than a week ago', async () => {
    await expectAfterEach([
      ['2027-01-11T09:30:00-05:00', working],
      ['2027-01-20T15:00:00-05:00', gone],
    ]);
  }, 60000);

  it('across the spring clock change: that week is an hour short and still a week', async () => {
    await expectAfterEach([
      ['2027-03-08T09:30:00-05:00', working],
      ['2027-03-14T23:30:00-04:00', working],
      ['2027-03-15T09:30:00-04:00', gone],
    ]);
  }, 60000);

  it('across the autumn clock change: 168 hours later is still the Sunday, so the rider stays until Monday', async () => {
    await expectAfterEach([
      ['2027-11-01T00:30:00-04:00', working],
      ['2027-11-07T23:30:00-05:00', working],
      ['2027-11-08T09:30:00-05:00', gone],
    ]);
  }, 60000);
});
