/**
 * The date a trained horse is ready again (Equoria-dcpyc.12). A horse trained today is ready
 * a week from today: a weekday alone would read as today.
 */

import { describe, expect, it } from 'vitest';
import { readyWords } from '../words';

/** Thursday 10:26 am Eastern. */
const thursday = new Date('2026-12-31T15:26:00Z');
const said = (instant: string, now = thursday) => readyWords(instant, now).replace(/\u00a0/g, ' ');

describe('the words for the day a horse is ready', () => {
  it('a horse trained today carries the date, so it cannot read as today', () => {
    expect(said('2027-01-07T15:26:00Z')).toBe('Ready Thu, Jan 7 · 10:26 am ET');
  });

  it('a day within the next six is named by its weekday alone', () => {
    expect(said('2026-12-31T22:00:00Z')).toBe('Ready Thu · 5 pm ET');
    expect(said('2027-01-06T15:26:00Z')).toBe('Ready Wed · 10:26 am ET');
  });

  it('counts days on the Eastern clock, not the clock of UTC', () => {
    // 11:30 pm on Dec 31 in Eastern is already Jan 1 in UTC: Jan 7 is still a week off.
    const lateThursday = new Date('2027-01-01T04:30:00Z');
    expect(said('2027-01-08T04:30:00Z', lateThursday)).toBe('Ready Thu, Jan 7 · 11:30 pm ET');
  });

  it('keeps the hour with its am or pm and its zone', () => {
    expect(readyWords('2027-01-07T15:26:00Z', thursday)).toContain('10:26\u00a0am\u00a0ET');
  });

  it('says when there is no date to read', () => {
    expect(readyWords('soon', thursday)).toBe('Date unavailable');
  });
});
