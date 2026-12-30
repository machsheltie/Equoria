/**
 * The unpaid mark the day to pay is counted from: what is on record, played again in the order it
 * happened (Equoria-ywieu.6). The mark on the row does not tell: undoing a time-back, or letting go
 * and hiring back, puts an older one there. No database access here: unpaidStaffState.mjs reads.
 *
 * ONE RULE. The mark begins at the owed week the player was told of first, and it never goes back.
 *   - Time given back moves it on by the outage's whole weeks, when it lies after the outage began.
 *   - Undoing that frees those weeks: the player keeps them, but time given back later may stand in
 *     their place. A week of it uses a freed one up when it was over before that one was given, or
 *     is partly the same lost time. A week lost later cannot be what was corrected: it moves the
 *     mark, like any other.
 *   - A payment that leaves only later weeks owed: the oldest of them counts.
 *   - Letting go and hiring back is no part of it.
 * So every week given back counts once: none is lost, whatever happens in between, and none is
 * counted twice.
 *
 * Marks are the starts of pay weeks, in milliseconds.
 *
 * @typedef {Object} MetTimeBack - a time-back, and what it did to the stored mark of this one
 * @property {{windowStart: Date, windowEnd: Date, appliedAt: Date, reversedAt: Date|null}} timeBack
 * @property {number|null} oldMark - null when it left the mark alone
 * @property {number|null} newMark
 *
 * @typedef {Object} Debt - what a player has owed one groom or rider without a break until now
 * @property {number} since - when it began
 * @property {number|null} first - the week they were told of first; null when no owed week is on
 *   record, and then the marks the time-backs met are all there is
 * @property {number|null} oldest - the oldest week owed now
 * @property {Array<{at: Date, oldest: number}>} [paid] - the payments that left some of it owed, and
 *   the oldest week each left
 */

import {
  gameDayIndex,
  sameGameClockDaysLater,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../../../utils/gameTime.mjs';
import { wholeGameWeeks } from './timeBackWindow.mjs';

/** The start of the pay week holding `instant`: old rows are not dated with it. */
export const payWeekOf = instant => startOfGameWeek(instant, 0).getTime();

/**
 * The debt this player has now: the weeks still owed, those paid while one of them was owed too, and
 * so on back, as long as something was always owed (an Owner's payday can take the running week and
 * leave an older one, and a late press pay the old one after the new one was missed).
 *
 * @param {Object} weeks
 * @param {Array<{paymentDate: Date, createdAt: Date}>} weeks.owed
 * @param {Array<{paymentDate: Date, createdAt: Date, settledAt: Date}>} weeks.settled - once owed
 * @returns {Debt}
 */
export function presentDebt({ owed, settled }) {
  if (owed.length === 0) {
    return { since: -Infinity, first: null, oldest: null };
  }
  const oldestOf = rows => Math.min(...rows.map(row => payWeekOf(row.paymentDate)));
  const rows = [...owed];
  let since = Math.min(...owed.map(row => row.createdAt));
  const payments = [];
  for (const row of [...settled].sort((a, b) => b.settledAt - a.settledAt)) {
    if (row.settledAt <= since) {
      break;
    }
    rows.push(row);
    payments.push(row.settledAt);
    since = Math.min(since, row.createdAt);
  }
  const owedAfter = at =>
    rows.filter(row => row.createdAt <= at && !(row.settledAt && row.settledAt <= at));
  return {
    since,
    first: oldestOf(rows.filter(row => row.createdAt.getTime() === since)),
    oldest: oldestOf(owed),
    paid: payments.map(at => ({ at, oldest: oldestOf(owedAfter(at)) })),
  };
}

/** When each whole week of an outage was over, counted back from its end. The first one first. */
const weeksOver = ({ windowStart, windowEnd }) =>
  Array.from({ length: wholeGameWeeks(windowStart, windowEnd) }, (_, n) =>
    sameGameClockDaysLater(windowEnd, -7 * n),
  ).reverse();

/** A week that was over by then can stand in the place of one this time-back gave, once undone. */
const replaceableUntil = ({ windowEnd, appliedAt }) =>
  new Date(Math.max(appliedAt, sameGameClockDaysLater(windowEnd, 7) - 1));

/**
 * How far on the mark of one unpaid groom or rider ever was.
 *
 * @param {Debt & Object} params
 * @param {number} params.stored - the mark on the row
 * @param {MetTimeBack[]} params.met - those that met this debt, in the order they were given
 * @param {MetTimeBack[]} [params.older] - those that met an older debt, or another player's
 * @returns {number}
 */
export function furthestMark({
  first,
  oldest,
  stored,
  met,
  older = [],
  since = -Infinity,
  paid = [],
}) {
  // Day numbers, so that a week is always seven.
  const dayOf = week => gameDayIndex(new Date(week));
  const began = first === null ? -Infinity : dayOf(first);
  let mark = began;
  // The weeks each time-back moved the mark on by, and those of undone ones. Each is kept as the
  // moment it is replaceable until, also when another time-back uses it up.
  const moved = new Map();
  let freed = [];
  const written = new Set();
  const toCome = [];

  /** It counts from `week` at least, whatever was undone. */
  const countFrom = week => {
    const from = dayOf(week);
    if (from > mark - 7 * freed.length) {
      moved.clear();
      mark = Math.max(mark, from);
      freed = freed.slice(0, (mark - from) / 7);
    }
  };
  const free = weeks => {
    freed = [...freed, ...weeks].sort((a, b) => a - b);
  };
  const laterOn = (at, happens) => {
    toCome.push({ at, happens });
    toCome.sort((a, b) => a.at - b.at);
  };
  const playUntil = instant => {
    while (toCome.length > 0 && toCome[0].at <= instant) {
      toCome.shift().happens();
    }
  };
  /** The mark on the row counts too, unless a time-back wrote it: then its weeks have been counted. */
  const believe = marked => {
    if (marked !== null && !written.has(marked)) {
      countFrom(marked);
    }
  };
  const give = ({ timeBack, oldMark, newMark }) => {
    const { windowStart, reversedAt } = timeBack;
    believe(oldMark);
    written.add(newMark);
    if (mark === -Infinity || startOfGameDayIndex(mark) <= windowStart) {
      return;
    }
    const until = replaceableUntil(timeBack);
    const weeks = weeksOver(timeBack).map(over => {
      const inPlaceOf = freed.findIndex(week => over <= week);
      if (inPlaceOf >= 0) {
        return freed.splice(inPlaceOf, 1)[0];
      }
      mark += 7;
      return until;
    });
    moved.set(timeBack, weeks);
    if (reversedAt !== null) {
      laterOn(reversedAt, () => free(moved.get(timeBack) ?? []));
    }
  };

  paid.forEach(({ at, oldest: left }) => laterOn(at, () => countFrom(left)));
  // The debt began on the very week a time-back for an older one had moved the mark to: undoing that
  // one takes this mark back with it, so its weeks are freed too, as long as nothing has moved it.
  for (const { timeBack, newMark } of older) {
    const { reversedAt } = timeBack;
    if (newMark !== null && newMark === first && reversedAt !== null && reversedAt >= since) {
      const weeks = weeksOver(timeBack).map(() => replaceableUntil(timeBack));
      laterOn(reversedAt, () => mark === began && freed.length === 0 && free(weeks));
    }
  }
  for (const one of met) {
    playUntil(one.timeBack.appliedAt);
    give(one);
  }
  playUntil(Infinity);
  if (oldest !== null) {
    countFrom(oldest);
  }
  believe(stored);
  return startOfGameDayIndex(mark).getTime();
}
