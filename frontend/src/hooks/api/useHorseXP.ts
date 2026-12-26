import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, HorseXP, horsesApi } from '@/lib/api-client';
import type { AllocateStatResult } from '@/lib/api/horses';

const xpKeys = {
  all: ['xp'] as const,
  detail: (horseId: number) => ['xp', horseId] as const,
};

export const useHorseXP = (horseId: number) =>
  useQuery<HorseXP, ApiError>({
    queryKey: xpKeys.detail(horseId),
    queryFn: () => horsesApi.getXP(horseId),
    enabled: Boolean(horseId),
    staleTime: 60 * 1000, // 1 minute
  });

/**
 * Spend one earned stat allocation (Equoria-a0fim; bible Vol 13: every 1,000
 * Horse Points earns one player-directed stat allocation). On success the
 * horse's Points status and everything under its ['horses', id] prefix (its
 * page, its Discipline Scores) refresh, since the stat changed. A refused point
 * (400, or 404) refreshes the same: the page was out of date (Equoria-pwx0m).
 */
export const useAllocateStat = (horseId: number) => {
  const queryClient = useQueryClient();
  const refreshHorse = () => {
    void queryClient.invalidateQueries({ queryKey: xpKeys.detail(horseId) });
    void queryClient.invalidateQueries({ queryKey: ['horses', horseId] });
  };
  return useMutation<AllocateStatResult, ApiError, string>({
    mutationFn: (statName) => horsesApi.allocateStat(horseId, statName),
    onSuccess: refreshHorse,
    onError: (error) => {
      if (error.statusCode === 400 || error.statusCode === 404) refreshHorse();
    },
  });
};

export const xpQueryKeys = xpKeys;
