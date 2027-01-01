/**
 * Equoria-3siaj.1: Qualifiers, Championships and Prestige Invitationals: the rank each needs,
 * the weeks they open in, their key, name, fee and requirement text.
 *
 * Every expected answer is written out here from Stacey's rulings (Q-DESK-770, 771, 1061, 1062,
 * 1063) and never read from the rules file. Pure functions, no database and no clock.
 */

import { describe, it, expect } from '@jest/globals';
import { prestigeRankAtLeast } from '../../../constants/prestigeRanks.mjs';
import {
  majorEventClosesAt,
  majorEventKey,
  majorEventName,
  majorEventRequirement,
  majorEventsOfWeek,
  nextMajorEventOpenings,
  rankNeededFor,
} from '../rules/majorEventRules.mjs';

/** Midnight Eastern that begins a date, in winter time and in summer time. */
const winter = date => new Date(`${date}T05:00:00.000Z`);
const summer = date => new Date(`${date}T04:00:00.000Z`);

const february1 = winter('2027-02-01');
const dressage = { showType: 'ridden', discipline: 'Dressage' };
const inHand = { showType: 'conformation', discipline: 'Conformation' };
const invitationalKey = 'prestigeInvitational/2027-02-01/ridden/Dressage';

/** [event, class, key, the rank below, the rank needed] */
const ladder = [
  ['Qualifier', 'qualifier', 'qualifier/2027-02-01/ridden/Dressage', null, 'recognized'],
  ['Championship', 'championship', 'championship/2027-02-01/ridden/Dressage', 'recognized', 'accomplished'],
  ['Prestige Invitational', 'prestigeInvitational', invitationalKey, 'accomplished', 'distinguished'],
  ['Premier Invitational', 'prestigeInvitational', `${invitationalKey}/premier`, 'distinguished', 'elite'],
];
const ranks = ['recognized', 'accomplished', 'distinguished', 'elite', 'renowned', 'legendary'];

describe('the rank a horse needs', () => {
  it.each(ladder)(
    '%s takes its rank and every higher one, and not the one below',
    (_, eventClass, key, below, rank) => {
      const needed = rankNeededFor({ eventClass, occurrenceKey: key });
      expect(needed).toBe(rank);
      expect(prestigeRankAtLeast(below, needed)).toBe(false);
      expect(ranks.filter(held => prestigeRankAtLeast(held, needed))).toEqual(ranks.slice(ranks.indexOf(rank)));
    },
  );

  it.each([
    ['regular', null],
    ['seasonalEvent', 'seasonalEvent/2027-02-01/parade/Dressage'],
  ])('a %s show needs none', (eventClass, occurrenceKey) => {
    expect(rankNeededFor({ eventClass, occurrenceKey })).toBeNull();
  });

  it('a Registry Championship is accepted with its month key, and asks for Accomplished', () => {
    const occurrenceKey = 'registryChampionship/2027-02/conformation/17';
    expect(rankNeededFor({ eventClass: 'registryChampionship', occurrenceKey })).toBe('accomplished');
  });

  it.each([['seasonalChampionship'], ['grandPrix'], ['constructor'], [''], [null], [undefined]])(
    'the class %s throws, so no such show can open to everyone',
    eventClass => {
      expect(() => rankNeededFor({ eventClass, occurrenceKey: 'any/key' })).toThrow('event class');
    },
  );

  it.each([
    ['missing', null],
    ['not read', undefined],
    ['empty', ''],
    ['of another class', 'championship/2027-02-01/ridden/Dressage'],
    ['without a discipline', 'prestigeInvitational/2027-02-01/ridden'],
    ['with an unknown discipline', 'prestigeInvitational/2027-02-01/ridden/Obedience Training'],
    ['with a discipline code', 'prestigeInvitational/2027-02-01/ridden/dressage'],
    ['for a Parade', 'prestigeInvitational/2027-02-01/parade/Parade'],
    ['for Conformation under a riding discipline', 'prestigeInvitational/2027-02-01/conformation/Dressage'],
    ['on a Tuesday', 'prestigeInvitational/2027-02-02/ridden/Dressage'],
    ['on a day that does not exist', 'prestigeInvitational/2027-02-31/ridden/Dressage'],
    ['with a short date', 'prestigeInvitational/2027-2-1/ridden/Dressage'],
    ['with no date', 'prestigeInvitational//ridden/Dressage'],
    ['with a misspelled premier mark', `${invitationalKey}/Premier`],
    ['with an empty premier mark', `${invitationalKey}/`],
    ['with something after the premier mark', `${invitationalKey}/premier/2`],
    ['with a space at the end', `${invitationalKey}/premier `],
  ])('an Invitational whose key is %s throws', (_, occurrenceKey) => {
    expect(() => rankNeededFor({ eventClass: 'prestigeInvitational', occurrenceKey })).toThrow('occurrence key');
  });

  it.each([['qualifier'], ['championship']])('a %s without a key, or marked premier, throws', eventClass => {
    for (const occurrenceKey of [null, `${eventClass}/2027-02-01/ridden/Dressage/premier`]) {
      expect(() => rankNeededFor({ eventClass, occurrenceKey })).toThrow('occurrence key');
    }
  });
});

