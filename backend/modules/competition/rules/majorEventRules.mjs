/**
 * Qualifiers, Championships and Prestige Invitationals (Equoria-3siaj.1): the rank each needs,
 * when they open, and their key, name, fee and requirement text. No database and no clock.
 *
 * Sources: Stacey's rulings Q-DESK-770 (Invitationals and premier ones), 771 (every week, seven
 * days' notice), 1061 (one Qualifier and one Championship in every discipline and in
 * Conformation, open to every level), 1062 (fees) and 1063 (Invitationals every second week,
 * premier ones once a month); the credential ladder of Bible volume 13. Parades have none.
 *
 * A premier Invitational is not a class of its own: only the end of its key tells it apart. Read
 * a stored show through rankNeededFor, never by its class alone.
 */

import { credentialLevelOf, prestigeScopeOf } from '../../../constants/prestigeRanks.mjs';
import {
  calendarDateDayIndex,
  gameDateKey,
  gameDateParts,
  gameDayIndex,
  gameTimeZone,
  sameGameClockDaysLater,
  startOfGameDayIndex,
} from '../../../utils/gameTime.mjs';
import { competitionDisciplines } from './disciplineRules.mjs';
import { startOfShowWeek } from './showHostingLimits.mjs';

const entryDays = 7;
const premierMark = 'premier';

/**
 * In which weeks a kind opens, counted from its first Monday. Weeks are counted from that fixed
 * day, never by the week number of the year: a year of 53 weeks would swap odd and even.
 */
const everyWeek = () => true;
const everySecondWeek = (monday, firstMonday) => weeksBetween(firstMonday, monday) % 2 === 0;
const firstMondayOfMonth = monday => gameDateParts(monday).day <= 7;

/** `kind` is the word players read. `startsWith` names the first Monday it counts from. */
const majorEventKinds = [
  {
    kind: 'Qualifier',
    eventClass: 'qualifier',
    premier: false,
    rankNeeded: 'recognized',
    entryFee: 100,
    startsWith: 'weekly',
    opensIn: everyWeek,
  },
  {
    kind: 'Championship',
    eventClass: 'championship',
    premier: false,
    rankNeeded: 'accomplished',
    entryFee: 250,
    startsWith: 'weekly',
    opensIn: everyWeek,
  },
  {
    kind: 'Prestige Invitational',
    eventClass: 'prestigeInvitational',
    premier: false,
    rankNeeded: 'distinguished',
    entryFee: 500,
    startsWith: 'invitational',
    opensIn: everySecondWeek,
  },
  {
    kind: 'Premier Invitational',
    eventClass: 'prestigeInvitational',
    premier: true,
    rankNeeded: 'elite',
    entryFee: 500,
    startsWith: 'invitational',
    opensIn: firstMondayOfMonth,
  },
];

/** The words players read for the ranks that open an event. */
const rankWords = {
  recognized: 'Recognized',
  accomplished: 'Accomplished',
  distinguished: 'Distinguished',
  elite: 'Elite',
};

/** Q-DESK-1061: each of these has its own events. */
const competitions = [
  ...competitionDisciplines.map(discipline => ({ showType: 'ridden', discipline })),
  { showType: 'conformation', discipline: 'Conformation' },
];
const competitionScopeKeys = new Set(competitions.map(show => prestigeScopeOf(show).scopeKey));

/** The kinds of competition that have major events, in the order the program lists them. */
export const majorEventScopeKeys = Object.freeze([...competitionScopeKeys]);

/**
 * The first Mondays that count (Q-DESK-771): null means not set, and then that kind never opens.
 * Equoria-3siaj.7 sets the weekly one and Equoria-3siaj.8 the one of the Invitationals.
 */
export const majorEventFirstMondays = Object.freeze({ weekly: null, invitational: null });

/** What players read of each kind, in the order the program lists them. */
export const majorEventKindFacts = Object.freeze(
  majorEventKinds.map(({ kind, rankNeeded, entryFee }) =>
    Object.freeze({ kind, rank: rankWords[rankNeeded], entryFee }),
  ),
);

const weekDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: gameTimeZone,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

function weeksBetween(earlierMonday, laterMonday) {
  return (gameDayIndex(laterMonday) - gameDayIndex(earlierMonday)) / 7;
}

/** Stop on any date but the midnight Eastern that begins a Monday: it would shift every week. */
function checkMonday(date, name) {
  const time = date?.getTime?.();
  if (!Number.isFinite(time) || startOfShowWeek(date).getTime() !== time) {
    throw new Error(`${name} must be the start of a Monday, Eastern time: ${date}`);
  }
}

