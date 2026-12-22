/**
 * Last night's standouts and tonight's breedable mares (Equoria-7ho8q.4).
 */

import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { stableHomeApi, type StableHome } from '@/lib/api/stableHome';

export const useStableHome = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery<StableHome, ApiError>({
    // Under ['horses'], so whatever refreshes the horses refreshes this too.
    queryKey: ['horses', 'stable-home'],
    queryFn: stableHomeApi.get,
    enabled,
    staleTime: 60 * 1000,
    // As useHorses: an offline read fails with Try Again instead of pausing.
    networkMode: 'always',
  });
