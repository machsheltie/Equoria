/**
 * The full week a player has to pay after the "not paid" message (owner ruling Q-DESK-1156 A,
 * Equoria-y4oni), at its edges: on time or late to the minute, and the weeks the clocks change.
 */

import { describe, it, expect } from '@jest/globals';
import { hadFullWeekBeforePayday, hadFullWeekToPay, lastDayToPay } from '../services/unpaidStaffWarning.mjs';

/** Midnight Eastern of Sundays in the summer of 2026. */
const may3 = new Date('2026-05-03T04:00:00Z');
const may10 = new Date('2026-05-10T04:00:00Z');
const may17 = new Date('2026-05-17T04:00:00Z');
const may24 = new Date('2026-05-24T04:00:00Z');
const minutesAfter = (instant, minutes) => new Date(instant.getTime() + minutes * 60 * 1000);
const owed = (paymentDate, createdAt) => ({ paymentDate, createdAt });

describe('did the player have the whole week to pay', () => {
  it.each([
    ['the Sunday job, 00:07', 7, true],
    ['its retry, 00:17', 17, true],
    ['an hour late', 60, false],
    ['that Sunday evening', 20 * 60, false],
    ['on the Thursday', 4 * 24 * 60, false],
  ])('told %s: the week just begun counts: %s', (_label, minutes, counts) => {
    const week = [owed(may3, minutesAfter(may10, minutes))];
    expect(hadFullWeekToPay(week, may10)).toBe(counts);
    expect(hadFullWeekToPay(week, may17)).toBe(true);
  });

  it('two weeks owed, the older told late and the newer on time: the week counts', () => {
    const now = minutesAfter(may17, 7);
    expect(hadFullWeekToPay([owed(may3, now)], may17)).toBe(false);
    expect(hadFullWeekToPay([owed(may3, now), owed(may10, now)], may17)).toBe(true);
  });

  it('the owner’s payday sends nobody away inside the week the message gave', () => {
    const onTime = [owed(may3, minutesAfter(may10, 7))];
    expect(hadFullWeekBeforePayday(onTime, may10, minutesAfter(may17, -1))).toBe(false);
    expect(hadFullWeekBeforePayday(onTime, may17, minutesAfter(may17, 1))).toBe(true);
    const late = [owed(may3, minutesAfter(may10, 4 * 24 * 60))];
    expect(hadFullWeekBeforePayday(late, may17, minutesAfter(may24, -1))).toBe(false);
    expect(hadFullWeekBeforePayday(late, may24, minutesAfter(may24, 1))).toBe(true);
    // Marked by a payday inside its own week: seven days by the clock.
    const byPayday = [owed(may3, minutesAfter(may3, 60))];
    expect(hadFullWeekBeforePayday(byPayday, may10, minutesAfter(may10, 59))).toBe(false);
    expect(hadFullWeekBeforePayday(byPayday, may10, minutesAfter(may10, 60))).toBe(true);
  });
});

describe('the last day to pay', () => {
  const lastDay = (week, now, thisWeekPaid = false) =>
    lastDayToPay({ owed: [owed(week, now)], unpaidSince: week, thisWeekPaid, now });

  it('told on time: the Saturday of this week, or of the next when this week is paid', () => {
    expect(lastDay(may3, minutesAfter(may10, 7))).toBe('2026-05-16');
    expect(lastDay(may3, minutesAfter(may10, 7), true)).toBe('2026-05-23');
  });

  it('told late: the Saturday of next week, whatever the day', () => {
    for (let day = 0; day < 7; day++) {
      expect(lastDay(may3, minutesAfter(may10, (day * 24 + 12) * 60))).toBe('2026-05-23');
    }
  });

  it('marked in a week still running: the Saturday of next week', () => {
    expect(lastDay(may10, minutesAfter(may10, 60))).toBe('2026-05-23');
  });

  it('marked in a week still to come, by a time-back: the Saturday of the week after the marked one', () => {
    const told = [owed(may3, minutesAfter(may10, 7))];
    const now = minutesAfter(may10, 3 * 24 * 60);
    for (const thisWeekPaid of [false, true]) {
      expect(lastDayToPay({ owed: told, unpaidSince: may10, thisWeekPaid, now })).toBe('2026-05-23');
      expect(lastDayToPay({ owed: told, unpaidSince: may17, thisWeekPaid, now })).toBe('2026-05-30');
      expect(lastDayToPay({ owed: told, unpaidSince: may24, thisWeekPaid, now })).toBe('2026-06-06');
    }
  });

  it('the clocks change on the Sunday, or in the week to pay', () => {
    const nov1 = new Date('2026-11-01T04:00:00Z');
    expect(lastDay(new Date('2026-10-25T04:00:00Z'), minutesAfter(nov1, 7))).toBe('2026-11-07');
    expect(lastDay(new Date('2026-10-25T04:00:00Z'), minutesAfter(nov1, 60))).toBe('2026-11-14');
    const march8 = new Date('2026-03-08T05:00:00Z');
    expect(lastDay(new Date('2026-03-01T05:00:00Z'), minutesAfter(march8, 7))).toBe('2026-03-14');
    expect(lastDay(new Date('2026-03-01T05:00:00Z'), minutesAfter(march8, 60))).toBe('2026-03-21');
  });
});
