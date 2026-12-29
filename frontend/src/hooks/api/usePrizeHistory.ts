/**
 * usePrizeHistory Hook
 *
 * Prize System - one page of a user's prize history (display-only), with the
 * count, the career's figures and the drop-down lists that go with it. The
 * server filters, sorts and pages (Equoria-qwq3t).
 *
 * Prizes auto-credit at competition settlement (Equoria-o3try) — there is no
 * claim step and no per-row claim state in the data model, so this is a
 * read-only history view.
 *
 * @example
 * const { data } = usePrizeHistory('user-uuid', { dateRange: '30days', offset: 20 });
 * // data.transactions, data.total, data.summary, data.horses, data.disciplines
 */

import { useQuery } from '@tanstack/react-query';
import {
  fetchPrizeHistory,
  PrizeHistory,
  PrizeHistoryQuery,
  PrizeTransaction,
  TransactionFilters,
  PrizeApiError,
} from '@/lib/api/prizes';

/**
 * Query keys for prize history queries
 *
 * Structure:
 * - all: ['prizes', 'history'] - Base key for all history queries
 * - history: ['prizes', 'history', userId, query] - One page of a user's history
 *
 * Used for:
 * - Cache management
 * - Query invalidation after prize claims
 * - Filter-specific caching
 */
export const prizeHistoryQueryKeys = {
  all: ['prizes', 'history'] as const,
  history: (userId: string, query?: PrizeHistoryQuery) =>
    [...prizeHistoryQueryKeys.all, userId, query] as const,
};

const haveSameFilters = (a: TransactionFilters = {}, b: TransactionFilters = {}) =>
  a.dateRange === b.dateRange && a.horseId === b.horseId && a.discipline === b.discipline;

/**
 * Fetch a user's prize transaction history
 *
 * @param userId - User ID (empty string disables the query)
 * @param query - Optional filters, page and sort order
 * @returns Query result with data, loading states, error, and refetch function
 *
 * Query Options:
 * - enabled: Only fetches when userId is not empty
 * - staleTime: 5 minutes - History updates after prize claims
 * - gcTime: 10 minutes - Cache retained for 10 minutes after unmount
 * - placeholderData: while another page or order loads, the page on screen stays.
 *   While another filter loads, the career's figures and lists stay, but the rows
 *   and count do not answer the new filter, so they are dropped (`total` is null).
 *
 * @example
 * const { data, isLoading, isError, error, refetch } = usePrizeHistory(userId);
 *
 * if (isLoading) return <Spinner />;
 * if (isError) return <Error message={error.message} />;
 *
 * return <PrizeHistoryTable transactions={data.transactions} />;
 */
export function usePrizeHistory(userId: string, query?: PrizeHistoryQuery) {
  return useQuery<
    PrizeHistory,
    PrizeApiError,
    PrizeHistory,
    ReturnType<typeof prizeHistoryQueryKeys.history>
  >({
    queryKey: prizeHistoryQueryKeys.history(userId, query),
    queryFn: () => fetchPrizeHistory(userId, query),
    placeholderData: (previous, previousQuery) => {
      if (!previous || previousQuery?.queryKey[2] !== userId) return undefined;
      return haveSameFilters(previousQuery.queryKey[3], query)
        ? previous
        : { ...previous, transactions: [], total: null };
    },
    enabled: userId !== '',
    staleTime: 5 * 60 * 1000, // 5 minutes - history updates after claims
    gcTime: 10 * 60 * 1000, // 10 minutes - cache retention
    // Owner ruling 2026-10-19 (decision 23, Equoria-g3n8c): an offline fetch
    // must end in the error card with Try Again. The default networkMode
    // 'online' pauses an offline query instead, leaving no data and no error.
    networkMode: 'always',
  });
}

/**
 * Export types for external use
 */
export type { PrizeHistory, PrizeHistoryQuery, PrizeTransaction, TransactionFilters };
