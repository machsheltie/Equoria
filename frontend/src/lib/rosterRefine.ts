/**
 * What Refine Roster counts and says (Equoria-1sx3d.8; wireframe F4): how many
 * horses each choice would leave, the line that says what is on, and why
 * nothing matches. The filters themselves are lib/rosterOrder.ts.
 */
import { healthWords } from './healthWords';
import type { HorseCardData } from './api/horseList.js';
import type { RiderAssignment } from './api/types.js';
import {
  countWithRosterChoice,
  healthStatusPrefix,
  horseMatchesRosterFilters,
  horseMatchesRosterSearch,
  noRiderValue,
  noRosterFilters,
  rosterFilterKeys,
  rosterFilterOptions,
  rosterFilterToRemove,
  rosterFiltersActive,
  type RosterChoices,
  type RosterFilterKey,
  type RosterFilterOption,
  type RosterFilterValues,
} from './rosterOrder';

type Riders = RiderAssignment[] | undefined;

/** What the open barn and the horses in it are called. */
export interface RosterBarnWords {
  title: string;
  one: string;
  many: string;
  /** " in Show String", for one of the player's own barns. */
  place: string;
}

const barnWords: Record<string, [title: string, one: string, many: string]> = {
  all: ['All horses', 'horse', 'horses'],
  mares: ['Mares', 'mare', 'mares'],
  stallions: ['Stallions', 'stallion', 'stallions'],
  colts: ['Colts', 'colt', 'colts'],
  fillies: ['Fillies', 'filly', 'fillies'],
  retired: ['Retired', 'retired horse', 'retired horses'],
};

/** `barn` is one of the six, or one of the player's own with its name. */
export function rosterBarnWords(barn: string, ownBarnName?: string): RosterBarnWords {
  const known = barnWords[barn];
  if (known) return { title: known[0], one: known[1], many: known[2], place: '' };
  const name = ownBarnName ?? 'Your barn';
  return { title: name, one: 'horse', many: 'horses', place: ` in ${ownBarnName ?? 'this barn'}` };
}

