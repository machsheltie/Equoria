/**
 * The staff hiring pools: every rider for hire, and grooms back for hire (Equoria-266h7).
 *
 * Owner rulings 2026-10-28: there is a hiring pool where released and unpaid staff
 * return (q153), at their current level with what they have revealed intact (q177),
 * and hiring is one click with the fee on the button (q230). New riders wait in the same
 * pool, one list for every player (Q-DESK-873, 2026-12-18; Equoria-cs5sh.7).
 *
 * The pool queries sit under the riders / grooms key prefixes, so every existing
 * invalidation of those prefixes (a hire, a dismissal) refreshes the pool too.
 */

import { useCallback } from 'react';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query';
import { ridersApi, groomsApi, type ApiError } from '@/lib/api-client';
import {
  staffPoolPageSize,
  type PoolGroomList,
  type PoolRiderFilters,
  type PoolRiderList,
} from '@/lib/api/staffPoolTypes';
import { riderKeys } from './useRiders';
import { groomKeys } from './useGrooms';
import { takeFromList } from './takeFromList';

export const riderPoolKey = [...riderKeys.all, 'freeAgents'] as const;
export const groomPoolKey = [...groomKeys.all, 'freeAgents'] as const;
/** Mutation key: one rider hire at a time (Equoria-4ixyu.2). */
export const riderHireKey = [...riderKeys.all, 'hire'] as const;

function statusOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return undefined;
  const status = (error as { statusCode: unknown }).statusCode;
  return typeof status === 'number' ? status : undefined;
}

/** A spent balance shows everywhere the player's EQ balance is read. */
function settleBalance(queryClient: QueryClient, remainingMoney: number | undefined) {
  if (typeof remainingMoney === 'number') {
    queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
      old?.user ? { ...old, user: { ...old.user, money: remainingMoney } } : old
    );
  }
  void queryClient.invalidateQueries({ queryKey: ['profile'] });
}

/**
 * 404 (no longer in the pool) and 409 (another stable hired them first) both mean the
 * list on screen is out of date; fetch it again. The list keeps the refused card and its
 * message until the player's next choice.
 */
function refreshStalePool(queryClient: QueryClient, error: unknown, queryKey: readonly unknown[]) {
  const status = statusOf(error);
  if (status === 404 || status === 409) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

/**
 * Pages go by position, so a rider hired or let go between two page reads moves the rest
 * across the page edge: one is on neither page, or on both.
 */
function listMoved(pages: PoolRiderList[]): boolean {
  const ids = pages.flatMap((page) => page.riders.map((rider) => rider.id));
  return pages.some((page) => page.total !== pages[0].total) || new Set(ids).size < ids.length;
}

function withoutRider(old: InfiniteData<PoolRiderList>, riderId: number) {
  const had = old.pages.some((page) => page.riders.some((rider) => rider.id === riderId));
  if (!had) return old;
  return {
    ...old,
    pages: old.pages.map((page) => ({
      riders: page.riders.filter((rider) => rider.id !== riderId),
      total: page.total - 1,
    })),
  };
}

function withoutGroom(old: PoolGroomList, groomId: number) {
  const grooms = old.grooms.filter((groom) => groom.id !== groomId);
  if (grooms.length === old.grooms.length) return old;
  return { grooms, total: old.total - 1 };
}

/**
 * The riders for hire, a page at a time in the server's order (Expert first). `showMore`
 * adds the next page, and reads the whole list again when it moved in between. It ends
 * with what the page's load ended with, which useShowMore reads.
 */
export function useRiderPool(filters: PoolRiderFilters = {}) {
  const pool = useInfiniteQuery({
    queryKey: [...riderPoolKey, filters],
    queryFn: ({ pageParam }) => ridersApi.getFreeAgents(filters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, offset) => {
      const next = offset + staffPoolPageSize;
      return next < lastPage.total ? next : undefined;
    },
    staleTime: 60 * 1000,
    // An offline read ends in the list's error with Try Again, never in a false "none
    // for hire" (owner ruling 2026-10-23, Equoria-i2xxj).
    networkMode: 'always',
  });
  const { fetchNextPage, refetch } = pool;
  const showMore = useCallback(async () => {
    // Never cancel a reload on its way: it is what takes a hired rider off the list.
    const result = await fetchNextPage({ cancelRefetch: false });
    const { data, isError } = result;
    if (data && !isError && listMoved(data.pages)) await refetch();
    return result;
  }, [fetchNextPage, refetch]);
  return { ...pool, showMore };
}

export function useHireRiderFromPool() {
  const queryClient = useQueryClient();
  return useMutation<Awaited<ReturnType<typeof ridersApi.hireFreeAgent>>, ApiError, number>({
    mutationKey: riderHireKey,
    mutationFn: (riderId) => ridersApi.hireFreeAgent(riderId),
    onSuccess: async (result, riderId) => {
      settleBalance(queryClient, result?.remainingMoney);
      await takeFromList<InfiniteData<PoolRiderList>>(queryClient, riderPoolKey, (old) =>
        withoutRider(old, riderId)
      );
      // The rider joins the roster and leaves the pool; both live under riderKeys.all.
      void queryClient.invalidateQueries({ queryKey: riderKeys.all });
    },
    // The roster too: a repeated click can be refused because the first one did hire.
    onError: (error) => refreshStalePool(queryClient, error, riderKeys.all),
  });
}

export function useGroomPool() {
  return useQuery<PoolGroomList, ApiError>({
    queryKey: groomPoolKey,
    queryFn: groomsApi.getFreeAgents,
    staleTime: 60 * 1000,
  });
}

export function useHireGroomFromPool() {
  const queryClient = useQueryClient();
  return useMutation<Awaited<ReturnType<typeof groomsApi.hireFreeAgent>>, ApiError, number>({
    mutationKey: groomKeys.hire(),
    mutationFn: (groomId) => groomsApi.hireFreeAgent(groomId),
    onSuccess: async (result, groomId) => {
      settleBalance(queryClient, result?.remainingMoney);
      await takeFromList<PoolGroomList>(queryClient, groomPoolKey, (old) =>
        withoutGroom(old, groomId)
      );
      // The groom joins the roster (and the weekly fees) and leaves the pool.
      void queryClient.invalidateQueries({ queryKey: groomKeys.all });
    },
    // The roster too, as for riders above.
    onError: (error) => refreshStalePool(queryClient, error, groomKeys.all),
  });
}
