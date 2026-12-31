/**
 * The Marketplace search filters, kept in the page link (Equoria-j37s6, Q-DESK-843 A).
 * Works like useState: `[filters, setFilters]`, where setFilters accepts a value or
 * an updater. Each change replaces the current history entry, so Back leaves the
 * page instead of stepping through every keystroke-sized filter change.
 *
 * The third value is the page of the shortlist that is open over the search. It goes into
 * the link with the search in one write: two in one tick would lose the first.
 */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import {
  filtersFromParams,
  paramsFromFilters,
  shortlistPageFrom,
} from '@/lib/utils/marketplaceSearchParams';

type Updater =
  | MarketplaceSearchFilters
  | ((prev: MarketplaceSearchFilters) => MarketplaceSearchFilters);

/** Without a page the shortlist is shut. */
type SetSearch = (next: Updater, shortlistPage?: number) => void;

export function useMarketplaceSearchParams(): [
  MarketplaceSearchFilters,
  SetSearch,
  number | undefined,
] {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const setFilters = useCallback<SetSearch>(
    (next, shortlistPage) => {
      setParams(
        (current) => {
          const prev = filtersFromParams(current);
          const resolved = typeof next === 'function' ? next(prev) : next;
          if (resolved === prev && shortlistPage === shortlistPageFrom(current)) return current;
          const link = paramsFromFilters(resolved, current);
          if (shortlistPage !== undefined) link.set('shortlist', String(shortlistPage));
          return link;
        },
        { replace: true }
      );
    },
    [setParams]
  );
  return [filters, setFilters, shortlistPageFrom(params)];
}
