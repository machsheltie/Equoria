/**
 * The game clock — backend/utils/gameTime.mjs.
 *
 * Owner ruling (Stacey, repeated 2026-10-09): everything in Equoria runs on her
 * Eastern time (America/New_York), following daylight saving like a wall clock.
 * These tests pin the clock against known instants, including both 2026
 * daylight-saving changes (Mar 8 spring forward, Nov 1 fall back).
 */

import { describe, it, expect } from '@jest/globals';
import {
  gameTimeZone,
  calendarDateDayIndex,
  gameCalendarDate,
  gameDateKey,
  gameDateParts,
  gameDayIndex,
  gameMonthsLater,
  gameQuarterBounds,
  gameQuarterKey,
  gameQuarterMonths,
  sameGameClockDaysLater,
  startOfGameDay,
  startOfGameDayIndex,
  startOfGameWeek,
} from '../utils/gameTime.mjs';
import { wholeGameWeeks } from '../modules/staff/services/timeBackWindow.mjs';

describe('game clock time zone', () => {
  it('is US Eastern with daylight saving', () => {
    expect(gameTimeZone).toBe('America/New_York');
  });
});

describe('gameDateKey / gameDateParts', () => {
  it('reads an instant on the Eastern calendar, not the UTC one', () => {
    // 02:30 UTC on Oct 10 is 22:30 EDT on Oct 9.
    expect(gameDateKey(new Date('2026-10-10T02:30:00Z'))).toBe('2026-10-09');
    expect(gameDateParts(new Date('2026-10-10T02:30:00Z'))).toMatchObject({
      year: 2026,
      month: 10,
      day: 9,
      weekday: 5, // Friday
      hour: 22,
      minute: 30,
    });
  });

  it('turns the day at 00:00 Eastern: 04:00 UTC in summer, 05:00 UTC in winter', () => {
    expect(gameDateKey(new Date('2026-07-01T03:59:59Z'))).toBe('2026-06-30');
    expect(gameDateKey(new Date('2026-07-01T04:00:00Z'))).toBe('2026-07-01');
    expect(gameDateKey(new Date('2026-12-01T04:59:59Z'))).toBe('2026-11-30');
    expect(gameDateKey(new Date('2026-12-01T05:00:00Z'))).toBe('2026-12-01');
  });
});

