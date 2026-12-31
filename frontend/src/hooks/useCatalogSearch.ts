/**
 * The Sale Catalog's search: the filters in the address, and the words still being
 * typed in the strip's two boxes (Equoria-aqxv4.5).
 *
 * Typing reaches the search when it pauses, on Enter, or when the player leaves the
 * box. Every other change, from any part of the page, goes through the same `onChange`:
 * it takes the waiting words into the search first, then makes its change, and nothing
 * is left waiting. So no press can be undone by words typed before it, and a box never
 * shows a search that is not running.
 *
 * The open shortlist is in the address too (Equoria-aqxv4.7), and is written from here for
 * the same reason. A new search closes it.
 */
import {
  startTransition,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import {
  findTextOf,
  priceCapOf,
  textOf,
  wholeOf,
  withFindText,
  withPriceCap,
} from '@/lib/utils/saleCatalogFilters';
import { useMarketplaceSearchParams } from './useMarketplaceSearchParams';

const typingPauseMs = 300;

/**
 * Changes the search. Each part changes the search as it is now, not as it was drawn.
 * `keepsTyping` is for a change the player did not make: words that wait go on waiting.
 */
export type ChangeSearch = (
  change: (before: MarketplaceSearchFilters) => MarketplaceSearchFilters,
  options?: { keepsTyping?: boolean }
) => void;

/** Opens the shortlist at a page, or shuts it. `keepsTyping` as in `ChangeSearch`. */
export type OpenShortlist = (page: number | undefined, options?: { keepsTyping?: boolean }) => void;

type BoxName = 'find' | 'cap';

export interface CatalogBox {
  value: string;
  onType: (text: string) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** The box for a name or a number, and the box for the most the player will pay. */
export type CatalogBoxes = Record<BoxName, CatalogBox>;

/** `isWaiting`: not in the search yet. After that the box keeps a space typed at the end. */
interface Typing {
  box: BoxName;
  text: string;
  isWaiting: boolean;
}

const searchedText = (filters: MarketplaceSearchFilters, box: BoxName) =>
  box === 'find' ? findTextOf(filters) : textOf(priceCapOf(filters));

function withTyping(filters: MarketplaceSearchFilters, typing: Typing | null) {
  if (!typing?.isWaiting) return filters;
  const text = typing.text.trim();
  if (text === searchedText(filters, typing.box)) return filters;
  return typing.box === 'find' ? withFindText(filters, text) : withPriceCap(filters, wholeOf(text));
}

export function useCatalogSearch(): {
  filters: MarketplaceSearchFilters;
  onChange: ChangeSearch;
  boxes: CatalogBoxes;
  /** The page of the shortlist that is open over the search; undefined when it is shut. */
  shortlistPage: number | undefined;
  onShortlist: OpenShortlist;
} {
  const [filters, setFilters, shortlistPage] = useMarketplaceSearchParams();
  const [typing, setTyping] = useState<Typing | null>(null);

  // The search after every press so far. The router draws a change a moment later, and
  // until then hands out the address from before it.
  const now = useRef<{
    filters: MarketplaceSearchFilters;
    typing: Typing | null;
    shortlistPage: number | undefined;
  }>({ filters, typing: null, shortlistPage });
  useLayoutEffect(() => {
    now.current.filters = filters;
    now.current.shortlistPage = shortlistPage;
  }, [filters, shortlistPage]);

  const change = useCallback(
    (next: Parameters<ChangeSearch>[0], keepsText: boolean) => {
      const { filters: before, typing: typed } = now.current;
      const after = next(withTyping(before, typed));
      const left = keepsText && typed ? { ...typed, isWaiting: false } : null;
      if (after !== before) now.current.shortlistPage = undefined;
      now.current.filters = after;
      now.current.typing = left;
      // Drawn together with the new address, which the router draws the same way.
      startTransition(() => {
        setTyping(left);
        if (after !== before) setFilters(after);
      });
    },
    [setFilters]
  );
  const onChange = useCallback<ChangeSearch>(
    (next, { keepsTyping = false } = {}) => {
      if (!keepsTyping) {
        change(next, false);
        return;
      }
      const before = now.current.filters;
      const after = next(before);
      if (after === before) return;
      now.current.filters = after;
      // Not the player's change, so the shortlist stays as it is.
      startTransition(() => setFilters(after, now.current.shortlistPage));
    },
    [change, setFilters]
  );
  const onShortlist = useCallback<OpenShortlist>(
    (page, { keepsTyping = false } = {}) => {
      const { filters: before, typing: typed } = now.current;
      const after = keepsTyping ? before : withTyping(before, typed);
      now.current = { filters: after, typing: keepsTyping ? typed : null, shortlistPage: page };
      startTransition(() => {
        if (!keepsTyping) setTyping(null);
        setFilters(after, page);
      });
    },
    [setFilters]
  );
  const settle = useCallback(
    (keepsText: boolean) => {
      if (now.current.typing) change((search) => search, keepsText);
    },
    [change]
  );

  useEffect(() => {
    if (!typing?.isWaiting) return undefined;
    const timer = window.setTimeout(() => settle(true), typingPauseMs);
    return () => window.clearTimeout(timer);
  }, [typing, settle]);

  const boxOf = (box: BoxName): CatalogBox => {
    const searched = searchedText(filters, box);
    const isShown = typing?.box === box && (typing.isWaiting || typing.text.trim() === searched);
    return {
      value: isShown ? typing.text : searched,
      onType: (text) => {
        if (now.current.typing && now.current.typing.box !== box) settle(false);
        const typed = { box, text, isWaiting: true };
        now.current.typing = typed;
        setTyping(typed);
      },
      onBlur: () => settle(false),
      onKeyDown: (event) => {
        if (event.key === 'Enter') settle(true);
      },
    };
  };

  return {
    filters,
    onChange,
    boxes: { find: boxOf('find'), cap: boxOf('cap') },
    shortlistPage,
    onShortlist,
  };
}
