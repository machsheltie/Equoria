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

import {
  credentialLevelOf,
  prestigeRankAtLeast,
  prestigeRanks,
  prestigeScopeOf,
} from '../../../constants/prestigeRanks.mjs';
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
/** Every level may enter, whatever the event. */
const everyLevel = Object.freeze({ levelMin: 1, levelMax: 999 });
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

/**
 * Registry Championships (Equoria-2xni0.6), a Conformation Show for one breed. They are not one of
 * majorEventKinds: which breeds open is counted (shows/registryChampionshipService.mjs), and their
 * key names the breed. Rulings: once a month on its first Monday (Q-DESK-1082, 1245), 250 EQ
 * (Q-DESK-1083), and the rank Accomplished in Conformation (Q-DESK-1181).
 */
const registryClass = 'registryChampionship';
const registryRank = 'accomplished';
const registryEntryFee = 250;
const registryCompetition = Object.freeze({
  showType: 'conformation',
  discipline: 'Conformation',
});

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
  if (eventClass === registryClass) {
    // Q-DESK-1181. Its key tells nothing of its rank; breedRuleOf judges the key with the breed.
    return registryRank;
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
 * showEventSelect, and the breed of a Registry Championship: what any read must hold that can meet
 * one. Without the breed rankRuleOf throws for such a show, so it is never open to every breed.
 */
export const showEntryRuleSelect = Object.freeze({
  ...showEventSelect,
  registryBreedId: true,
  registryBreed: Object.freeze({ select: Object.freeze({ name: true }) }),
});

/**
 * The breed a Registry Championship is for. Its class, its key and its breed must tell the same
 * event; a show the game did not open this way takes no horse at all.
 */
function breedRuleOf({ prestigeOccurrenceKey, registryBreedId, registryBreed, showType }) {
  if (!Number.isInteger(registryBreedId)) {
    throw new Error('A Registry Championship must be read with registryBreedId to judge an entry');
  }
  const unusable = cause =>
    new Error(`A ${registryClass} has an unusable occurrence key: ${prestigeOccurrenceKey}`, {
      cause,
    });
  let written;
  try {
    const [, date] = prestigeOccurrenceKey.split('/');
    const weekStart = startOfGameDayIndex(calendarDateDayIndex(date));
    written = registryChampionshipKey({ weekStart, breedId: registryBreedId });
  } catch (cause) {
    throw unusable(cause);
  }
  if (written !== prestigeOccurrenceKey || showType !== registryCompetition.showType) {
    throw unusable();
  }
  return {
    breedNeeded: registryBreedId,
    breedRequirement: registryBreed
      ? `This show is for the ${registryBreed.name} breed only.`
      : null,
  };
}

/**
 * What a stored show asks of a horse's rank and breed, as the entry rules take it. A show read
 * without showEventSelect throws, and so does a Registry Championship read without its breed.
 *
 * @param {{ prestigeEventClass: string, prestigeOccurrenceKey: string|null, showType: string,
 *   discipline: string, registryBreedId?: number|null, registryBreed?: { name: string }|null }} show
 * @returns {{ rankNeeded: string|null, rankScope: string|null, rankRequirement: string|null,
 *   breedNeeded?: number, breedRequirement?: string|null }}
 *   the rank, the kind of competition it must be held in (a rank row's scopeKey) and the
 *   sentence players read; all null when the show asks for none. The breed's id and sentence are
 *   there only for a Registry Championship; the sentence is null when its name was not read.
 */
export function rankRuleOf(show) {
  const { prestigeEventClass, prestigeOccurrenceKey, showType, discipline } = show;
  if (prestigeOccurrenceKey === undefined) {
    throw new Error('A show must be read with prestigeOccurrenceKey to judge a rank');
  }
  const event = { eventClass: prestigeEventClass, occurrenceKey: prestigeOccurrenceKey };
  const rankNeeded = rankNeededFor(event);
  return {
    rankNeeded,
    rankScope: rankNeeded === null ? null : prestigeScopeOf({ showType, discipline }).scopeKey,
    rankRequirement: majorEventRequirement({ ...event, showType, discipline }),
    ...(prestigeEventClass === registryClass ? breedRuleOf(show) : {}),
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
          ...everyLevel,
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

/**
 * What makes a Registry Championship the same event: the Monday it opens and its breed.
 *
 * @param {{ weekStart: Date, breedId: number }} event - weekStart as for majorEventKey
 * @returns {string} as Show.prestigeOccurrenceKey stores it
 */
export function registryChampionshipKey({ weekStart, breedId }) {
  checkMonday(weekStart, 'The week of a Registry Championship');
  if (!Number.isInteger(breedId) || breedId <= 0) {
    throw new Error(`A Registry Championship needs the id of its breed: ${breedId}`);
  }
  return `${registryClass}/${gameDateKey(weekStart)}/${registryCompetition.showType}/${breedId}`;
}

/**
 * Whether the Registry Championships open in a game week: that of the first Monday of a month.
 *
 * @param {Date} weekStart - the start of its Monday, Eastern time (startOfShowWeek)
 * @param {Date|null} firstMonday - the first Monday that counts; null for not set, and then never
 * @returns {boolean}
 */
export function registryChampionshipsOpenIn(weekStart, firstMonday) {
  checkMonday(weekStart, 'The week of a Registry Championship');
  if (firstMonday === null) {
    return false;
  }
  checkMonday(firstMonday, 'The first registry Monday');
  return weekStart.getTime() >= firstMonday.getTime() && firstMondayOfMonth(weekStart);
}

/** The ranks that may enter a Registry Championship, and the kind of competition they are held in. */
export const registryChampionshipRanks = Object.freeze({
  scopeKey: prestigeScopeOf(registryCompetition).scopeKey,
  ranks: Object.freeze(prestigeRanks.filter(rank => prestigeRankAtLeast(rank, registryRank))),
});

/**
 * One breed's Registry Championship, as the opener stores it.
 *
 * @param {{ weekStart: Date, breed: { id: number, name: string } }} options
 */
export function registryChampionshipOf({ weekStart, breed }) {
  return {
    eventClass: registryClass,
    ...registryCompetition,
    registryBreedId: breed.id,
    occurrenceKey: registryChampionshipKey({ weekStart, breedId: breed.id }),
    name: `${breed.name} Registry Championship, week of ${weekDateFormatter.format(weekStart)}`,
    entryFee: registryEntryFee,
    ...everyLevel,
  };
}
