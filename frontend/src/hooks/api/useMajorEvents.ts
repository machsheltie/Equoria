/** The Arena's program of Qualifiers, Championships and Invitationals (Equoria-3siaj.6). */

import { useQuery } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { majorEventsApi, type MajorEvents } from '@/lib/api/majorEvents';
import { competitionKeys } from './useCompetitions';

/** Under competitionKeys.all, so an entry reads the program again. */
export const majorEventsQueryKey = [...competitionKeys.all, 'majorEvents'] as const;

export const useMajorEvents = () =>
  useQuery<MajorEvents, ApiError>({
    queryKey: majorEventsQueryKey,
    queryFn: majorEventsApi.get,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  });
