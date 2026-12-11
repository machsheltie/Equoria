import { describe, it, expect } from '@jest/globals';
import {
  currentWeeklyTaskWeek,
  isWeeklyTaskWeekKey,
  weeklyTaskThemeMonthKey,
  weeklyTaskWeekBounds,
  weeklyTaskWeekKey,
  weeklyTaskWeekKeysForMonth,
  weeklyTaskWeekOrdinal,
} from '../rules/weeklyTaskWeek.mjs';

const hour = 3_600_000;

// Owner ruling 2026-12-11 (Q-DESK-570): the week starts Monday 00:00 Eastern.
describe('weekly task week boundaries (Eastern, Monday)', () => {
  it('starts the week at Monday 00:00 Eastern in winter (EST, UTC-5)', () => {
    expect(weeklyTaskWeekKey('2026-12-07T04:59:59.999Z')).toBe('2026-11-30'); // Sunday 23:59:59.999
    expect(weeklyTaskWeekKey('2026-12-07T05:00:00.000Z')).toBe('2026-12-07'); // Monday 00:00:00
  });

  it('starts the week at Monday 00:00 Eastern in summer (EDT, UTC-4)', () => {
    expect(weeklyTaskWeekKey('2026-07-13T03:59:59.999Z')).toBe('2026-07-06');
    expect(weeklyTaskWeekKey('2026-07-13T04:00:00.000Z')).toBe('2026-07-13');
  });

  it('reads the Eastern day, not the UTC day, late on a Sunday evening', () => {
    // Sunday 2026-12-06 21:00 Eastern is already Monday in UTC.
    expect(weeklyTaskWeekKey('2026-12-07T02:00:00Z')).toBe('2026-11-30');
  });

  it('gives the spring-forward week 167 hours and still ends at midnight Eastern', () => {
    const week = weeklyTaskWeekBounds('2026-03-02');
    expect(week.startsAt.toISOString()).toBe('2026-03-02T05:00:00.000Z');
    expect(week.endsAt.toISOString()).toBe('2026-03-09T04:00:00.000Z');
    expect((week.endsAt - week.startsAt) / hour).toBe(167);
    expect(weeklyTaskWeekKey('2026-03-09T03:59:59Z')).toBe('2026-03-02');
    expect(weeklyTaskWeekKey('2026-03-09T04:00:00Z')).toBe('2026-03-09');
  });

  it('gives the fall-back week 169 hours and still ends at midnight Eastern', () => {
    const week = weeklyTaskWeekBounds('2026-10-26');
    expect(week.startsAt.toISOString()).toBe('2026-10-26T04:00:00.000Z');
    expect(week.endsAt.toISOString()).toBe('2026-11-02T05:00:00.000Z');
    expect((week.endsAt - week.startsAt) / hour).toBe(169);
    expect(weeklyTaskWeekKey('2026-11-02T04:59:59Z')).toBe('2026-10-26');
    expect(weeklyTaskWeekKey('2026-11-02T05:00:00Z')).toBe('2026-11-02');
  });

  it('describes the week an instant falls in', () => {
    const week = currentWeeklyTaskWeek('2026-12-09T17:00:00Z');
    expect(week.weekKey).toBe('2026-12-07');
    expect(week.themeMonthKey).toBe('2026-12');
    expect(week.startsAt.toISOString()).toBe('2026-12-07T05:00:00.000Z');
    expect(week.endsAt.toISOString()).toBe('2026-12-14T05:00:00.000Z');
  });

  it('accepts only real Monday dates as week keys', () => {
    expect(isWeeklyTaskWeekKey('2026-12-07')).toBe(true);
    expect(isWeeklyTaskWeekKey('2026-12-08')).toBe(false); // Tuesday
    expect(isWeeklyTaskWeekKey('2026-02-30')).toBe(false); // not a date
    expect(isWeeklyTaskWeekKey('2026-12')).toBe(false);
    expect(isWeeklyTaskWeekKey(20261207)).toBe(false);
    expect(() => weeklyTaskWeekBounds('2026-12-08')).toThrow(RangeError);
  });
});

// Owner ruling 2026-12-11 (Q-DESK-574): a week spanning two months keeps the theme it started under.
describe('weekly task theme month', () => {
  it('keeps the starting month for a week that runs into the next month', () => {
    // Monday 2026-12-28 runs to Sunday 2027-01-03.
    expect(weeklyTaskThemeMonthKey('2026-12-28')).toBe('2026-12');
    expect(weeklyTaskThemeMonthKey('2027-01-04')).toBe('2027-01');
  });

  it('puts a week that starts on the 1st in the month it opens', () => {
    expect(weeklyTaskThemeMonthKey('2027-02-01')).toBe('2027-02');
  });

  it('lists the weeks that start inside a month, and no others', () => {
    expect(weeklyTaskWeekKeysForMonth('2026-12')).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(weeklyTaskWeekKeysForMonth('2026-11')).toEqual([
      '2026-11-02',
      '2026-11-09',
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
    ]);
    expect(weeklyTaskWeekKeysForMonth('2027-02')).toEqual(['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']);
  });

  it('assigns every week of every month to exactly one month, with no gaps', () => {
    const seen = new Set();
    for (let month = 1; month <= 12; month += 1) {
      const monthKey = `2026-${String(month).padStart(2, '0')}`;
      for (const weekKey of weeklyTaskWeekKeysForMonth(monthKey)) {
        expect(seen.has(weekKey)).toBe(false);
        seen.add(weekKey);
        expect(weeklyTaskThemeMonthKey(weekKey)).toBe(monthKey);
      }
    }
    // 52 Mondays start in 2026 (Jan 5 through Dec 28).
    expect(seen.size).toBe(52);
  });

  it('rejects a malformed month key', () => {
    expect(() => weeklyTaskWeekKeysForMonth('2026-13')).toThrow(RangeError);
    expect(() => weeklyTaskWeekKeysForMonth('december')).toThrow(RangeError);
  });

  it('counts consecutive weeks one apart', () => {
    expect(weeklyTaskWeekOrdinal('2026-12-14') - weeklyTaskWeekOrdinal('2026-12-07')).toBe(1);
    expect(weeklyTaskWeekOrdinal('2027-01-04') - weeklyTaskWeekOrdinal('2026-12-28')).toBe(1);
    expect(Number.isInteger(weeklyTaskWeekOrdinal('2026-03-09'))).toBe(true);
  });
});
