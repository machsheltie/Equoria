/**
 * How the player left the Horse Roster (Equoria-1sx3d.5): barn, mode, both
 * orders, the five filters, search and Refine live in the page link, so refresh,
 * Back and "Back to Horse List" give them back. Page, scroll place and letters
 * still waiting for the address are kept for this browser tab, by address
 * (lib/rosterPlace.ts).
 *
 * A change replaces the history entry, so Back leaves the page. Opening Refine
 * adds one, so Back closes it; what was chosen in it stays. Each entry has a
 * name and the Refine entry remembers which one it was opened from, so no other
 * history move writes one entry over another.
 *
 * Every change goes through `write`: two router writes in one handler do not
 * stack, the second would undo the first.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { useCustomBarns } from '@/hooks/api/useCustomBarns';
import { useRiderAssignments } from '@/hooks/api/useRiders';
import { useRosterArrival } from '@/hooks/useRosterArrival';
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
  type RosterFilterValues,
  type RosterLinkChange,
  type RosterMode,
} from '@/lib/rosterOrder';
import {
  dropRosterPlace,
  isRosterReturn,
  readRosterPlace,
  rosterOwner,
  rosterPlaceGeneration,
  saveRosterPlace,
  type RosterPlace,
} from '@/lib/rosterPlace';

/** The saved mode keeps its first names: `grid` is Portrait, `list` is Ledger. */
const modeKey = 'stableViewMode';
const searchPauseMs = 300;
const ownBarnPrefix = 'custom:';

const searchForLink = (typed: string) => (typed.length > rosterSearchLinkMax ? null : typed);
const exceptRefine = (params: URLSearchParams) =>
  changeRosterLink(params, { refine: null }).toString();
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
const entryName = (state: unknown, key: string) => entryState(state).rosterEntry ?? key;

/** An entry another player left in this tab's history: its choices are not shown. */
function isForeign(state: unknown) {
  const by = entryState(state).rosterOwner;
  const owner = rosterOwner();
  return !!by && !!owner && by !== owner;
}

const ownedBy = (state: object) => {
  const owner = rosterOwner();
  return owner ? { ...state, rosterOwner: owner } : state;
};

/** No answer is coming: the read failed, or there is no connection. */
const gaveUp = (query: { data?: unknown; isError: boolean; fetchStatus: string }) =>
  !query.data && (query.isError || query.fetchStatus === 'paused');

/** A return to a saved place, and the scroll it should put back. */
interface Arrival {
  visit: number;
  scroll: number | null;
}

/** Keeps the page, scroll place and waiting letters; puts the scroll back once. */
function useKeptPlace(
  search: string,
  page: number,
  typed: string | undefined,
  ready: boolean,
  arrival: Arrival
) {
  const place = useRef<RosterPlace>({ search, page, scroll: arrival.scroll ?? 0 });
  const toRestore = useRef(arrival.scroll);
  const visit = useRef(arrival.visit);
  const [since] = useState(rosterPlaceGeneration);

  useLayoutEffect(() => {
    // Another address that no write of ours made: the old one keeps its figures.
    if (place.current.search !== search) {
      place.current = { search, page, scroll: window.scrollY };
    }
    if (visit.current !== arrival.visit) {
      visit.current = arrival.visit;
      toRestore.current = arrival.scroll;
      place.current.scroll = arrival.scroll ?? window.scrollY;
    }
    place.current.page = page;
    place.current.typed = typed;
    // Not before the horses are drawn: a refresh would forget the scroll place.
    if (ready) saveRosterPlace(place.current, since);
  }, [search, page, typed, ready, arrival, since]);

  useLayoutEffect(() => {
    if (!ready) return undefined;
    let timer = 0;
    let frame = 0;
    const save = () => saveRosterPlace(place.current, since);
    const handleScroll = () => {
      place.current.scroll = window.scrollY;
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 150);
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
      window.clearTimeout(timer);
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', save);
      save();
    };
  }, [ready, arrival, since]);

  return place;
}

