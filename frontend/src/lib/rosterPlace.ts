/**
 * Where the player left the Horse Roster in this browser tab (Equoria-1sx3d.5):
 * for each recent history entry its address, scroll place and not yet written
 * search words. A place saved when the page had numbered pages also holds `page`,
 * which is not read. "Back to Horse List" returns to the last.
 *
 * Nothing here outlives its player (Equoria-1sx3d.12): the places are forgotten
 * at log out, at the end of a session and when somebody else is signed in. So is
 * the first-day card, which names no player (Equoria-7ho8q.6.12).
 */
const storageKey = 'equoria:rosterPlace';
/** Whose roster this tab last showed. Kept after the places are forgotten. */
const ownerKey = 'equoria:rosterOwner';
/** Set when onboarding ends; the first-day card shows while it stands. */
const firstDayKey = 'equoria-day1';
export const onboardingStepKey = 'equoria-onboarding-step';
export const onboardingHorseKey = 'equoria-onboarding-horse';
const placesKept = 20;

/** How far the list view is scrolled inside itself, and how many rows it had drawn. */
export interface RosterListPlace {
  top: number;
  left: number;
  rows: number;
}

export interface RosterPlace {
  /** The history entry it belongs to: two entries may hold the same address. */
  entry?: string;
  /** The address after `?`, empty for the plain roster. */
  search: string;
  scroll: number;
  /** Left out when the list view was not scrolled, or not looked at. */
  list?: RosterListPlace;
  /** Search words typed but not yet in the address. */
  typed?: string;
  /** The horse opened from here, to give focus back to on the way back. */
  openedHorse?: number;
}

/** Raised by each forget: a roster opened before it saves nothing more. */
let generation = 0;

const wholeNumber = (value: unknown, least: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= least ? Math.floor(value) : least;

function checkedList(value: unknown): RosterListPlace | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { top, left, rows } = value as Record<string, unknown>;
  return { top: wholeNumber(top, 0), left: wholeNumber(left, 0), rows: wholeNumber(rows, 0) };
}

function checked(value: unknown): RosterPlace | null {
  if (typeof value !== 'object' || value === null) return null;
  const { entry, search, scroll, list, typed, openedHorse } = value as Record<string, unknown>;
  if (typeof search !== 'string') return null;
  const listPlace = checkedList(list);
  return {
    search,
    scroll: wholeNumber(scroll, 0),
    ...(listPlace ? { list: listPlace } : {}),
    ...(typeof entry === 'string' ? { entry } : {}),
    ...(typeof typed === 'string' ? { typed } : {}),
    ...(Number.isSafeInteger(openedHorse) ? { openedHorse: openedHorse as number } : {}),
  };
}

/** The saved places, newest last. */
function read(): RosterPlace[] {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null');
    // A tab left open across the change to many places still holds one place.
    return (Array.isArray(saved) ? saved : [saved]).map(checked).filter((place) => place !== null);
  } catch {
    // swallowed-catch: storage-guard - storage can throw or hold junk; treat as no saved place.
    return [];
  }
}

export const rosterPlaceGeneration = () => generation;

/** A page restored by Back keeps its generation, but another document may own the tab now. */
export function onboardingWriteGuard() {
  const owner = rosterOwner();
  const since = generation;
  return () => since === generation && owner === rosterOwner();
}

/**
 * The place saved for a history entry at this address. An entry with no name (an
 * address just typed) gets the newest place at the address; with no address
 * either, the last place of all.
 */
export function readRosterPlace(search?: string, entry?: string): RosterPlace | null {
  const isIt = (place: RosterPlace) =>
    (search === undefined || place.search === search) &&
    (entry === undefined || place.entry === entry);
  return read().filter(isIt).pop() ?? null;
}

export function saveRosterPlace(place: RosterPlace, since = generation): void {
  if (since !== generation) return;
  const others = read().filter((other) =>
    other.entry === undefined ? other.search !== place.search : other.entry !== place.entry
  );
  try {
    window.sessionStorage.setItem(
      storageKey,
      JSON.stringify([...others.slice(1 - placesKept), place])
    );
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the roster works, it only forgets its place.
  }
}

export function forgetRosterPlace(): void {
  generation += 1;
  try {
    window.sessionStorage.removeItem(storageKey);
    window.sessionStorage.removeItem(firstDayKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no place to forget.
  }
}

export function rosterOwner(): string | null {
  try {
    return window.sessionStorage.getItem(ownerKey);
  } catch {
    // swallowed-catch: storage-guard - blocked storage: no owner, and no place either.
    return null;
  }
}

/**
 * Whose page a return address read from a history entry is: the player marked on
 * the entry, or else the one this tab last showed (Equoria-736ds).
 */
export function returnAddressOwner(state: unknown): string | undefined {
  const marked = (state as { rosterOwner?: unknown } | null)?.rosterOwner;
  return typeof marked === 'string' ? marked : (rosterOwner() ?? undefined);
}

/** Call whenever the server says who is signed in. */
export function claimRosterPlace(userId: string): void {
  const owner = rosterOwner();
  if (owner === userId) return;
  if (owner !== null) forgetRosterPlace();
  try {
    // Older tabs may have a draft from before ownership was recorded.
    window.sessionStorage.removeItem(onboardingStepKey);
    window.sessionStorage.removeItem(onboardingHorseKey);
    window.sessionStorage.setItem(ownerKey, userId);
  } catch {
    // swallowed-catch: storage-guard - blocked storage keeps no place, so none can be shared.
  }
}

/**
 * Router state on "Back to Horse List": the roster puts its scroll back.
 * It names the player whose address the link holds, as the link may stay on
 * screen while somebody else signs in.
 */
export function rosterReturnState() {
  return { rosterReturn: true, rosterOwner: rosterOwner() ?? undefined };
}

export function isRosterReturn(state: unknown): boolean {
  return (state as { rosterReturn?: unknown } | null)?.rosterReturn === true;
}

/** The last roster address, for "Back to Horse List". */
export function rosterReturnPath(): string {
  const search = readRosterPlace()?.search;
  return search ? `/?${search}` : '/';
}
