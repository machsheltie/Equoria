/**
 * How long a player has to pay an unpaid groom or rider (owner ruling Q-DESK-1156 A,
 * Equoria-y4oni): always one full week after the game's message, also when the game was late
 * sending it. One definition for grooms and riders.
 *
 * On time, the message goes out minutes after the unpaid pay week ends on Sunday 00:00 Eastern, and
 * the week that has just begun is the player's week to pay. A late message (the server missed that
 * Sunday, or the pass failed) arrives inside a week already running: that week never counts against
 * the player, and the next one is their full week. Either way staff leave only when a pay week ends,
 * never in the middle of one.
 *
 * The message and the pay row of an owed week are written in one transaction, so the row's
 * `createdAt` is when the player was told. No database access here: the caller reads the rows.
 */

import {
  gameDateKey,
  gameDayIndex,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../../utils/gameTime.mjs';

/**
 * A message this soon after its week ended is on time: the Sunday job starts at 00:07 Eastern and
 * its first retry at 00:17.
 */
const onTimeMs = 30 * 60 * 1000;
const fullWeekMs = 7 * 24 * 60 * 60 * 1000;

/** The start of the pay week holding `instant`, moved by `weeks`. Pay weeks start on Sunday. */
const payWeekOf = (instant, weeks = 0) =>
  startOfGameDayIndex(gameDayIndex(startOfGameWeek(instant, 0)) + 7 * weeks);

/**
 * Was the player told in time to have had all of the pay week starting `payWeekStart` to pay? One
 * owed week they were told of in time is enough. With no owed row there is nothing to say the
 * message was late, and they were.
 *
 * @param {Array<{paymentDate: Date, createdAt: Date}>} owed - the owed weeks before `payWeekStart`
 * @param {Date} payWeekStart
 * @returns {boolean}
 */
export function hadFullWeekToPay(owed, payWeekStart) {
  return (
    owed.length === 0 ||
    owed.some(
      ({ paymentDate, createdAt }) =>
        createdAt < payWeekStart || createdAt - payWeekOf(paymentDate, 1) < onTimeMs,
    )
  );
}

/**
 * The same question when the owner's own payday fails in a pay week still running. The oldest owed
 * row was written with the message. Written by a payday, inside its own week, it is judged by the
 * clock: seven days since. Written by the week-end job, the player's full week must be over, so it
 * is the week before this one that must have been theirs in full.
 *
 * @param {Array<{paymentDate: Date, createdAt: Date}>} owed - the owed weeks before `payWeekStart`
 * @param {Date} payWeekStart - the running week
 * @param {Date} now
 * @returns {boolean}
 */
export function hadFullWeekBeforePayday(owed, payWeekStart, now) {
  if (owed.length === 0) {
    return true;
  }
  const [told] = [...owed].sort((a, b) => a.createdAt - b.createdAt);
  if (told.createdAt < payWeekOf(told.paymentDate, 1)) {
    return now - told.createdAt >= fullWeekMs;
  }
  const lastWeek = payWeekOf(payWeekStart, -1);
  const before = owed.filter(week => week.paymentDate < lastWeek);
  return before.length > 0 && hadFullWeekToPay(before, lastWeek);
}

/**
 * The last day an unpaid groom or rider can be paid before they leave: the Saturday that ends the
 * first pay week which can cost the player this one. The message and the Staff page name it.
 * Only a week after the marked one can, and a time-back may have moved the mark to a week still to
 * come.
 *
 * @param {Object} params
 * @param {Array<{paymentDate: Date, createdAt: Date}>} params.owed - weeks owed before this one
 * @param {Date} params.unpaidSince - the unpaid mark
 * @param {boolean} params.thisWeekPaid - this week is paid, so it cannot cost them
 * @param {Date} [params.now]
 * @returns {string} 'YYYY-MM-DD', an Eastern calendar date
 */
export function lastDayToPay({ owed, unpaidSince, thisWeekPaid, now = new Date() }) {
  const thisWeek = payWeekOf(now);
  const thisWeekCounts =
    !thisWeekPaid && unpaidSince < thisWeek && hadFullWeekToPay(owed, thisWeek);
  const leavesOn = Math.max(payWeekOf(now, thisWeekCounts ? 1 : 2), payWeekOf(unpaidSince, 2));
  return gameDateKey(startOfGameDayIndex(gameDayIndex(new Date(leavesOn)) - 1));
}
