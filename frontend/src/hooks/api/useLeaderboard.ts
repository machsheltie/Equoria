/**
 * useLeaderboard Hook
 *
 * Leaderboard System - Leaderboard data query
 *
 * Fetches ranked leaderboard entries for a specific category and time period.
 * Supports discipline-specific leaderboards, turns of the board (`from`, `take`), pages
 * (`page`, `limit`) and conditional fetching.
 *
 * Features:
 * - Parameterized query key: see leaderboardQueryKeys; a monthly turn's key also ends in its month
 * - 5 minute staleTime (none for club-wins and Friends)
 * - 10 minute gcTime for cache retention
 * - Conditional fetching via enabled flag
 * - Refetch function for manual refresh
 *
 * @example
 * const { data, isLoading, error } = useLeaderboard({
 *   category: 'player-xp',
 *   period: 'monthly',
 *   from: 4,
 *   take: 11,
 * });
 *
 * @example
 * // Discipline-specific leaderboard
 * const { data } = useLeaderboard({
 *   category: 'discipline',
 *   period: 'overall',
 *   discipline: 'show-jumping',
 * });
 *
 * Story 5-5: Leaderboards - Task 5
 */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchLeaderboard, LeaderboardResponse } from '@/lib/api/leaderboards';
import { useGameMonth } from '@/hooks/useGameMonth';
import type { ApiError } from '@/lib/api-client';
import type { LeaderboardCategory, LeaderboardScope, TimePeriod } from '@/types/leaderboard';

/**
 * Parameters for the useLeaderboard hook.
 */
export interface UseLeaderboardParams {
  category: LeaderboardCategory;
  period: TimePeriod;
  scope?: LeaderboardScope;
  discipline?: string;
  page?: number;
  limit?: number;
  /** A turn of the board instead of a page: see fetchLeaderboard. */
  from?: number;
  take?: number;
  enabled?: boolean;
}

/** The end of a turn's key. A page's key is as it was before turns. */
const turnKey = (from?: number, take?: number) => (from === undefined ? [] : [from, take]);

/**
 * Query keys for leaderboard queries.
 *
 * Structure:
 * - all: ['leaderboards'] - Base key for all leaderboard queries
 * - list: ['leaderboards', category, period, discipline, page, limit] - One page of a board. A
 *   turn's key ends in its from and take as well.
 * - friends: ['friends', 'board', ...] - The same board among friends. Every friend change reads
 *   ['friends'] again (useFriends, usePlayerBlocks, useEventStream), and these boards with it.
 *
 * Used for:
 * - Cache management
 * - Query invalidation on refresh
 * - Prefetching leaderboard data
 */
export const leaderboardQueryKeys = {
  all: ['leaderboards'] as const,
  list: (
    category: LeaderboardCategory,
    period: TimePeriod,
    discipline?: string,
    page?: number,
    limit?: number,
    from?: number,
    take?: number
  ) => ['leaderboards', category, period, discipline, page, limit, ...turnKey(from, take)] as const,
  friends: (
    category: LeaderboardCategory,
    period: TimePeriod,
    discipline?: string,
    page?: number,
    limit?: number,
    from?: number,
    take?: number
  ) =>
    [
      'friends',
      'board',
      category,
      period,
      discipline,
      page,
      limit,
      ...turnKey(from, take),
    ] as const,
};

/** The key of one board as it is asked for now. */
function useBoardKey(params: UseLeaderboardParams) {
  const { category, period, scope, discipline, page = 1, limit = 50, from, take } = params;
  // A monthly turn belongs to its month: a page left open over the 1st reads the new one.
  const month = useGameMonth();
  const monthKey = period === 'monthly' && from !== undefined ? [month] : [];
  const boardKey = scope === 'friends' ? leaderboardQueryKeys.friends : leaderboardQueryKeys.list;
  return [...boardKey(category, period, discipline, page, limit, from, take), ...monthKey];
}

/**
 * True from the moment something changed that makes this board's answer wrong (a friend joined or
 * left) until it is read again. An ordinary read of the same board again is not such a change.
 */
export function useIsBoardOutdated(params: UseLeaderboardParams): boolean {
  const key = useBoardKey(params);
  return useQueryClient().getQueryState(key)?.isInvalidated ?? false;
}

/**
 * Fetch leaderboard data for a specific category and period.
 *
 * @param params - Leaderboard query parameters: category, period, scope, discipline, and a turn
 *   (from, take) or a page (page, limit)
 * @returns Query result with data, loading states, error, and refetch function
 *
 * Query Options:
 * - queryKey: the list key or the friends key, and for a monthly turn the game month
 * - enabled: Controlled by params.enabled (default true)
 * - staleTime: 5 minutes - leaderboards do not change frequently (none for club-wins and Friends)
 * - gcTime: 10 minutes - cache retained after unmount
 */
export function useLeaderboard(params: UseLeaderboardParams) {
  const { category, period, scope, discipline, page = 1, limit = 50, enabled = true } = params;
  const { from, take } = params;
  const amongFriends = scope === 'friends';
  const queryKey = useBoardKey(params);

  return useQuery<LeaderboardResponse, ApiError>({
    queryKey,
    queryFn: () =>
      fetchLeaderboard({
        category,
        period,
        scope,
        discipline,
        // A turn is asked for by place; page and limit would count for nothing.
        ...(from === undefined ? { page, limit } : { from, take }),
      }),
    // The club board's reply also says which clubs the viewer is in today, so it is
    // read again each time the board is opened: a club just joined or left shows.
    // A Friends board too: a friend who removes the viewer sends no notice of it.
    staleTime: category === 'club-wins' || amongFriends ? 0 : 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
    refetchOnWindowFocus: false,
    // Offline this read fails, so the page can say so with a retry. The default networkMode
    // 'online' pauses it instead: no data, no error. With 'always' it is made again by itself
    // once the connection is back only when asked.
    networkMode: 'always',
    refetchOnReconnect: true,
    enabled,
  });
}

/**
 * Export types for external use
 */
export type { LeaderboardResponse };
