/**
 * Settling staff pay weeks (Equoria-hc96y; every ended week, Equoria-82zoc).
 *
 * Every ended pay week is settled once, oldest first: a groom or rider left unpaid for one week is
 * marked and cannot work; unpaid as well for a later week the player had in full after the message,
 * it leaves for the hiring pool (Q-DESK-1156 A). Takes no money: Pay Groom and Pay Rider are the
 * player's.
 *
 * Before Equoria-82zoc only the week that had just ended was looked at, once, on Sunday 00:07. A
 * Sunday the server missed, or a pass that failed, was never settled: the player had that week free
 * and unpaid staff stayed a week longer each time. Now the Sunday job, a daily job and the start of
 * the server all run this, and each looks back over the last `payWeeksLookedAt` ended weeks.
 *
 * Safe to run again: a week's own pay row says it is settled, and each groom's or rider's weeks are
 * one transaction under its own locks.
 *
 * A pass that fails never stops the others. It is named in `failed`, so the run is recorded as an
 * error (CronJobService), and the next run settles what it left.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import logger from '../../../utils/logger.mjs';
import { gameDayIndex, startOfGameDayIndex, startOfGameWeek } from '../../../utils/gameTime.mjs';
import { settleEndedGroomPayWeek } from '../../../modules/grooms/index.mjs';
import { repairRiderHireDates, settleEndedRiderPayWeek } from '../../../modules/riders/index.mjs';
import { appliedTimeBackWindows, weekGivenBack } from '../../../modules/staff/index.mjs';

/** Ended pay weeks one run looks at, the last one included. */
export const payWeeksLookedAt = 6;

/**
 * Did the running game leave a row in this week, besides the run log? Career weeks are recorded with
 * the weeks they add, every Monday; coins moved and requests answered are the
 * players'. Rows are only ever dated when they were written.
 */
async function gameLeftItsMark({ start, end }) {
  const during = { gte: start, lt: end };
  const select = { id: true };
  return (
    (await prisma.staffCareerTick.findFirst({ where: { tickedAt: during }, select })) !== null ||
    (await prisma.userTransaction.findFirst({ where: { createdAt: during }, select })) !== null ||
    (await prisma.auditLog.findFirst({ where: { createdAt: during }, select })) !== null
  );
}

/**
 * Was the game down for the whole of this week? It records a scheduled run every few minutes, so in
 * a week without one, after earlier ones, no player could pay. But a run is logged only when it can
 * be (cronJobMonitor.persistRunLog), so the week counts as down only when the game left no other
 * mark in it either. With no earlier run on record nobody can tell, and the week counts.
 */
async function gameWasDown({ start, end }) {
  const lastRun = await prisma.cronRunLog.findFirst({
    where: { startedAt: { lt: end } },
    orderBy: { startedAt: 'desc' },
    select: { startedAt: true },
  });
  return lastRun !== null && lastRun.startedAt < start && !(await gameLeftItsMark({ start, end }));
}

/**
 * Starts of the last `count` ended pay weeks, oldest first, without those the players could not pay
 * in: the game was down all week, or an outage gave the week back (weekGivenBack; a pause shorter
 * than a week gives none back, admin-time-back.md).
 */
async function endedPayWeeks(now, count) {
  // A pay week starts on Sunday, for grooms and riders (q268).
  const thisWeek = gameDayIndex(startOfGameWeek(now, 0));
  const startOfWeeksAgo = weeks => startOfGameDayIndex(thisWeek - 7 * weeks);
  const weeks = [];
  for (let ago = count; ago > 0; ago--) {
    weeks.push({ start: startOfWeeksAgo(ago), end: startOfWeeksAgo(ago - 1) });
  }
  const outages = await appliedTimeBackWindows(weeks[0].start);
  const payable = [];
  for (const week of weeks) {
    if (!weekGivenBack(outages, week) && !(await gameWasDown(week))) {
      payable.push(week.start);
    }
  }
  return payable;
}

/**
 * Settle the ended pay weeks for grooms and then riders. Before the riders, it corrects any hire
 * date an older server left behind during a deploy (Equoria-cs5sh.3).
 *
 * @param {Date} [now]
 * @param {{userId?: string|null}} [options] - settle ONE player's staff. Hire dates are corrected
 *   for every rider all the same, so a test must hold the game-wide lock.
 * @returns {Promise<{grooms: Object|null, riders: Object|null, failed: string[],
 *   staffPay: Object}>} never rejects;
 *   `failed` names each pass that failed, with its first error
 */
export async function settleStaffPayWeeks(now = new Date(), { userId = null } = {}) {
  const failed = [];
  /** One pass in its own try, so one that fails never skips the others. */
  const pass = async (name, work) => {
    try {
      const results = await work();
      logger.info(`[cronJobService] ${name} settled: ${JSON.stringify(results)}`);
      if (results.errors?.length > 0) {
        failed.push(`${name} (${results.errors.length} not settled; first: ${results.errors[0]})`);
      }
      return results;
    } catch (error) {
      logger.error(`[cronJobService] Error settling ${name}: ${error.message}`);
      failed.push(`${name} (${error.message})`);
      return null;
    }
  };

  const grooms = await pass('groom pay weeks', async () =>
    settleEndedGroomPayWeek(now, { userId, payWeeks: await endedPayWeeks(now, payWeeksLookedAt) }),
  );
  const hireDates = await pass('rider hire dates', async () => ({
    corrected: await repairRiderHireDates(),
  }));
  // With a hire date that could not be corrected, an older week may be charged to a player who did
  // not have the rider then: only the week just ended is settled, and the next run does the rest.
  const riders = await pass('rider pay weeks', async () =>
    settleEndedRiderPayWeek(now, {
      userId,
      payWeeks: await endedPayWeeks(now, hireDates ? payWeeksLookedAt : 1),
    }),
  );
  // Kept in the run's record, so what a run did can be read later.
  const staffPay = {
    groomsMarked: grooms?.graced ?? 0,
    groomsLeft: grooms?.released ?? 0,
    ridersMarked: riders?.graced ?? 0,
    ridersLeft: riders?.released ?? 0,
  };
  return { grooms, riders, failed, staffPay };
}

/**
 * The report when every pass settled; else an error naming the passes that did not (Equoria-qpqb3),
 * so the cron monitor records the run as failed and never as a success.
 */
export function requireStaffPaySettled(report) {
  if (report.failed.length > 0) {
    throw new Error(`Staff pay weeks not fully settled: ${report.failed.join('; ')}`);
  }
  return report;
}
