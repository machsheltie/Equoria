/**
 * Which horses the Horse Roster shows, and in what order (Equoria-1sx3d.5):
 * barns, search, the five filters, Portrait's order, the Ledger's columns, and
 * the page link that holds those choices. Nothing in the game is decided here.
 *
 * An unknown value in the link reads as the default; defaults are left out of it.
 */
import { retirementAgeYears } from './horseAgePolicy';
import { horseNeedsCare } from './utils/care-status-utils';
import { isFemaleHorseSex, isMaleHorseSex } from './utils';
import { colorWithShade } from './coatColor';
import type { RosterStateRanks } from './rosterStates';
import type { HorseCardData } from './api/horseList.js';
import type { RiderAssignment } from './api/types.js';

/* ─── Barns ──────────────────────────────────────────────────────────── */

const rosterBarns = ['all', 'colts', 'fillies', 'stallions', 'mares', 'retired'] as const;
export type RosterBarn = (typeof rosterBarns)[number];

/**
 * Determine horse category from age + sex.
 *
 * Equoria-gxcxs: the canonical sex vocabulary is Stallion/Mare/Colt/Filly
 * (backend/constants/schema.mjs HORSE_SEX). A colt becomes a stallion and a
 * filly a mare at 3 (Equoria-wa1ze). Match the sex GROUP, not the exact word,
 * and let age pick the tab, so no horse drops into 'unknown' (invisible on
 * every tab) — a filly is a young mare and a colt a young stallion.
 */
export function getHorseCategory(horse: HorseCardData): string {
  const age = horse.ageYears;
  const sex = horse.sex;
  if (age >= retirementAgeYears) return 'retired';
  if (isMaleHorseSex(sex)) return age < 3 ? 'colts' : 'stallions';
  if (isFemaleHorseSex(sex)) return age < 3 ? 'fillies' : 'mares';
  return 'unknown';
}

/* ─── Search ─────────────────────────────────────────────────────────── */

export function foldHorseSearchText(value: string): string {
  // Uppercasing expands sharp s and unifies both forms of Greek sigma.
  // Keep dotless i distinct and unify the two capital-only variants.
  return value
    .normalize()
    .replace(/[^ı]+/gu, (part) => part.toUpperCase())
    .replace(/ẞ/g, 'SS')
    .replace(/ϴ/g, 'Θ')
    .normalize();
}

/** Does this horse's name hold the words typed? Nothing typed passes every horse. */
export function horseMatchesRosterSearch(horse: HorseCardData, search: string): boolean {
  const words = foldHorseSearchText(search.trim());
  return !words || foldHorseSearchText(horse.name).includes(words);
}

/* ─── Order ──────────────────────────────────────────────────────────── */

const horseNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Portrait's orders. */
export const horseSortOptions = [
  { value: 'roster', label: 'Roster order' },
  { value: 'name-asc', label: 'Name A–Z' },
  { value: 'name-desc', label: 'Name Z–A' },
  { value: 'youngest', label: 'Youngest first' },
  { value: 'oldest', label: 'Oldest first' },
];

export function sortHorses(horses: HorseCardData[], order: string) {
  switch (order) {
    case 'name-asc':
      return horses.sort((a, b) => horseNameCollator.compare(a.name, b.name));
    case 'name-desc':
      return horses.sort((a, b) => horseNameCollator.compare(b.name, a.name));
    case 'youngest':
      return horses.sort((a, b) => a.ageYears - b.ageYears);
    case 'oldest':
      return horses.sort((a, b) => b.ageYears - a.ageYears);
    default:
      return horses;
  }
}

/** The Ledger's sortable columns; numbers start high to low, the rest A–Z. */
const ledgerNumberColumns = [
  'precision',
  'strength',
  'speed',
  'agility',
  'intelligence',
  'stamina',
  'balance',
  'flexibility',
  'obedience',
  'focus',
  'earnings',
] as const;
export const ledgerColumns = [
  'horse',
  'breed',
  'sex',
  'age',
  'care',
  'training',
  'breeding',
  'color',
  'temperament',
  ...ledgerNumberColumns,
] as const;
export type LedgerColumn = (typeof ledgerColumns)[number];
export type LedgerDirection = 'ascending' | 'descending';
export interface LedgerOrder {
  column: LedgerColumn;
  direction: LedgerDirection;
}

export function ledgerStartDirection(column: LedgerColumn): LedgerDirection {
  return ledgerNumberColumns.some((name) => name === column) ? 'descending' : 'ascending';
}

