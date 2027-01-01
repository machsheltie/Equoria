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

import {
  skipToken,
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { invalidateStaffFamiliarity } from '@/hooks/api/useHorses';
import { refreshWhoCanTrain } from '@/hooks/api/useTraining';
import {
  trainersApi,
  ApiError,
  TrainerEntry,
  TrainerAssignmentEntry,
  MarketplaceTrainer,
  TrainerMarketplaceData,
} from '@/lib/api-client';
import { takeFromList } from './takeFromList';
import { showChangedRefreshFee } from './changedRefreshFee';

// Re-export types for convenience
export type { TrainerEntry, TrainerAssignmentEntry, MarketplaceTrainer, TrainerMarketplaceData };

// Query Keys
export const trainerKeys = {
  all: ['trainers'] as const,
  user: (userId: string | number) => [...trainerKeys.all, 'user', userId] as const,
  assignments: () => [...trainerKeys.all, 'assignments'] as const,
  correctedFee: (horseId: number) => [...trainerKeys.all, 'correctedFee', Number(horseId)] as const,
  marketplace: () => [...trainerKeys.all, 'marketplace'] as const,
  rosterLimit: () => [...trainerKeys.all, 'rosterLimit'] as const,
  // Mutation keys: one request at a time (Equoria-4ixyu.3). Both hire buttons share one.
  hire: () => [...trainerKeys.all, 'hire'] as const,
  refresh: () => [...trainerKeys.all, 'refresh'] as const,
};

/** The fee a refused Train press named, and the assignments read it is newer than. */
interface CorrectedFee {
  fee: number;
  readAt: number;
}

/**
 * Stops assignment reads already on their way, so an answer older than what is now known
 * cannot land. Invalidating alone does not: with no assignments read yet, it waits for the
 * read in flight instead of starting another.
 */
function dropOldAssignmentReads(queryClient: QueryClient) {
  void queryClient.cancelQueries({ queryKey: trainerKeys.assignments() });
}

/**
 * The server named another fee for this horse (Equoria-6ylxn.3): everything that shows it
 * shows this one until a read begun after now answers. Not awaited: a re-read that hangs or
 * fails holds nothing up.
 */
export function correctHorseTrainerFee(queryClient: QueryClient, horseId: number, fee: number) {
  dropOldAssignmentReads(queryClient);
  const readAt = queryClient.getQueryState(trainerKeys.assignments())?.dataUpdatedAt ?? 0;
  queryClient.setQueryData<CorrectedFee>(trainerKeys.correctedFee(horseId), { fee, readAt });
  void queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
}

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
 * the one charge made when the horse trains. `feeOnly`: a refused press named that fee and
 * the assignments have not been read since, so who trains the horse is not known.
 */
export function useHorseTrainer(horseId: number) {
  // Never fetched: only correctHorseTrainerFee writes it. Read before the assignments, so
  // that once unused it leaves the cache no later than the read that replaced it.
  const { data: corrected } = useQuery<CorrectedFee>({
    queryKey: trainerKeys.correctedFee(horseId),
    queryFn: skipToken,
  });
  const query = useTrainerAssignments();
  const assignments = Array.isArray(query.data) ? query.data : [];
  const assignment =
    assignments.find((a) => a.isActive && Number(a.horseId) === Number(horseId)) ?? null;
  const assignedFee =
    assignment && Number(assignment.trainerSessionRate) > 0
      ? Number(assignment.trainerSessionRate)
      : 0;
  const feeOnly =
    corrected !== undefined &&
    (query.dataUpdatedAt === corrected.readAt || query.dataUpdatedAt === 0);
  return {
    assignment,
    fee: feeOnly ? corrected.fee : assignedFee,
    feeOnly,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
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

/**
 * A refused hire, assignment or unassignment means the page is behind the server (another tab,
 * a retirement, a sold horse): read the trainer lists and the horses again, so what the
 * message says and what the lists show agree (Equoria-sriba). A request that never got
 * an answer changes nothing, and reading then could replace the page with an error.
 */
function refreshAfterRefusal(queryClient: QueryClient, error: ApiError) {
  if (![400, 404, 409].includes(error.statusCode)) return;
  void queryClient.invalidateQueries({ queryKey: trainerKeys.all });
  void queryClient.invalidateQueries({ queryKey: ['horses'] });
}

export function useHireTrainer() {
  const queryClient = useQueryClient();

  return useMutation<
    { trainer: TrainerEntry; cost: number },
    ApiError,
    { marketplaceId: string; horseId?: number }
  >({
    mutationKey: trainerKeys.hire(),
    mutationFn: ({ marketplaceId, horseId }) => trainersApi.hireTrainer(marketplaceId, horseId),
    onSuccess: async (_result, { marketplaceId }) => {
      await takeFromList<TrainerMarketplaceData>(queryClient, trainerKeys.marketplace(), (old) => ({
        ...old,
        trainers: old.trainers.filter((trainer) => trainer.marketplaceId !== marketplaceId),
      }));
      dropOldAssignmentReads(queryClient);
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      refreshWhoCanTrain(queryClient);
      invalidateStaffFamiliarity(queryClient);
    },
    // Reads the lists again; the refusal shows beside the button that failed (q173).
    onError: (error) => refreshAfterRefusal(queryClient, error),
  });
}

export function useRefreshTrainerMarketplace() {
  const queryClient = useQueryClient();

  // The variable is the fee the pressed button showed; none for a free refresh.
  return useMutation<TrainerMarketplaceData, ApiError, number | undefined>({
    mutationKey: trainerKeys.refresh(),
    mutationFn: (price) => trainersApi.refreshMarketplace(price !== undefined, price),
    onSuccess: async () => {
      // A paid refresh spends EQ: refresh the live balance (nav + Bank) — Equoria-7rh8m
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      // The Refresh button stays busy until the new list, or its failure, is on screen:
      // a second press in between would pay again for nothing (Equoria-k47sw).
      await queryClient.invalidateQueries({ queryKey: trainerKeys.marketplace() });
    },
    onError: (error) => showChangedRefreshFee(queryClient, trainerKeys.marketplace(), error),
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
      dropOldAssignmentReads(queryClient);
      queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      refreshWhoCanTrain(queryClient);
      invalidateStaffFamiliarity(queryClient);
    },
    // onError only reads the lists again. NO message here on purpose: each consumer
    // (MyTrainersDashboard's horse picker, TrainerPage's assign dialog) shows the
    // refusal beside the control that failed (owner ruling q173: no pop-ups;
    // doctrine §2: one feedback per mutation). Old contract: a floating toast
    // (Equoria-u96fm).
    onError: (error) => refreshAfterRefusal(queryClient, error),
  });
}

export function useDeleteTrainerAssignment() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, ApiError, number>({
    mutationFn: (assignmentId) => trainersApi.deleteAssignment(assignmentId),
    onSuccess: () => {
      dropOldAssignmentReads(queryClient);
      queryClient.invalidateQueries({ queryKey: trainerKeys.assignments() });
      refreshWhoCanTrain(queryClient);
      invalidateStaffFamiliarity(queryClient);
    },
    // onError only reads the lists again. NO message here on purpose:
    // MyTrainersDashboard shows a failed unassign beside the assignment it was for
    // (owner ruling q173: no pop-ups). Old contract: a floating toast (Equoria-u96fm).
    onError: (error) => refreshAfterRefusal(queryClient, error),
  });
}

export function useDismissTrainer() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, ApiError, number>({
    mutationFn: (trainerId) => trainersApi.dismissTrainer(trainerId),
    onSuccess: () => {
      dropOldAssignmentReads(queryClient);
      queryClient.invalidateQueries({ queryKey: trainerKeys.all });
      refreshWhoCanTrain(queryClient);
    },
  });
}
