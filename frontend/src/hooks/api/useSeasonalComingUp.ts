/**
 * What is coming up on the Seasonal Events page (Equoria-y82j8).
 */
import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { seasonalComingUpApi, type SeasonalComingUpView } from '@/lib/api/seasonalComingUp';

export const useSeasonalComingUp = () =>
  useQuery<SeasonalComingUpView, ApiError>({
    queryKey: ['seasonal-coming-up'],
    queryFn: seasonalComingUpApi.get,
    staleTime: 30 * 1000,
    // Offline ends in an error with Try Again, never an endless loading state.
    networkMode: 'always',
  });