/** Each column's full name: read aloud, and used in the order in words. */
export const ledgerColumnNames: Record<LedgerColumn, string> = {
  horse: 'Horse',
  breed: 'Breed',
  sex: 'Sex',
  age: 'Age',
  care: 'Care',
  training: 'Training',
  breeding: 'Breeding',
  color: 'Color',
  temperament: 'Temperament',
  precision: 'Precision',
  strength: 'Strength',
  speed: 'Speed',
  agility: 'Agility',
  intelligence: 'Intelligence',
  stamina: 'Stamina',
  balance: 'Balance',
  flexibility: 'Flexibility',
  obedience: 'Obedience',
  focus: 'Focus',
  earnings: 'Earnings',
};

/** What each direction means, where it is not A–Z or low to high. */
const ledgerDirectionWords: Partial<Record<LedgerColumn, Record<LedgerDirection, string>>> = {
  age: { ascending: 'youngest first', descending: 'oldest first' },
  care: { ascending: 'needs care first', descending: 'well first' },
  training: { ascending: 'ready first', descending: 'ready last' },
  breeding: { ascending: 'breedable first', descending: 'breedable last' },
};

/** "Sorted: Speed, high to low". */
export function ledgerSortWords({ column, direction }: LedgerOrder): string {
  const isNumber = ledgerStartDirection(column) === 'descending';
  const words =
    ledgerDirectionWords[column] ??
    (isNumber
      ? { ascending: 'low to high', descending: 'high to low' }
      : { ascending: 'A–Z', descending: 'Z–A' });
  return `Sorted: ${ledgerColumnNames[column]}, ${words[direction]}`;
}

/** What pressing a heading asks for: the other way round, or a new column. */
export function nextLedgerOrder(order: LedgerOrder, column: LedgerColumn): LedgerOrder {
  if (order.column !== column) return { column, direction: ledgerStartDirection(column) };
  return { column, direction: order.direction === 'ascending' ? 'descending' : 'ascending' };
}

const knownWord = (word: string | null | undefined) => word?.trim() || null;
const knownNumber = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** The columns filled from the horse itself; the other three are its states. */
export type LedgerFactColumn = Exclude<LedgerColumn, 'care' | 'training' | 'breeding'>;

/** What is written in a column for a horse. Null means not known, never 0. */
export function ledgerFact(horse: HorseCardData, column: LedgerFactColumn): string | number | null {
  switch (column) {
    case 'horse':
      return horse.name;
    case 'breed':
      return knownWord(horse.breed?.name);
    case 'sex':
      return knownWord(horse.sex);
    case 'age':
      return knownNumber(horse.ageYears);
    case 'color': {
      const color = knownWord(horse.phenotype?.colorName);
      return color && colorWithShade(color, horse.phenotype?.shade);
    }
    case 'temperament':
      return knownWord(horse.temperament);
    case 'earnings':
      return knownNumber(horse.totalEarnings);
    default:
      return knownNumber(horse[column]);
  }
}

/**
 * The horses in the Ledger's order, as a new list. Care, Training and Breeding
 * go by their rank, not their word. Not known goes last both ways; ties by name.
 */
export function sortLedger<Horse extends HorseCardData>(
  horses: readonly Horse[],
  { column, direction }: LedgerOrder,
  ranksOf: (horse: Horse) => RosterStateRanks
): Horse[] {
  const sign = direction === 'ascending' ? 1 : -1;
  const rows = horses.map((horse) => ({
    horse,
    value:
      column === 'care' || column === 'training' || column === 'breeding'
        ? ranksOf(horse)[column]
        : ledgerFact(horse, column),
  }));
  rows.sort((a, b) => {
    const byName = horseNameCollator.compare(a.horse.name, b.horse.name);
    if (a.value === null || b.value === null) {
      return Number(a.value === null) - Number(b.value === null) || byName;
    }
    const byValue =
      typeof a.value === 'number' && typeof b.value === 'number'
        ? a.value - b.value
        : horseNameCollator.compare(String(a.value), String(b.value));
    return sign * byValue || byName;
  });
  return rows.map(({ horse }) => horse);
}

/* ─── Filters ────────────────────────────────────────────────────────── */

export interface RosterFilterValues {
  breed: string;
  age: string;
  health: string;
  temperament: string;
  rider: string;
}

