/**
 * Where the player left the Horse Roster in this browser tab (Equoria-1sx3d.5):
 * its last address, with the page number and scroll place that belong to it.
 * "Back to Horse List" returns there.
 */
const storageKey = 'equoria:rosterPlace';

export interface RosterPlace {
  /** The address after `?`, empty for the plain roster. */
  search: string;
  page: number;
  scroll: number;
}

const wholeNumber = (value: unknown, least: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= least ? Math.floor(value) : least;

export function readRosterPlace(): RosterPlace | null {
  try {
    const saved: unknown = JSON.parse(window.sessionStorage.getItem(storageKey) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return null;
    const { search, page, scroll } = saved as Record<string, unknown>;
    if (typeof search !== 'string') return null;
    return { search, page: wholeNumber(page, 1), scroll: wholeNumber(scroll, 0) };
  } catch {
    // swallowed-catch: storage-guard - storage can throw or hold junk; treat as no saved place.
    return null;
  }
}

export function saveRosterPlace(place: RosterPlace): void {
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(place));
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the roster works, it only forgets its place.
  }
}

/** Router state on "Back to Horse List": the roster puts its page and scroll back. */
export const rosterReturnState = { rosterReturn: true } as const;

export function isRosterReturn(state: unknown): boolean {
  return (state as { rosterReturn?: unknown } | null)?.rosterReturn === true;
}

/** The last roster address, for "Back to Horse List". */
export function rosterReturnPath(): string {
  const search = readRosterPlace()?.search;
  return search ? `/stable?${search}` : '/stable';
}