describe('the requirement players read', () => {
  it.each([
    [ladder[0], dressage, 'For horses with the Prestige rank Recognized in Dressage.'],
    [ladder[1], dressage, 'For horses with the Prestige rank Accomplished in Dressage.'],
    [ladder[2], dressage, 'For horses with the Prestige rank Distinguished in Dressage.'],
    [ladder[3], dressage, 'For horses with the Prestige rank Elite in Dressage.'],
    [
      [null, 'qualifier', 'qualifier/2027-02-01/conformation/Conformation'],
      inHand,
      'For horses with the Prestige rank Recognized in Conformation.',
    ],
  ])('%#: names the rank and the kind of show', ([, eventClass, occurrenceKey], show, text) => {
    expect(majorEventRequirement({ eventClass, occurrenceKey, ...show })).toBe(text);
  });

  it('is empty for a show anyone may enter, and throws when the class was not read', () => {
    expect(majorEventRequirement({ eventClass: 'regular', occurrenceKey: null, ...dressage })).toBeNull();
    expect(() => majorEventRequirement(dressage)).toThrow('event class');
  });
});

describe('the key of an event', () => {
  it.each([
    [{ eventClass: 'qualifier', ...dressage }, 'qualifier/2027-02-01/ridden/Dressage'],
    [{ eventClass: 'championship', ...dressage }, 'championship/2027-02-01/ridden/Dressage'],
    [{ eventClass: 'championship', ...inHand }, 'championship/2027-02-01/conformation/Conformation'],
    [{ eventClass: 'prestigeInvitational', ...dressage }, invitationalKey],
    [{ eventClass: 'prestigeInvitational', premier: true, ...dressage }, `${invitationalKey}/premier`],
  ])('%#: names class, Monday, kind of show and premier', (event, key) => {
    expect(majorEventKey({ ...event, weekStart: february1 })).toBe(key);
  });

  it('changes with the week, in summer time too, and not with the level', () => {
    const qualifier = { eventClass: 'qualifier', ...dressage };
    expect(majorEventKey({ ...qualifier, weekStart: summer('2027-07-05') })).toBe(
      'qualifier/2027-07-05/ridden/Dressage',
    );
    expect(majorEventKey({ ...qualifier, weekStart: february1, levelMin: 6 })).toBe(
      majorEventKey({ ...qualifier, weekStart: february1, levelMin: 1 }),
    );
  });

  it.each([
    ['a Parade', { showType: 'parade', discipline: 'Dressage' }],
    ['an unknown discipline', { showType: 'ridden', discipline: 'Jousting' }],
    ['a premier Championship', { eventClass: 'championship', premier: true }],
    ['a class of its own rules', { eventClass: 'registryChampionship' }],
    ['an ordinary show', { eventClass: 'regular' }],
    ['a date that is Monday only in UTC', { weekStart: new Date('2027-02-01T00:00:00.000Z') }],
    ['a moment later on Monday', { weekStart: new Date('2027-02-01T05:45:00.000Z') }],
    ['a Tuesday', { weekStart: winter('2027-02-02') }],
    ['no date', { weekStart: undefined }],
  ])('is refused for %s', (_, change) => {
    const event = { eventClass: 'qualifier', weekStart: february1, ...dressage };
    expect(() => majorEventKey({ ...event, ...change })).toThrow();
  });
});

describe('the name of an event', () => {
  it.each([
    [{ eventClass: 'qualifier', ...dressage }, 'Dressage Qualifier, week of February 1, 2027'],
    [{ eventClass: 'championship', ...dressage }, 'Dressage Championship, week of February 1, 2027'],
    [{ eventClass: 'championship', ...inHand }, 'Conformation Championship, week of February 1, 2027'],
    [{ eventClass: 'prestigeInvitational', ...dressage }, 'Dressage Prestige Invitational, week of February 1, 2027'],
    [
      { eventClass: 'prestigeInvitational', premier: true, ...dressage },
      'Dressage Premier Invitational, week of February 1, 2027',
    ],
  ])('%#', (event, name) => {
    expect(majorEventName({ ...event, weekStart: february1 })).toBe(name);
  });
});

