/**
 * The unpaid mark the day to pay is counted from, worked out from what is on record: the week owed
 * first and the time-backs given while the debt stood (Equoria-ywieu.6). The mark on the row does
 * not tell: undoing a time-back, or letting go and hiring back, puts an older one there. No database
 * access here: unpaidStaffState.mjs reads.
 *
 * ONE RULE. The mark begins at the owed week the player was told of first, and a time-back moves it
 * on by the outage's whole weeks when it lies after the outage began. Time-backs that stand together
 * count in the order of their outages, whichever was given first, but none moves the mark further
 * than its own weeks. How far on the mark ever was holds for the debt. When a time-back counted in it
 * has since been undone, only an outage that lasted beyond the day that one was given moves it
 * further, and never by the same lost time: undoing corrects a time-back, and what is given in its
 * place must not count twice.
 *
 * Marks are the starts of pay weeks, in milliseconds.
 *
 * @typedef {Object} TimeBack
 * @property {Date} windowStart
 * @property {Date} windowEnd
 * @property {Date} appliedAt
 * @property {Date|null} reversedAt
 *
 * @typedef {Object} MetTimeBack - a time-back, and what it did to the stored mark of this one
 * @property {TimeBack} timeBack
 * @property {number|null} oldMark - null when it left the mark alone
 * @property {number|null} newMark
 */

import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { wholeGameWeeks } from './timeBackWindow.mjs';

const weeksOn = (mark, weeks) =>
  startOfGameDayIndex(gameDayIndex(new Date(mark)) + 7 * weeks).getTime();

/** `mark`, moved on by the outage from `start` to `end`. */
const movedOn = (mark, start, end) =>
  mark > start.getTime() ? weeksOn(mark, wholeGameWeeks(start, end)) : mark;

const latest = dates => new Date(Math.max(...dates));

/**
 * One count of the mark, once `timeBack` is given too. `counted` are the time-backs it met since
 * `start`; `within` are older ones, for a debt since paid, that `start` itself may hold.
 */
function countWith(count, timeBack) {
  const { start, within, counted, mark } = count;
  const { windowStart, windowEnd, appliedAt } = timeBack;
  const all = [...counted, timeBack];
  const undone = [...within, ...counted].filter(
    ({ reversedAt }) => reversedAt !== null && reversedAt <= appliedAt,
  );
  if (undone.length === 0) {
    const inOrder = [...all].sort((a, b) => a.windowStart - b.windowStart);
    const moved = inOrder.reduce((at, one) => movedOn(at, one.windowStart, one.windowEnd), start);
    return { ...count, counted: all, mark: moved };
  }
  if (windowEnd <= latest(undone.map(one => one.appliedAt))) {
    return count;
  }
  const newlyLost = latest([windowStart, ...undone.map(one => one.windowEnd)]);
  const moved = movedOn(mark, newlyLost, windowEnd);
  return moved === mark ? count : { ...count, counted: all, mark: moved };
}

/**
 * How far on the mark of one unpaid groom or rider ever was.
 *
 * @param {Object} params
 * @param {number|null} params.first - the owed week the player was told of first; null when none is
 *   on record, and then the marks the time-backs met are all there is
 * @param {number|null} params.oldest - the oldest week owed now
 * @param {number} params.stored - the mark on the row
 * @param {MetTimeBack[]} params.met - those that met this debt, in the order they were given
 * @param {MetTimeBack[]} [params.older] - those that met an older debt, or another player's
 * @param {number} [params.since] - when this debt began
 * @returns {number}
 */
export function furthestMark({ first, oldest, stored, met, older = [], since = -Infinity }) {
  let counts = [];
  // The stored marks the rule accounts for. Any other was put there by a payment, a hire back or an
  // undo, and begins a count of its own.
  const known = new Set();
  const begin = mark => {
    if (mark === null || known.has(mark)) {
      return;
    }
    known.add(mark);
    // Undoing an older one takes this mark back too when it holds just what that one wrote.
    const within = older
      .filter(({ newMark }) => newMark === mark)
      .map(({ timeBack }) => timeBack)
      .filter(({ reversedAt }) => reversedAt !== null && reversedAt >= since);
    counts.push({ start: mark, within, counted: [], mark });
  };
  const furthest = () => Math.max(...counts.map(({ mark }) => mark));

  begin(first);
  for (const { timeBack, oldMark, newMark } of met) {
    begin(oldMark);
    known.add(newMark);
    if (counts.length > 0) {
      const { windowStart, windowEnd, reversedAt } = timeBack;
      const atMost = weeksOn(furthest(), wholeGameWeeks(windowStart, windowEnd));
      counts = counts.flatMap(count => {
        const next = countWith(count, timeBack);
        const limited = { ...next, mark: Math.min(next.mark, atMost) };
        // Once it is undone, the count without it goes on. Outages that move a mark last a week or
        // more and never overlap while they stand, so few are undone in one debt: the list is short.
        return reversedAt === null || next === count ? [limited] : [count, limited];
      });
    }
  }
  begin(oldest);
  begin(stored);
  return furthest();
}
