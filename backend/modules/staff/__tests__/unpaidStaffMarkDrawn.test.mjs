/**
 * Drawn orders of time given back and undone, against a model that knows nothing of how
 * unpaidStaffMark.mjs works (Equoria-ywieu.6). The model tries every way to account for the weeks:
 * each week given back needs a week of its own on the mark, and may share the one of an undone week
 * only when it was over before that one was given, or is partly the same lost time. The mark has moved
 * on by the fewest weeks that will do, and never goes back. Hiring back changes nothing.
 */

import { describe, it, expect } from '@jest/globals';
import { seededRng } from '../../../__tests__/helpers/seededRng.mjs';
import { gameDayIndex, startOfGameDayIndex } from '../../../utils/gameTime.mjs';
import { furthestMark } from '../services/unpaidStaffMark.mjs';

const firstDay = gameDayIndex(new Date('2026-05-03T12:00:00Z'));
const dayStart = day => startOfGameDayIndex(firstDay + day).getTime();
/** Days with a part of a day, counted from the Sunday the first owed week began. */
const instant = day => new Date(dayStart(Math.floor(day)) + (day - Math.floor(day)) * 86_400_000);
const weekStart = week => (week === null ? null : dayStart(7 * week));

/** One life: what happened, with the mark on the row moved as the game moves it. */
function drawLife(random) {
  const below = n => Math.floor(random() * n);
  const given = [];
  const events = [];
  let stored = 0;
  let now = 8.5;
  for (let step = 2 + below(6); step > 0; step--) {
    now += 0.25 + below(5);
    const standing = given.filter(one => one.undone === null);
    const drawn = random();
    if (drawn < 0.5 || given.length === 0) {
      const weeks = 1 + below(4);
      const to = Math.floor(now) - 0.5 - below(15);
      const from = to - 7 * weeks - below(5);
      if (standing.every(one => one.to <= from || one.from >= to)) {
        const oldMark = 7 * stored > from ? stored : null;
        const newMark = oldMark === null ? null : stored + weeks;
        stored = newMark ?? stored;
        given.push({ from, to, weeks, at: now, undone: null, oldMark, newMark });
        events.push({ gives: given.at(-1) });
      }
    } else if (drawn < 0.85 && standing.length > 0) {
      const one = standing[below(standing.length)];
      one.undone = now;
      stored = one.newMark === stored ? one.oldMark : stored;
      events.push({ undoes: one });
    } else {
      // Hired back: the row is marked with the oldest owed week again.
      stored = 0;
    }
  }
  return { given, events, stored };
}

/** The fewest weeks the mark can have moved on by, over every way to share them. */
function fewestWeeks(events) {
  let ways = [[]];
  let fewest = 0;
  for (const { gives, undoes } of events) {
    if (undoes) {
      ways = ways.map(way => way.map(place => (place.by === undoes ? { ...place, by: null } : place)));
    } else if (7 * fewest > gives.from) {
      for (let n = gives.weeks - 1; n >= 0; n--) {
        const over = gives.to - 7 * n;
        ways = ways.flatMap(way => [
          [...way, { first: gives, by: gives }],
          ...way.flatMap((place, index) =>
            place.by === null && (over <= place.first.at || over - 7 < place.first.to)
              ? [way.with(index, { ...place, by: gives })]
              : [],
          ),
        ]);
      }
      const nameOf = way =>
        way
          .map(({ first, by }) => `${first.at} ${by?.at}`)
          .sort()
          .join();
      ways = [...new Map(ways.map(way => [nameOf(way), way])).values()];
      fewest = Math.max(fewest, Math.min(...ways.map(way => way.length)));
    }
  }
  return fewest;
}

describe('the furthest unpaid mark in drawn lives', () => {
  it.each([1, 2, 3, 4])('seed %i: every week given back counts once, neither lost nor twice', seed => {
    const random = seededRng(seed);
    for (let life = 0; life < 250; life++) {
      const { given, events, stored } = drawLife(random);
      const met = given.map(({ from, to, at, undone, oldMark, newMark }) => ({
        timeBack: {
          windowStart: instant(from),
          windowEnd: instant(to),
          appliedAt: instant(at),
          reversedAt: undone === null ? null : instant(undone),
        },
        oldMark: weekStart(oldMark),
        newMark: weekStart(newMark),
      }));
      const mark = furthestMark({ first: dayStart(0), oldest: dayStart(0), stored: weekStart(stored), met });
      const weeks = (gameDayIndex(new Date(mark)) - firstDay) / 7;
      expect({ life, given, weeks }).toEqual({ life, given, weeks: fewestWeeks(events) });
    }
  });
});
