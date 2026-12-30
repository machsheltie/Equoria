/**
 * How far on an unpaid groom's or rider's mark ever was (Equoria-ywieu.6), order by order. Week 0 is
 * the owed week the player was told of first; the day to pay by is the Saturday of the week after the
 * mark. The same orders are played through the real game in the dayToPay and secondOutage suites.
 */

import { describe, it, expect } from '@jest/globals';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { furthestMark } from '../services/unpaidStaffMark.mjs';

const firstDay = gameDayIndex(new Date('2026-05-03T12:00:00Z'));
const week = n => startOfGameDayIndex(firstDay + 7 * n).getTime();
/** Noon of day `day` (0 = Sunday) of week `n`. */
const noon = (n, day) => new Date(startOfGameDayIndex(firstDay + 7 * n + day).getTime() + 12 * 3_600_000);

/** Time given back from noon to noon, on `given`, and undone on `undone`. */
const outage = (from, to, given, undone = null) => ({
  windowStart: noon(...from),
  windowEnd: noon(...to),
  appliedAt: new Date(noon(...given).getTime() + 3_600_000),
  reversedAt: undone && noon(...undone),
});
const moved = (timeBack, from, to) => ({ timeBack, oldMark: week(from), newMark: week(to) });
const stood = timeBack => ({ timeBack, oldMark: null, newMark: null });
/** The week of the mark: nothing else owed or stored unless said. */
const markedWeek = (met, more = {}) => {
  const mark = furthestMark({ first: week(0), oldest: week(0), stored: week(0), met, ...more });
  return (gameDayIndex(new Date(mark)) - firstDay) / 7;
};

/** Two weeks that ended in the unpaid week, given back on Wednesday of week 1. */
const twoWeeks = undone => outage([-2, 3], [0, 3], [1, 3], undone);
/** The week from Friday of week 1. */
const laterWeek = undone => outage([1, 5], [2, 5], [2, 5], undone);

