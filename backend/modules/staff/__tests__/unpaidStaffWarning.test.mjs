/**
 * The full week a player has to pay after the "not paid" message (owner ruling Q-DESK-1156 A,
 * Equoria-y4oni), at its edges: on time or late to the minute, and the weeks the clocks change.
 */

import { describe, it, expect } from '@jest/globals';
import { hadFullWeekToPay, lastDayToPay, paydayLeavesFrom, weekCosts } from '../services/unpaidStaffWarning.mjs';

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
});

describe('does an unpaid week cost the player the groom or rider', () => {
  const onTime = { unpaidSince: may3, owed: [owed(may3, minutesAfter(may10, 7))] };

  it('the week after the unpaid one, never the unpaid one itself', () => {
    expect([may3, may10, may17].map(week => weekCosts(onTime, week))).toEqual([false, true, true]);
  });

  it('not when they were paid in it or later, or hired later', () => {
    expect(weekCosts({ ...onTime, paidAt: minutesAfter(may10, 60) }, may10)).toBe(false);
    expect(weekCosts({ ...onTime, paidAt: minutesAfter(may17, 3) }, may10)).toBe(false);
    expect(weekCosts({ ...onTime, paidAt: minutesAfter(may10, -60) }, may10)).toBe(true);
  });

  it('not when the settlement decided it before; a row its own payday wrote decides nothing', () => {
    const with2nd = createdAt => ({ ...onTime, owed: [...onTime.owed, owed(may10, createdAt)] });
    expect(weekCosts(with2nd(minutesAfter(may17, 7)), may10)).toBe(false);
    expect(weekCosts(with2nd(minutesAfter(may10, 60)), may10)).toBe(true);
  });

  it('not when it was ever given back', () => {
    const outages = [{ windowStart: may10, windowEnd: may17 }];
    expect([may10, may17].map(week => weekCosts({ ...onTime, outages }, week))).toEqual([false, true]);
  });
});

describe('the owner’s own payday', () => {
  const byPayday = { unpaidSince: may3, owed: [owed(may3, minutesAfter(may3, 60))], hasPayday: true };

  it('may take the groom a payday marked the week before, seven days by the clock later', () => {
    expect(paydayLeavesFrom(byPayday, may10)).toEqual(minutesAfter(may10, 60));
    expect(lastDayToPay(byPayday, { now: minutesAfter(may3, 60) })).toBe('2026-05-09');
    expect(lastDayToPay(byPayday, { now: minutesAfter(may10, 3 * 24 * 60) })).toBe('2026-05-09');
  });

  it('nobody else: marked at a week’s end, a later week, a mark a time-back moved, or a rider', () => {
    const onTime = { ...byPayday, owed: [owed(may3, minutesAfter(may10, 7))] };
    const moved = { ...byPayday, unpaidSince: may10 };
    expect(paydayLeavesFrom(onTime, may10)).toBeNull();
    expect(paydayLeavesFrom(byPayday, may17)).toBeNull();
    expect(paydayLeavesFrom(moved, may17)).toBeNull();
    expect(paydayLeavesFrom({ ...byPayday, hasPayday: false }, may10)).toBeNull();
    expect(lastDayToPay(onTime, { now: minutesAfter(may10, 60) })).toBe('2026-05-16');
    expect(lastDayToPay(moved, { now: minutesAfter(may10, 60) })).toBe('2026-05-23');
  });
});

describe('the last day to pay', () => {
  const lastDay = (week, now, thisWeekPaid = false) =>
    lastDayToPay({ owed: [owed(week, now)], unpaidSince: week, paidAt: thisWeekPaid ? now : null }, { now });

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
    for (const paidAt of [null, now]) {
      expect(lastDayToPay({ owed: told, unpaidSince: may10, paidAt }, { now })).toBe('2026-05-23');
      expect(lastDayToPay({ owed: told, unpaidSince: may17, paidAt }, { now })).toBe('2026-05-30');
      expect(lastDayToPay({ owed: told, unpaidSince: may24, paidAt }, { now })).toBe('2026-06-06');
    }
  });

  it('an ended week nobody settled yet: its own Saturday, until a run has passed over it', () => {
    const state = { unpaidSince: may3, owed: [owed(may3, minutesAfter(may10, 7))] };
    const now = minutesAfter(may17, 3);
    expect(lastDayToPay(state, { now, settledAt: minutesAfter(may10, 7) })).toBe('2026-05-16');
    expect(lastDayToPay(state, { now, settledAt: may17 })).toBe('2026-05-23');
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
