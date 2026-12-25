/**
 * How the player left the Horse Roster (Equoria-1sx3d.5): barn, mode, both
 * orders, the five filters, search and Refine live in the page link, so refresh,
 * Back and "Back to Horse List" give them back. Page, scroll place and letters
 * still waiting for the address are kept for this browser tab, by history entry
 * (lib/rosterPlace.ts).
 *
 * A change replaces the history entry, so Back leaves the page. Opening Refine
 * adds one, so Back closes it; what was chosen in it stays. Each entry has a
 * name and the Refine entry remembers which one it was opened from, so no other
 * history move writes one entry over another.
 *
 * Every entry shown is marked with its player, written to or not
 * (Equoria-1sx3d.12): Back must not show the next player what this one chose.
 *
 * Every change goes through `write`: two router writes in one handler do not
 * stack, the second would undo the first.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useNavigationType,
  useSearchParams,
  type Location,
  type NavigationType,
} from 'react-router';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { useRiderAssignments } from '@/hooks/api/useRiders';
import { useRosterArrival } from '@/hooks/useRosterArrival';
import { useRosterWaits, type RosterWaits } from '@/hooks/useRosterWaits';
import type { HorseListItemDto } from '@/lib/api-client';
import {
  changeRosterLink,
  filtersLinkChange,
  ledgerStartDirection,
  noRosterFilters,
  readRosterFilters,
  readRosterLink,
  rosterSearchLinkMax,
  type LedgerOrder,
  type RosterChoices,
  type RosterFilterValues,
  type RosterLinkChange,
  type RosterMode,
} from '@/lib/rosterOrder';
import {
  isRosterReturn,
  readRosterPlace,
  rosterOwner,
  rosterPlaceGeneration,
  saveRosterPlace,
  type RosterListPlace,
  type RosterPlace,
} from '@/lib/rosterPlace';

/** The saved mode keeps its first names: `grid` is Portrait, `list` is Ledger. */
const modeKey = 'stableViewMode';
const searchPauseMs = 300;
const ownBarnPrefix = 'custom:';

function readSavedMode(): RosterMode {
  try {
    return window.localStorage.getItem(modeKey) === 'list' ? 'ledger' : 'portrait';
  } catch {
    // swallowed-catch: storage-guard - blocked storage holds no choice; show Portrait.
    return 'portrait';
  }
}

function saveMode(mode: RosterMode): void {
  try {
    window.localStorage.setItem(modeKey, mode === 'ledger' ? 'list' : 'grid');
  } catch {
    // swallowed-catch: storage-guard - blocked or full; the mode applies, it is only not kept.
  }
}

const searchForLink = (typed: string) => (typed.length > rosterSearchLinkMax ? null : typed);
const exceptRefine = (params: URLSearchParams) =>
  changeRosterLink(params, { refine: null }).toString();
/** Which horses and Ledger order the player asked for, whatever the horses do meanwhile. */
const listChoice = ({ params, since }: ShownEntry, search: string) =>
  JSON.stringify([
    // Raised when somebody else signs in, whose list is another one.
    since,
    search.trim(),
    changeRosterLink(params, { refine: null, mode: null, order: null, search: null }).toString(),
  ]);
const isRefineOpen = (params: URLSearchParams) => params.get('refine') === 'open';

/** What the roster puts in a history entry's state. */
interface EntryState {
  /** Stays with an entry through replacing writes, which change its key. */
  rosterEntry?: string;
  /** Set on the entry that opening Refine adds. */
  openedFrom?: string;
  rosterOwner?: string;
}
const entryState = (state: unknown) => (state ?? {}) as EntryState;

/** An address opened from outside the game always has the key `default`. */
const isOpenedAddress = (key: string) => key === 'default';
/**
 * The address has left the entry with this key: a press, or Back, that the router
 * has yet to draw. It writes the address at once and draws it a moment later, and
 * an older drawing can come in between (Equoria-8qmc0).
 */
