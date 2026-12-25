/**
 * The four care marks (Equoria-7ho8q.6.1): fed, groomed, shod and vetted, counted
 * in Eastern days as the server counts them. The server allows a feeding once per
 * Eastern day and shoes from the 7th day; vet health is Excellent through day 7,
 * and the vet refuses an Excellent horse (backend utils/horseHealth.mjs,
 * farrierController.mjs, vetController.mjs).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { careMarks, type CareKind, type CareMarkFields } from '../careMarks';
import { horseNeedsCare } from '../utils/care-status-utils';

/** Noon Eastern (winter) on a December day. */
const december = (day: number, time = '12:00:00') =>
  new Date(`2026-12-${String(day).padStart(2, '0')}T${time}-05:00`).getTime();
const moment = (day: number, time?: string) => new Date(december(day, time)).toISOString();
/** A vet date as the server sends it: midnight UTC of the calendar date. */
const vetDate = (day: number) => `2026-12-${String(day).padStart(2, '0')}T00:00:00.000Z`;

const now = december(23);
const caredFor: CareMarkFields = {
  ageYears: 7,
  lastFedDate: moment(23, '00:05:00'),
  lastGroomed: moment(23, '00:05:00'),
  lastShod: moment(23, '00:05:00'),
  lastVettedDate: vetDate(23),
};

const mark = (kind: CareKind, fields: CareMarkFields, at = now) => {
  const found = careMarks({ ...caredFor, ...fields }, at).find((m) => m.kind === kind);
  if (!found) throw new Error(`no ${kind} mark`);
  return found;
};

afterEach(() => vi.useRealTimers());

describe('careMarks, the days', () => {
  it('a horse fed at 11 pm Eastern is due again at 1 am', () => {
    const lastFedDate = moment(22, '23:00:00');
    expect(mark('fed', { lastFedDate }, december(22, '23:59:00')).isDue).toBe(false);
    expect(mark('fed', { lastFedDate }, december(23, '01:00:00'))).toMatchObject({
      days: 1,
      isDue: true,
    });
  });

  it('a horse fed just after midnight is not due again late the same evening', () => {
    // 11:30 pm Eastern is already the next day in UTC.
    const lastFedDate = moment(23, '00:05:00');
    expect(mark('fed', { lastFedDate }, december(23, '23:30:00')).isDue).toBe(false);
  });

  it('grooming is due on day 3 and shoes on day 7, whatever the hour', () => {
    expect(mark('groomed', { lastGroomed: moment(21, '00:01:00') }).isDue).toBe(false);
    expect(mark('groomed', { lastGroomed: moment(20, '23:59:00') }).isDue).toBe(true);
    expect(mark('shod', { lastShod: moment(17, '00:01:00') }).isDue).toBe(false);
    expect(mark('shod', { lastShod: moment(16, '23:59:00') }).isDue).toBe(true);
  });

  it('a horse vetted 7 days ago is not due; 8 days ago it is', () => {
    for (const hour of ['00:30:00', '23:30:00']) {
      const at = december(23, hour);
      expect(mark('vetted', { lastVettedDate: vetDate(16) }, at)).toMatchObject({
        days: 7,
        isDue: false,
      });
      expect(mark('vetted', { lastVettedDate: vetDate(15) }, at)).toMatchObject({
        days: 8,
        isDue: true,
      });
    }
  });

  it.each([
    // The clocks go forward on 14 March 2027 (23 hours) and back on 1 November 2026 (25 hours).
    [
      '23-hour',
      '2027-03-14T00:30:00-05:00',
      '2027-03-14T23:30:00-04:00',
      '2027-03-15T00:10:00-04:00',
    ],
    [
      '25-hour',
      '2026-11-01T00:10:00-04:00',
      '2026-11-01T23:50:00-05:00',
      '2026-11-02T00:10:00-05:00',
    ],
  ])('a %s day is one day', (_name, fedAt, sameDay, nextDay) => {
    const at = (time: string) => mark('fed', { lastFedDate: fedAt }, Date.parse(time)).days;
    expect(at(sameDay)).toBe(0);
    expect(at(nextDay)).toBe(1);
  });

  it('a week over a clock change is still seven days', () => {
    const at = Date.parse('2027-03-18T00:10:00-04:00');
    expect(mark('shod', { lastShod: '2027-03-11T23:50:00-05:00' }, at).days).toBe(7);
    expect(mark('vetted', { lastVettedDate: '2027-03-11T00:00:00.000Z' }, at).days).toBe(7);
  });
});

