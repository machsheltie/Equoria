/**
 * The Head Admin's seasonal scheduling hooks (Equoria-m1wpx, slice 8). Keys sit under
 * ['staff'] like every Steward's Office hook, so a fresh check-in refreshes them too.
 */

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  staffSeasonalApi,
  type EventParadeInput,
  type ThemeInput,
  type WeekInput,
} from '@/lib/api/staffSeasonal';
import { statusOf } from '@/hooks/api/useStaff';

export const seasonalKeys = {
  options: ['staff', 'seasonal', 'options'] as const,
  theme: (monthKey: string) => ['staff', 'seasonal', 'theme', monthKey] as const,
  week: (weekKey: string) => ['staff', 'seasonal', 'week', weekKey] as const,
};

/**
 * A refusal the server wrote (409 alreadyPublished, weekStarted, weekInUse, themeItemsFrozen,
 * monthOver, themeNotPublished, noTheme, 422 themeItemRefused ...) often means another tab or
 * the clock moved the state on. Refetch the theme, week and options so the screen stops
 * offering what the server refuses; the mutation error stays, so the refusal is still shown.
 * A failure with no server answer (network down) changes nothing, so it refetches nothing.
 */
const refetchAfterRefusal = (queryClient: QueryClient) => (error: unknown) => {
  if (statusOf(error) !== undefined) {
    void queryClient.invalidateQueries({ queryKey: ['staff', 'seasonal'] });
  }
};

export function useSeasonalOptions() {
  return useQuery({ queryKey: seasonalKeys.options, queryFn: staffSeasonalApi.options });
}

/** A month's theme; "no theme yet" (404) is an answer, not a failure, and is not retried. */
export function useSeasonalTheme(monthKey: string) {
  return useQuery({
    queryKey: seasonalKeys.theme(monthKey),
    queryFn: () => staffSeasonalApi.theme(monthKey),
    retry: (count, error) => statusOf(error) !== 404 && count < 2,
  });
}

export function useSeasonalWeek(weekKey: string, enabled = true) {
  return useQuery({
    queryKey: seasonalKeys.week(weekKey),
    queryFn: () => staffSeasonalApi.week(weekKey),
    enabled,
  });
}

export function useSaveSeasonalTheme(monthKey: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['staff', 'seasonal', 'save-theme'],
    mutationFn: (input: ThemeInput) => staffSeasonalApi.saveTheme(monthKey, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'seasonal'] }),
    onError: refetchAfterRefusal(queryClient),
  });
}

export function usePublishSeasonalTheme(monthKey: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['staff', 'seasonal', 'publish-theme'],
    mutationFn: () => staffSeasonalApi.publishTheme(monthKey),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'seasonal'] }),
    onError: refetchAfterRefusal(queryClient),
  });
}

export function useSaveSeasonalWeek(weekKey: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['staff', 'seasonal', 'save-week'],
    mutationFn: (input: WeekInput) => staffSeasonalApi.saveWeek(weekKey, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['staff', 'seasonal'] }),
    onError: refetchAfterRefusal(queryClient),
  });
}

/** The Head Admin opens one of the current month's event Parades (Equoria-ni6lx). */
export function useOpenEventParade() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: ['staff', 'seasonal', 'open-parade'],
    mutationFn: (input: EventParadeInput) => staffSeasonalApi.openEventParade(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['competitions'] }),
    onError: refetchAfterRefusal(queryClient),
  });
}