function kindOf(eventClass, premier) {
  const found = majorEventKinds.find(k => k.eventClass === eventClass && k.premier === premier);
  if (!found) {
    throw new Error(`No major event of event class ${eventClass}, premier ${premier}`);
  }
  return found;
}

function scopeOf(show) {
  const scope = prestigeScopeOf(show);
  if (!competitionScopeKeys.has(scope.scopeKey)) {
    throw new Error(`There are no major events in ${scope.scopeKey}`);
  }
  return scope;
}

/**
 * What makes an event the same event: its class, the Monday it opens, the kind of show and the
 * premier mark. The date says only which event it is. Never take a month, quarter or year from
 * it: an event of March 29 runs in April.
 *
 * @param {{ eventClass: string, weekStart: Date, showType: string, discipline: string,
 *   premier?: boolean }} event - weekStart is the start of that Monday, Eastern time, also when
 *   the show opens late
 * @returns {string} as Show.prestigeOccurrenceKey stores it
 */
export function majorEventKey({ eventClass, weekStart, showType, discipline, premier = false }) {
  kindOf(eventClass, premier);
  checkMonday(weekStart, 'The week of a major event');
  const { scopeKey } = scopeOf({ showType, discipline });
  const key = `${eventClass}/${gameDateKey(weekStart)}/${scopeKey}`;
  return premier ? `${key}/${premierMark}` : key;
}

/** Whether a stored key is a premier one. Only a key that majorEventKey writes is accepted. */
function isPremierKey(eventClass, occurrenceKey) {
  let written;
  let premier;
  try {
    const [, date, showType, discipline, mark] = occurrenceKey.split('/');
    premier = mark === premierMark;
    const weekStart = startOfGameDayIndex(calendarDateDayIndex(date));
    written = majorEventKey({ eventClass, weekStart, showType, discipline, premier });
  } catch (cause) {
    throw new Error(`A ${eventClass} has an unusable occurrence key: ${occurrenceKey}`, { cause });
  }
  if (written !== occurrenceKey) {
    throw new Error(`A ${eventClass} has an unusable occurrence key: ${occurrenceKey}`);
  }
  return premier;
}

/**
 * The Prestige rank a horse must hold to enter a show, in the show's own kind of competition
 * (prestigeScopeOf). A class that was not read, or that has no rule yet, throws: it must never
 * pass for a show that is open to everyone.
 *
 * @param {{ eventClass: string, occurrenceKey: string|null }} show - as stored on the show
 * @returns {string|null} null when the show needs no rank
 */
export function rankNeededFor({ eventClass, occurrenceKey }) {
  if (credentialLevelOf(eventClass) === null) {
    return null;
  }
  if (eventClass === 'registryChampionship') {
    // Told to Stacey with Q-DESK-1082. Its month key and its breed belong to Equoria-2xni0.6.
    return 'accomplished';
  }
  if (!majorEventKinds.some(kind => kind.eventClass === eventClass)) {
    throw new Error(`No entry rank is set for event class ${eventClass}`);
  }
  return kindOf(eventClass, isPremierKey(eventClass, occurrenceKey)).rankNeeded;
}

/**
 * The kind of a stored major event, as majorEventKindFacts names it. A class or key that no
 * major event has throws.
 *
 * @param {{ eventClass: string, occurrenceKey: string|null }} show - as stored on the show
 * @returns {string}
 */
export function majorEventKindOf({ eventClass, occurrenceKey }) {
  return kindOf(eventClass, isPremierKey(eventClass, occurrenceKey)).kind;
}

/**
 * Where a major event's prize comes from: 50, 30 and 20 of its entry fees (Q-DESK-1062). In
 * Conformation each age class shares its own horses' fees (Q-DESK-1058).
 */
export function majorEventPrizeNote(showType) {
  return showType === 'conformation'
    ? "Each age class shares its own horses' entry fees, 50, 30 and 20."
    : 'All the entry fees go to the placed horses, shared 50, 30 and 20.';
}

/**
 * The one text that tells a player what a show asks for.
 *
 * @param {{ eventClass: string, occurrenceKey: string|null, showType: string,
 *   discipline: string }} show
 * @returns {string|null} null when the show needs no rank
 */
export function majorEventRequirement({ eventClass, occurrenceKey, showType, discipline }) {
  const rank = rankNeededFor({ eventClass, occurrenceKey });
  if (rank === null) {
    return null;
  }
  const { discipline: competition } = prestigeScopeOf({ showType, discipline });
  return `For horses with the Prestige rank ${rankWords[rank]} in ${competition}.`;
}

