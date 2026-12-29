/**
 * The outages players were given time back for (Equoria-82zoc). A job that makes up work the
 * server missed asks here first: a time-back says the game stood still, so nothing came due.
 */

import prisma from '../../../../packages/database/prismaClient.mjs';
import { sameGameClockDaysLater } from '../../../utils/gameTime.mjs';
import { wholeGameWeeks } from './timeBackWindow.mjs';

/** The outages of these time-backs that ended after `since`, one for each, oldest first. */
const outagesOf = (where, since, client) =>
  client.timeBack.findMany({
    where: { ...where, windowEnd: { gt: since } },
    orderBy: { windowStart: 'asc' },
    select: { windowStart: true, windowEnd: true },
  });

/** These outages, oldest first, with the ones that meet as one. */
function joined(parts) {
  const outages = [];
  for (const { windowStart, windowEnd } of parts) {
    const before = outages.at(-1);
    if (before && windowStart <= before.windowEnd) {
      before.windowEnd = new Date(Math.max(before.windowEnd, windowEnd));
    } else {
      outages.push({ windowStart, windowEnd });
    }
  }
  return outages;
}

/**
 * Time-backs applied and not undone whose outage ended after `since`, oldest first. An outage given
 * back in parts that meet (one part is at most 30 days) is one outage.
 * @param {Date} since
 * @param {Object} [client] - a transaction client
 * @returns {Promise<Array<{windowStart: Date, windowEnd: Date}>>}
 */
export const appliedTimeBackWindows = async (since, client = prisma) =>
  joined(await outagesOf({ reversedAt: null }, since, client));

/**
 * Every outage the Staff page can ever have counted with: each time-back alone, also an undone one,
 * and every group of them that meet, as one. While it stood, the page named a day to pay that
 * counted its weeks as given back, and that day holds (Equoria-y4oni). Not just the longest one: an
 * outage joined with the next may give back other weeks than it did alone (Equoria-mcazm).
 */
export async function outagesEverGivenBack(since, client = prisma) {
  const parts = await outagesOf({}, since, client);
  // From each beginning to each end: an outage if the parts within it join into just that.
  return parts.flatMap(from =>
    parts.flatMap(to =>
      joined(
        parts.filter(
          part => part.windowStart >= from.windowStart && part.windowEnd <= to.windowEnd,
        ),
      ).filter(
        outage =>
          outage.windowStart.getTime() === from.windowStart.getTime() &&
          outage.windowEnd.getTime() === to.windowEnd.getTime(),
      ),
    ),
  );
}

/**
 * Did one of these outages give the game week from `start` to `end` back? An outage gives back as
 * many weeks as it has whole game weeks, like the unpaid marks it moves, so one shorter than a week
 * gives back none. They are the weeks it covers and, when those are one too few, also the week it
 * began in: that week and the one it ended in then had no more than a week of play between them.
 * The answer is the same whenever it is asked, so a week settled late is settled as on its Sunday.
 */
export function weekGivenBack(outages, { start, end }) {
  return outages.some(({ windowStart, windowEnd }) => {
    if (windowStart <= start) {
      return windowEnd >= end;
    }
    const weeks = wholeGameWeeks(windowStart, windowEnd);
    return weeks > 0 && windowStart < end && windowEnd < sameGameClockDaysLater(end, 7 * weeks);
  });
}
