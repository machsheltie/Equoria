/**
 * A groom's one-week retirement notice is a whole week, however late the weekly job
 * ran (Equoria-b3511; the rider twin is Equoria-kf5im).
 *
 * The weekly pass retired a groom on age alone. A pass run late, on a Friday, aged the
 * groom to one year short and told the player; Monday's pass aged it again and retired
 * it, three days after the notice. The week is counted in Eastern calendar days.
 *
 * Real database, no mocks. The dated cases set the clock (Date only) by hand; timers
 * and the database keep running.
 *
 * Game-wide suite lock exclusive (Equoria-g750f.7): runs the weekly groom career job
 * over every player's rows.
 *
 * @gameWideLock exclusive
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { randomBytes } from 'node:crypto';

import '../../../app.mjs';
import prisma from '../../../../packages/database/prismaClient.mjs';
import cronJobService from '../../../services/cronJobs.mjs';
import careerJob from '../../../services/jobs/groomCareerProgressionJob.mjs';
import { createCleanupTracker } from '../../../__tests__/helpers/failLoudCleanup.mjs';
import { testHorseData } from '../../../__tests__/helpers/createTestHorse.mjs';
import { fixtureColor } from '../../../tests/helpers/fixtureColor.mjs';
import { sameGameClockDaysLater, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { processWeeklyCareerProgression } from '../index.mjs';

const prefix = `TestFixture-b3511-${randomBytes(4).toString('hex')}`;
const cleanup = createCleanupTracker();
const groomIds = [];
let suiteStart;
let player;
let horse;

const startAge = 20;
const retirementAge = 50;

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

/** A groom on the player's horse, `yearsShort` weekly passes from its retirement age. */
async function makeGroom({ yearsShort, noticeSentAt = null }) {
  const row = await prisma.groom.create({
    data: {
      userId: player.id,
      name: `${prefix}-${randomBytes(4).toString('hex')}`,
      personality: 'gentle',
      startAge,
      careerWeeks: retirementAge - startAge - yearsShort,
      retirementSchedule: { create: { retirementAge, noticeSentAt } },
    },
  });
  groomIds.push(row.id);
  await prisma.groomAssignment.create({
    data: { groomId: row.id, foalId: horse.id, userId: player.id, isActive: true },
  });
  return row;
}