const hasMovedOn = (key: string) => {
  const state = window.history.state as { key?: string; idx?: number } | null;
  // An entry the router made with no key is its `default` one; it numbers its own.
  const at = state && 'idx' in state ? (state.key ?? 'default') : state?.key;
  return at !== undefined && at !== key;
};
const newEntryName = () => Math.random().toString(36).slice(2, 10);

const ownedBy = (owner: string | null, state: EntryState): EntryState =>
  owner ? { ...state, rosterOwner: owner } : state;

/** The browser went Back or Forward to load this page: nobody typed its address. */
const loadedFromHistory = () =>
  performance
    .getEntriesByType?.('navigation')
    .some((entry) => (entry as PerformanceNavigationTiming).type === 'back_forward') ?? false;

/** An entry another player left in this tab's history: its choices are not shown. */
export function isForeign(location: Location, type: NavigationType, owner: string | null) {
  if (!owner) return false;
  const by = entryState(location.state).rosterOwner;
  if (by) return by !== owner;
  // No mark, so no roster was ever drawn there. A link just followed and an
  // address just opened are this player's own; so is one with a saved place, as
  // those are forgotten when the player changes. Anyone may have left the rest.
  if (type !== 'POP') return false;
  if (isOpenedAddress(location.key) && !loadedFromHistory()) return false;
  return !readRosterPlace(new URLSearchParams(location.search).toString());
}

/** The history entry on screen, as this player may see it. */
interface ShownEntry {
  key: string;
  owner: string | null;
  name: string;
  params: URLSearchParams;
  state: EntryState;
  /** The forgetting of places it came after; see saveRosterPlace. */
  since: number;
}

const plainEntry = (key: string, owner: string | null): ShownEntry => ({
  key,
  owner,
  name: newEntryName(),
  params: new URLSearchParams(),
  state: {},
  since: rosterPlaceGeneration(),
});

function readEntry(location: Location, type: NavigationType, owner: string | null): ShownEntry {
  if (isForeign(location, type, owner)) return plainEntry(location.key, owner);
  const state = entryState(location.state);
  return {
    key: location.key,
    owner,
    name: state.rosterEntry ?? (isOpenedAddress(location.key) ? newEntryName() : location.key),
    params: new URLSearchParams(location.search),
    state,
    since: rosterPlaceGeneration(),
  };
}

/** A return to a saved place, and the scroll it should put back. */
interface Arrival {
  visit: number;
  scroll: number | null;
  /** The list view's own scroll, which is not the page's. */
  list?: RosterListPlace;
  /** The horse opened from there. Kept once: a refresh later returns to no horse. */
  openedHorse?: number;
}

/** What the list view needs to come back to where it was left (RosterLedger). */
export interface ListPlaceKeeper {
  /** Raised by each return to a saved place while the page is open. */
  visit: number;
  /** Changes only when the player asks for other horses, or somebody else signs in. */
  choice: string;
  /** Changes only when somebody else signs in, who starts at both edges. */
  player: number;
  read: () => RosterListPlace | undefined;
  keep: (place: RosterListPlace) => void;
}

