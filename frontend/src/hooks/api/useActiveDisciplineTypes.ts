/**
 * useActiveDisciplineTypes (Equoria-glwx5, Vol 13 row 9)
 *
 * The discipline types (0-3) one of the player's horses is active in, from
 * GET /api/v1/competition/active-types/:horseId, which reads them by the same
 * rule the entry check uses. Disabled until a horse is chosen.
 */

import { useQuery } from '@tanstack/react-query';
import { ApiError, competitionsApi } from '@/lib/api-client';

export const activeDisciplineTypesQueryKeys = {
  all: ['active-discipline-types'] as const,
  byHorse: (horseId: number) => ['active-discipline-types', horseId] as const,
};

export const useActiveDisciplineTypes = (horseId: number | null) =>
  useQuery<string[], ApiError>({
    queryKey: activeDisciplineTypesQueryKeys.byHorse(horseId ?? 0),
    queryFn: async () =>
      (await competitionsApi.getActiveDisciplineTypes(horseId as number)).activeDisciplineTypes,
    enabled: horseId !== null && horseId > 0,
    // An entry or a nightly settle changes it; neither is second-to-second.
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });
