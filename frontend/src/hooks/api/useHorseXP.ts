import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, HorseXP, horsesApi } from '@/lib/api-client';
import type { AllocateStatResult } from '@/lib/api/horses';
import { answerInTime } from '@/lib/http/answerInTime';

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
 * Either stays pending until the Points are read again: until then a point already spent
 * still shows as ready (Equoria-r4j5y). A read that never answers is waited for no longer
 * than any other answer.
 */
export const useAllocateStat = (horseId: number) => {
  const queryClient = useQueryClient();
  const refreshHorse = async () => {
    void queryClient.invalidateQueries({ queryKey: ['horses', horseId] });
    const [points] = await Promise.allSettled([
      answerInTime(() => queryClient.invalidateQueries({ queryKey: xpKeys.detail(horseId) })),
    ]);
    return points.status === 'fulfilled';
  };
  return useMutation<AllocateStatResult, ApiError, string>({
    mutationFn: (statName) => horsesApi.allocateStat(horseId, statName),
    onSuccess: async ({ remainingStatPoints }) => {
      if (await refreshHorse()) return;
      // The server has answered the spend, so the Points held here count it.
      queryClient.setQueryData<HorseXP>(
        xpKeys.detail(horseId),
        (held) => held && { ...held, availableStatPoints: remainingStatPoints }
      );
    },
    onError: async (error) => {
      if (error.statusCode === 400 || error.statusCode === 404) await refreshHorse();
    },
  });
};

export const xpQueryKeys = xpKeys;
