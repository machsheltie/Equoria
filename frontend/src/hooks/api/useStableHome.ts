/**
 * Last night's standouts, tonight's breedable mares and the entered shows still to run
 * (Equoria-7ho8q.4, Equoria-7ho8q.6.2).
 */

import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { stableHomeApi, type StableHome } from '@/lib/api/stableHome';

/** Under ['horses'], so whatever refreshes the horses refreshes this too. */
export const stableHomeQueryKey = ['horses', 'stable-home'] as const;

export const useStableHome = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery<StableHome, ApiError>({
    queryKey: stableHomeQueryKey,
    queryFn: stableHomeApi.get,
    enabled,
    staleTime: 60 * 1000,
    // As useHorses: an offline read fails with Try Again instead of pausing.
    networkMode: 'always',
  });