/** The show columns rankRuleOf reads beside showType and discipline: clients leave both out. */
export const showEventSelect = Object.freeze({
  prestigeEventClass: true,
  prestigeOccurrenceKey: true,
});

/**
 * What a stored show asks of a horse's rank, as the entry rules take it. A show read without
 * showEventSelect throws.
 *
 * @param {{ prestigeEventClass: string, prestigeOccurrenceKey: string|null, showType: string,
 *   discipline: string }} show
 * @returns {{ rankNeeded: string|null, rankScope: string|null, rankRequirement: string|null }}
 *   the rank, the kind of competition it must be held in (a rank row's scopeKey) and the
 *   sentence players read; all null when the show asks for none
 */
export function rankRuleOf({ prestigeEventClass, prestigeOccurrenceKey, showType, discipline }) {
  if (prestigeOccurrenceKey === undefined) {
    throw new Error('A show must be read with prestigeOccurrenceKey to judge a rank');
  }
  const event = { eventClass: prestigeEventClass, occurrenceKey: prestigeOccurrenceKey };
  const rankNeeded = rankNeededFor(event);
  return {
    rankNeeded,
    rankScope: rankNeeded === null ? null : prestigeScopeOf({ showType, discipline }).scopeKey,
    rankRequirement: majorEventRequirement({ ...event, showType, discipline }),
  };
}

/**
 * The name an event opens with. Names are unique and a player may hold this one already: the
 * opener then adds " (2)", as for the weekly Conformation Shows.
 */
export function majorEventName({ eventClass, weekStart, showType, discipline, premier = false }) {
  const { kind } = kindOf(eventClass, premier);
  checkMonday(weekStart, 'The week of a major event');
  const { discipline: competition } = scopeOf({ showType, discipline });
  return `${competition} ${kind}, week of ${weekDateFormatter.format(weekStart)}`;
}

/** When entries close: seven game days after the real opening, at the same Eastern clock time. */
export function majorEventClosesAt(opensAt) {
  return sameGameClockDaysLater(opensAt, entryDays);
}

/** The first Monday a kind counts from; null when it is not set and the kind never opens. */
function firstMondayFor({ startsWith }, firstMondays) {
  const firstMonday = firstMondays[startsWith];
  if (firstMonday !== null) {
    checkMonday(firstMonday, `The first ${startsWith} Monday`);
  }
  return firstMonday;
}

function opensInWeek(majorEventKind, monday, firstMonday) {
  return (
    firstMonday !== null &&
    monday.getTime() >= firstMonday.getTime() &&
    majorEventKind.opensIn(monday, firstMonday)
  );
}

/**
 * Every event that belongs to one game week.
 *
 * @param {Date} weekStart - the start of its Monday, Eastern time (startOfShowWeek)
 * @param {{ weekly: Date|null, invitational: Date|null }} firstMondays - the first Monday of
 *   Qualifiers and Championships, and of both kinds of Invitational; null for not set
 * @returns {Array<{ kind: string, eventClass: string, premier: boolean, showType: string,
 *   discipline: string, occurrenceKey: string, name: string, entryFee: number,
 *   levelMin: number, levelMax: number }>}
 */
export function majorEventsOfWeek(weekStart, firstMondays) {
  checkMonday(weekStart, 'The week of a major event');
  return majorEventKinds
    .filter(kind => opensInWeek(kind, weekStart, firstMondayFor(kind, firstMondays)))
    .flatMap(({ kind, eventClass, premier, entryFee }) =>
      competitions.map(competition => {
        const event = { eventClass, premier, ...competition };
        return {
          kind,
          ...event,
          occurrenceKey: majorEventKey({ ...event, weekStart }),
          name: majorEventName({ ...event, weekStart }),
          entryFee,
          levelMin: 1,
          levelMax: 999,
        };
      }),
    );
}

/**
 * The next Monday each kind opens, after the game week that holds `now`. Kinds without a first
 * Monday are left out.
 *
 * @param {Date|string|number} now
 * @param {{ weekly: Date|null, invitational: Date|null }} firstMondays
 * @returns {Array<{ kind: string, opensOn: Date }>}
 */
export function nextMajorEventOpenings(now, firstMondays) {
  const nextMonday = sameGameClockDaysLater(startOfShowWeek(now), 7);
  return majorEventKinds.flatMap(majorEventKind => {
    const firstMonday = firstMondayFor(majorEventKind, firstMondays);
    if (firstMonday === null) {
      return [];
    }
    let opensOn = nextMonday;
    while (!opensInWeek(majorEventKind, opensOn, firstMonday)) {
      opensOn = sameGameClockDaysLater(opensOn, 7);
    }
    return [{ kind: majorEventKind.kind, opensOn }];
  });
}
