/**
 * How long a rider's or groom's retirement notice lasts: ONE rule for both kinds of
 * staff (owner ruling q58; riders Equoria-kf5im, grooms Equoria-b3511).
 */

import { gameDayIndex } from '../utils/gameTime.mjs';

/**
 * In Eastern calendar days: Monday's to the next Monday's pass is always 7, whichever
 * starts a few seconds sooner and whatever the clocks did.
 */
const noticeGameDays = 7;

/**
 * Has a notice sent at `noticeSentAt` had its whole week by `now`?
 *
 * @param {Date} noticeSentAt
 * @param {Date} [now]
 * @returns {boolean}
 */
export function noticeWeekIsOver(noticeSentAt, now = new Date()) {
  return gameDayIndex(now) - gameDayIndex(noticeSentAt) >= noticeGameDays;
}
