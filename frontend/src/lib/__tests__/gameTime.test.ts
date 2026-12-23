/**
 * The next Eastern midnight, when the stable page's days move on
 * (Equoria-7ho8q.6.12). Eastern is 5 hours behind UTC in winter and 4 in summer.
 */
import { describe, expect, it } from 'vitest';
import { nextGameMidnight } from '../gameTime';

const next = (moment: string) => new Date(nextGameMidnight(Date.parse(moment))).toISOString();

describe('nextGameMidnight', () => {
  it.each([
    ['an ordinary evening', '2026-12-24T04:59:59.999Z', '2026-12-24T05:00:00.000Z'],
    ['midnight itself: the one after', '2026-12-24T05:00:00.000Z', '2026-12-25T05:00:00.000Z'],
    ['just past midnight', '2026-12-24T05:00:00.250Z', '2026-12-25T05:00:00.000Z'],
    ['a summer day', '2026-07-01T16:20:00.500Z', '2026-07-02T04:00:00.000Z'],
    ['before the short day', '2027-03-13T17:00:00.000Z', '2027-03-14T05:00:00.000Z'],
    ['the short day, before 2 AM', '2027-03-14T05:30:00.000Z', '2027-03-15T04:00:00.000Z'],
    ['the short day, after it', '2027-03-14T18:00:00.000Z', '2027-03-15T04:00:00.000Z'],
    ['the long day, its first hour', '2027-11-07T04:30:00.000Z', '2027-11-08T05:00:00.000Z'],
    ['the long day, its second 1 AM', '2027-11-07T06:30:00.000Z', '2027-11-08T05:00:00.000Z'],
    ['the long day, its evening', '2027-11-08T04:30:00.000Z', '2027-11-08T05:00:00.000Z'],
  ])('from %s', (_, from, midnight) => {
    expect(next(from)).toBe(midnight);
  });
});