export const rosterFilterKeys = ['breed', 'age', 'health', 'temperament', 'rider'] as const;
export type RosterFilterKey = (typeof rosterFilterKeys)[number];

export const noRosterFilters: RosterFilterValues = {
  breed: '',
  age: '',
  health: '',
  temperament: '',
  rider: '',
};

/** Everything Refine Roster sets. The order is Portrait's. */
export interface RosterChoices {
  filters: RosterFilterValues;
  search: string;
  order: string;
}

export const noRiderValue = 'none';
export const healthStatusPrefix = 'status:';

const uniqueSorted = (values: (string | null | undefined)[]) =>
  [...new Set(values.filter((value): value is string => !!value))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' })
  );

export interface RosterFilterOption {
  value: string;
  label: string;
}

/**
 * The choices in each of the five filters (Q-DESK-849), the "any" one first.
 * They come from the horses and riders the player has.
 */
export function rosterFilterOptions(
  horses: HorseCardData[],
  assignments: RiderAssignment[] | undefined
): Record<RosterFilterKey, RosterFilterOption[]> {
  const same = (values: (string | null | undefined)[]) =>
    uniqueSorted(values).map((value) => ({ value, label: value }));
  const riders = new Map<number, string>();
  for (const { isActive, riderId, riderName } of assignments ?? []) {
    if (isActive && riderName) riders.set(riderId, riderName);
  }
  return {
    breed: [{ value: '', label: 'Any breed' }, ...same(horses.map((h) => h.breed?.name))],
    age: [
      { value: '', label: 'Any age' },
      { value: 'under3', label: 'Under 3' },
      { value: '3to20', label: '3 to 20' },
      { value: '21plus', label: '21 and older' },
    ],
    health: [
      { value: '', label: 'Any' },
      { value: 'needsCare', label: 'Needs care' },
      { value: 'cared', label: 'Cared for' },
      ...uniqueSorted(horses.map((h) => h.healthStatus)).map((status) => ({
        value: `${healthStatusPrefix}${status}`,
        label: `Health: ${status}`,
      })),
    ],
    temperament: [
      { value: '', label: 'Any temperament' },
      ...same(horses.map((h) => h.temperament)),
    ],
    rider: [
      { value: '', label: 'Any rider' },
      { value: noRiderValue, label: 'No rider assigned' },
      ...[...riders].map(([id, name]) => ({ value: String(id), label: name })),
    ],
  };
}

function activeRiderIds(assignments: RiderAssignment[] | undefined, horseId: number): number[] {
  return (assignments ?? [])
    .filter((a) => a.isActive && a.horseId === horseId)
    .map((a) => a.riderId);
}

function ageMatches(ageYears: number, band: string): boolean {
  if (band === 'under3') return ageYears < 3;
  if (band === '3to20') return ageYears >= 3 && ageYears < 21;
  if (band === '21plus') return ageYears >= 21;
  return true;
}

/**
 * Does this horse pass every chosen filter? An empty filter passes everything. Needs
 * care goes by the day of `now`: the caller gives the moment its page stands on, so
 * that a filter, its counts and the horses' own marks agree.
 */
export function horseMatchesRosterFilters(
  horse: HorseCardData,
  filters: RosterFilterValues,
  assignments: RiderAssignment[] | undefined,
  now: number
): boolean {
  if (filters.breed && horse.breed?.name !== filters.breed) return false;
  if (!ageMatches(horse.ageYears, filters.age)) return false;
  if (filters.health === 'needsCare' && !horseNeedsCare(horse, now)) return false;
  if (filters.health === 'cared' && horseNeedsCare(horse, now)) return false;
  if (
    filters.health.startsWith(healthStatusPrefix) &&
    horse.healthStatus !== filters.health.slice(healthStatusPrefix.length)
  ) {
    return false;
  }
  if (filters.temperament && horse.temperament !== filters.temperament) return false;
  if (filters.rider) {
    const riders = activeRiderIds(assignments, horse.id);
    if (
      filters.rider === noRiderValue ? riders.length > 0 : !riders.includes(Number(filters.rider))
    )
      return false;
  }
  return true;
}

export function rosterFiltersActive(filters: RosterFilterValues): boolean {
  return Object.values(filters).some(Boolean);
}

/**
 * How many of these horses a choice would leave, with the other filters as they
 * are. `horses` is what the barn and the search already hold.
 */