describe('careMarks, who is owed what', () => {
  it('care never given, or a date that cannot be read, is due with no dots', () => {
    for (const date of [null, undefined, '', 'not a date']) {
      const marks = careMarks(
        { ageYears: 7, lastFedDate: date, lastGroomed: date, lastShod: date, lastVettedDate: date },
        now
      );
      expect(marks.map((m) => m.kind)).toEqual(['fed', 'groomed', 'shod', 'vetted']);
      expect(marks.every((m) => m.isDue && m.days === null && m.dots === 0)).toBe(true);
    }
  });

  it('a finding that makes vet health Bad is due however recent the visit', () => {
    expect(mark('vetted', { vetHealth: 'Bad' })).toMatchObject({ isDue: true, dots: 0 });
    expect(mark('vetted', { vetHealth: 'Good' }).isDue).toBe(false);
  });

  it('a retired horse has no marks', () => {
    expect(careMarks({ ageYears: 21 }, now)).toEqual([]);
  });

  it('a retired mare in foal never owes shoes, but owes the rest', () => {
    const mare = { ageYears: 21, inFoalSinceDate: moment(20) };
    expect(careMarks(mare, now).map((m) => m.kind)).toEqual(['fed', 'groomed', 'vetted']);
    expect(careMarks({ ...mare, ageYears: 20 }, now).map((m) => m.kind)).toContain('shod');
  });
});

describe('careMarks, the dots', () => {
  const daysAgo = (days: number) => ({
    lastFedDate: moment(23 - days),
    lastGroomed: moment(23 - days),
    lastShod: moment(23 - days),
    lastVettedDate: vetDate(23 - days),
  });

  it.each([
    ['fed', [5, 0, 0]],
    ['groomed', [5, 4, 2, 0, 0]],
    ['shod', [5, 5, 4, 3, 3, 2, 1, 0, 0]],
    ['vetted', [5, 5, 4, 4, 3, 2, 2, 1, 0, 0]],
  ] as [CareKind, number[]][])('%s falls to none when due', (kind, dots) => {
    expect(dots.map((_, days) => mark(kind, daysAgo(days)).dots)).toEqual(dots);
  });

  it('a date ahead of the clock counts as today', () => {
    expect(mark('fed', { lastFedDate: moment(24) })).toMatchObject({ days: 0, dots: 5 });
  });
});

describe('careMarks, the reasons', () => {
  it('says why, only when due', () => {
    expect(careMarks(caredFor, now).map((m) => m.reason)).toEqual([null, null, null, null]);
    expect(mark('fed', { lastFedDate: moment(22) }).reason).toBe('last fed yesterday');
    expect(mark('fed', { lastFedDate: moment(21) }).reason).toBe('last fed 2 days ago');
    expect(mark('groomed', { lastGroomed: moment(19) }).reason).toBe('grooming due · 4 days');
    expect(mark('shod', { lastShod: moment(15) }).reason).toBe('farrier due · 8 days');
    expect(mark('vetted', { lastVettedDate: vetDate(14) }).reason).toBe('vet visit due · 9 days');
  });

  it('gives no day count for care never given or for a finding after a recent visit', () => {
    const never = careMarks({ ageYears: 7 }, now).map((m) => m.reason);
    expect(never).toEqual(['not fed yet', 'grooming due', 'farrier due', 'vet visit due']);
    expect(mark('vetted', { vetHealth: 'Bad' }).reason).toBe('vet visit due');
  });
});

describe('the needs-care answer and the marks count the same days', () => {
  const at = (ms: number) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(ms);
  };
  /** On the marks' own clock, as the needs-care answer is asked. */
  const isDue = (kind: CareKind, horse: CareMarkFields) =>
    careMarks(horse).find((m) => m.kind === kind)?.isDue;

  it('fed at 11 pm: due at 1 am', () => {
    const horse = { ...caredFor, lastFedDate: moment(22, '23:00:00') };
    at(december(22, '23:30:00'));
    expect([horseNeedsCare(horse), isDue('fed', horse)]).toEqual([false, false]);
    at(december(23, '01:00:00'));
    expect([horseNeedsCare(horse), isDue('fed', horse)]).toEqual([true, true]);
  });

  it('vetted 7 days ago: well; 8 days ago: needs care', () => {
    at(now);
    const seven = { ...caredFor, lastVettedDate: vetDate(16) };
    const eight = { ...caredFor, lastVettedDate: vetDate(15) };
    expect([horseNeedsCare(seven), isDue('vetted', seven)]).toEqual([false, false]);
    expect([horseNeedsCare(eight), isDue('vetted', eight)]).toEqual([true, true]);
  });

  it('shod 6 days ago: well; 7 days ago: needs care', () => {
    at(now);
    const six = { ...caredFor, lastShod: moment(17) };
    const seven = { ...caredFor, lastShod: moment(16) };
    expect([horseNeedsCare(six), isDue('shod', six)]).toEqual([false, false]);
    expect([horseNeedsCare(seven), isDue('shod', seven)]).toEqual([true, true]);
  });

  it('a retired mare in foal is not counted for her shoes', () => {
    at(now);
    const mare = { ...caredFor, ageYears: 21, inFoalSinceDate: moment(20), lastShod: null };
    expect(horseNeedsCare(mare)).toBe(false);
    expect(horseNeedsCare({ ...mare, lastFedDate: moment(22) })).toBe(true);
  });
});
