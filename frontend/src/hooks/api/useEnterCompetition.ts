/**
 * useEnterCompetition Hook
 *
 * Competition Entry System - Competition entry mutation
 *
 * Submits entry for one or more horses into a competition.
 * Handles validation, fee deduction, and cache invalidation.
 *
 * Features:
 * - Automatic cache invalidation on success
 * - Meaningful error messages from API
 * - Partial success handling (some horses may fail)
 * - Invalidates related queries (competitions, eligibility, user balance)
 *
 * @example
 * // Basic usage
 * const { mutate, isPending, error, data } = useEnterCompetition();
 *
 * // Submit entry
 * mutate({ competitionId: 123, horseIds: [1, 2, 3] });
 *
 * // Handle result
 * if (data?.success) {
 *   console.log(`Entered ${data.entryIds.length} horses`);
 *   console.log(`Total cost: ${data.totalCost}`);
 * }
 *
 * // Handle partial success
 * if (data?.failedEntries?.length) {
 *   data.failedEntries.forEach(e => {
 *     console.log(`Horse ${e.horseId} failed: ${e.reason}`);
 *   });
 * }
 */

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  submitCompetitionEntry,
  EntryData,
  EntryResult,
  CompetitionApiError,
} from '@/lib/api/competitions';
import { competitionsApi, type ApiError, type ShowEntryOptions } from '@/lib/api-client';
import { useAuth } from '@/contexts/AuthContext';
import {
  actionMessageFor,
  enterShowRefusalCodes,
  enterShowRefused,
} from '@/lib/http/actionMessage';
import { activeDisciplineTypesQueryKeys } from './useActiveDisciplineTypes';
import { competitionKeys } from './useCompetitions';
import { stableHomeQueryKey } from './useStableHome';
import { competitionFilteredQueryKeys } from './useCompetitionsFiltered';
import { competitionDetailsQueryKeys } from './useCompetitionDetails';
import { horseEligibilityQueryKeys } from './useHorseEligibility';

/**
 * Submit entry to a competition
 *
 * @returns Mutation result with mutate, isPending, error, data
 *
 * On Success:
 * - Invalidates competitions list (participant count updated)
 * - Invalidates specific competition details
 * - Invalidates horse eligibility (horses marked as entered)
 * - Invalidates user data (balance deducted)
 */
export function useEnterCompetition() {
  const queryClient = useQueryClient();

  return useMutation<EntryResult, CompetitionApiError, EntryData>({
    mutationFn: (entry: EntryData) => submitCompetitionEntry(entry),
    onSuccess: (data, variables) => {
      // Invalidate competitions list to update participant counts
      queryClient.invalidateQueries({
        queryKey: competitionFilteredQueryKeys.all,
      });

      // Invalidate specific competition details
      queryClient.invalidateQueries({
        queryKey: competitionDetailsQueryKeys.detail(variables.competitionId),
      });

      // Invalidate all horse eligibility queries
      // (horses are now marked as entered)
      queryClient.invalidateQueries({
        queryKey: horseEligibilityQueryKeys.all,
      });

      // Invalidate profile (balance has been deducted)
      queryClient.invalidateQueries({
        queryKey: ['profile'],
      });

      // Invalidate main competition list cache
      queryClient.invalidateQueries({
        queryKey: ['competitions', 'list'],
      });
    },
    onError: (error) => {
      // Error is already properly structured by the API client
      // Log for debugging purposes (will be suppressed in tests)
      if (import.meta.env.MODE !== 'test') {
        console.error('Failed to enter competition:', error.message);
      }
    },
  });
}

/** Every entry being sent, from the ridden window and from a Parade's (Equoria-4ixyu.6). */
export const enterShowKey = ['competitions', 'enter'] as const;

/** Whether an entry for this show is being sent, wherever it was started. */
export function isEnteringShow(client: QueryClient, showId: number): boolean {
  return (
    client.isMutating({
      mutationKey: enterShowKey,
      predicate: ({ state }) =>
        (state.variables as { competitionId: number } | undefined)?.competitionId === showId,
    }) > 0
  );
}

/** The server's own words for a horse already in the show (competitionEntryRules.mjs). */
const alreadyEnteredReason = 'Horse is already entered in this show';

/**
 * Writes a made entry into the show's horse list, so no window offers that horse again before
 * the list has been read anew, even when that read fails. A read already under way was judged
 * before the entry and is dropped; the caller invalidates the list afterwards.
 */
export async function noteEntered(
  client: QueryClient,
  { competitionId, horseId }: { competitionId: number; horseId: number }
) {
  const queryKey = competitionKeys.entryOptions(competitionId);
  await client.cancelQueries({ queryKey });
  client.setQueryData<ShowEntryOptions>(
    queryKey,
    (list) =>
      list && {
        ...list,
        horses: list.horses.map((horse) =>
          horse.horseId === horseId
            ? {
                ...horse,
                alreadyEntered: true,
                eligible: false,
                code: 'alreadyEntered',
                reason: alreadyEnteredReason,
              }
            : horse
        ),
      }
  );
}

/** The ridden window's entry: one horse into one show. */
export function useEnterShow({
  onEntered,
  onRefused,
}: {
  onEntered: (competitionId: number) => void;
  onRefused: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { refetchProfile } = useAuth();

  return useMutation<
    { entryId: number; horseId: number; showId: number; entryFee: number },
    ApiError,
    { competitionId: number; horseId: number }
  >({
    mutationKey: enterShowKey,
    mutationFn: ({ competitionId, horseId }) => competitionsApi.enter({ competitionId, horseId }),
    onSuccess: async (_entry, sent) => {
      onEntered(sent.competitionId);
      await noteEntered(queryClient, sent);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: competitionKeys.all }),
        queryClient.invalidateQueries({ queryKey: activeDisciplineTypesQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: stableHomeQueryKey }),
        refetchProfile(),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
      ]);
    },
    onError: (apiError, { competitionId }) => {
      onRefused(actionMessageFor(apiError, enterShowRefused, enterShowRefusalCodes));
      // The horse may have changed since its verdict was read.
      void queryClient.invalidateQueries({
        queryKey: competitionKeys.entryOptions(competitionId),
      });
    },
  });
}

/**
 * Export types for external use
 */
export type { EntryData, EntryResult };
