/**
 * Where the player left the Horse Roster in this browser tab (Equoria-1sx3d.5):
 * its last address, and for each recent address the page number, scroll place
 * and not yet written search words. "Back to Horse List" returns to the last.
 *
 * Nothing here outlives its player (Equoria-1sx3d.12): the places are forgotten
 * at log out, at the end of a session and when somebody else is signed in.
 */
const storageKey = 'equoria:rosterPlace';
/** Whose roster this tab last showed. Kept after the places are forgotten. */
const ownerKey = 'equoria:rosterOwner';
const placesKept = 20;

export interface RosterPlace {
  /** The address after `?`, empty for the plain roster. */
  search: string;
  page: number;
  scroll: number;
  /** Search words typed but not yet in the address. */
  typed?: string;
}

type SavedPlace = Omit<RosterPlace, 'search'>;
interface Saved {
  last: string;
  places: Record<string, SavedPlace>;
}

/** Raised by each forget: a roster opened before it saves nothing more. */
let generation = 0;

const wholeNumber = (value: unknown, least: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= least ? Math.floor(value) : least;

function read(): Saved | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return null;
    const { last, places, search, page, scroll } = saved as Record<string, unknown>;
    // A tab left open across the change to many places still holds one place.
    if (typeof search === 'string') {
      return { last: search, places: { [search]: { page, scroll } as SavedPlace } };
    }
    if (typeof last !== 'string' || typeof places !== 'object' || places === null) return null;
    return { last, places: places as Saved['places'] };
  } catch {
    // swallowed-catch: storage-guard - storage can throw or hold junk; treat as no saved place.
    return null;
  }
}

function write(saved: Saved): void {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(saved));
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the roster works, it only forgets its place.
  }
}

export const rosterPlaceGeneration = () => generation;

/** The place saved for an address; with none given, for the last one. */
export function readRosterPlace(address?: string): RosterPlace | null {
  const saved = read();
  const search = address ?? saved?.last;
  if (search === undefined) return null;
  const found: unknown = saved?.places[search];
  if (typeof found !== 'object' || found === null) return null;
  const { page, scroll, typed } = found as Record<string, unknown>;
  return {
    search,
    page: wholeNumber(page, 1),
    scroll: wholeNumber(scroll, 0),
    ...(typeof typed === 'string' ? { typed } : {}),
  };
}

export function saveRosterPlace({ search, ...place }: RosterPlace, since = generation): void {
  if (since !== generation) return;
  const others = Object.entries(read()?.places ?? {}).filter(([address]) => address !== search);
  write({
    last: search,
    places: Object.fromEntries([...others.slice(1 - placesKept), [search, place]]),
  });
}

/** The entry at this address was rewritten: its place went with it. */
export function dropRosterPlace(search: string): void {
  const saved = read();
  if (!saved) return;
  delete saved.places[search];
  write(saved);
}

export function forgetRosterPlace(): void {
  generation += 1;
  try {
    window.sessionStorage.removeItem(storageKey);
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

/** Call whenever the server says who is signed in. */
export function claimRosterPlace(userId: string): void {
  const owner = rosterOwner();
  if (owner === userId) return;
  if (owner !== null) forgetRosterPlace();
  try {
    window.sessionStorage.setItem(ownerKey, userId);
  } catch {
    // swallowed-catch: storage-guard - blocked storage keeps no place, so none can be shared.
  }
}

/** Router state on "Back to Horse List": the roster puts its page and scroll back. */
export const rosterReturnState = { rosterReturn: true } as const;

export function isRosterReturn(state: unknown): boolean {
  return (state as { rosterReturn?: unknown } | null)?.rosterReturn === true;
}

/** The last roster address, for "Back to Horse List". */
export function rosterReturnPath(): string {
  const search = read()?.last;
  return search ? `/stable?${search}` : '/stable';
}
