/**
 * Which horses Tonight's Care names, in what order and why, and what the Almanac
 * looks ahead to (Equoria-7ho8q.6.7). Days are Eastern; Eastern is 5 hours behind
 * UTC in December and 4 in summer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HorseListItemDto } from '@/lib/api-client';
import type { StableHomeEnteredShow } from '@/lib/api/stableHome';
import { horseNeedsCare } from '@/lib/utils/care-status-utils';
import { almanacLines, scheduledRunDayIndex } from '../almanac';
import { careCounts, careRows } from '../careRows';
import { gameDayIndex } from '@/lib/gameTime';

const now = Date.parse('2026-12-23T20:00:00Z'); // 3 PM Eastern
const day = 86_400_000;
const ago = (days: number, from = now) => new Date(from - days * day).toISOString();
/** A vet visit is a calendar date, sent as midnight UTC. */
const dateAgo = (days: number) => `${ago(days).slice(0, 10)}T00:00:00.000Z`;

let nextId = 0;
function horse(name: string, fields: Partial<HorseListItemDto> = {}): HorseListItemDto {
  nextId += 1;
  return {
    id: nextId,
    name,
    sex: 'Mare',
    ageYears: 7,
    breed: { id: 1, name: 'Morgan' },
    displayedHealth: 'Good',
    vetHealth: 'Good',
    lastFedDate: ago(0),
    lastGroomed: ago(0),
    lastShod: ago(0),
    lastVettedDate: dateAgo(0),
    ...fields,
  } as HorseListItemDto;
}
const unfed = (name: string, days: number) => horse(name, { lastFedDate: ago(days) });
const names = (rows: { horse: HorseListItemDto }[]) => rows.map((row) => row.horse.name);