beforeAll(async () => {
  suiteStart = new Date();
  // In the order they run: what points at a row goes before the row.
  cleanup.add(() => prisma.notification.deleteMany({ where: { userId: player.id } }), 'notices');
  cleanup.add(
    () => prisma.staffCareerTick.deleteMany({ where: { staffKind: 'groom', staffId: { in: groomIds } } }),
    'career weeks',
  );
  cleanup.add(() => prisma.groomAssignment.deleteMany({ where: { groomId: { in: groomIds } } }), 'assignments');
  cleanup.add(() => prisma.groom.deleteMany({ where: { id: { in: groomIds } } }), 'grooms');
  cleanup.add(() => prisma.horse.deleteMany({ where: { userId: player.id } }), 'horse');
  cleanup.add(() => prisma.user.deleteMany({ where: { id: player.id } }), 'player');
  cleanup.add(
    () => prisma.cronRunLog.deleteMany({ where: { jobName: careerJob.jobName, startedAt: { gte: suiteStart } } }),
    'run logs',
  );
  player = await prisma.user.create({
    data: {
      emailVerified: true,
      username: prefix,
      email: `${prefix}@example.com`,
      password: 'not-a-login',
      firstName: 'Groom',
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

afterEach(() => jest.useRealTimers());
afterAll(() => cleanup.run(), 60000);

/** What the player has: the groom's age, whether it still works and cares for the horse, and the notices. */
async function stateOf({ id }) {
  const [row, onHorse, notices] = await Promise.all([
    prisma.groom.findUniqueOrThrow({ where: { id }, select: { retired: true, careerWeeks: true } }),
    prisma.groomAssignment.count({ where: { groomId: id, isActive: true } }),
    prisma.notification.findMany({ where: { userId: player.id } }),
  ]);
  const told = type => notices.filter(n => n.type === type && n.payload?.groomId === id).length;
  return {
    age: startAge + row.careerWeeks,
    retired: row.retired,
    onHorse,
    retiringNotices: told('groomRetiring'),
    retiredNotices: told('groomRetired'),
  };
}

const working = age => ({ age, retired: false, onHorse: 1, retiringNotices: 1, retiredNotices: 0 });
const gone = age => ({ age, retired: true, onHorse: 0, retiringNotices: 1, retiredNotices: 1 });

/** One scheduled run: the registry entry, through the cron service, under the job lock. */
const runJob = () =>
  cronJobService.runWithHeartbeat(careerJob.jobName, () => careerJob.run(cronJobService), {
    applyLock: careerJob.applyLock,
    lockKey: careerJob.lockKey,
  });

describe('the scheduled job, days after the notice (Equoria-b3511)', () => {
  it('told three days ago: kept. Told seven days ago: retired by the same run', async () => {
    const told = days => ({ yearsShort: 1, noticeSentAt: sameGameClockDaysLater(new Date(), -days) });
    const recent = await makeGroom(told(3));
    const due = await makeGroom(told(7));

    await runJob();

    expect(await stateOf(due)).toEqual({ ...gone(50), retiringNotices: 0 });
    // No second notice either: the one given three days ago stands.
    expect(await stateOf(recent)).toEqual({ ...working(50), retiringNotices: 0 });
  }, 60000);
});

describe('the week is seven Eastern calendar days (Equoria-b3511)', () => {
  let groom;
  beforeEach(async () => {
    groom = await makeGroom({ yearsShort: 2 });
  });

  /** The player's weekly pass as the job runs it at `instant`: one year at most per game week. */
  async function passAt(instant) {
    jest.useFakeTimers({ now: new Date(instant), doNotFake: realExceptDate });
    try {
      return await processWeeklyCareerProgression(player.id, { onceSince: startOfGameWeek(new Date(), 1) });
    } finally {
      jest.useRealTimers();
    }
  }

  /** Run the pass at each instant and compare what the player has after it. */
  async function expectAfterEach(steps) {
    for (const [instant, expected] of steps) {
      const { errors } = await passAt(instant);
      expect({ instant, errors, ...(await stateOf(groom)) }).toEqual({ instant, errors: [], ...expected });
    }
  }

  it('the normal next week: told on Monday, retired the next Monday at its age, even by a run that starts a little sooner', async () => {
    await expectAfterEach([
      ['2027-01-11T09:45:02-05:00', working(49)],
      ['2027-01-17T23:59:59-05:00', working(49)],
      ['2027-01-18T09:45:00-05:00', gone(50)],
    ]);
  }, 60000);

  it('a run made up late on Friday: kept on Monday, retired the Monday after', async () => {
    await expectAfterEach([
      ['2027-01-15T15:00:00-05:00', working(49)],
      ['2027-01-18T09:45:00-05:00', working(50)],
      ['2027-01-21T23:59:59-05:00', working(50)],
      ['2027-01-25T09:45:00-05:00', gone(51)],
    ]);
  }, 60000);

  it('an outage over the next Monday: the late run retires a groom told more than a week ago', async () => {
    await expectAfterEach([
      ['2027-01-11T09:45:00-05:00', working(49)],
      ['2027-01-20T15:00:00-05:00', gone(50)],
    ]);
  }, 60000);

  it('across the spring clock change: that week is an hour short and still a week', async () => {
    await expectAfterEach([
      ['2027-03-08T09:45:00-05:00', working(49)],
      ['2027-03-15T09:45:00-04:00', gone(50)],
    ]);
  }, 60000);

  it('across the autumn clock change: 168 hours later is still the sixth day, so the groom stays', async () => {
    await expectAfterEach([
      ['2027-11-02T00:30:00-04:00', working(49)],
      ['2027-11-08T23:30:00-05:00', working(50)],
      ['2027-11-09T00:30:00-05:00', gone(50)],
    ]);
  }, 60000);
});