export function countWithRosterChoice(
  horses: HorseCardData[],
  filters: RosterFilterValues,
  key: RosterFilterKey,
  value: string,
  assignments: RiderAssignment[] | undefined,
  now: number
): number {
  const chosen = { ...filters, [key]: value };
  return horses.filter((horse) => horseMatchesRosterFilters(horse, chosen, assignments, now))
    .length;
}

/** The filter whose removal brings back the most horses; null when none does. */
export function rosterFilterToRemove(
  horses: HorseCardData[],
  filters: RosterFilterValues,
  assignments: RiderAssignment[] | undefined,
  now: number
): RosterFilterKey | null {
  let best: RosterFilterKey | null = null;
  let most = horses.filter((h) => horseMatchesRosterFilters(h, filters, assignments, now)).length;
  for (const key of rosterFilterKeys) {
    if (!filters[key]) continue;
    const count = countWithRosterChoice(horses, filters, key, '', assignments, now);
    if (count > most) {
      best = key;
      most = count;
    }
  }
  return best;
}

/* ─── The page link ──────────────────────────────────────────────────── */

export type RosterMode = 'portrait' | 'ledger';

/** Longer searches stay on the page only: a link that long cannot be reloaded. */
export const rosterSearchLinkMax = 200;

/** One change to the link: each name with its new value, null to leave it out. */
export type RosterLinkChange = Partial<
  Record<
    | 'show'
    | 'barn'
    | 'mode'
    | 'order'
    | 'column'
    | 'direction'
    | 'search'
    | 'refine'
    | RosterFilterKey,
    string | null
  >
>;

export function changeRosterLink(params: URLSearchParams, change: RosterLinkChange) {
  const next = new URLSearchParams(params);
  for (const [name, value] of Object.entries(change)) {
    if (value) next.set(name, value);
    else next.delete(name);
  }
  return next;
}

export function filtersLinkChange(filters: RosterFilterValues): RosterLinkChange {
  return Object.fromEntries(rosterFilterKeys.map((key) => [key, filters[key] || null]));
}

/** The link's own-barn id, whether or not the player still has that barn. */
function ownBarnId(params: URLSearchParams): number | null {
  const raw = params.get('barn') ?? '';
  return /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
}

export function readRosterLink(params: URLSearchParams) {
  const mode = params.get('mode');
  const order = params.get('order');
  const direction = params.get('direction');
  const search = params.get('search') ?? '';
  const column = ledgerColumns.find((name) => name === params.get('column')) ?? 'horse';
  return {
    barn: rosterBarns.find((name) => name === params.get('barn')) ?? 'all',
    ownBarnId: ownBarnId(params),
    mode: mode === 'portrait' || mode === 'ledger' ? (mode as RosterMode) : null,
    portraitOrder: horseSortOptions.find(({ value }) => value === order)?.value ?? 'roster',
    ledgerOrder: {
      column,
      direction:
        direction === 'ascending' || direction === 'descending'
          ? direction
          : ledgerStartDirection(column),
    } as LedgerOrder,
    search: search.length > rosterSearchLinkMax ? '' : search,
    refineOpen: params.get('refine') === 'open',
  };
}

/**
 * The link's filters. A breed, temperament, condition or rider the stable does
 * not have is ignored, once the horses and riders it is checked against are in.
 */
export function readRosterFilters(
  params: URLSearchParams,
  horses: HorseCardData[] | undefined,
  assignments: RiderAssignment[] | undefined
): RosterFilterValues {
  const known = (key: RosterFilterKey, isKnown: (value: string) => boolean) => {
    const value = params.get(key) ?? '';
    return value && isKnown(value) ? value : '';
  };
  const someHorse = (test: (horse: HorseCardData) => boolean) => !horses || horses.some(test);
  return {
    breed: known('breed', (value) => someHorse((h) => h.breed?.name === value)),
    age: known('age', (value) => ['under3', '3to20', '21plus'].includes(value)),
    health: known(
      'health',
      (value) =>
        value === 'needsCare' ||
        value === 'cared' ||
        (value.startsWith(healthStatusPrefix) &&
          someHorse((h) => h.healthStatus === value.slice(healthStatusPrefix.length)))
    ),
    temperament: known('temperament', (value) => someHorse((h) => h.temperament === value)),
    rider: known(
      'rider',
      (value) =>
        value === noRiderValue ||
        !assignments ||
        assignments.some((a) => a.isActive && !!a.riderName && String(a.riderId) === value)
    ),
  };
}
