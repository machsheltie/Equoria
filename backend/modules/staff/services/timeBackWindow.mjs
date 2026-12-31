/**
 * The outage window's calendar maths for time-back (split from timeBackRules.mjs,
 * Equoria-m1wpx): whole Eastern game weeks and the bound values the rules' SQL reads.
 */

import { Prisma } from '../../../../packages/database/prismaClient.mjs';
import { gameDateParts, sameGameClockDaysLater } from '../../../utils/gameTime.mjs';

const msPerDay = 86_400_000;
const careWindowDays = 60; // the longest trailing care window

/** An instant's Eastern wall-clock reading, written as a UTC instant (ms). */
function easternWallMs(date) {
  const p = gameDateParts(date);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/**
 * Whole game weeks from `start` to `end`: the most k for which k Eastern
 * calendar weeks after `start`, at the same Eastern clock time, is not after
 * `end`. Sunday midnight to Sunday midnight is one week even when the clocks
 * sprang forward in between (167 hours).
 */
export function wholeGameWeeks(start, end) {
  let weeks = 0;
  while (sameGameClockDaysLater(start, 7 * (weeks + 1)).getTime() <= end.getTime()) {
    weeks += 1;
  }
  return weeks;
}

/**
 * The window's bound values for SQL. `start`/`end` are Dates; `startDate` /
 * `endDate` are the Eastern calendar dates of the window as 'YYYY-MM-DD'.
 *
 * `pause` is the real time elapsed (instants move by it). Day and week counts
 * are read on the Eastern clock, never as a millisecond delta, so a 23- or
 * 25-hour daylight-saving day is still one game day: `days` is the window's
 * Eastern wall-clock length rounded to whole days, `weeks` its whole game weeks.
 */
export function windowParams({
  start,
  end,
  startDate,
  endDate,
  pauseMs,
  todayDate,
  now = new Date(),
}) {
  const days = Math.round((easternWallMs(end) - easternWallMs(start)) / msPerDay);
  const weeks = wholeGameWeeks(start, end);
  const at = date => Prisma.sql`(${date.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
  return {
    s: at(start),
    e: at(end),
    now: at(now),
    careWindowStart: at(sameGameClockDaysLater(start, -careWindowDays)),
    pause: Prisma.sql`make_interval(secs => ${pauseMs / 1000}::double precision)`,
    weeks,
    days,
    startDate,
    endDate,
    todayDate,
  };
}
