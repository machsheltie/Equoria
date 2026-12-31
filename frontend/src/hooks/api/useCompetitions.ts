/**
 * Competition API Hooks
 *
 * Centralized hooks for competition-related API calls:
 * - List competitions with filtering
 * - Get available disciplines
 * - Check horse eligibility
 * - Enter competition
 */

import { useQuery, useQueries, keepPreviousData } from '@tanstack/react-query';
import {
  competitionsApi,
  ApiError,
  Competition,
  CompetitionListPageParams,
  CompetitionListPageResult,
  EligibilityResult,
  ShowEntryOptions,
} from '@/lib/api-client';

// Query Keys
export const competitionKeys = {
  all: ['competitions'] as const,
  list: () => [...competitionKeys.all, 'list'] as const,
  page: (params: CompetitionListPageParams) => [...competitionKeys.list(), 'page', params] as const,
  disciplines: () => [...competitionKeys.all, 'disciplines'] as const,
  eligibility: (horseId: number, discipline: string) =>
    [...competitionKeys.all, 'eligibility', horseId, discipline] as const,
  entryOptions: (showId: number) => [...competitionKeys.all, 'entryOptions', showId] as const,
};

// Hooks
/**
 * The player's horses judged against one show (Equoria-6y89o): eligible or the
 * reason not, already entered, rider and groom; for a Parade also the
 * decorations worn and the Glitter Spray week. Off while showId is null.
 */
export function useShowEntryOptions(showId: number | null) {
  return useQuery<ShowEntryOptions, ApiError>({
    queryKey: competitionKeys.entryOptions(showId ?? 0),
    queryFn: () => competitionsApi.entryOptions(showId as number),
    enabled: showId !== null,
    staleTime: 0,
  });
}

/**
 * The open shows. With a level (1-20) the server lists only the shows open to
 * that level (Equoria-i33ow); the previous list stays on screen while a new
 * level loads, so the filters never blank the page.
 */
export function useCompetitions(level?: number) {
  return useQuery<Competition[], ApiError>({
    queryKey: level === undefined ? competitionKeys.list() : [...competitionKeys.list(), { level }],
    queryFn: () => competitionsApi.list(level),
    placeholderData: keepPreviousData,
    staleTime: 1 * 60 * 1000, // 1 minute
    gcTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: true,
  });
}

/**
 * Paginated, server-filtered open shows (Equoria-c9tbd, BF-08).
 * Preserves server pagination metadata and keeps the previous page visible
 * while the next page or filter query loads.
 */
export function useCompetitionsPage(params: CompetitionListPageParams) {
  return useQuery<CompetitionListPageResult, ApiError>({
    queryKey: competitionKeys.page(params),
    queryFn: () => competitionsApi.listPage(params),
    placeholderData: keepPreviousData,
    staleTime: 1 * 60 * 1000, // 1 minute
    gcTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: true,
  });
}

/**
 * Whether an empty answer to `asked` is the doing of its filters (Equoria-repq7).
 * The server filters, so only the unfiltered first page says whether there is
 * any show at all; until it has said there is none, the filters are the reason.
 */
export function useFiltersMayHideShows(asked: CompetitionListPageParams): boolean {
  const { limit, showType } = asked;
  const { data } = useCompetitionsPage({ page: 1, limit, showType });
  const filtered = Object.keys(asked).some((key) => !['page', 'limit', 'showType'].includes(key));
  return filtered && data?.competitions.length !== 0;
}

export function useDisciplines() {
  return useQuery<
    { disciplines: string[]; disciplineDetails: Record<string, unknown>[] },
    ApiError
  >({
    queryKey: competitionKeys.disciplines(),
    queryFn: competitionsApi.getDisciplines,
    staleTime: 30 * 60 * 1000, // 30 minutes (rarely changes)
  });
}

export function useEligibility(horseId: number, discipline: string) {
  return useQuery<EligibilityResult, ApiError>({
    queryKey: competitionKeys.eligibility(horseId, discipline),
    queryFn: async () => {
      // fetchWithAuth already unwraps the outer { success, data } envelope,
      // so result is { horseId, horseName, discipline, eligibility }.
      const result = await competitionsApi.checkEligibility(horseId, discipline);
      return result.eligibility;
    },
    enabled: horseId > 0 && Boolean(discipline),
    staleTime: 60 * 1000, // 1 minute
  });
}

export function useEligibilityForHorses(discipline: string, horseIds: number[]) {
  return useQueries({
    queries: horseIds.map((horseId) => ({
      queryKey: competitionKeys.eligibility(horseId, discipline),
      queryFn: async () => {
        // fetchWithAuth already unwraps the outer { success, data } envelope.
        const result = await competitionsApi.checkEligibility(horseId, discipline);
        return result.eligibility;
      },
      enabled: horseId > 0 && Boolean(discipline),
      staleTime: 60 * 1000,
    })),
  });
}
