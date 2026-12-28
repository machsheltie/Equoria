/**
 * When an unpaid groom or rider leaves (owner ruling Q-DESK-1156 A, Equoria-y4oni): always one full
 * week after the game's message, also when the game was late sending it, and never before the day
 * the message or the Staff page named has ended. One definition for grooms and riders.
 *
 * On time, the message goes out minutes after the unpaid pay week ends on Sunday 00:00 Eastern, and
 * the week that has just begun is the player's week to pay. A late message (the server missed that
 * Sunday, or the pass failed) arrives inside a week already running: that week never counts against
 * the player, and the next one is their full week.
 *
 * ONE QUESTION, `weekCosts`: does this pay week, ended unpaid, cost the player this one? The
 * settlement asks it before it sends anybody away, and `lastDayToPay` names the Saturday of the
 * first week for which the answer is yes. So the day named and the day they leave cannot differ.
 *
 * Nobody leaves inside a week, whoever runs the payday (Q-DESK-1202 A): a payday the owner runs by
 * hand only marks a groom, and the settlement sends it away once a later week has ended unpaid.
 *
 * The message and the pay row of an owed week are written in one transaction, so the row's
 * `createdAt` is when the player was told. No database access here: unpaidStaffState.mjs reads.
 *
 * @typedef {Object} UnpaidState - one unpaid groom or rider
 * @property {Date} unpaidSince - the unpaid mark, as far on as a time-back ever moved it
 * @property {Array<{paymentDate: Date, createdAt: Date}>} owed - the owed weeks, by their start
 * @property {Date|null} [paidAt] - the last time they were paid, by a payment or by the hire
 * @property {Array<{windowStart: Date, windowEnd: Date}>} [outages] - every outage ever given back
 */

import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../../utils/gameTime.mjs';
import { weekGivenBack } from './timeBackWindows.mjs';

/**
 * A message this soon after its week ended is on time: the Sunday job starts at 00:07 Eastern and
 * its first retry at 00:17.
 */
const onTimeMs = 30 * 60 * 1000;

/** The start of the pay week holding `instant`, moved by `weeks`. Pay weeks start on Sunday. */
const payWeekOf = (instant, weeks = 0) =>
  startOfGameDayIndex(gameDayIndex(startOfGameWeek(instant, 0)) + 7 * weeks);

/** The Eastern date of the last whole day before `instant`. */
const dayBefore = instant => gameDateKey(startOfGameDayIndex(gameDayIndex(instant) - 1));

/**
 * Was the player told in time to have had all of the pay week starting `payWeekStart` to pay? One
 * owed week they were told of in time is enough. With no owed row there is nothing to say the
 * message was late, and they were.
 *
 * @param {Array<{paymentDate: Date, createdAt: Date}>} owed - the owed weeks
 * @param {Date} payWeekStart - only the weeks before it count
 * @returns {boolean}
 */
export function hadFullWeekToPay(owed, payWeekStart) {
  const before = owed.filter(week => week.paymentDate < payWeekStart);
  return (
    before.length === 0 ||
    before.some(
      ({ paymentDate, createdAt }) =>
        createdAt < payWeekStart || createdAt - payWeekOf(paymentDate, 1) < onTimeMs,
    )
  );
}

/** Did the week-end settlement already decide this week: is there a row for it, written since? */
const alreadyDecided = (owed, payWeekStart) =>
  owed.some(
    ({ paymentDate, createdAt }) =>
      payWeekOf(paymentDate).getTime() === payWeekStart.getTime() &&
      createdAt >= payWeekOf(payWeekStart, 1),
  );

/**
 * Does the pay week starting `payWeekStart`, once it has ended unpaid, cost the player this groom
 * or rider? It does when it is a later week than the unpaid one, the player had all of it to pay,
 * has paid no week since (Q-DESK-1075 A), and it was never given back or settled before: a
 * time-back that is undone takes nothing away that the player was told.
 *
 * @param {UnpaidState} state
 * @param {Date} payWeekStart
 * @returns {boolean}
 */
export function weekCosts({ unpaidSince, owed, paidAt = null, outages = [] }, payWeekStart) {
  return (
    unpaidSince < payWeekStart &&
    !(paidAt !== null && paidAt >= payWeekStart) &&
    hadFullWeekToPay(owed, payWeekStart) &&
    !alreadyDecided(owed, payWeekStart) &&
    !weekGivenBack(outages, { start: payWeekStart, end: payWeekOf(payWeekStart, 1) })
  );
}

/**
 * The last day an unpaid groom or rider can be paid before they leave. The message and the Staff
 * page name it. A week that has ended but is not settled yet still decides: its Saturday is past,
 * and the next run takes them.
 *
 * @param {UnpaidState} state
 * @param {{now?: Date, settledAt?: Date|null}} [at] - `settledAt`: when the settlement last ran to
 *   its end. A week it has passed over since can no longer cost anything
 * @returns {string} 'YYYY-MM-DD', an Eastern calendar date
 */
export function lastDayToPay(state, { now = new Date(), settledAt = null } = {}) {
  const thisWeek = payWeekOf(now);
  let week = payWeekOf(state.unpaidSince, 1);
  const passedOver = () => week < thisWeek && settledAt !== null && settledAt >= payWeekOf(week, 1);
  while (passedOver() || !weekCosts(state, week)) {
    week = payWeekOf(week, 1);
  }
  return dayBefore(payWeekOf(week, 1));
}
