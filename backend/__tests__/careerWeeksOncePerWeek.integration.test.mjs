/**
 * Staff age one year a week, however often the weekly jobs run (Equoria-bvddn.18).
 *
 * The job lock stops two servers running a job at the same moment, not one after the other. Both
 * weekly career jobs run here as the schedule runs them: by their registry entry, through the
 * cron service, under the job lock, on the real database.
 *
 * Game-wide suite lock exclusive: the rider and trainer job, the groom job, incrementWeeklyCareerWeeks,
 * setJobHold, applyTimeBack and undoTimeBack run over every player's rows. The career weeks this
 * file dates in the past would also make those pay weeks payable for any suite beside it
 * (gameWasDown, staffPayWeeks.mjs); every scenario removes its own.
 *
 * @gameWideLock exclusive
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import '../app.mjs';
import prisma from '../../packages/database/prismaClient.mjs';
import cronJobService from '../services/cronJobs.mjs';
import riderTrainerJob from '../services/jobs/weeklyRiderTrainerCareerJob.mjs';
import groomJob from '../services/jobs/groomCareerProgressionJob.mjs';
import { processWeeklyCareerProgression } from '../modules/grooms/index.mjs';
import { incrementWeeklyCareerWeeks } from '../modules/trainers/index.mjs';
import { checkFreshCode, requestFreshCode } from '../modules/staff/services/staffFreshCodeService.mjs';
import { setJobHold } from '../modules/staff/services/jobHoldService.mjs';
import { applyTimeBack, undoTimeBack } from '../modules/staff/services/timeBackService.mjs';
import {
  createUserFactory,
  startEmailCapture,
  stopEmailCapture,
  uid,
} from '../modules/staff/__tests__/helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  restoreHold,
  snapshotHold,
  toMinute,
  untilRecordCoversThisMinute,
} from '../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { gameDayIndex, sameGameClockDaysLater, startOfGameDayIndex, startOfGameWeek } from '../utils/gameTime.mjs';
import { createCleanupTracker } from './helpers/failLoudCleanup.mjs';
import { deleteUsersInLockOrder } from './helpers/deleteUsersInLockOrder.mjs';
import { createBarrierClient, raceBehindLock } from './helpers/rowLockBarrier.mjs';
import { waitUntilClock } from './helpers/waitUntilClock.mjs';

const minute = 60_000;
const careerJobs = [riderTrainerJob, groomJob];
const { makeUser, createdUserIds } = createUserFactory('onceaweek');
const cleanup = createCleanupTracker();
const barrierClient = createBarrierClient();

let suiteStart;
let holdBefore;
let player;
let made;

beforeAll(async () => {
  suiteStart = new Date();
  holdBefore = await snapshotHold();
});

beforeEach(async () => {
  // A scenario that began seconds before Monday 00:00 Eastern would end in the next game week.
  const soon = new Date(Date.now() + 2 * minute);
  if (startOfGameWeek(soon, 1) > new Date()) {
    await waitUntilClock(startOfGameWeek(soon, 1).getTime());
  }
  await prisma.gameControl.deleteMany({ where: { id: 1 } });
  made = { groom: [], rider: [], trainer: [] };
  player = await makeUser('user');

  cleanup.add(() => restoreHold(holdBefore), 'job hold');
  cleanup.add(async () => {
    const mine = { in: createdUserIds };
    const timeBacks = await prisma.timeBack.findMany({ where: { appliedById: mine }, select: { id: true } });
    const ids = { in: timeBacks.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }, 'time-backs');
  for (const staffKind of Object.keys(made)) {
    cleanup.add(
      () => prisma.staffCareerTick.deleteMany({ where: { staffKind, staffId: { in: made[staffKind] } } }),
      `${staffKind} career weeks`,
    );
    cleanup.add(() => prisma[staffKind].deleteMany({ where: { id: { in: made[staffKind] } } }), `${staffKind}s`);
  }
  cleanup.add(
    () =>
      prisma.cronRunLog.deleteMany({
        where: { jobName: { in: careerJobs.map(job => job.jobName) }, startedAt: { gte: suiteStart } },
      }),
    'run logs',
  );
  cleanup.add(async () => {
    const mine = { in: createdUserIds };
    await prisma.staffActionLog.deleteMany({ where: { actorId: mine } });
    await prisma.staffCheckinCode.deleteMany({ where: { userId: mine } });
    await deleteUsersInLockOrder(createdUserIds);
  }, 'players and their notices');
}, 3 * minute);

afterEach(() => cleanup.run(), minute);
afterAll(() => barrierClient.$disconnect());

/** One scheduled run: the registry entry, through the cron service, as start() runs it. */
const runJob = job =>
  cronJobService.runWithHeartbeat(job.jobName, () => job.run(cronJobService), {
    applyLock: job.applyLock,
    lockKey: job.lockKey,
  });