describe('startOfGameDay', () => {
  it('is 00:00 EDT (04:00 UTC) in summer and 00:00 EST (05:00 UTC) in winter', () => {
    expect(startOfGameDay(new Date('2026-10-09T15:00:00Z')).toISOString()).toBe('2026-10-09T04:00:00.000Z');
    expect(startOfGameDay(new Date('2026-12-15T12:00:00Z')).toISOString()).toBe('2026-12-15T05:00:00.000Z');
  });

  it('late evening Eastern belongs to the Eastern day that is still running', () => {
    expect(startOfGameDay(new Date('2026-10-10T03:30:00Z')).toISOString()).toBe('2026-10-09T04:00:00.000Z');
  });

  it('handles both daylight-saving change days (midnight is before the 02:00 switch)', () => {
    expect(startOfGameDay(new Date('2026-03-08T12:00:00Z')).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(startOfGameDay(new Date('2026-03-09T12:00:00Z')).toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect(startOfGameDay(new Date('2026-11-01T12:00:00Z')).toISOString()).toBe('2026-11-01T04:00:00.000Z');
    expect(startOfGameDay(new Date('2026-11-02T12:00:00Z')).toISOString()).toBe('2026-11-02T05:00:00.000Z');
  });
});

describe('gameDayIndex', () => {
  it('counts a 23-hour and a 25-hour daylight-saving day as exactly one day', () => {
    const spring = gameDayIndex(new Date('2026-03-09T04:30:00Z')) - gameDayIndex(new Date('2026-03-08T05:30:00Z'));
    const autumn = gameDayIndex(new Date('2026-11-02T05:30:00Z')) - gameDayIndex(new Date('2026-11-01T04:30:00Z'));
    expect(spring).toBe(1);
    expect(autumn).toBe(1);
  });

  it('round-trips through startOfGameDayIndex', () => {
    const index = gameDayIndex(new Date('2026-11-01T20:00:00Z'));
    expect(gameDayIndex(startOfGameDayIndex(index))).toBe(index);
    expect(gameDayIndex(new Date(startOfGameDayIndex(index).getTime() - 1))).toBe(index - 1);
  });
});

describe('startOfGameWeek', () => {
  it('walks back to 00:00 Eastern on the requested weekday', () => {
    // Fri Oct 9 2026 → Sunday Oct 4 and Monday Oct 5.
    expect(startOfGameWeek(new Date('2026-10-09T15:00:00Z'), 0).toISOString()).toBe('2026-10-04T04:00:00.000Z');
    expect(startOfGameWeek(new Date('2026-10-09T15:00:00Z'), 1).toISOString()).toBe('2026-10-05T04:00:00.000Z');
  });

  it('Sunday 23:00 Eastern is still Sunday (already Monday in UTC)', () => {
    expect(startOfGameWeek(new Date('2026-10-12T03:00:00Z'), 1).toISOString()).toBe('2026-10-05T04:00:00.000Z');
    expect(startOfGameWeek(new Date('2026-10-12T03:00:00Z'), 0).toISOString()).toBe('2026-10-11T04:00:00.000Z');
  });
});

describe('date-only columns (Horse.dateOfBirth, lastBredDate, lastVettedDate)', () => {
  it('gameCalendarDate stores the Eastern date, not the UTC date of the moment', () => {
    // 22:00 EDT on Oct 9 is Oct 10 in UTC; the stored calendar date is Oct 9.
    expect(gameCalendarDate(new Date('2026-10-10T02:00:00Z')).toISOString()).toBe('2026-10-09T00:00:00.000Z');
  });

  it('gameCalendarDate offsets by whole game days', () => {
    expect(gameCalendarDate(new Date('2026-10-10T02:00:00Z'), -21).toISOString()).toBe('2026-09-18T00:00:00.000Z');
  });

  it('calendarDateDayIndex reads a stored date as that calendar date, comparable with gameDayIndex', () => {
    const stored = new Date('2026-10-09T00:00:00.000Z'); // how Prisma returns @db.Date 2026-10-09
    expect(calendarDateDayIndex(stored)).toBe(gameDayIndex(new Date('2026-10-09T16:00:00Z')));
    // A date written at 22:00 EDT reads back as the same game day it was written on.
    const written = gameCalendarDate(new Date('2026-10-10T02:00:00Z'));
    expect(calendarDateDayIndex(written)).toBe(gameDayIndex(new Date('2026-10-10T02:00:00Z')));
  });
});

// Equoria-hoawb.1: when a Premium month ends, always counted from the day it was given.
describe('gameMonthsLater', () => {
  it.each([
    ['over the year end', '2026-12-28T20:00:00Z', 1, '2027-01-28T05:00:00.000Z'],
    ['to the last day of a shorter month', '2027-01-31T17:00:00Z', 1, '2027-02-28T05:00:00.000Z'],
    ['past a shorter month, back to the 31st, in EDT', '2027-01-31T17:00:00Z', 2, '2027-03-31T04:00:00.000Z'],
    ['to February 29 in a leap year', '2028-01-31T17:00:00Z', 1, '2028-02-29T05:00:00.000Z'],
    ['across the autumn clock change', '2026-10-15T16:00:00Z', 1, '2026-11-15T05:00:00.000Z'],
    ['from late evening on January 28', '2027-01-29T03:30:00Z', 1, '2027-02-28T05:00:00.000Z'],
    ['from the Eastern date, not the UTC one', '2027-01-15T03:30:00Z', 1, '2027-02-14T05:00:00.000Z'],
    ['over two years', '2026-12-28T20:00:00Z', 24, '2028-12-28T05:00:00.000Z'],
  ])('counts %s', (_what, from, months, answer) => {
    expect(gameMonthsLater(new Date(from), months).toISOString()).toBe(answer);
  });

  it.each([0, -1, 1.5, undefined])('refuses %s months', months => {
    expect(() => gameMonthsLater(new Date('2026-12-28T20:00:00Z'), months)).toThrow(RangeError);
  });
});

// Equoria-0q8zk: the quarter clock for the quarterly Prestige awards (Q-DESK-775).
describe('game quarters', () => {
  const justBefore = instant => new Date(new Date(instant).getTime() - 1);

  it.each([
    ['2027-01-01T05:00:00.000Z', '2026-Q4', '2027-Q1'],
    ['2027-04-01T04:00:00.000Z', '2027-Q1', '2027-Q2'],
    ['2027-07-01T04:00:00.000Z', '2027-Q2', '2027-Q3'],
    ['2027-10-01T04:00:00.000Z', '2027-Q3', '2027-Q4'],
    ['2028-01-01T05:00:00.000Z', '2027-Q4', '2028-Q1'],
  ])('a new quarter starts at %s, 00:00 Eastern', (instant, before, after) => {
    expect(gameQuarterKey(new Date(instant))).toBe(after);
    expect(gameQuarterKey(justBefore(instant))).toBe(before);
    expect(gameQuarterBounds(after).start.toISOString()).toBe(instant);
    expect(gameQuarterBounds(before).end.toISOString()).toBe(instant);
  });

  it('takes the year from the Eastern calendar on the last evening of December', () => {
    // 22:00 EST on December 31, 2027 is already 2028 in UTC.
    expect(gameQuarterKey(new Date('2028-01-01T03:00:00Z'))).toBe('2027-Q4');
    expect(gameQuarterKey(new Date('2026-12-31T12:00:00Z'))).toBe('2026-Q4');
  });

  it.each([
    ['spring', '2027-Q1', ['2027-03-13T12:00:00Z', '2027-03-14T07:00:00Z', '2027-03-15T12:00:00Z']],
    ['autumn', '2027-Q4', ['2027-11-06T12:00:00Z', '2027-11-07T06:00:00Z', '2027-11-08T12:00:00Z']],
  ])('the %s clock-change weekend stays inside %s', (_season, key, instants) => {
    const { start, end } = gameQuarterBounds(key);
    for (const instant of instants) {
      expect(gameQuarterKey(new Date(instant))).toBe(key);
      expect(new Date(instant) >= start && new Date(instant) < end).toBe(true);
    }
  });

  it.each([
    ['2027-Q1', 'January to March 2027'],
    ['2027-Q2', 'April to June 2027'],
    ['2027-Q3', 'July to September 2027'],
    ['2027-Q4', 'October to December 2027'],
  ])('%s is written for players as %s', (key, words) => {
    expect(gameQuarterMonths(key)).toBe(words);
  });

  it.each(['2027-Q5', '2027-Q0', '2027-2', '2027-q2', '27-Q2', ' 2027-Q2', '2027-Q2 ', '', undefined])(
    'refuses the quarter %j',
    key => {
      expect(() => gameQuarterBounds(key)).toThrow(RangeError);
      expect(() => gameQuarterMonths(key)).toThrow(RangeError);
    },
  );

  it('refuses a date that was not read', () => {
    expect(() => gameQuarterKey(undefined)).toThrow(RangeError);
  });
});

/*
 * Equoria-xeu46. On 14 March 2027 the Eastern clock jumps from 2:00 to 3:00, so that day has no
 * 2:xx. A 2:xx time moved onto it lands an hour later, on 3:xx, from either direction.
 */
describe('sameGameClockDaysLater around the skipped hour of spring', () => {
  const moved = (from, days) => sameGameClockDaysLater(new Date(from), days).toISOString();

  it.each([
    ['7 March 2:30, a week on', '2027-03-07T07:30:00.000Z', 7, '2027-03-14T07:30:00.000Z'],
    ['21 March 2:30, a week back', '2027-03-21T06:30:00.000Z', -7, '2027-03-14T07:30:00.000Z'],
    ['13 March 2:30, a day on', '2027-03-13T07:30:00.000Z', 1, '2027-03-14T07:30:00.000Z'],
    ['7 March 2:00:00, the first skipped second', '2027-03-07T07:00:00.000Z', 7, '2027-03-14T07:00:00.000Z'],
    ['7 March 2:59:59.500, the last', '2027-03-07T07:59:59.500Z', 7, '2027-03-14T07:59:59.500Z'],
    ['21 March 2:59:59.500, going back', '2027-03-21T06:59:59.500Z', -7, '2027-03-14T07:59:59.500Z'],
  ])('lands an hour later: %s', (_name, from, days, expected) => {
    expect(moved(from, days)).toBe(expected);
  });

  it.each([
    ['1:59:59, a week on', '2027-03-07T06:59:59.000Z', 7, '2027-03-14T06:59:59.000Z'],
    ['1:59:59, a week back', '2027-03-21T05:59:59.000Z', -7, '2027-03-14T06:59:59.000Z'],
    ['3:00:00, a week on', '2027-03-07T08:00:00.000Z', 7, '2027-03-14T07:00:00.000Z'],
    ['3:00:00, a week back', '2027-03-21T07:00:00.000Z', -7, '2027-03-14T07:00:00.000Z'],
  ])('keeps a time that does exist: %s', (_name, from, days, expected) => {
    expect(moved(from, days)).toBe(expected);
  });

  it.each([
    ['31 October 1:30, onto the first 1:30', '2027-10-31T05:30:00.000Z', 7, '2027-11-07T05:30:00.000Z'],
    ['14 November 1:30, back onto the first 1:30', '2027-11-14T06:30:00.000Z', -7, '2027-11-07T05:30:00.000Z'],
    ['31 October 2:30', '2027-10-31T06:30:00.000Z', 7, '2027-11-07T07:30:00.000Z'],
    ['14 November 2:30, going back', '2027-11-14T07:30:00.000Z', -7, '2027-11-07T07:30:00.000Z'],
  ])('reads the autumn night as before: %s', (_name, from, days, expected) => {
    expect(moved(from, days)).toBe(expected);
  });

  it.each([
    ['14 March 1:45, before the week is up', '2027-03-14T06:45:00.000Z', 0],
    ['14 March 3:29:59', '2027-03-14T07:29:59.000Z', 0],
    ['14 March 3:30', '2027-03-14T07:30:00.000Z', 1],
  ])('counts whole game weeks from 7 March 2:30 to %s', (_name, end, weeks) => {
    expect(wholeGameWeeks(new Date('2027-03-07T07:30:00.000Z'), new Date(end))).toBe(weeks);
  });
});
