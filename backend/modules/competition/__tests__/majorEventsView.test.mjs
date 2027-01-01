/**
 * What the Arena's program of Qualifiers and Championships holds (Equoria-3siaj.6).
 *
 * Pure: no database and no clock. The dates and words are typed in from Stacey's rulings
 * (Q-DESK-771, 1058, 1061, 1062, 1063), never read from the rules file.
 */

import { describe, it, expect } from '@jest/globals';
import { majorEventFirstMondays, majorEventsOfWeek } from '../rules/majorEventRules.mjs';
import { buildMajorEventsView } from '../services/majorEventsView.mjs';
import { toShowListItem } from '../services/showListView.mjs';

const winter = date => new Date(`${date}T05:00:00.000Z`);
const summer = date => new Date(`${date}T04:00:00.000Z`);
const february1 = winter('2027-02-01');
const february8 = winter('2027-02-08');
const weekly = { weekly: february1, invitational: null };
const minutes = (date, count) => new Date(date.getTime() + count * 60_000);

let nextId = 0;
/** The shows of one week as the database gives them, opened at `openedAt`. */
function weekOfShows(weekStart, closeDate, { firstMondays = weekly, ...data } = {}) {
  return majorEventsOfWeek(weekStart, firstMondays).map(event => {
    nextId += 1;
    return {
      id: nextId,
      name: event.name,
      showType: event.showType,
      discipline: event.discipline,
      prestigeEventClass: event.eventClass,
      prestigeOccurrenceKey: event.occurrenceKey,
      entryFee: event.entryFee,
      levelMin: 1,
      levelMax: 999,
      status: 'open',
      closeDate,
      hostUserId: null,
      createdByUserId: null,
      createdByClubId: null,
      _count: { entries: 0 },
      ...data,
    };
  });
}

const keysOf = shows => new Set(shows.map(show => show.prestigeOccurrenceKey));

function view({ shows = [], openedKeys = keysOf(shows), now, firstMondays = weekly, ...rest }) {
  return buildMajorEventsView({
    shows,
    openedKeys,
    enteredHorses: new Map(),
    rankedHorses: () => ({ offered: [], elsewhere: 0 }),
    now,
    firstMondays,
    ...rest,
  });
}