/** The kinds that open in a week, by the words players read, with how many shows of each. */
function kindsIn(weekStart, firstMondays) {
  const counts = {};
  for (const { kind } of majorEventsOfWeek(weekStart, firstMondays)) {
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}
const both = { Qualifier: 25, Championship: 25 };
const noStart = { weekly: null, invitational: null };

describe('the events of a week', () => {
  const weeklyOnly = { weekly: february1, invitational: null };

  it('one Qualifier and one Championship in all 24 disciplines and Conformation: 50 shows', () => {
    const events = majorEventsOfWeek(february1, weeklyOnly);
    expect(events).toHaveLength(50);
    expect(new Set(events.map(event => event.occurrenceKey)).size).toBe(50);
    expect(new Set(events.map(event => event.name)).size).toBe(50);
    expect(kindsIn(february1, weeklyOnly)).toEqual(both);
    for (const kind of ['Qualifier', 'Championship']) {
      const shows = events.filter(event => event.kind === kind);
      expect(new Set(shows.filter(show => show.showType === 'ridden').map(show => show.discipline)).size).toBe(24);
      expect(shows.filter(show => show.showType === 'conformation')).toHaveLength(1);
    }
  });

  it('gives the whole event, open to every level', () => {
    const events = majorEventsOfWeek(february1, { weekly: february1, invitational: february1 });
    const inDressage = events.filter(event => event.discipline === 'Dressage');
    const event = (kind, eventClass, premier, entryFee, end = '') => ({
      kind,
      eventClass,
      premier,
      ...dressage,
      occurrenceKey: `${eventClass}/2027-02-01/ridden/Dressage${end}`,
      name: `Dressage ${kind}, week of February 1, 2027`,
      entryFee,
      levelMin: 1,
      levelMax: 999,
    });
    expect(inDressage).toEqual([
      event('Qualifier', 'qualifier', false, 100),
      event('Championship', 'championship', false, 250),
      event('Prestige Invitational', 'prestigeInvitational', false, 500),
      event('Premier Invitational', 'prestigeInvitational', true, 500, '/premier'),
    ]);
  });

  it('every key reads back as the event it was written for', () => {
    const needed = { Qualifier: 'recognized', Championship: 'accomplished' };
    Object.assign(needed, { 'Prestige Invitational': 'distinguished', 'Premier Invitational': 'elite' });
    const events = majorEventsOfWeek(february1, { weekly: february1, invitational: february1 });
    expect(events).toHaveLength(100);
    for (const event of events) {
      expect(rankNeededFor(event)).toBe(needed[event.kind]);
    }
  });

  it('nothing opens while no first Monday is set, or before it', () => {
    expect(majorEventsOfWeek(february1, noStart)).toEqual([]);
    const later = { weekly: winter('2027-02-08'), invitational: winter('2027-02-08') };
    expect(majorEventsOfWeek(february1, later)).toEqual([]);
    expect(kindsIn(winter('2027-02-08'), later)).toEqual({ ...both, 'Prestige Invitational': 25 });
  });

  it.each([
    ['a week that starts on Sunday', winter('2027-01-31'), weeklyOnly],
    ['a first Monday that is a Tuesday', february1, { ...weeklyOnly, weekly: winter('2027-01-05') }],
    ['a first Monday in UTC', february1, { ...weeklyOnly, invitational: new Date('2027-02-01') }],
    ['a first Monday that was forgotten', february1, { weekly: february1 }],
  ])('%s throws', (_, weekStart, firstMondays) => {
    expect(() => majorEventsOfWeek(weekStart, firstMondays)).toThrow('Monday');
  });
});

describe('Invitationals', () => {
  const from = first => ({ weekly: null, invitational: first });
  const plain = { 'Prestige Invitational': 25 };
  const premier = { 'Premier Invitational': 25 };

  it.each([
    ['2026-12-28', plain],
    ['2027-01-04', premier],
    ['2027-01-11', plain],
    ['2027-01-18', {}],
    ['2027-01-25', plain],
  ])('every second Monday, straight through New Year after a year of 53 weeks: %s', (date, expected) => {
    expect(kindsIn(winter(date), from(winter('2026-12-28')))).toEqual(expected);
  });

  it.each([
    [winter('2027-03-08'), plain],
    [summer('2027-03-15'), {}],
    [summer('2027-03-22'), plain],
    [summer('2027-11-01'), { ...plain, ...premier }],
    [winter('2027-11-08'), {}],
    [winter('2027-11-15'), plain],
  ])('the fortnight holds across both clock changes: %s', (weekStart, expected) => {
    expect(kindsIn(weekStart, from(winter('2026-12-28')))).toEqual(expected);
  });

  it.each([
    ['the 1st is a Monday', winter('2027-02-01'), 25],
    ['the Monday after a 1st', winter('2027-02-08'), 0],
    ['the 31st, the day before a Tuesday 1st', summer('2027-05-31'), 0],
    ['the 7th, after a Tuesday 1st', summer('2027-06-07'), 25],
    ['the 8th is a second Monday', summer('2027-06-14'), 0],
  ])('the premier one is on the first Monday of the month: %s', (_, weekStart, count) => {
    expect(kindsIn(weekStart, from(winter('2027-01-04')))['Premier Invitational'] ?? 0).toBe(count);
  });

  it('a week with both kinds has two keys in each discipline', () => {
    const keys = majorEventsOfWeek(february1, from(february1)).map(event => event.occurrenceKey);
    expect(new Set(keys).size).toBe(50);
    expect(keys.filter(key => key.includes('Dressage'))).toEqual([invitationalKey, `${invitationalKey}/premier`]);
  });

  it('the first week is not premier unless it is the first Monday of its month', () => {
    expect(kindsIn(winter('2027-02-08'), from(winter('2027-02-08')))).toEqual(plain);
  });
});

describe('the next opening of each kind', () => {
  const firstMondays = { weekly: winter('2027-01-04'), invitational: winter('2027-01-11') };
  const opening = (kind, opensOn) => ({ kind, opensOn });

  it('is after this game week', () => {
    // Wednesday, January 27, noon.
    expect(nextMajorEventOpenings(new Date('2027-01-27T17:00:00.000Z'), firstMondays)).toEqual([
      opening('Qualifier', february1),
      opening('Championship', february1),
      opening('Prestige Invitational', winter('2027-02-08')),
      opening('Premier Invitational', february1),
    ]);
  });

  it.each([
    ['late on Sunday, already Monday in UTC', new Date('2027-02-01T04:59:59.999Z'), february1],
    ['as Monday begins', february1, winter('2027-02-08')],
    ['the Sunday the clocks go forward', summer('2027-03-15').getTime() - 1, summer('2027-03-15')],
    ['the week before the clocks go forward', winter('2027-03-08'), summer('2027-03-15')],
    ['the week before the clocks go back', summer('2027-11-01'), winter('2027-11-08')],
    ['the last days of the year', new Date('2027-01-01T04:00:00.000Z'), winter('2027-01-04')],
  ])('turns over at midnight Eastern: %s', (_, now, opensOn) => {
    expect(nextMajorEventOpenings(now, firstMondays)[0]).toEqual(opening('Qualifier', opensOn));
  });

  it('is the first Monday when that is far ahead, and waits for a premier week', () => {
    const now = winter('2027-01-05');
    const ahead = { weekly: summer('2027-05-10'), invitational: summer('2027-05-10') };
    expect(nextMajorEventOpenings(now, ahead)).toEqual([
      opening('Qualifier', summer('2027-05-10')),
      opening('Championship', summer('2027-05-10')),
      opening('Prestige Invitational', summer('2027-05-10')),
      opening('Premier Invitational', summer('2027-06-07')),
    ]);
  });

  it('leaves out a kind with no first Monday', () => {
    expect(nextMajorEventOpenings(february1, noStart)).toEqual([]);
    const kinds = nextMajorEventOpenings(february1, { ...firstMondays, invitational: null }).map(({ kind }) => kind);
    expect(kinds).toEqual(['Qualifier', 'Championship']);
  });

  it('is always a week in which that kind opens, for a whole year', () => {
    let premiers = 0;
    let invitationals = 0;
    for (let day = 0; day < 364; day += 7) {
      const now = new Date(Date.UTC(2027, 0, 6 + day, 17));
      for (const { kind, opensOn } of nextMajorEventOpenings(now, firstMondays)) {
        expect(kindsIn(opensOn, firstMondays)[kind]).toBe(25);
      }
      const week = kindsIn(nextMajorEventOpenings(now, firstMondays)[0].opensOn, firstMondays);
      premiers += week['Premier Invitational'] ? 1 : 0;
      invitationals += week['Prestige Invitational'] ? 1 : 0;
    }
    expect([invitationals, premiers]).toEqual([26, 12]);
  });
});

describe('entries stay open for seven game days', () => {
  it.each([
    ['in winter', '2027-02-01T05:45:00.000Z', '2027-02-08T05:45:00.000Z'],
    ['when the clocks go forward', '2027-03-08T05:45:00.000Z', '2027-03-15T04:45:00.000Z'],
    ['when the clocks go back', '2027-11-01T04:45:00.000Z', '2027-11-08T05:45:00.000Z'],
    ['over New Year', '2026-12-28T05:45:00.000Z', '2027-01-04T05:45:00.000Z'],
    ['after a late opening', '2027-02-02T05:45:00.000Z', '2027-02-09T05:45:00.000Z'],
  ])('%s', (_, opensAt, closesAt) => {
    expect(majorEventClosesAt(new Date(opensAt))).toEqual(new Date(closesAt));
  });
});
// title probe