describe('the furthest unpaid mark', () => {
  it('no time given back: the week told of first, or a later one still owed when that one is paid', () => {
    expect(markedWeek([])).toBe(0);
    expect(markedWeek([], { oldest: week(1), stored: week(1) })).toBe(1);
    expect(markedWeek([], { first: week(1) })).toBe(1);
  });

  it.each([
    ['one', [moved(twoWeeks(), 0, 2)], 2],
    ['one, undone', [moved(twoWeeks([1, 4]), 0, 2)], 2],
    ['a second outage', [moved(twoWeeks(), 0, 2), moved(laterWeek(), 2, 3)], 3],
    ['a second one after hiring back', [moved(twoWeeks(), 0, 2), stood(laterWeek())], 3],
    ['a second one after undoing the first', [moved(twoWeeks([1, 4]), 0, 2), stood(laterWeek())], 3],
    [
      'undone, and one of the two weeks given again',
      [moved(twoWeeks([1, 3]), 0, 2), moved(outage([-1, 3], [0, 3], [1, 4]), 0, 1)],
      2,
    ],
    [
      'undone, then an outage that was over before the first was given',
      [moved(twoWeeks([1, 4]), 0, 2), stood(outage([0, 3], [1, 3], [1, 4]))],
      2,
    ],
    [
      'undone, then one from before the first was given that lasted beyond',
      [moved(twoWeeks([1, 4]), 0, 2), stood(outage([1, 2], [2, 2], [2, 2]))],
      3,
    ],
    [
      'the first undone and given again while the second stands',
      [moved(twoWeeks([2, 6]), 0, 2), moved(laterWeek(), 2, 3), moved(outage([-2, 3], [0, 3], [2, 6]), 3, 5)],
      3,
    ],
    [
      'the first undone and given a week longer while the second stands',
      [moved(twoWeeks([2, 6]), 0, 2), moved(laterWeek(), 2, 3), moved(outage([-3, 3], [0, 3], [2, 6]), 3, 6)],
      4,
    ],
    [
      'the later outage given back first: the older one moves the mark by its own weeks only',
      [stood(laterWeek()), moved(outage([-2, 3], [0, 3], [2, 6]), 0, 2)],
      2,
    ],
  ])('%s', (_, met, wanted) => {
    expect(markedWeek(met, { stored: met.findLast(({ newMark }) => newMark !== null).newMark })).toBe(wanted);
  });

  describe('a week owed first that the time-back of a paid debt had once put the mark on', () => {
    const debtOf = older => ({ first: week(2), oldest: week(2), stored: week(0), older, since: noon(3, 0).getTime() });

    it('that one is undone: an outage since still moves the mark by all of it', () => {
      const older = [moved(twoWeeks([3, 1]), 0, 2)];
      expect(markedWeek([stood(outage([1, 5], [2, 5], [3, 2]))], debtOf(older))).toBe(3);
    });

    it('that one is undone, and older time is given back in its place: only what the undo left counts', () => {
      const older = [
        moved(outage([-1, 3], [0, 3], [1, 3]), 0, 1),
        moved(outage([-2, 3], [-1, 3], [1, 4], [3, 1]), 1, 2),
      ];
      const met = [moved(outage([-4, 3], [-2, 3], [3, 2]), 1, 3)];
      expect(markedWeek(met, { ...debtOf(older), stored: week(3) })).toBe(3);
    });

    it('it had been undone before the week was owed: it has no part in it', () => {
      const older = [moved(twoWeeks([1, 5]), 0, 2)];
      const met = [moved(outage([-1, 3], [0, 3], [3, 2]), 2, 3)];
      expect(markedWeek(met, { ...debtOf(older), stored: week(3) })).toBe(3);
    });
  });

  it('hired back onto an older week written down later: counted from the week told of first', () => {
    const threeWeeks = outage([-3, 3], [0, 3], [2, 4]);
    const debt = { first: week(1), stored: week(3) };
    expect(markedWeek([moved(threeWeeks, 0, 3)], debt)).toBe(4);
  });

  it.each([
    [
      'an outage that began after the marked week gives no week, whatever was given back before it',
      [stood(laterWeek()), moved(outage([-2, 3], [0, 3], [2, 6]), 0, 2), stood(outage([2, 6], [3, 6], [3, 6]))],
      2,
    ],
    [
      'a week undone, then two: the first was over when that one was given, the second was not',
      [moved(outage([-2, 3], [-1, 3], [1, 3], [1, 4]), 0, 1), moved(outage([-1, 3], [1, 4], [1, 5]), 0, 2)],
      2,
    ],
    [
      'two weeks undone, then a later one that is partly the same lost time',
      [moved(outage([-2, 6], [0, 6], [1, 3], [1, 4]), 0, 2), stood(outage([0, 4], [1, 4], [1, 5]))],
      2,
    ],
  ])('%s', (_, met, wanted) => {
    expect(markedWeek(met, { stored: week(2) })).toBe(wanted);
  });

  it('the time-back of a paid debt undone, then hired back, then older time given back: as without the hire', () => {
    const older = [moved(twoWeeks([3, 1]), 0, 2)];
    const debt = { first: week(2), oldest: week(2), older, since: noon(3, 0).getTime() };
    const fourWeeks = outage([-5, 3], [-1, 3], [3, 2]);
    expect(markedWeek([moved(fourWeeks, 0, 4)], { ...debt, stored: week(4) })).toBe(4);
    expect(markedWeek([moved(fourWeeks, 2, 6)], { ...debt, stored: week(6) })).toBe(4);
  });

  it('200 outages, all undone and all given back again: every week once, and answered at once', () => {
    const at = (day, n) => new Date(noon(1, day).getTime() + n * 60_000);
    const all = (given, undone) =>
      Array.from({ length: 200 }, (_, n) => ({
        windowStart: noon(n - 200, 3),
        windowEnd: noon(n - 199, 3),
        appliedAt: at(given, n),
        reversedAt: undone && at(undone, n),
      }));
    const met = [
      ...all(3, 4).map((timeBack, n) => moved(timeBack, n, n + 1)),
      ...all(5, null).map((timeBack, n) => moved(timeBack, n + 199, n + 200)),
    ];
    const began = performance.now();
    expect(markedWeek(met, { stored: week(399) })).toBe(200);
    expect(performance.now() - began).toBeLessThan(2000);
  });

  it('no owed week on record: the marks the time-backs met, and the one on the row', () => {
    const nothingOwed = { first: null, oldest: null };
    expect(markedWeek([moved(twoWeeks([1, 4]), 0, 2)], nothingOwed)).toBe(2);
    expect(markedWeek([], { ...nothingOwed, stored: week(4) })).toBe(4);
  });
});