describe('the weeks of the program', () => {
  it('has one line for each of the 24 disciplines and Conformation, with both events in order', () => {
    const shows = weekOfShows(february1, minutes(february8, 45)).reverse();
    const { weeks } = view({ shows, now: minutes(february1, 60) });
    expect(weeks).toHaveLength(1);
    expect(weeks[0].lines).toHaveLength(25);
    expect(weeks[0].lines[0].competition).toBe('Western Pleasure');
    expect(weeks[0].lines.at(-1)).toMatchObject({
      competition: 'Conformation',
      showType: 'conformation',
    });
    for (const line of weeks[0].lines) {
      expect(line.events.map(event => event.kind)).toEqual(['Qualifier', 'Championship']);
    }
  });

  it('gives each event its words, and never its key or class', () => {
    const shows = weekOfShows(february1, minutes(february8, 45), { _count: { entries: 12 } });
    const dressage = shows.find(show => show.discipline === 'Dressage' && show.prestigeEventClass === 'championship');
    const answer = view({
      shows,
      now: minutes(february1, 60),
      enteredHorses: new Map([[dressage.id, ['Moonflower', 'Juniper']]]),
      rankedHorses: (rank, scope) =>
        rank === 'accomplished' && scope === 'ridden/Dressage'
          ? { offered: [7, 8, 9], elsewhere: 2 }
          : { offered: [], elsewhere: 0 },
    });
    const line = answer.weeks[0].lines.find(({ competition }) => competition === 'Dressage');
    expect(line.events[1]).toEqual({
      showId: dressage.id,
      name: 'Dressage Championship, week of February 1, 2027',
      kind: 'Championship',
      rank: 'Accomplished',
      requirement: 'For horses with the Prestige rank Accomplished in Dressage.',
      entryFee: 250,
      prizeNote: 'All the entry fees go to the placed horses, shared 50, 30 and 20.',
      levelMin: 1,
      levelMax: 999,
      entries: 12,
      enteredHorses: ['Moonflower', 'Juniper'],
      horsesWithRank: 3,
      rankedHorseIds: [7, 8, 9],
      rankedElsewhere: 2,
    });
    expect(line.events[0]).toMatchObject({ rank: 'Recognized', horsesWithRank: 0, enteredHorses: [] });
    const conformation = answer.weeks[0].lines.at(-1).events[0];
    expect(conformation.prizeNote).toBe("Each age class shares its own horses' entry fees, 50, 30 and 20.");
    expect(JSON.stringify(answer)).not.toMatch(/prestige(EventClass|OccurrenceKey)|\/ridden\/|prestigeInvitational/);
  });

  it('two weeks at once, the closed one first', () => {
    const closed = weekOfShows(february1, minutes(february8, 45));
    closed[0].status = 'executing';
    const open = weekOfShows(february8, minutes(winter('2027-02-15'), 45));
    const { weeks, next } = view({ shows: [...open, ...closed], now: minutes(february8, 60) });
    expect(weeks.map(week => [week.closesAt, week.runsOn, week.entriesOpen])).toEqual([
      [minutes(february8, 45), february8, false],
      [minutes(winter('2027-02-15'), 45), winter('2027-02-15'), true],
    ]);
    expect(next.map(({ opensOn }) => opensOn)).toEqual([winter('2027-02-15'), winter('2027-02-15')]);
  });

  it('entries close at the closing moment itself', () => {
    const closeDate = minutes(february8, 45);
    const shows = weekOfShows(february1, closeDate);
    const isOpen = now => view({ shows, now }).weeks[0].entriesOpen;
    expect(isOpen(new Date(closeDate.getTime() - 1))).toBe(true);
    expect(isOpen(closeDate)).toBe(false);
  });

  it('a closing at 2:00 PM runs the next night', () => {
    const closeDate = new Date('2027-02-08T19:00:00.000Z');
    const { weeks } = view({ shows: weekOfShows(february1, closeDate), now: february1 });
    expect(weeks[0]).toMatchObject({ closesAt: closeDate, runsOn: winter('2027-02-09') });
  });

  it.each([
    ['forward', winter('2027-03-08'), summer('2027-03-15')],
    ['back', summer('2027-11-01'), winter('2027-11-08')],
  ])('a week in which the clocks go %s runs on its own Monday', (_, monday, nextMonday) => {
    const shows = weekOfShows(monday, minutes(nextMonday, 45));
    const { weeks, next } = view({ shows, now: minutes(monday, 60) });
    expect(weeks[0].runsOn).toEqual(nextMonday);
    expect(next[0].opensOn).toEqual(nextMonday);
  });

  it('a week opened in two runs of one night is one week, and each event closes at its own time', () => {
    const shows = weekOfShows(february1, minutes(february8, 47));
    for (const show of shows.slice(20)) {
      show.closeDate = minutes(february8, 52);
    }
    const weeksAt = now => view({ shows, now }).weeks;

    const [week, ...others] = weeksAt(minutes(february1, 60));
    expect(others).toEqual([]);
    expect(week).toMatchObject({ closesAt: minutes(february8, 47), runsOn: february8, entriesOpen: true });
    expect(week.lines).toHaveLength(25);
    for (const line of week.lines) {
      expect(line.events.map(event => event.kind)).toEqual(['Qualifier', 'Championship']);
    }

    const [between] = weeksAt(minutes(february8, 50));
    expect(between).toMatchObject({ closesAt: minutes(february8, 52), entriesOpen: true });
    const events = between.lines.flatMap(line => line.events);
    const closed = events.filter(({ entriesClosed }) => entriesClosed).map(({ showId }) => showId);
    expect(closed.sort((a, b) => a - b)).toEqual(shows.slice(0, 20).map(({ id }) => id));

    expect(weeksAt(minutes(february8, 52)).map(({ entriesOpen }) => entriesOpen)).toEqual([false]);
  });

  it.each([
    ['at night', minutes(february8, 47), february8],
    // Moved by a Time Back: every closing moved by the same time.
    ['in the afternoon', new Date('2027-02-08T19:00:00.000Z'), winter('2027-02-09')],
  ])('fifty events that close moments apart %s are one week', (_, firstClosing, runsOn) => {
    const shows = weekOfShows(february1, firstClosing);
    shows.forEach((show, index) => {
      show.closeDate = new Date(firstClosing.getTime() + index * 1500);
    });
    const { weeks } = view({ shows, now: february1 });
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ closesAt: firstClosing, runsOn, entriesOpen: true });
    expect(weeks[0].lines.flatMap(line => line.events)).toHaveLength(50);
  });

  it('a week finished a night later keeps two closings, because they are two nights', () => {
    const shows = weekOfShows(february1, minutes(february8, 47));
    const tuesday = winter('2027-02-09');
    shows[0].closeDate = minutes(tuesday, 47);
    const { weeks } = view({ shows, now: minutes(february1, 60) });
    expect(weeks.map(week => [week.closesAt, week.runsOn, week.lines.length])).toEqual([
      [minutes(february8, 47), february8, 25],
      [minutes(tuesday, 47), tuesday, 1],
    ]);
  });

  it('a closing in the afternoon stays apart from the closing of that night, though both run together', () => {
    const tuesday = winter('2027-02-09');
    const shows = weekOfShows(february1, minutes(tuesday, 47));
    const afternoon = new Date('2027-02-08T19:00:00.000Z');
    shows[0].closeDate = afternoon;
    const { weeks } = view({ shows, now: february1 });
    expect(weeks.map(({ closesAt }) => closesAt)).toEqual([afternoon, minutes(tuesday, 47)]);
  });

  it('leaves out a show whose key cannot be read, and keeps the others', () => {
    const shows = weekOfShows(february1, minutes(february8, 45));
    shows[0].prestigeOccurrenceKey = 'qualifier/not-a-week';
    const { weeks } = view({ shows, now: minutes(february1, 60) });
    expect(weeks[0].lines.flatMap(line => line.events)).toHaveLength(49);
  });
});