/** Keeps the page, scroll place and waiting letters; puts the scroll back once. */
function useKeptPlace(
  { name: entry, since }: ShownEntry,
  search: string,
  page: number,
  typed: string | undefined,
  ready: boolean,
  arrival: Arrival,
  choice: string
) {
  const place = useRef<RosterPlace>({
    entry,
    search,
    page,
    scroll: arrival.scroll ?? 0,
    list: arrival.list,
  });
  const toRestore = useRef(arrival.scroll);
  const visit = useRef(arrival.visit);
  /** The choice the list's place was kept under: it is no place in another list. */
  const listOf = useRef(choice);
  const saveSoon = useRef(() => {});
  const saveWaiting = useRef(() => {});

  useLayoutEffect(() => {
    if (listOf.current !== choice) {
      listOf.current = choice;
      place.current.list = undefined;
    }
    // Another entry: the old one keeps its figures.
    if (place.current.entry !== entry) {
      saveWaiting.current();
      const { list } = place.current;
      place.current = { entry, search, page, scroll: window.scrollY, list };
    }
    if (visit.current !== arrival.visit) {
      visit.current = arrival.visit;
      toRestore.current = arrival.scroll;
      place.current.scroll = arrival.scroll ?? window.scrollY;
      place.current.list = arrival.list;
    }
    place.current.search = search;
    place.current.page = page;
    place.current.typed = typed;
    // Not before the horses are drawn: a refresh would forget the scroll place.
    if (ready) saveRosterPlace(place.current, since);
  }, [entry, search, page, typed, ready, arrival, since, choice]);

  useLayoutEffect(() => {
    if (!ready) return undefined;
    let timer = 0;
    let frame = 0;
    const save = () => {
      window.clearTimeout(timer);
      timer = 0;
      saveRosterPlace(place.current, since);
    };
    saveSoon.current = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 150);
    };
    saveWaiting.current = () => {
      if (timer) save();
    };
    const handleScroll = () => {
      place.current.scroll = window.scrollY;
      saveSoon.current();
    };
    if (toRestore.current === null) place.current.scroll = window.scrollY;
    // After the browser's own try, which ran while the last page was still up.
    else {
      frame = window.requestAnimationFrame(() => {
        const top = toRestore.current;
        toRestore.current = null;
        if (top !== null && window.scrollY !== top) window.scrollTo(0, top);
      });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', save);
      saveSoon.current = () => {};
      saveWaiting.current = () => {};
      save();
    };
  }, [ready, arrival, since]);

  const listPlace = useMemo<ListPlaceKeeper>(
    () => ({
      visit: arrival.visit,
      choice,
      player: since,
      // The list is put back before this hook's own effects have taken these in.
      read: () => {
        if (visit.current !== arrival.visit) return arrival.list;
        return listOf.current === choice ? place.current.list : undefined;
      },
      keep: (list) => {
        place.current.list = list;
        saveSoon.current();
      },
    }),
    [arrival, choice, since]
  );

  return { place, listPlace };
}