async function makeStaff(staffKind, data) {
  const row = await prisma[staffKind].create({ data: { userId: player.id, careerWeeks: 5, ...data } });
  made[staffKind].push(row.id);
  return row;
}

/** A groom aged 25 who retires at 60, unless told otherwise. */
const makeGroom = ({ retirementAge = 60, noticeSentAt = null, ...data } = {}) =>
  makeStaff('groom', {
    name: `TestFixture-once-${uid()}`,
    personality: 'gentle',
    startAge: 20,
    retirementSchedule: { create: { retirementAge, noticeSentAt } },
    ...data,
  });
const makeRider = () =>
  makeStaff('rider', { firstName: 'TestFixture', lastName: `once-${uid()}`, personality: 'methodical' });
const makeTrainer = () =>
  makeStaff('trainer', {
    firstName: 'TestFixture',
    lastName: `once-${uid()}`,
    personality: 'focused',
    speciality: 'Dressage',
  });

/** A career week on record, already counted in the fixture's careerWeeks. */
const recordWeek = (staffKind, { id }, tickedAt = new Date()) =>
  prisma.staffCareerTick.create({ data: { staffKind, staffId: id, tickedAt } });

const weeksOnRecord = async (staffKind, { id }) =>
  (await prisma.staffCareerTick.findMany({ where: { staffKind, staffId: id }, orderBy: { tickedAt: 'asc' } })).map(
    row => row.tickedAt,
  );

/** Years worked, and how many career weeks are on record. */
async function career(staffKind, row) {
  const { careerWeeks } = await prisma[staffKind].findUniqueOrThrow({ where: { id: row.id } });
  return { careerWeeks, onRecord: (await weeksOnRecord(staffKind, row)).length };
}

const noticesOf = type => prisma.notification.count({ where: { userId: player.id, type } });

