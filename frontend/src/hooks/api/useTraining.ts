/**
 * Training API Hooks
 *
 * Story 4-1: Training UI Components - Task 2
 *
 * Centralized hooks for training-related API calls:
 * - Train horse (mutation)
 * - Get training status (query)
 * - Training eligibility checks
 * - Discipline status tracking
 *
 * Uses the real training backend via trainingApi.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  DisciplineStatus,
  TrainableHorse,
  TrainingEligibility,
  TrainingRequest,
  TrainingResult,
  trainingApi,
} from '@/lib/api-client';
import { horseQueryKeys } from './useHorses';

// Query Keys
const trainingKeys = {
  all: ['training'] as const,
  trainable: (userId: string) => ['training', 'trainable-horses', userId] as const,
  overview: (horseId: number) => ['training', horseId, 'status'] as const,
  status: (horseId: number, discipline: string) =>
    ['training', horseId, 'status', discipline] as const,
  eligibility: (horseId: number, discipline: string) =>
    ['training', horseId, 'eligibility', discipline] as const,
};

/**
 * Get trainable horses for a user
 * @param userId - UUID of the user (must be authenticated user's UUID from auth context)
 * @example
 * const { user } = useAuth();
 * const { data: horses } = useTrainableHorses(user?.id);
 */
export const useTrainableHorses = (userId: string) =>
  useQuery<TrainableHorse[], ApiError>({
    queryKey: trainingKeys.trainable(userId),
    queryFn: () => trainingApi.getTrainableHorses(userId),
    enabled: Boolean(userId),
    staleTime: 60 * 1000,
    // As useHorses: an offline read fails with Try Again instead of pausing.
    networkMode: 'always',
  });

/**
 * How many of the player's horses can train right now (Equoria-aycdv), or null
 * while that is unknown (loading or failed). Counted from the server's own
 * verdict, `canTrain` on GET /training/trainable/:userId: the rules the train
 * call applies (age 3-20, health, an assigned trainer, the weekly cooldown).
 * Never re-derived on the client, so a foal, a retired horse, a horse in Bad
 * health or one with no trainer is never counted as ready.
 */
export function useReadyToTrainCount(userId: string | undefined): number | null {
  const { data } = useTrainableHorses(userId ?? '');
  return Array.isArray(data) ? data.filter((horse) => horse.canTrain === true).length : null;
}

/**
 * Each horse's own row of that verdict, for its card's mark and countdown
 * (Equoria-k219j); undefined while unknown (loading or failed).
 */
export function useTrainableRows(userId: string | number | undefined) {
  const { data } = useTrainableHorses(userId ? String(userId) : '');
  return (horseId: number): TrainableHorse | undefined =>
    Array.isArray(data) ? data.find((horse) => horse.id === horseId) : undefined;
}

export const useTrainingStatus = (horseId: number, discipline: string) =>
  useQuery<DisciplineStatus, ApiError>({
    queryKey: trainingKeys.status(horseId, discipline),
    queryFn: () => trainingApi.getDisciplineStatus(horseId, discipline),
    enabled: Boolean(horseId && discipline),
    staleTime: 30 * 1000,
  });

export const useTrainingOverview = (horseId: number) =>
  useQuery<DisciplineStatus[], ApiError>({
    queryKey: trainingKeys.overview(horseId),
    queryFn: async () => {
      const raw = await trainingApi.getHorseStatus(horseId);
      // Backend may return a record keyed by discipline; normalize to array
      if (Array.isArray(raw)) {
        return raw;
      }
      return Object.entries(raw as Record<string, Omit<DisciplineStatus, 'discipline'>>).map(
        ([discipline, status]) => ({
          discipline,
          ...status,
        })
      );
    },
    enabled: Boolean(horseId),
    staleTime: 30 * 1000,
  });

/**
 * Training Eligibility Check Hook
 *
 * Checks if a horse is eligible to train in a specific discipline
 * Returns eligibility status and reason if not eligible
 */
export const useTrainingEligibility = (horseId: number, discipline: string) =>
  useQuery<TrainingEligibility, ApiError>({
    queryKey: trainingKeys.eligibility(horseId, discipline),
    queryFn: () => trainingApi.checkEligibility({ horseId, discipline }),
    enabled: Boolean(horseId && discipline),
    staleTime: 30 * 1000, // 30 seconds
    gcTime: 2 * 60 * 1000, // 2 minutes
  });

/**
 * Train Horse Mutation Hook
 *
 * Executes a training session for a horse in a specific discipline.
 * On success:
 * - Invalidates horse queries to refresh horse data
 * - Invalidates training status queries
 * - Returns training result with stat gains and XP
 *
 * @param userIdForInvalidate - UUID of the user (for cache invalidation after training)
 */
export const useTrainHorse = (userIdForInvalidate?: string) => {
  const queryClient = useQueryClient();

  return useMutation<TrainingResult, ApiError, TrainingRequest>({
    mutationFn: (payload) => trainingApi.train(payload),
    onSuccess: (data, variables) => {
      // Optimistic cache update: immediately mark the trained horse as on cooldown
      // so the UI flips to "On Cooldown" without waiting for the async refetch.
      if (data.nextEligible) {
        queryClient.setQueriesData(
          { queryKey: ['training', 'trainable-horses'] },
          (old: unknown) => {
            if (!Array.isArray(old)) return old;
            return (old as Array<{ id: number; [key: string]: unknown }>).map((horse) => {
              if (horse.id === variables.horseId) {
                return { ...horse, nextEligibleAt: data.nextEligible, canTrain: false };
              }
              return horse;
            });
          }
        );
      }

      // Invalidate horse queries to refresh updated stats
      queryClient.invalidateQueries({
        queryKey: horseQueryKeys.detail(variables.horseId),
      });
      queryClient.invalidateQueries({
        queryKey: horseQueryKeys.all,
      });

      // Invalidate training status queries
      queryClient.invalidateQueries({
        queryKey: trainingKeys.overview(variables.horseId),
      });
      queryClient.invalidateQueries({
        queryKey: trainingKeys.status(variables.horseId, variables.discipline),
      });

      // Invalidate eligibility queries
      queryClient.invalidateQueries({
        queryKey: trainingKeys.eligibility(variables.horseId, variables.discipline),
      });

      // Invalidate trainable horses if userId provided
      if (userIdForInvalidate) {
        queryClient.invalidateQueries({
          queryKey: trainingKeys.trainable(userIdForInvalidate),
        });
      }

      // Invalidate all training queries as fallback
      queryClient.invalidateQueries({ queryKey: trainingKeys.all });

      // Equoria-3kegj: a session with an assigned trainer charges its fee, so
      // every live balance consumer refreshes.
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
};

/**
 * Legacy alias for backward compatibility
 * @deprecated Use useTrainHorse instead
 */
export const useTrainingSession = useTrainHorse;

export const trainingQueryKeys = trainingKeys;
