/**
 * Short lives of one unpaid groom or rider, week by week, for the tests of the day the page names
 * (Equoria-y4oni, Equoria-mcazm): each step is done at its own date, and the page read around it.
 *
 * Real DB, the real pay routes, settlement, payday, let go and hire, and the real time-back with the
 * Owner's fresh codes. Only the date is set, by the weeks a file plays. It holds the
 * nightly jobs and moves every player's rows, so a file that uses it takes the game-wide lock.
 */

import { expect, beforeAll, afterAll, afterEach, beforeEach } from '@jest/globals';

import prisma from '../../../packages/database/prismaClient.mjs';
import { settleStaffPayWeeks } from '../../services/jobs/impl/staffPayWeeks.mjs';
import { gameDateKey, gameDayIndex, startOfGameDayIndex } from '../../utils/gameTime.mjs';
import * as groomPay from '../../modules/grooms/__tests__/helpers/groomPayFixtures.mjs';
import { arrearsOwedStatuses } from '../../modules/grooms/services/groomFeeBasisService.mjs';
import { replayGroomPayrollTx } from '../../modules/grooms/services/groomPayrollReplay.mjs';
import {
  getGroomPayStatus,
  payGroom,
} from '../../modules/grooms/services/groomPlayerPayService.mjs';
import { processWeeklySalaries } from '../../modules/grooms/services/groomSalaryService.mjs';
import * as riderPay from '../../modules/riders/__tests__/helpers/riderPayFixtures.mjs';
import { replayRiderPayrollTx } from '../../modules/riders/services/riderPayrollReplay.mjs';
import {
  getRiderPayStatus,
  payRider,
} from '../../modules/riders/services/riderPlayerPayService.mjs';
import { riderArrearsOwedStatus } from '../../modules/riders/services/riderUnpaidService.mjs';
import {
  createUserFactory,
  startEmailCapture,
  stopEmailCapture,
} from '../../modules/staff/__tests__/helpers/staffFixtures.mjs';
import {
  actionCodesFor,
  easternWall,
  restoreHold,
  snapshotHold,
} from '../../modules/staff/__tests__/helpers/timeBackFixtures.mjs';
import { setJobHold } from '../../modules/staff/services/jobHoldService.mjs';
import {
  checkFreshCode,
  requestFreshCode,
} from '../../modules/staff/services/staffFreshCodeService.mjs';
import {
  applyTimeBack,
  easternWallTimeInstants,
  undoTimeBack,
  wallTimeOccurrences,
} from '../../modules/staff/services/timeBackService.mjs';
import { atInstant } from './atInstant.mjs';
import { deleteUsersInLockOrder } from './deleteUsersInLockOrder.mjs';

/**
 * The weeks a test file plays, numbered from the one that begins on `firstSunday`, 'YYYY-MM-DD'.
 * `time`: `hour`:`min` Eastern on day `day` (0 = Sunday) of pay week `n`.
 */
export function weeksFrom(firstSunday) {
  const first = gameDayIndex(new Date(`${firstSunday}T12:00:00Z`));
  const dayStart = (n, day = 0) => startOfGameDayIndex(first + 7 * n + day);
  const time = (n, day, hour = 0, min = 0) =>
    new Date(dayStart(n, day).getTime() + (hour * 60 + min) * 60_000);
  return {
    dayStart,
    time,
    sunday: n => time(n, 0, 0, 7),
    saturday: n => gameDateKey(dayStart(n, 6)),
    /** What the database dates by its own clock, which these tests do not move, is later than any week here. */
    byDatabaseClock: { gt: time(10, 0) },
  };
}

const mayAndJune = weeksFrom('2026-05-03');
export const { dayStart, time, sunday, saturday, byDatabaseClock } = mayAndJune;

/** Which reading of its Eastern time `instant` is: the time-back asks when the clocks repeat it. */
const occurrenceOf = instant => {
  const readings = easternWallTimeInstants(easternWall(instant));
  return wallTimeOccurrences[readings.findIndex(at => at.getTime() === instant.getTime())];
};

/**
 * Everything one test file needs. Call it once, at the top of the file: it registers the file's
 * hooks, which hold the jobs, clean up after each case and take everything away at the end.
 *
 * @param {string} prefix - the file's own, for the names of what it makes
 * @param {string} ownerTag - the same for its Owners
 * @param {ReturnType<typeof weeksFrom>} [weeks] - the weeks it plays; May and June 2026 if not given
 */
