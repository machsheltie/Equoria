/**
 * Drawn lives of one debt, against a slow model that knows nothing of how unpaidStaffMark.mjs works
 * (Equoria-ywieu.6): time given back and undone, part of the debt paid, let go and hired back, and a
 * time-back for an older debt undone in this one.
 *
 * After every event the model plays the whole life again without what has been undone: the day is
 * never before the one that gives. And it tries every way to account for the weeks: each week given
 * back needs a week of its own on the mark, and may stand in the place of an undone one only when it
 * was over before that one was given, or is partly the same lost time. The mark has moved on by the
 * fewest weeks that will do, and never goes back. Hiring back changes nothing.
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
  let oldest = 0;
  if (random() < 0.4) {
    // A debt since paid: its time-back had put the mark on the very week that is owed first now.
    const weeks = 1 + below(3);
    const to = 3.5 - below(10);
    const time = { from: to - 7 * weeks - below(5), to, weeks, at: 4.5, undone: null };
    given.push({ ...time, oldMark: -weeks, newMark: 0, older: true });
  }
  let now = 8.5;
  for (let step = 2 + below(7); step > 0; step--) {
    now += 0.25 + below(5);
    const standing = given.filter(one => one.undone === null);
    const drawn = random();
    if (drawn < 0.45) {
      const weeks = 1 + below(4);
      const to = Math.floor(now) - 0.5 - below(15);
      const from = to - 7 * weeks - below(5);
      if (standing.every(one => one.to <= from || one.from >= to)) {
        const oldMark = 7 * stored > from ? stored : null;
        const newMark = oldMark === null ? null : stored + weeks;
        stored = newMark ?? stored;
        given.push({ from, to, weeks, at: now, undone: null, oldMark, newMark, older: false });
        events.push({ gives: given.at(-1) });
      }
    } else if (drawn < 0.75 && standing.length > 0) {
      const one = standing[below(standing.length)];
      one.undone = now;
      stored = one.newMark === stored ? one.oldMark : stored;
      events.push({ undoes: one });
    } else if (drawn < 0.85 && now > 7 * (oldest + 1)) {
      // An old press after the payday of a newer week fell short: only later weeks are owed.
      oldest += 1 + below(Math.floor(now / 7) - oldest);
      stored = Math.max(stored, oldest);
      events.push({ paidAt: now, leaves: oldest });
    } else {
      // Hired back: the row is marked with the oldest owed week again.
      stored = oldest;
      events.push({ hiredAt: now });
    }
  }
  return { given, events, stored, oldest };
}

/** An undone time-back's week can be replaced by one that was over by then. */
const lastOver = ({ at, to }) => Math.max(at, to + 6.99);
const byLastOver = (a, b) => lastOver(a.first) - lastOver(b.first);

/** How many weeks the mark has moved on by, over every way to share the weeks. */
function weeksMovedOn(events) {
  const met = new Set();
  const undone = new Set();
  /** The life so far, played without what has been undone. */
  const neverGiven = happened =>
    happened.reduce(
      (week, { gives, leaves, takesBack = 0 }) =>
        Math.max(week + (met.has(gives) && !undone.has(gives) ? gives.weeks : 0) - takesBack, leaves ?? -Infinity),
      0,
    );
  let ways = [{ mark: 0, places: [] }];
  let fewest = 0;
  const played = [];
  for (const event of events) {
    const { gives, undoes, leaves } = event;
    if (gives && 7 * fewest > gives.from) {
      met.add(gives);
    }
    if (undoes) {
      undone.add(undoes);
    }
    // The one exception: undoing it takes back the mark this debt began on, if nothing has moved it.
    const exception = undoes?.older && fewest === 0 && !ways[0].places.some(place => place.by === null);
    played.push(exception ? { takesBack: undoes.weeks } : event);
    const least = neverGiven(played);

    if (met.has(gives)) {
      for (let n = gives.weeks - 1; n >= 0; n--) {
        const over = gives.to - 7 * n;
        ways = ways.flatMap(({ mark, places }) => [
          { mark: mark + 1, places: [...places, { first: gives, by: gives }] },
          ...places.flatMap((place, index) =>
            place.by === null && (over <= place.first.at || over - 7 < place.first.to)
              ? [{ mark, places: places.with(index, { ...place, by: gives }) }]
              : [],
          ),
        ]);
      }
    } else if (undoes || leaves !== undefined) {
      ways = ways.map(({ mark, places }) => {
        const nowAt = Math.max(mark, leaves ?? 0);
        // Freed by this one, and freed before. No more of them count than the mark is ahead by.
        const mine = undoes?.older
          ? Array.from({ length: exception ? undoes.weeks : 0 }, () => ({ first: undoes, by: null }))
          : places.filter(place => place.by === undoes).map(place => ({ ...place, by: null }));
        const before = places.filter(place => place.by === null).sort(byLastOver);
        const free = [...before, ...mine.sort(byLastOver)].slice(0, nowAt - least);
        return { mark: nowAt, places: [...free, ...places.filter(({ by }) => by !== null && by !== undoes)] };
      });
    }
    const nameOf = ({ mark, places }) => `${mark} ${places.map(({ first, by }) => `${first.at}/${by?.at}`).sort()}`;
    ways = [...new Map(ways.map(way => [nameOf(way), way])).values()];
    fewest = Math.max(fewest, Math.min(...ways.map(way => way.mark)));
    expect(fewest).toBeGreaterThanOrEqual(least);
  }
  return fewest;
}

describe('the furthest unpaid mark in drawn lives', () => {
  it.each([1, 2, 3, 4])('seed %i: every week given back counts once, neither lost nor twice', seed => {
    const random = seededRng(seed);
    for (let life = 0; life < 250; life++) {
      const { given, events, stored, oldest } = drawLife(random);
      const asRecorded = ({ from, to, at, undone, oldMark, newMark }) => ({
        timeBack: {
          windowStart: instant(from),
          windowEnd: instant(to),
          appliedAt: instant(at),
          reversedAt: undone === null ? null : instant(undone),
        },
        oldMark: weekStart(oldMark),
        newMark: weekStart(newMark),
      });
      const mark = furthestMark({
        first: weekStart(0),
        oldest: weekStart(oldest),
        since: dayStart(7),
        stored: weekStart(stored),
        met: given.filter(one => !one.older).map(asRecorded),
        older: given.filter(one => one.older).map(asRecorded),
        paid: events
          .filter(({ leaves }) => leaves !== undefined)
          .map(({ paidAt, leaves }) => ({ at: instant(paidAt), oldest: weekStart(leaves) })),
      });
      const weeks = (gameDayIndex(new Date(mark)) - firstDay) / 7;
      expect({ life, events, weeks }).toEqual({ life, events, weeks: weeksMovedOn(events) });
    }
  });
});
