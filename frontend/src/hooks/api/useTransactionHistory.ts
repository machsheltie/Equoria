/**
 * useTransactionHistory Hook
 *
 * React Query hook for fetching paginated transaction history.
 *
 * Story 2.3: Currency Management - AC-3
 */

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { bankApi } from '@/lib/api-client';

/**
 * A single currency transaction entry
 */
export interface Transaction {
  id: number;
  type: 'credit' | 'debit';
  amount: number;
  category: string;
  description: string;
  balanceAfter: number | null;
  metadata: Record<string, unknown>;
  timestamp: string;
}

/**
 * Paginated transaction history response shape
 */
export interface TransactionHistoryResponse {
  transactions: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  pageInfo?: { nextCursor: string | null; hasMore: boolean };
}

/**
 * Hook to fetch paginated transaction history for a user.
 *
 * @param userId - The user's ID (0 or undefined disables the query)
 * @param page - Page number (1-indexed)
 * @param pageSize - Number of results per page
 */
export function useTransactionHistory(
  userId: string | number | undefined,
  page = 1,
  pageSize = 20
) {
  return useQuery<TransactionHistoryResponse>({
    queryKey: ['transactions', userId, page, pageSize],
    queryFn: () => bankApi.getTransactions(page, pageSize),
    enabled: Boolean(userId),
    staleTime: 2 * 60 * 1000,
    // Owner ruling 2026-10-19 (decision 24, Equoria-0isqi): the ledger follows
    // the prize-history rule — an offline fetch ends in the error card with
    // Try Again, never a paused query with no data and no error.
    networkMode: 'always',
  });
}

/**
 * The ledger newest first, one page at a time, older pages on request
 * (Equoria-uwa53). The server's keyset cursor keeps the walk exact: a row
 * written while the player pages is neither skipped nor repeated.
 */
export function useTransactionPages(userId: string | number | undefined, pageSize = 20) {
  return useInfiniteQuery({
    queryKey: ['transactions', userId, 'pages', pageSize],
    queryFn: ({ pageParam }) => bankApi.getTransactionPage(pageParam, pageSize),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.pageInfo?.nextCursor ?? undefined,
    enabled: Boolean(userId),
    staleTime: 2 * 60 * 1000,
    networkMode: 'always',
  });
}