export function useRosterView(
  horses: HorseListItemDto[] | undefined,
  { waitsOnce = false, now }: Partial<Pick<RosterWaits, 'waitsOnce'>> & { now?: number } = {}
) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const barns = useCustomBarns();
  const riders = useRiderAssignments();

  const owner = rosterOwner();
  const [shown, setShown] = useState(() => readEntry(location, navigationType, owner));

  // Back, refresh and "Back to Horse List" return to a place; the menu does not.
  const [returned] = useState(() => {
    const { params: at, state } = shown;
    if (navigationType === 'POP') return readRosterPlace(at.toString(), state.rosterEntry);
    return isRosterReturn(state) ? readRosterPlace(at.toString(), state.rosterEntry) : null;
  });
  const [page, setPage] = useState(returned?.page ?? 1);
  // What is in the search field, ahead of the link; null until it is typed in.
  const [typed, setTyped] = useState<string | null>(returned?.typed ?? null);
  const [arrived, setArrived] = useState<Arrival>({
    visit: 0,
    scroll: returned?.scroll ?? null,
    list: returned?.list,
    openedHorse: returned?.openedHorse,
  });
  const [savedMode, setSavedMode] = useState<RosterMode>(readSavedMode);
  // The drawing Refine was pressed open on. The router draws its new address in its
  // own time, and a big roster could scroll away first; the board opens in the press
  // itself and stands on this until any newer address is drawn (Equoria-ky6lx).
  const [openedOn, setOpenedOn] = useState<Location | null>(null);

  let current = shown;
  if (shown.owner !== null && shown.owner !== owner) {
    // Somebody else signed in while the roster was open: nothing of it stays.
    current = plainEntry(location.key, owner);
    setShown(current);
    setOpenedOn(null);
    setTyped(null);
    setPage(1);
  } else if (shown.key !== location.key) {
    const next = readEntry(location, navigationType, owner);
    // Back out of Refine lands on the entry from before it opened: keep what was
    // chosen since. The effect below writes that into the entry.
    const closedRefine =
      navigationType === 'POP' &&
      isRefineOpen(shown.params) &&
      !isRefineOpen(next.params) &&
      shown.state.openedFrom === next.name;
    const openedRefine = next.state.openedFrom === shown.name;
    current = {
      ...next,
      since: shown.since,
      params: closedRefine ? changeRosterLink(shown.params, { refine: null }) : next.params,
    };
    setShown(current);
    setOpenedOn(null);
    // The menu's Stable link, or Back to another roster entry: a new visit.
    const isBack = navigationType === 'POP';
    const otherEntry = isBack && next.name !== shown.name && !closedRefine && !openedRefine;
    const otherAddress = exceptRefine(current.params) !== exceptRefine(shown.params);
    if (navigationType !== 'REPLACE' && (otherEntry || otherAddress)) {
      const saved = isBack
        ? readRosterPlace(current.params.toString(), current.state.rosterEntry)
        : null;
      setTyped(saved?.typed ?? null);
      setPage(saved?.page ?? 1);
      if (saved) {
        const { scroll, list, openedHorse } = saved;
        setArrived({ visit: arrived.visit + 1, scroll, list, openedHorse });
      }
    }
  } else if (shown.owner !== owner) {
    current = { ...shown, owner };
    setShown(current);
  }

  // Like every other roster choice, the arrival belongs to the sanitized entry.
  const arrival = useRosterArrival(horses, current.params.get('show'), now);
  const latest = useRef(current);

  const link = useMemo(() => readRosterLink(current.params), [current.params]);
  const search = typed ?? link.search;

  const { awaitingBarn, ridersFailed } = useRosterWaits({
    barns,
    riders,
    opensOwnBarn: link.ownBarnId !== null,
    player: current.since,
    waitsOnce,
  });
  const filters = useMemo(() => {
    const read = readRosterFilters(current.params, horses, riders.data);
    return ridersFailed ? { ...read, rider: '' } : read;
  }, [current.params, horses, riders.data, ridersFailed]);

  // A barn that is gone falls back to All, but only once the barns have loaded.
  const ownBarn = barns.data?.slots
    ? barns.data.barns.find((barn) => barn.id === link.ownBarnId)
    : undefined;
  const selectedBarnId = ownBarn || awaitingBarn ? link.ownBarnId : null;
  const awaitingRiders = filters.rider !== '' && !riders.data;
  const isLoading = arrival.isLoading || awaitingBarn || awaitingRiders;

  const { place, listPlace } = useKeptPlace(
    current,
    current.params.toString(),
    page,
    typed !== null && typed !== link.search ? typed : undefined,
    !!horses && !isLoading && !arrival.error,
    arrived,
    listChoice(current, search)
  );

  useLayoutEffect(() => {
    // A press the router has yet to draw is newer than this drawing. Every
    // drawing of a location counts: Back can bring the same key round again.
    if (!hasMovedOn(location.key)) latest.current = current;
  }, [current, location]);

  // Marks the entry as this player's, and gives it the choices on screen if it
  // holds others: Refine closed by Back, or another player's. Not a layout effect:
  // on a first load the router does not listen for changes until those have run.
  useEffect(() => {
    // A press since this was drawn has the address now: leave it. The entry it
    // leads to is marked when that is drawn.
    if (latest.current !== current || hasMovedOn(location.key)) return;
    const state = ownedBy(current.owner, { ...current.state, rosterEntry: current.name });
    const link = current.params.toString();
    const isWritten = link === new URLSearchParams(location.search).toString();
    const held = entryState(location.state);
    const isMarked =
      held.rosterEntry === state.rosterEntry && held.rosterOwner === state.rosterOwner;
    if (isWritten && isMarked) return;
    navigate(
      {
        pathname: location.pathname,
        search: isWritten ? location.search : link && `?${link}`,
        hash: location.hash,
      },
      { replace: true, state }
    );
  }, [current, location, navigate]);

  const write = useCallback(
    (change: RosterLinkChange, opensRefine = false) => {
      const before = latest.current;
      const next = changeRosterLink(before.params, {
        ...(typed === null ? {} : { search: searchForLink(typed) }),
        ...change,
      });
      if (next.toString() === before.params.toString()) return;
      const name = opensRefine ? newEntryName() : before.name;
      const state = ownedBy(before.owner, {
        ...before.state,
        rosterEntry: name,
        ...(opensRefine ? { openedFrom: before.name } : {}),
      });
      latest.current = { ...before, name, params: next, state };
      // The roster may close before it is drawn at the new address.
      if (!opensRefine) place.current.search = next.toString();
      setParams(next, { replace: !opensRefine, state });
    },
    [typed, setParams, place]
  );

  const { key: drawnKey } = location;
  useEffect(() => {
    if (typed === null) return undefined;
    const timer = window.setTimeout(() => {
      // Not over a page asked for since; drawing a roster press starts this again.
      if (!hasMovedOn(drawnKey)) write({});
    }, searchPauseMs);
    return () => window.clearTimeout(timer);
  }, [typed, write, drawnKey]);

  /** A change of which horses, or their order: start at the first page, and the top of the list. */
  const choose = (change: RosterLinkChange) => {
    setPage(1);
    place.current.list = undefined;
    write(change);
  };

  return {
    arrival,
    customBarnRoster: barns.data,
    riderAssignments: riders.data,
    isLoading,

    /** One of the six barns, or `custom:<id>` for the player's own. */
    barn: selectedBarnId === null ? link.barn : `${ownBarnPrefix}${selectedBarnId}`,
    selectedBarnId,
    ownBarn,
    /**
     * For All pressed while it is already lit: a barn the link names that is not open
     * (the barns could not be read) is let go, or it would open on the next try.
     */
    dropUnopenedBarn: () => {
      if (link.ownBarnId !== null && selectedBarnId === null) choose({ barn: null });
    },
    setBarn: (barn: string) =>
      choose({
        barn:
          barn === 'all'
            ? null
            : barn.startsWith(ownBarnPrefix)
              ? barn.slice(ownBarnPrefix.length)
              : barn,
      }),

    mode: link.mode ?? savedMode,
    setMode: (mode: RosterMode) => {
      setSavedMode(mode);
      saveMode(mode);
      write({ mode });
    },

    portraitOrder: link.portraitOrder,
    setPortraitOrder: (order: string) => choose({ order: order === 'roster' ? null : order }),
    ledgerOrder: link.ledgerOrder,
    setLedgerOrder: ({ column, direction }: LedgerOrder) =>
      choose({
        column: column === 'horse' ? null : column,
        direction: direction === ledgerStartDirection(column) ? null : direction,
      }),

    filters,
    setFilters: (next: RosterFilterValues) => choose(filtersLinkChange(next)),

    search,
    setSearch: (value: string) => {
      setTyped(value);
      setPage(1);
      if (!value) write({ search: null });
    },

    /** Filters, search and Portrait's order in one go, as Refine Roster sets them. */
    setChoices: ({ filters: chosen, search: words, order }: RosterChoices) => {
      setTyped(words);
      choose({
        ...filtersLinkChange(chosen),
        search: searchForLink(words),
        order: order === 'roster' ? null : order,
      });
    },

    refineOpen: link.refineOpen || openedOn === location,
    setRefineOpen: (open: boolean) => {
      setOpenedOn(open ? location : null);
      if (open) write({ refine: 'open' }, true);
      // Take back the entry that opening it added, or Back would do nothing once.
      else if (latest.current.state.openedFrom) navigate(-1);
      else write({ refine: null });
    },

    /** Lifts the Stable Rounds list, barn, search and filters; the order stays. */
    showAll: () => {
      setTyped('');
      choose({ show: null, barn: null, search: null, ...filtersLinkChange(noRosterFilters) });
    },

    page,
    setPage,
    /** For the list view, which scrolls inside itself. */
    listPlace,

    /** Raised by each return to a saved place, and the horse opened from it. */
    visit: arrived.visit,
    openedHorse: arrived.openedHorse,
    /** Call as a horse is opened by its own link. */
    noteOpenedHorse: (horseId: number) => {
      place.current.openedHorse = horseId;
    },

    openHorse: (horseId: number) => {
      write({}); // the last letters typed
      navigate(`/horses/${horseId}`);
    },
  };
}