export function useRosterView(horses: HorseListItemDto[] | undefined) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const arrival = useRosterArrival(horses);
  const barns = useCustomBarns();
  const riders = useRiderAssignments();

  const foreign = isForeign(location.state);
  const address = useMemo(() => (foreign ? new URLSearchParams() : params), [foreign, params]);
  const state: unknown = foreign ? null : location.state;

  // Back, refresh and "Back to Horse List" return to a place; the menu does not.
  const [returned] = useState(() => {
    const returning = navigationType === 'POP' || isRosterReturn(state);
    return returning ? readRosterPlace(address.toString()) : null;
  });
  const [page, setPage] = useState(returned?.page ?? 1);
  // What is in the search field, ahead of the link; null until it is typed in.
  const [typed, setTyped] = useState<string | null>(returned?.typed ?? null);
  const [arrived, setArrived] = useState<Arrival>({ visit: 0, scroll: returned?.scroll ?? null });
  const [savedMode, setSavedMode] = useState<RosterMode>(() =>
    localStorage.getItem(modeKey) === 'list' ? 'ledger' : 'portrait'
  );

  const [shown, setShown] = useState({ key: location.key, params: address, state });
  let current = shown;
  if (shown.key !== location.key) {
    // Back out of Refine lands on the entry from before it opened: keep what was
    // chosen since. The effect below writes that into the entry.
    const closedRefine =
      !foreign &&
      navigationType === 'POP' &&
      isRefineOpen(shown.params) &&
      !isRefineOpen(address) &&
      entryState(shown.state).openedFrom === entryName(state, location.key);
    current = {
      key: location.key,
      params: closedRefine ? changeRosterLink(shown.params, { refine: null }) : address,
      state,
    };
    setShown(current);
    // The menu's Stable link, or Back to another roster address: a new visit.
    if (
      navigationType !== 'REPLACE' &&
      exceptRefine(current.params) !== exceptRefine(shown.params)
    ) {
      const saved = navigationType === 'POP' ? readRosterPlace(current.params.toString()) : null;
      setTyped(saved?.typed ?? null);
      setPage(saved?.page ?? 1);
      if (saved) setArrived({ visit: arrived.visit + 1, scroll: saved.scroll });
    }
  }

  const latest = useRef({ params: current.params, state, key: location.key });

  const link = useMemo(() => readRosterLink(current.params), [current.params]);
  const search = typed ?? link.search;

  const ridersFailed = gaveUp(riders);
  const filters = useMemo(() => {
    const read = readRosterFilters(current.params, horses, riders.data);
    return ridersFailed ? { ...read, rider: '' } : read;
  }, [current.params, horses, riders.data, ridersFailed]);

  // A barn that is gone falls back to All, but only once the barns have loaded.
  const ownBarn = barns.data?.slots
    ? barns.data.barns.find((barn) => barn.id === link.ownBarnId)
    : undefined;
  const awaitingBarn = link.ownBarnId !== null && !barns.data && !gaveUp(barns);
  const selectedBarnId = ownBarn || awaitingBarn ? link.ownBarnId : null;
  const awaitingRiders = filters.rider !== '' && !riders.data;
  const isLoading = arrival.isLoading || awaitingBarn || awaitingRiders;

  const place = useKeptPlace(
    current.params.toString(),
    page,
    typed !== null && typed !== link.search ? typed : undefined,
    !!horses && !isLoading && !arrival.error,
    arrived
  );

  /** The entry at `from` now holds `to`; its place moves with it. */
  const rewrite = useCallback(
    (from: URLSearchParams, to: URLSearchParams) => {
      dropRosterPlace(from.toString());
      place.current.search = to.toString();
    },
    [place]
  );

  useLayoutEffect(() => {
    latest.current = { params: current.params, state, key: location.key };
    if (current.params.toString() === params.toString()) return;
    rewrite(params, current.params);
    setParams(current.params, {
      replace: true,
      state: foreign
        ? null
        : ownedBy({ ...(state as object | null), rosterEntry: entryName(state, location.key) }),
    });
  }, [current.params, params, state, foreign, location.key, rewrite, setParams]);

  const write = useCallback(
    (change: RosterLinkChange, opensRefine = false) => {
      const before = latest.current;
      const next = changeRosterLink(before.params, {
        ...(typed === null ? {} : { search: searchForLink(typed) }),
        ...change,
      });
      if (next.toString() === before.params.toString()) return;
      const name = entryName(before.state, before.key);
      const nextState = ownedBy({
        ...(before.state as object | null),
        // A new entry takes its name from its own key.
        ...(opensRefine ? { rosterEntry: undefined, openedFrom: name } : { rosterEntry: name }),
      });
      latest.current = { ...before, params: next, state: nextState };
      if (opensRefine) place.current.search = next.toString();
      else rewrite(before.params, next);
      setParams(next, { replace: !opensRefine, state: nextState });
    },
    [typed, setParams, place, rewrite]
  );

  useEffect(() => {
    if (typed === null) return undefined;
    const timer = window.setTimeout(() => write({}), searchPauseMs);
    return () => window.clearTimeout(timer);
  }, [typed, write]);

  /** A change of which horses, or their order: start at the first page. */
  const choose = (change: RosterLinkChange) => {
    setPage(1);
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
      localStorage.setItem(modeKey, mode === 'ledger' ? 'list' : 'grid');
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

    refineOpen: link.refineOpen,
    setRefineOpen: (open: boolean) => {
      if (open) write({ refine: 'open' }, true);
      // Take back the entry that opening it added, or Back would do nothing once.
      else if (entryState(latest.current.state).openedFrom) navigate(-1);
      else write({ refine: null });
    },

    /** Lifts the Stable Rounds list, barn, search and filters; the order stays. */
    showAll: () => {
      setTyped('');
      choose({ show: null, barn: null, search: null, ...filtersLinkChange(noRosterFilters) });
    },

    page,
    setPage,

    openHorse: (horseId: number) => {
      write({}); // the last letters typed
      navigate(`/horses/${horseId}`);
    },
  };
}
