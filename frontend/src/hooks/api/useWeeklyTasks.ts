/**
 * Weekly tasks hooks (Equoria-m1wpx, slice 7).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import {
  weeklyTasksApi,
  type WeeklyClaimResponse,
  type WeeklyTasksResponse,
} from '@/lib/api/weeklyTasks';

export const weeklyTasksKeys = {
  all: ['weekly-tasks'] as const,
  week: (weekKey: string | null) => ['weekly-tasks', 'week', weekKey ?? 'current'] as const,
};

/**
 * One week's view. Without a `weekKey` it is the current week; pass the previous week's
 * key (the current answer carries it) to read the week before, whose reward may still be
 * open. `enabled: false` waits for a key that is not known yet.
 */
export const useWeeklyTasks = (weekKey: string | null = null, enabled = true) =>
  useQuery<WeeklyTasksResponse, ApiError>({
    queryKey: weeklyTasksKeys.week(weekKey),
    queryFn: () => weeklyTasksApi.get(weekKey ?? undefined),
    enabled,
    staleTime: 30 * 1000,
    // Offline ends in an error with Try again, never an endless loading state.
    networkMode: 'always',
  });

/**
 * Claim one week's reward. Once it settles, the cached weeks are invalidated and re-read, so
 * the page shows the server's rows rather than the claim response.
 */
export const useClaimWeeklyReward = () => {
  const queryClient = useQueryClient();
  return useMutation<WeeklyClaimResponse, ApiError, string>({
    mutationFn: (weekKey) => weeklyTasksApi.claim(weekKey),
    onSettled: () => {
      // Success or refusal, the server's rows are the truth; the piece lands in inventory.
      void queryClient.invalidateQueries({ queryKey: weeklyTasksKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
};