describe('what opens next', () => {
  const qualifier = { kind: 'Qualifier', rank: 'Recognized', entryFee: 100 };
  const championship = { kind: 'Championship', rank: 'Accomplished', entryFee: 250 };

  it('this week, when it is due and nothing has opened yet: Monday 0:20', () => {
    expect(view({ now: minutes(february1, 20) })).toEqual({
      weeks: [],
      next: [
        { ...qualifier, opensOn: null, opensOvernight: true },
        { ...championship, opensOn: null, opensOvernight: true },
      ],
    });
  });

  it('next Monday, once this week has opened: Monday 1:00', () => {
    const shows = weekOfShows(february1, minutes(february8, 45));
    expect(view({ shows, now: minutes(february1, 60) }).next).toEqual([
      { ...qualifier, opensOn: february8, opensOvernight: false },
      { ...championship, opensOn: february8, opensOvernight: false },
    ]);
  });

  it('counts a canceled week as opened, each kind by itself', () => {
    const openedKeys = new Set(['qualifier/2027-02-01/ridden/Dressage']);
    const { weeks, next } = view({ openedKeys, now: minutes(february1, 60) });
    expect(weeks).toEqual([]);
    expect(next.map(({ kind, opensOvernight }) => [kind, opensOvernight])).toEqual([
      ['Qualifier', false],
      ['Championship', true],
    ]);
  });

  it('a first Monday still to come', () => {
    const { next } = view({
      now: winter('2027-01-20'),
      firstMondays: { weekly: february1, invitational: february1 },
    });
    expect(next.map(({ kind, opensOn, rank, entryFee }) => [kind, opensOn, rank, entryFee])).toEqual([
      ['Qualifier', february1, 'Recognized', 100],
      ['Championship', february1, 'Accomplished', 250],
      ['Prestige Invitational', february1, 'Distinguished', 500],
      ['Premier Invitational', february1, 'Elite', 500],
    ]);
  });

  it('nothing at all while no first Monday is set, as today', () => {
    expect(majorEventFirstMondays).toEqual({ weekly: null, invitational: null });
    const answer = view({ now: february1, firstMondays: majorEventFirstMondays });
    expect(answer).toEqual({ weeks: [], next: [] });
  });
});

describe('a major event on the Ridden and Conformation lists', () => {
  const listed = (data = {}) => {
    const [show] = weekOfShows(february1, minutes(february8, 45), { prize: 0, ...data });
    return toShowListItem(show);
  };

  it('carries what it asks for and where the prize comes from, and neither column', () => {
    const item = listed();
    expect(item).toMatchObject({
      requirement: 'For horses with the Prestige rank Recognized in Western Pleasure.',
      prizeNote: 'All the entry fees go to the placed horses, shared 50, 30 and 20.',
    });
    expect(Object.keys(item)).not.toEqual(expect.arrayContaining(['prestigeEventClass']));
    expect(JSON.stringify(item)).not.toContain('prestigeOccurrenceKey');
  });

  it('an ordinary show carries neither line', () => {
    const item = listed({ prestigeEventClass: 'regular', prestigeOccurrenceKey: null });
    expect(item.requirement).toBeUndefined();
    expect(item.prizeNote).toBeUndefined();
  });

  it('a class with no entry rule yet still lists the show', () => {
    const item = listed({ prestigeEventClass: 'seasonalChampionship' });
    expect(item.name).toBeTruthy();
    expect(item.requirement).toBeUndefined();
  });
});
// title probe