export function createUnpaidStaffLives(prefix, ownerTag, weeks = mayAndJune) {
  const { dayStart, time, sunday, saturday, byDatabaseClock } = weeks;
  const { makeUser, createdUserIds } = createUserFactory(ownerTag);
  const groomSide = groomPay.createGroomPayFixtures(prefix);
  const riderSide = riderPay.createRiderPayFixtures(prefix);
  let holdBefore;

  const logRun = (jobName, startedAt) =>
    prisma.cronRunLog.create({
      data: { jobName, startedAt, finishedAt: startedAt, status: 'success' },
    });

  /** Every case plays the same weeks, so none may see another's time-back, undone or not. */
  async function removeTimeBacks() {
    const applied = await prisma.timeBack.findMany({
      where: { appliedById: { in: createdUserIds } },
      select: { id: true },
    });
    const ids = { in: applied.map(row => row.id) };
    await prisma.timeBackChange.deleteMany({ where: { timeBackId: ids } });
    await prisma.timeBack.deleteMany({ where: { id: ids } });
  }

  beforeAll(async () => {
    holdBefore = await snapshotHold();
    const { cleanup } = groomSide;
    const scope = { in: createdUserIds };
    cleanup.add(() => restoreHold(holdBefore), 'job hold');
    cleanup.add(removeTimeBacks, 'time-backs');
    cleanup.add(
      () => prisma.staffActionLog.deleteMany({ where: { actorId: scope } }),
      'action log',
    );
    cleanup.add(() => prisma.staffCheckinCode.deleteMany({ where: { userId: scope } }), 'codes');
    cleanup.add(() => deleteUsersInLockOrder(createdUserIds), 'owners');
    await prisma.gameControl.deleteMany({ where: { id: 1 } });
    await setJobHold({ actor: await makeUser('owner'), held: true, reason: 'Outage test' });
    // The game ran in every week a run here looks at.
    for (let n = -7; n < 9; n++) {
      await logRun(prefix, time(n, 1, 12));
    }
  }, 60_000);

  const settledJob = 'weeklySalaries';
  const settledHere = { jobName: settledJob, startedAt: { gte: time(-7, 0), lt: time(9, 0) } };

  afterAll(async () => {
    await prisma.cronRunLog.deleteMany({ where: { OR: [{ jobName: prefix }, settledHere] } });
    await riderSide.cleanup.run();
    await groomSide.cleanup.run();
  }, 60_000);

  beforeEach(() => startEmailCapture());
  // No case leaves its time-back applied, or its settlement on record.
  afterEach(async () => {
    const open = await prisma.timeBack.findMany({
      where: { appliedById: { in: createdUserIds }, reversedAt: null },
      select: { id: true },
    });
    for (const { id } of open) {
      await undo(id);
    }
    await removeTimeBacks();
    await prisma.cronRunLog.deleteMany({ where: settledHere });
    stopEmailCapture();
  }, 60_000);

  /** A fresh code each time, from an Owner of its own: one account may ask for only a few. */
  async function ownerWithProof(purpose) {
    const actor = await makeUser('owner', { emailVerifiedAt: groomPay.longAgo });
    await requestFreshCode(actor, purpose);
    return {
      actor,
      proof: await checkFreshCode(actor, purpose, actionCodesFor(actor.email).at(-1)),
    };
  }
  const undo = async timeBackId =>
    undoTimeBack({ ...(await ownerWithProof('timeBackUndo')), timeBackId });
  /** The outage from `start` to `end`, given back; its number. */
  const giveBack = async (start, end) => {
    const { id } = await applyTimeBack({
      ...(await ownerWithProof('timeBackApply')),
      input: {
        start: easternWall(start),
        end: easternWall(end),
        startOccurrence: occurrenceOf(start),
        endOccurrence: occurrenceOf(end),
      },
    });
    // Dated by the real clock, not the one these tests set.
    await prisma.timeBack.update({ where: { id }, data: { appliedAt: new Date() } });
    return id;
  };

  const kinds = {
    groom: {
      make: player => groomSide.makeGroom(player, { startedAt: time(-1, 3) }),
      row: groomPay.groomRow,
      dateRows: (groom, paymentDate) =>
        prisma.groomSalaryPayment.updateMany({
          where: { groomId: groom.id },
          data: { paymentDate },
        }),
      weekPrice: groomPay.weekPrice,
      pay: payGroom,
      replayTx: replayGroomPayrollTx,
      lineAt: async (player, groom, now) =>
        (await getGroomPayStatus(player.id, now)).grooms.find(line => line.groomId === groom.id),
      letGo: groomPay.letGo,
      hire: groomPay.hire,
      hiredNow: () => {},
      /** The start of each week this player owes. */
      owedWeeks: async (player, groom) =>
        (
          await prisma.groomSalaryPayment.findMany({
            where: {
              userId: player.id,
              groomId: groom.id,
              status: { in: [...arrearsOwedStatuses] },
            },
            select: { paymentDate: true },
          })
        ).map(row => row.paymentDate.getTime()),
      /** The database dates the last change of a pay row: that was now. */
      writtenNow: player =>
        prisma.groomSalaryPayment.updateMany({
          where: { userId: player.id, updatedAt: byDatabaseClock },
          data: { updatedAt: new Date() },
        }),
    },
    rider: {
      // The hire paid its own week, as every hire does.
      make: async player => {
        const hired = { hiredAt: time(-1, 3), createdAt: time(-1, 3) };
        const rider = await riderSide.makeRider(player, hired);
        await riderPay.payRow(player, rider, dayStart(-1), 'paid');
        return rider;
      },
      row: riderPay.riderRow,
      dateRows: (rider, paymentDate) =>
        prisma.riderSalaryPayment.updateMany({
          where: { riderId: rider.id },
          data: { paymentDate },
        }),
      weekPrice: riderPay.weekPrice,
      pay: payRider,
      replayTx: replayRiderPayrollTx,
      lineAt: async (player, rider, now) =>
        (await getRiderPayStatus(player.id, now)).riders.find(line => line.riderId === rider.id),
      letGo: riderPay.letGo,
      hire: riderPay.hire,
      // The hire's ledger line is dated by the real clock, not the one these tests set, and the settlement reads the hire's
      // date back from it. An earlier hire keeps its own date.
      hiredNow: (rider, player) =>
        prisma.userTransaction.updateMany({
          where: { userId: player.id, createdAt: byDatabaseClock },
          data: { createdAt: new Date() },
        }),
      owedWeeks: async (player, rider) =>
        (
          await prisma.riderSalaryPayment.findMany({
            where: { userId: player.id, riderId: rider.id, status: riderArrearsOwedStatus },
            select: { paymentDate: true },
          })
        ).map(row => row.paymentDate.getTime()),
      writtenNow: () => {},
    },
  };

  /** One groom or rider, whose player has almost no coins, through the weeks. */
  async function lifeOf(name, money = 10) {
    const kind = kinds[name];
    const player = await groomSide.makePlayer(money);
    const staff = await kind.make(player);
    let latestShown = '';

    const isHere = async () => (await kind.row(staff)).userId === player.id;
    /** The day the page names at `instant`. */
    const dayAt = async instant => {
      const day = (await kind.lineAt(player, staff, instant))?.lastDayToPay;
      if (day > latestShown) {
        latestShown = day;
      }
      return day;
    };
    /** Do `work` at `instant`; whoever it takes away had until the end of every day ever named. */
    const act = async (instant, work) => {
      await dayAt(instant);
      const result = await atInstant(instant, async () => {
        const done = await work();
        await kind.writtenNow(player);
        return done;
      });
      if (!(await isHere())) {
        expect({
          left: gameDateKey(instant),
          afterTheDayNamed: gameDateKey(instant) > latestShown,
        }).toEqual({
          left: gameDateKey(instant),
          afterTheDayNamed: true,
        });
      }
      await dayAt(instant);
      return result;
    };
    /** The scheduled settlement, with the record a run that worked leaves. */
    const settle = instant =>
      act(instant, async () => {
        expect((await settleStaffPayWeeks(new Date(), { userId: player.id })).failed).toEqual([]);
        await logRun(settledJob, instant);
      });
    const payday = instant =>
      act(instant, () => processWeeklySalaries(new Date(), { userId: player.id }));
    /** All of it is paid: no day is named any more, and those named for it are done with. */
    const payAll = async instant => {
      await act(instant, () => kind.pay(player.id, staff.id));
      expect((await kind.row(staff)).feeUnpaidSince).toBeNull();
      expect(await dayAt(instant)).toBeUndefined();
      latestShown = '';
    };
    /** Settled each Sunday and the Wednesday after; the day stays `day`, and they go right after it. */
    const expectLeavesOnSunday = async (n, from) => {
      for (let week = from; week < n; week++) {
        await settle(sunday(week));
        await settle(time(week, 3, 0, 17));
        expect([week, await isHere(), await dayAt(time(week, 6, 23, 59))]).toEqual([
          week,
          true,
          saturday(n - 1),
        ]);
      }
      await settle(sunday(n));
      expect(await isHere()).toBe(false);
    };
    return {
      kind,
      player,
      staff,
      isHere,
      dayAt,
      act,
      settle,
      payday,
      payAll,
      expectLeavesOnSunday,
    };
  }

  return { weeks, groomSide, kinds, lifeOf, giveBack, undo, ownerWithProof, logRun, settledJob };
}
