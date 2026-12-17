/**
 * The Marketplace search filters, kept in the page link (Equoria-j37s6, Q-DESK-843 A).
 * Works like useState: `[filters, setFilters]`, where setFilters accepts a value or
 * an updater. Each change replaces the current history entry, so Back leaves the
 * page instead of stepping through every keystroke-sized filter change.
 */
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { filtersFromParams, paramsFromFilters } from '@/lib/utils/marketplaceSearchParams';

type Updater =
  | MarketplaceSearchFilters
  | ((prev: MarketplaceSearchFilters) => MarketplaceSearchFilters);

export function useMarketplaceSearchParams(): [MarketplaceSearchFilters, (next: Updater) => void] {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const setFilters = useCallback(
    (next: Updater) => {
      setParams(
        (current) => {
          const prev = filtersFromParams(current);
          const resolved = typeof next === 'function' ? next(prev) : next;
          return resolved === prev ? current : paramsFromFilters(resolved, current);
        },
        { replace: true }
      );
    },
    [setParams]
  );
  return [filters, setFilters];
}