export function rosterHorseCount({ one, many }: RosterBarnWords, count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** The horses of the open barn that pass the search and, at `now`, the filters. */
export function narrowRoster(
  horses: HorseCardData[],
  { filters, search }: RosterChoices,
  assignments: Riders,
  now: number
): HorseCardData[] {
  return horses.filter(
    (horse) =>
      horseMatchesRosterSearch(horse, search) &&
      horseMatchesRosterFilters(horse, filters, assignments, now)
  );
}

export function rosterIsNarrowed({ filters, search }: RosterChoices): boolean {
  return rosterFiltersActive(filters) || !!search.trim();
}

/** Filters and search off. The order stays: it hides no horse. */
export function clearRosterChoices(choices: RosterChoices): RosterChoices {
  return { ...choices, filters: noRosterFilters, search: '' };
}

/** Under its own heading "Health: Good" is just "Good", and the best comes first. */
function healthOptions(options: RosterFilterOption[]): RosterFilterOption[] {
  const isHealth = ({ value }: RosterFilterOption) => value.startsWith(healthStatusPrefix);
  const rank = ({ label }: RosterFilterOption) => {
    const index = healthWords.findIndex((word) => word === label);
    return index < 0 ? healthWords.length : index;
  };
  const healths = options
    .filter(isHealth)
    .map(({ value }) => ({ value, label: value.slice(healthStatusPrefix.length) }));
  return [
    ...options.filter((option) => !isHealth(option)),
    ...healths.sort((a, b) => rank(a) - rank(b)),
  ];
}

export interface RefineOption extends RosterFilterOption {
  /** How many horses choosing it would leave. */
  count: number;
}

/**
 * Every choice with its count. The choices come from the whole stable, so one
 * that leaves nothing in this barn stays on the board with a 0.
 */
export function refineOptions(
  stable: HorseCardData[],
  horses: HorseCardData[],
  choices: RosterChoices,
  assignments: Riders,
  now: number
): Record<RosterFilterKey, RefineOption[]> {
  const all = rosterFilterOptions(stable, assignments);
  const options = { ...all, health: healthOptions(all.health) };
  const counted = rosterFilterKeys.map((key) => {
    // The horses every other choice leaves; each count then asks one question.
    const others = narrowRoster(
      horses,
      { ...choices, filters: { ...choices.filters, [key]: '' } },
      assignments,
      now
    );
    return [
      key,
      options[key].map((option) => ({
        ...option,
        count: countWithRosterChoice(others, noRosterFilters, key, option.value, assignments, now),
      })),
    ];
  });
  return Object.fromEntries(counted) as Record<RosterFilterKey, RefineOption[]>;
}

const riderName = (assignments: Riders, id: string) =>
  assignments?.find((a) => a.isActive && String(a.riderId) === id)?.riderName ?? 'this rider';

/** A choice in a few words, as the summary and "Remove …" write it. */
function choiceWords(key: RosterFilterKey, filters: RosterFilterValues, assignments: Riders) {
  const value = filters[key];
  if (key === 'rider' && value !== noRiderValue) return `Rider: ${riderName(assignments, value)}`;
  // Breeds and temperaments are their own words; the rest do not need the horses.
  return (
    rosterFilterOptions([], undefined)[key].find((o) => o.value === value)?.label ??
    (key === 'health' ? `Health: ${value.slice(healthStatusPrefix.length)}` : value)
  );
}

const chosenKeys = (filters: RosterFilterValues) => rosterFilterKeys.filter((key) => filters[key]);

/** "Mares · Arabian · Needs care: 6 of 22", or null when nothing is narrowed. */
export function rosterSummaryWords(
  barn: RosterBarnWords,
  horses: HorseCardData[],
  choices: RosterChoices,
  assignments: Riders,
  now: number
): string | null {
  if (!rosterIsNarrowed(choices)) return null;
  const parts = [
    barn.title,
    ...chosenKeys(choices.filters).map((key) => choiceWords(key, choices.filters, assignments)),
  ];
  const search = choices.search.trim();
  if (search) parts.push(`“${search}”`);
  const left = narrowRoster(horses, choices, assignments, now).length;
  return `${parts.join(' · ')}: ${left.toLocaleString()} of ${horses.length.toLocaleString()}`;
}

/** The end of "9 …", "1 …" and "it …". */
interface FactWords {
  many: string;
  one: string;
  not: string;
}

const being = (what: string): FactWords => ({
  many: `are ${what}`,
  one: `is ${what}`,
  not: `is not ${what}`,
});

const fixedFacts: Record<string, FactWords> = {
  under3: being('under 3'),
  '3to20': being('3 to 20'),
  '21plus': being('21 or older'),
  needsCare: { many: 'need care', one: 'needs care', not: 'does not need care' },
  cared: being('cared for'),
  [noRiderValue]: { many: 'have no rider', one: 'has no rider', not: 'has a rider' },
};

function factWords(key: RosterFilterKey, value: string, assignments: Riders): FactWords {
  if (key === 'breed' || key === 'temperament') return being(value);
  if (fixedFacts[value]) return fixedFacts[value];
  if (key === 'health') return being(`in ${value.slice(healthStatusPrefix.length)} health`);
  return being(`ridden by ${riderName(assignments, value)}`);
}

/** "a", "a and b", "a, b and c". */
const listed = (parts: string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

export interface RosterNoMatchWords {
  title: string;
  /** What the player does have, and which choice no horse meets. */
  reason: string;
  /** For the button that takes everything off. */
  clearLabel: string;
  /** The one thing to undo that brings back the most horses, when there is one. */
  fix: { label: string; choices: RosterChoices } | null;
}

/** Why no horse in the open barn is left. The barn itself has horses. */
export function rosterNoMatch(
  barn: RosterBarnWords,
  horses: HorseCardData[],
  choices: RosterChoices,
  assignments: Riders,
  now: number
): RosterNoMatchWords {
  const { filters } = choices;
  const keys = chosenKeys(filters);
  const search = choices.search.trim();
  const { many, place } = barn;

  const filterWords = keys.length === 1 ? 'this filter' : `these ${keys.length} filters`;
  const against = [...(search ? ['your search'] : []), ...(keys.length ? [filterWords] : [])];

  const facts = keys.map((key) => ({
    words: factWords(key, filters[key], assignments),
    count: countWithRosterChoice(horses, noRosterFilters, key, filters[key], assignments, now),
  }));
  if (search) {
    facts.push({
      words: {
        many: `have “${search}” in their name`,
        one: `has “${search}” in its name`,
        not: `does not have “${search}” in its name`,
      },
      count: horses.filter((horse) => horseMatchesRosterSearch(horse, search)).length,
    });
  }

  return {
    title: `No ${many}${place} match ${listed(against)}`,
    reason: `You have ${rosterHorseCount(barn, horses.length)}${place}${factsEnd(facts, horses.length)}`,
    clearLabel: !search
      ? 'Clear All Filters'
      : keys.length
        ? 'Clear Search and Filters'
        : 'Clear Search',
    // With one thing on, the button that clears it all is already the fix.
    fix: facts.length < 2 ? null : bestFix(horses, choices, assignments, now),
  };
}

function factsEnd(facts: { words: FactWords; count: number }[], total: number): string {
  if (total === 1) {
    return `; it ${listed(facts.filter((f) => !f.count).map((f) => f.words.not))}.`;
  }
  // Those with horses first, the most first; the missing ones end the sentence.
  const sorted = [...facts].sort((a, b) => b.count - a.count);
  const said = listed(
    sorted.map(({ words, count }) => {
      if (!count) return `none ${words.many}`;
      return `${count.toLocaleString()} ${count === 1 ? words.one : words.many}`;
    })
  );
  if (facts.length === 1) return `; ${said}.`;
  const each = sorted[sorted.length - 1].count > 0;
  const none = facts.length === 2 ? 'both' : `all ${facts.length}`;
  return `: ${said}${each ? `, but none match ${none}` : ''}.`;
}

function bestFix(
  horses: HorseCardData[],
  choices: RosterChoices,
  assignments: Riders,
  now: number
) {
  const found = horses.filter((horse) => horseMatchesRosterSearch(horse, choices.search));
  const key = rosterFilterToRemove(found, choices.filters, assignments, now);
  const withoutFilter = key && { ...choices, filters: { ...choices.filters, [key]: '' } };
  const withoutSearch = { ...choices, search: '' };
  const left = (after: RosterChoices | null) =>
    after ? narrowRoster(horses, after, assignments, now).length : 0;

  if (choices.search.trim() && left(withoutSearch) > left(withoutFilter)) {
    return { label: 'Clear Search', choices: withoutSearch };
  }
  return key && withoutFilter
    ? {
        label: `Remove ${choiceWords(key, choices.filters, assignments)}`,
        choices: withoutFilter,
      }
    : null;
}
