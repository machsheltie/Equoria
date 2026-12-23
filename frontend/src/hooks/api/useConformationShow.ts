/**
 * React Query Hooks — Conformation Show Entry & Eligibility (Equoria-1vkm)
 *
 * Wraps `conformationShowsApi` from api-client.ts with typed React Query
 * primitives. Mutation invalidates competition + balance caches so the UI
 * updates after a successful entry; the eligibility query is read again each
 * time the entry window opens, because groom assignment, displayed health and
 * age class can all have changed and the player pays on what it says.
 *
 * There is no hook to settle a show (Equoria-mwjst): the nightly show job
 * settles a conformation show once its closing date has passed.
 */

import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  conformationShowsApi,
  type ConformationShowEntryPayload,
  type ConformationShowEntryResult,
  type ConformationShowEligibilityResult,
  type ConformationShowTitlesResult,
} from '@/lib/api-client';
import { stableHomeQueryKey } from './useStableHome';

/**
 * GET /api/v1/competition/conformation/eligibility/:horseId?showId=
 *
 * Returns the eligibility envelope for this horse at this show (eligible flag, errors,
 * warnings, groomAssigned, and the class it shows in on the show's night). Disabled when
 * either is missing.
 */
export function useConformationEligibility(
  horseId: number | null | undefined,
  showId: number | null | undefined
): UseQueryResult<ConformationShowEligibilityResult, Error> {
  return useQuery({
    queryKey: ['competitions', 'conformation', 'eligibility', horseId, showId],
    queryFn: () => conformationShowsApi.getEligibility(horseId as number, showId as number),
    enabled: typeof horseId === 'number' && horseId > 0 && typeof showId === 'number' && showId > 0,
    staleTime: 0,
    gcTime: 5 * 60 * 1000,
  });
}

/**
 * POST /api/v1/competition/conformation/enter
 *
 * Invalidates: competitions cache (entry list / participant counts), user
 * balance and the Bank's history (the show's entry fee is debited on entry —
 * Equoria-mwjst), the eligibility cache for the entered horse, and the entered shows
 * in the stable-home read.
 */
export function useEnterConformationShow() {
  const queryClient = useQueryClient();

  return useMutation<ConformationShowEntryResult, Error, ConformationShowEntryPayload>({
    mutationFn: (payload) => conformationShowsApi.enter(payload),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['competitions'] });
      // Equoria-bvddn.33: the balance lives under ['profile'] (useAuth.ts) —
      // ['user', 'balance'] only matched the dead useUserBalance hook, which
      // no component reads (see Equoria-bvddn.41). Kept symmetric with
      // useEnterCompetition's real ['profile'] invalidation.
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['transactions'] });
      queryClient.invalidateQueries({ queryKey: stableHomeQueryKey });
      queryClient.invalidateQueries({
        queryKey: ['competitions', 'conformation', 'eligibility', variables.horseId],
      });
    },
  });
}

/**
 * GET /api/v1/competition/conformation/titles/:horseId (Equoria-349l)
 *
 * Reads titlePoints / currentTitle / breedingValueBoost. Cached for 2 minutes
 * (titles only change when the nightly job settles a show, so we don't need real-time freshness
 * on the read side).
 */
export function useConformationTitles(
  horseId: number | null | undefined
): UseQueryResult<ConformationShowTitlesResult, Error> {
  return useQuery({
    queryKey: ['horse', horseId, 'conformation', 'titles'],
    queryFn: () => conformationShowsApi.getTitles(horseId as number),
    enabled: typeof horseId === 'number' && horseId > 0,
    staleTime: 2 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}