describe('a second run in the same game week', () => {
  it('ages nobody again: rider, trainer and groom', async () => {
    const [rider, trainer, groom] = [await makeRider(), await makeTrainer(), await makeGroom()];
    for (const job of [...careerJobs, ...careerJobs]) {
      await runJob(job);
    }
    expect(await career('rider', rider)).toEqual({ careerWeeks: 6, onRecord: 1 });
    expect(await career('trainer', trainer)).toEqual({ careerWeeks: 6, onRecord: 1 });
    expect(await career('groom', groom)).toEqual({ careerWeeks: 6, onRecord: 1 });
  });

  it('finishes a run that stopped halfway: only those not aged yet age', async () => {
    const aged = { rider: await makeRider(), trainer: await makeTrainer(), groom: await makeGroom() };
    const missed = { rider: await makeRider(), trainer: await makeTrainer(), groom: await makeGroom() };
    // 00:00 on Monday itself is this week.
    const monday = startOfGameWeek(new Date(), 1);
    for (const staffKind of Object.keys(aged)) {
      await recordWeek(staffKind, aged[staffKind], monday);
    }
    for (const job of careerJobs) {
      await runJob(job);
    }
    for (const staffKind of Object.keys(aged)) {
      expect(await career(staffKind, aged[staffKind])).toEqual({ careerWeeks: 5, onRecord: 1 });
      expect(await career(staffKind, missed[staffKind])).toEqual({ careerWeeks: 6, onRecord: 1 });
    }
  });

  it('still retires a groom who reached the age, once, and reports that age', async () => {
    // Told seven game days ago: its week of notice is over (Equoria-b3511).
    const noticeSentAt = sameGameClockDaysLater(new Date(), -7);
    const groom = await makeGroom({ careerWeeks: 30, retirementAge: 50, noticeSentAt });
    await recordWeek('groom', groom);

    const { retirements } = await runJob(groomJob);
    expect(retirements.filter(entry => entry.groomId === groom.id)).toEqual([
      expect.objectContaining({ ageYears: 50 }),
    ]);
    await runJob(groomJob);

    expect(await career('groom', groom)).toEqual({ careerWeeks: 30, onRecord: 1 });
    expect((await prisma.groom.findUniqueOrThrow({ where: { id: groom.id } })).retired).toBe(true);
    expect(await noticesOf('groomRetired')).toBe(1);
    expect(await noticesOf('groomRetiring')).toBe(0);
  });

  it('still sends a notice that is missing, once, without another year', async () => {
    const groom = await makeGroom({ careerWeeks: 29, retirementAge: 50 });
    await recordWeek('groom', groom);
    await runJob(groomJob);
    await runJob(groomJob);
    expect(await career('groom', groom)).toEqual({ careerWeeks: 29, onRecord: 1 });
    expect((await prisma.groom.findUniqueOrThrow({ where: { id: groom.id } })).retired).toBe(false);
    expect(await noticesOf('groomRetiring')).toBe(1);
  });

  it('adds no week in place of one a time-back gave back, so undo adds back exactly that one', async () => {
    startEmailCapture();
    try {
      const owner = await makeUser('owner');
      const proof = async purpose => {
        await requestFreshCode(owner, purpose);
        return checkFreshCode(owner, purpose, actionCodesFor(owner.email).at(-1));
      };
      const staff = { rider: await makeRider(), trainer: await makeTrainer(), groom: await makeGroom() };
      const everyoneHas = async expected => {
        for (const [staffKind, row] of Object.entries(staff)) {
          expect([staffKind, await career(staffKind, row)]).toEqual([staffKind, expected]);
        }
      };

      await untilRecordCoversThisMinute();
      const start = toMinute(Date.now());
      for (const job of careerJobs) {
        await runJob(job);
      }
      const end = new Date(toMinute(Date.now()).getTime() + 2 * minute);
      await everyoneHas({ careerWeeks: 6, onRecord: 1 });

      await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
      const { id: timeBackId } = await applyTimeBack(
        {
          actor: owner,
          input: { start: easternWall(start), end: easternWall(end) },
          proof: await proof('timeBackApply'),
        },
        new Date(end.getTime() + minute),
      );
      await everyoneHas({ careerWeeks: 5, onRecord: 1 });

      await setJobHold({ actor: owner, held: false });
      for (const job of careerJobs) {
        await runJob(job);
      }
      await everyoneHas({ careerWeeks: 5, onRecord: 1 });

      await setJobHold({ actor: owner, held: true, reason: 'Outage test' });
      await undoTimeBack({ actor: owner, timeBackId, proof: await proof('timeBackUndo') });
      await everyoneHas({ careerWeeks: 6, onRecord: 1 });
    } finally {
      stopEmailCapture();
    }
  }, 180_000);

  it('asks about the groom only once it has the groom’s lock', async () => {
    const groom = await makeGroom();
    const onceSince = startOfGameWeek(new Date(), 1);
    const pass = () => processWeeklyCareerProgression(player.id, { onceSince });
    const results = await raceBehindLock(
      barrierClient,
      tx => tx.$queryRaw`SELECT "id" FROM "grooms" WHERE "id" = ${groom.id} FOR UPDATE`,
      [pass, pass],
    );
    expect(results.map(({ processed, errors }) => ({ processed, errors }))).toEqual([
      { processed: 1, errors: [] },
      { processed: 1, errors: [] },
    ]);
    expect(await career('groom', groom)).toEqual({ careerWeeks: 6, onRecord: 1 });
  });
});

describe('the next year still comes', () => {
  it.each([
    ['the last minute of Sunday', monday => new Date(monday.getTime() - minute)],
    ['three weeks ago', monday => startOfGameDayIndex(gameDayIndex(monday) - 21)],
  ])('last aged %s: one new year, dated now, and none for the weeks between', async (_label, lastAged) => {
    const last = lastAged(startOfGameWeek(new Date(), 1));
    const staff = { rider: await makeRider(), trainer: await makeTrainer(), groom: await makeGroom() };
    for (const [staffKind, row] of Object.entries(staff)) {
      await recordWeek(staffKind, row, last);
    }
    const before = new Date();
    for (const job of careerJobs) {
      await runJob(job);
    }
    for (const [staffKind, row] of Object.entries(staff)) {
      expect(await career(staffKind, row)).toEqual({ careerWeeks: 6, onRecord: 2 });
      const [first, added] = await weeksOnRecord(staffKind, row);
      expect(first).toEqual(last);
      expect(added.getTime()).toBeGreaterThanOrEqual(before.getTime());
    }
  });

  it('a pass not told to age once a week adds a year each time', async () => {
    const [rider, trainer, groom] = [await makeRider(), await makeTrainer(), await makeGroom()];
    for (let pass = 0; pass < 2; pass++) {
      await incrementWeeklyCareerWeeks();
      await processWeeklyCareerProgression(player.id);
    }
    expect(await career('rider', rider)).toEqual({ careerWeeks: 7, onRecord: 2 });
    expect(await career('trainer', trainer)).toEqual({ careerWeeks: 7, onRecord: 2 });
    expect(await career('groom', groom)).toEqual({ careerWeeks: 7, onRecord: 2 });
  });
});