beforeEach(() => {
  nextId = 0;
  vi.useFakeTimers();
  vi.setSystemTime(now);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('one moment for the whole page (Equoria-7ho8q.6.12)', () => {
  it('names a horse from the Eastern midnight it is given, whatever this clock says', () => {
    const fedToday = horse('Supper', { lastFedDate: '2026-12-23T15:00:00Z' });
    const midnight = Date.parse('2026-12-24T05:00:00Z');
    expect(names(careRows([fedToday], 6, midnight - 1))).toEqual([]);
    expect(names(careRows([fedToday], 6, midnight))).toEqual(['Supper']);
  });
});

describe('the four counts', () => {
  it('counts one horse in every care she is due', () => {
    const horses = [
      horse('Both', { lastFedDate: ago(1), lastGroomed: ago(3) }),
      unfed('Hungry', 2),
      horse('Shoes', { lastShod: ago(7) }),
      horse('Vet', { lastVettedDate: dateAgo(8) }),
      horse('Well'),
    ];
    expect(careCounts(horses, now)).toEqual({ fed: 2, groomed: 1, shod: 1, vetted: 1 });
  });

  it('leaves out a retired horse, unless she is in foal, and never shoes her', () => {
    const neglected = { ageYears: 22, lastFedDate: null, lastShod: null } as const;
    const horses = [
      horse('Retired', neglected),
      horse('Retired in foal', { ...neglected, inFoalSinceDate: ago(2) }),
    ];
    expect(careCounts(horses, now)).toEqual({ fed: 1, groomed: 0, shod: 0, vetted: 0 });
    expect(names(careRows(horses, 6, now))).toEqual(['Retired in foal']);
  });

  it('turns at Eastern midnight, not at midnight UTC', () => {
    const fedAtElevenPm = horse('Late supper', { lastFedDate: '2026-12-23T04:00:00Z' });
    const beforeMidnight = Date.parse('2026-12-23T04:59:59Z');
    const midnight = Date.parse('2026-12-23T05:00:00Z');
    expect(careCounts([fedAtElevenPm], beforeMidnight).fed).toBe(0);
    expect(careCounts([fedAtElevenPm], midnight).fed).toBe(1);
  });
});

describe('the rows', () => {
  it('stand as drawn: the longest unfed, then grooming, farrier and vet', () => {
    const horses = [
      horse('Midnight Sovereign', { lastVettedDate: dateAgo(8) }),
      horse('Juniper Jack', { lastShod: ago(9) }),
      horse("Nova's Echo", { lastGroomed: ago(4) }),
      unfed("Storm's Whisper", 1),
      unfed('Lady Marigold', 2),
      unfed('Banjo', 3),
      horse('Well'),
    ];
    expect(
      careRows(horses, 6, now).map(({ horse: { name }, kind, reason }) => [name, kind, reason])
    ).toEqual([
      ['Banjo', 'fed', 'last fed 3 days ago'],
      ['Lady Marigold', 'fed', 'last fed 2 days ago'],
      ["Storm's Whisper", 'fed', 'last fed yesterday'],
      ["Nova's Echo", 'groomed', 'grooming due · 4 days'],
      ['Juniper Jack', 'shod', 'farrier due · 9 days'],
      ['Midnight Sovereign', 'vetted', 'vet visit due · 8 days'],
    ]);
  });

  it('keep a place for each kind before a second unfed horse', () => {
    const horses = [
      ...[1, 2, 3, 4, 5].map((days) => unfed(`Unfed ${days}`, days)),
      horse('Groom a', { lastGroomed: ago(3) }),
      horse('Groom b', { lastGroomed: ago(5) }),
      horse('Shoe', { lastShod: ago(7) }),
      horse('Vet', { lastVettedDate: dateAgo(8) }),
    ];
    expect(names(careRows(horses, 5, now))).toEqual([
      'Unfed 5',
      'Unfed 4',
      'Groom b',
      'Shoe',
      'Vet',
    ]);
  });

  it('show a kind through a horse who is unfed too, when no other needs it', () => {
    const horses = [unfed('First', 3), horse('Second', { lastFedDate: ago(1), lastShod: ago(8) })];
    expect(careRows(horses, 4, now).map((row) => [row.horse.name, row.kind])).toEqual([
      ['First', 'fed'],
      ['Second', 'shod'],
    ]);
  });

  it('name every horse in Bad health first, however many, each once', () => {
    const bad = Array.from({ length: 9 }, (_, i) =>
      horse(`Bad ${i + 1}`, {
        displayedHealth: 'Bad',
        vetHealth: 'Bad',
        lastVettedDate: dateAgo(30 + i),
        lastFedDate: ago(2),
      })
    );
    const rows = careRows([unfed('Hungry', 5), ...bad], 6, now);
    expect(names(rows)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => `Bad ${n}`));
    expect(rows[0]).toMatchObject({
      kind: 'vetted',
      reason: 'Bad health · vet visit due · 38 days',
    });
  });

  it('put Bad health first and still show the other kinds', () => {
    const horses = [
      unfed('Hungry', 5),
      horse('Groom', { lastGroomed: ago(3) }),
      horse('Finding', { displayedHealth: 'Bad', vetHealth: 'Bad' }),
    ];
    expect(careRows(horses, 4, now).map(({ horse: { name }, reason }) => [name, reason])).toEqual([
      ['Finding', 'Bad health · vet visit due'],
      ['Hungry', 'last fed 5 days ago'],
      ['Groom', 'grooming due · 3 days'],
    ]);
  });

  it('put a horse never fed before one fed long ago', () => {
    const horses = [unfed('Old', 20), horse('New', { lastFedDate: null })];
    const rows = careRows(horses, 4, now);
    expect(names(rows)).toEqual(['New', 'Old']);
    expect(rows[0].reason).toBe('not fed yet');
  });

  it('name only horses the Needs Care filter finds', () => {
    const horses = [unfed('Hungry', 1), horse('Well'), horse('Old', { ageYears: 25 })];
    const rows = careRows(horses, 6, now);
    expect(names(rows)).toEqual(horses.filter((each) => horseNeedsCare(each)).map((h) => h.name));
    expect(rows).toHaveLength(1);
  });
});

function show(name: string, runDate: string, fields: Partial<StableHomeEnteredShow> = {}) {
  return {
    showId: name.length,
    name,
    discipline: 'Dressage',
    showType: 'ridden',
    runDate,
    horseCount: 3,
    ...fields,
  } as StableHomeEnteredShow;
}

describe('the night a show runs', () => {
  const dayOf = (moment: string) => gameDayIndex(moment);

  it.each([
    ['closing in the afternoon: the next night', '2026-12-15T19:00:00Z', 1],
    ['closing at 1:30 AM: that night', '2026-12-15T06:30:00Z', 0],
    ['closing at 3 AM exactly: that night', '2026-12-15T08:00:00Z', 0],
    ['closing a second past 3 AM: the next night', '2026-12-15T08:00:01Z', 1],
    ['closing at 11:59 PM Eastern', '2026-12-16T04:59:00Z', 1],
    ['closing at Eastern midnight', '2026-12-16T05:00:00Z', 0],
    // The clocks go forward at 2 AM on March 14, 2027 and back on November 7.
    ['3 AM on the night the clocks go forward', '2027-03-14T07:00:00Z', 0],
    ['3:30 AM that night', '2027-03-14T07:30:00Z', 1],
    ['the second 1:30 AM on the night they go back', '2027-11-07T06:30:00Z', 0],
    ['3:30 AM that night, by the clock', '2027-11-07T08:30:00Z', 1],
  ])('%s', (_words, closes, later) => {
    expect(scheduledRunDayIndex(closes)).toBe(dayOf(closes) + later);
  });
});

describe('the Almanac', () => {
  const lines = (horses: HorseListItemDto[], shows: StableHomeEnteredShow[] = [], at = now) =>
    almanacLines(horses, shows, at).map(({ days, what, detail }) => [days, what, detail]);

  it('looks ahead to foals, the farrier and shows, soonest first', () => {
    const horses = [
      horse('Ivory Lullaby', { inFoalSinceDate: ago(6), lastShod: ago(5) }),
      horse('Juniper Rose', { inFoalSinceDate: ago(4), lastShod: ago(5) }),
      horse('Due already', { lastShod: ago(7) }),
      horse('Retired', { ageYears: 23, lastShod: ago(5) }),
    ];
    // Entries close on the 27th at 2 PM; the show runs on the 28th at 3 AM.
    expect(lines(horses, [show('Moonlit Cup', '2026-12-27T19:00:00Z')])).toEqual([
      [1, 'Ivory Lullaby foals', 'Morgan'],
      [2, 'Farrier due', '2 horses'],
      [3, 'Juniper Rose foals', 'Morgan'],
      [5, 'Moonlit Cup, Dressage', '3 entered'],
    ]);
  });

  it('keeps five lines, with one of each kind however late it is', () => {
    const mares = [6, 6, 5, 5, 4, 4].map((days, i) =>
      horse(`Mare ${i + 1}`, { inFoalSinceDate: ago(days) })
    );
    const found = lines(mares, [show('Moonlit Cup', '2026-12-29T19:00:00Z')]);
    expect(found.map(([, what]) => what)).toEqual([
      'Mare 1 foals',
      'Mare 2 foals',
      'Mare 3 foals',
      'Farrier due',
      'Moonlit Cup, Dressage',
    ]);
  });

  it('counts one horse as one horse', () => {
    expect(lines([horse('Only')])).toEqual([[7, 'Farrier due', '1 horse']]);
  });

  it('says which night a show today or tomorrow means', () => {
    const closesTonight = show('Moonlit Cup', '2026-12-23T23:00:00Z'); // 6 PM on the 23rd
    const at = (moment: string) => lines([], [closesTonight], Date.parse(moment))[0];
    expect(at('2026-12-24T04:59:59Z')).toEqual([
      1,
      'Moonlit Cup, Dressage runs at 3 AM Eastern',
      '3 entered',
    ]);
    expect(at('2026-12-24T05:00:00Z')).toEqual([
      0,
      'Moonlit Cup, Dressage runs at 3 AM Eastern',
      '3 entered',
    ]);
    expect(at('2026-12-24T08:00:00Z')?.[0]).toBe(0);
  });

  it('moves a show the night missed to the next night', () => {
    const late = show('Moonlit Cup', '2026-12-20T19:00:00Z');
    expect(lines([], [late])[0][0]).toBe(1);
  });

  it('turns a foaling from tomorrow to today at Eastern midnight', () => {
    const mare = horse('Ivory Lullaby', { ageYears: 22, inFoalSinceDate: '2026-12-17T04:30:00Z' }); // the 16th, 11:30 PM
    expect(lines([mare], [], Date.parse('2026-12-23T04:59:59Z'))[0][0]).toBe(1);
    expect(lines([mare], [], Date.parse('2026-12-23T05:00:00Z'))[0][0]).toBe(0);
  });

  it('does not say a kind of show twice', () => {
    const autumn = show('Autumn Conformation Show', '2026-12-27T19:00:00Z', {
      discipline: 'Conformation Show',
      showType: 'conformation',
      horseCount: 1,
    });
    expect(lines([], [autumn])).toEqual([[5, 'Autumn Conformation Show', '1 entered']]);
  });
});
