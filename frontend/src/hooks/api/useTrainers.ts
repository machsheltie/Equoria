/**
 * Trainer Management API Hooks (Epic 13)
 *
 * Centralized hooks for trainer-related API calls:
 * - List user's trainers
 * - Trainer assignments
 * - Trainer marketplace
 * - Hire and assign trainers
 * - Dismiss trainers
 *
 * Mirrors useRiders.ts / useGrooms.ts pattern.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { invalidateStaffFamiliarity } from '@/hooks/api/useHorses';
import { trainingQueryKeys } from '@/hooks/api/useTraining';
import {
  trainersApi,
  ApiError,
  TrainerEntry,
  TrainerAssignmentEntry,
  MarketplaceTrainer,
  TrainerMarketplaceData,
} from '@/lib/api-client';
import { takeFromList } from './takeFromList';

// Re-export types for convenience
export type { TrainerEntry, TrainerAssignmentEntry, MarketplaceTrainer, TrainerMarketplaceData };

// A trainer change changes who can train, so each mutation below also marks the
// cards' training answers stale (Equoria-k219j).

// Query Keys
export const trainerKeys = {
  all: ['trainers'] as const,
  user: (userId: string | number) => [...trainerKeys.all, 'user', userId] as const,
  assignments: () => [...trainerKeys.all, 'assignments'] as const,
  marketplace: () => [...trainerKeys.all, 'marketplace'] as const,
  rosterLimit: () => [...trainerKeys.all, 'rosterLimit'] as const,
};

// Hooks

/**
 * How many trainers the player may hold (owner rulings 2026-10-28, q222/q245: 2 at
 * player level 1, one more per level, up to 10). Read from the server, which enforces the
 * same number at hire, so the page and a refusal never disagree.
 */
export function useTrainerRosterLimit() {
  return useQuery({
    queryKey: trainerKeys.rosterLimit(),
    queryFn: () => trainersApi.getRosterLimit(),
    staleTime: 2 * 60 * 1000,
    networkMode: 'always',
  });
}

export function useUserTrainers(userId: string | number) {
  return useQuery<TrainerEntry[], ApiError>({
    queryKey: trainerKeys.user(userId),
    queryFn: () => trainersApi.getUserTrainers(userId),
    enabled: Boolean(userId),
    staleTime: 2 * 60 * 1000, // 2 minutes
    // Owner ruling 2026-10-23 (Equoria-i2xxj): an offline read ends in the
    // Manage tab's error with Try Again. The default networkMode 'online'
    // paused it, and the paused tab fell through to a false "none hired".
    networkMode: 'always',
  });
}

/**
 * The trainer assigned to one horse (Equoria-r8a6h), or null when it has none.
 * The assignment is saved server-side and listed by GET /trainers/assignments,
 * which carries the trainer's name, personality and per-session fee. `fee` is
 * the one charge made when the horse trains.
 */
export function useHorseTrainer(horseId: number) {
  const query = useTrainerAssignments();
  const assignments = Array.isArray(query.data) ? query.data : [];
  const assignment =
    assignments.find((a) => a.isActive && Number(a.horseId) === Number(horseId)) ?? null;
  const fee =
    assignment && Number(assignment.trainerSessionRate) > 0
      ? Number(assignment.trainerSessionRate)
      : 0;
  return {
    assignment,
    fee,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useTrainerAssignments() {
  return useQuery<TrainerAssignmentEntry[], ApiError>({
    queryKey: trainerKeys.assignments(),
    queryFn: trainersApi.getAssignments,
    staleTime: 60 * 1000, // 1 minute
    // Owner ruling 2026-10-23 (Equoria-i2xxj): an offline read ends in the
    // Manage tab's error with Try Again. The default networkMode 'online'
    // paused it, and the paused tab fell through to a false "none hired".
    networkMode: 'always',
  });
}

export function useTrainerMarketplace(options: Record<string, unknown> = {}) {
  return useQuery<TrainerMarketplaceData, ApiError>({
    queryKey: trainerKeys.marketplace(),
    queryFn: trainersApi.getMarketplace,
    staleTime: 60 * 1000, // 1 minute
    ...options,
  });
}

export function useHireTrainer() {
  const queryClient = useQueryClient();

  return useMutation<
    { trainer: TrainerEntry; cost: number },
    ApiError,
    { marketplaceId: string; horseId?: number }
  >({
    mutationFn: ({ marketplaceId, horseId }) => trainersApi.hireTrainer(marketplaceId, horseId),
    onSuccess: async (_result, { marketplaceId }) => {
      await takeFromList<TrainerMarketplaceData>(queryClient, trainerKeys.marketplace(), (old) => ({
        ...old,
        trainers: old.trainers.filter((trainer) => trainer.marketplaceId !== marketplaceId),
      }));
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: trainingQueryKeys.all });
      invalidateStaffFamiliarity(queryClient);
    },
  });
}

export function useRefreshTrainerMarketplace() {
  const queryClient = useQueryClient();

  return useMutation<TrainerMarketplaceData, ApiError, boolean | undefined>({
    mutationFn: (force) => trainersApi.refreshMarketplace(force),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: trainerKeys.marketplace() });
      // A paid refresh spends EQ: refresh the live balance (nav + Bank) — Equoria-7rh8m
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

export function useAssignTrainer() {
  const queryClient = useQueryClient();

  return useMutation<
    { success: boolean },
    ApiError,
    {
      trainerId: number;
      horseId: number;
      notes?: string;
    }
  >({
    mutationFn: (data) => trainersApi.assignTrainer(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      queryClient.invalidateQueries({ queryKey: trainingQueryKeys.all });
      invalidateStaffFamiliarity(queryClient);
    },
    // NO hook onError on purpose: each consumer (MyTrainersDashboard's horse
    // picker, TrainerPage's assign dialog) shows the refusal beside the control
    // that failed (owner ruling q173: no pop-ups; doctrine §2: one feedback per
    // mutation). Old contract: a floating toast (Equoria-u96fm).
  });
}

export function useDeleteTrainerAssignment() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, ApiError, number>({
    mutationFn: (assignmentId) => trainersApi.deleteAssignment(assignmentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
      queryClient.invalidateQueries({ queryKey: trainingQueryKeys.all });
      invalidateStaffFamiliarity(queryClient);
    },
    // NO hook onError on purpose: MyTrainersDashboard shows a failed unassign
    // beside the assignment it was for (owner ruling q173: no pop-ups). Old
    // contract: a floating toast (Equoria-u96fm).
  });
}

export function useDismissTrainer() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, ApiError, number>({
    mutationFn: (trainerId) => trainersApi.dismissTrainer(trainerId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      queryClient.invalidateQueries({ queryKey: trainingQueryKeys.all });
    },
  });
}
