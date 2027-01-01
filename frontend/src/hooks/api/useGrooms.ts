/**
 * Groom Management API Hooks
 *
 * Centralized hooks for groom-related API calls:
 * - List user's grooms
 * - Groom assignments
 * - Groom marketplace
 * - Hire and assign grooms
 * - Salary summaries
 */

import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  groomsApi,
  ApiError,
  Groom,
  GroomAssignment,
  GroomAssignmentLogEntry,
  GroomProfile,
  MarketplaceData,
  SalarySummary,
} from '@/lib/api-client';
import { isAnswerLost } from '@/lib/http/answerInTime';
import { isRefusal } from '@/lib/http/conflict';
import { takeFromList } from './takeFromList';
import { nextActionsKeys } from './useNextActions';

// Query Keys
export const groomKeys = {
  all: ['grooms'] as const,
  user: (userId: string | number) => [...groomKeys.all, 'user', userId] as const,
  assignments: () => [...groomKeys.all, 'assignments'] as const,
  assignmentsForHorse: (horseId: number) => [...groomKeys.assignments(), 'horse', horseId] as const,
  salaries: () => [...groomKeys.all, 'salaries'] as const,
  marketplace: () => [...groomKeys.all, 'marketplace'] as const,
  // Mutation keys: one payment at a time (Equoria-4ixyu.2). A hire of either kind shares one.
  hire: () => [...groomKeys.all, 'hire'] as const,
  refresh: () => [...groomKeys.all, 'refresh'] as const,
  // Equoria-cbkw
  profile: (groomId: number) => [...groomKeys.all, 'profile', groomId] as const,
  assignmentLogs: (groomId: number) => [...groomKeys.all, 'assignment-logs', groomId] as const,
  // Equoria-hwboq: the groom limit and working-groom count (q285).
};

// Hooks
export function useUserGrooms(userId: string | number) {
  return useQuery<Groom[], ApiError>({
    queryKey: groomKeys.user(userId),
    queryFn: () => groomsApi.getUserGrooms(userId),
    enabled: Boolean(userId),
    staleTime: 2 * 60 * 1000, // 2 minutes
    // Owner ruling 2026-10-23 (Equoria-i2xxj): an offline read ends in the
    // Manage tab's error with Try Again. The default networkMode 'online'
    // paused it, and the paused tab fell through to a false "none hired".
    networkMode: 'always',
  });
}

export function useGroomAssignments() {
  return useQuery<GroomAssignment[], ApiError>({
    queryKey: groomKeys.assignments(),
    queryFn: groomsApi.getAssignments,
    staleTime: 60 * 1000, // 1 minute
    // Owner ruling 2026-10-23 (Equoria-i2xxj): an offline read ends in the
    // Manage tab's error with Try Again. The default networkMode 'online'
    // paused it, and the paused tab fell through to a false "none hired".
    networkMode: 'always',
  });
}

export function useGroomSalaries() {
  return useQuery<SalarySummary, ApiError>({
    queryKey: groomKeys.salaries(),
    queryFn: groomsApi.getSalaryCost,
    staleTime: 5 * 60 * 1000, // 5 minutes
    // Owner ruling 2026-10-23 (Equoria-i2xxj): an offline read ends in the
    // Manage tab's error with Try Again. The default networkMode 'online'
    // paused it, and the paused tab fell through to a false "none hired".
    networkMode: 'always',
  });
}

export function useGroomMarketplace(options: { enabled?: boolean } = {}) {
  return useQuery<MarketplaceData, ApiError>({
    queryKey: groomKeys.marketplace(),
    queryFn: groomsApi.getMarketplace,
    staleTime: 60 * 1000, // 1 minute
    ...options,
  });
}

export function useHireGroom() {
  const queryClient = useQueryClient();

  return useMutation<{ groom: Groom; cost: number; remainingMoney: number }, ApiError, string>({
    mutationKey: groomKeys.hire(),
    mutationFn: (marketplaceId) => groomsApi.hireGroom(marketplaceId),
    onSuccess: async (_result, marketplaceId) => {
      await takeFromList<MarketplaceData>(queryClient, groomKeys.marketplace(), (old) => ({
        ...old,
        grooms: old.grooms.filter((groom) => groom.marketplaceId !== marketplaceId),
      }));
      queryClient.invalidateQueries({ queryKey: groomKeys.all });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    // Equoria-dosig — NO hook onError here on purpose. The sole consumer
    // (GroomList's hire dialog) shows the refusal at the call site as an
    // InlineError that names the exact reason (roster full vs. balance short),
    // and doctrine §2 mandates exactly ONE feedback per mutation (hook OR call
    // site, not both). The earlier hook toast (Equoria-mljz9) said only "could
    // not hire" and would double the feedback.
  });
}

export function useRefreshMarketplace() {
  const queryClient = useQueryClient();

  return useMutation<MarketplaceData, ApiError, boolean | undefined>({
    mutationKey: groomKeys.refresh(),
    mutationFn: (force) => groomsApi.refreshMarketplace(force),
    onSuccess: async () => {
      // A paid refresh spends EQ: refresh the live balance (nav + Bank) — Equoria-7rh8m
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      // The Refresh button stays busy until the new list, or its failure, is on screen:
      // a second press in between would pay again for nothing (Equoria-srgmd).
      await queryClient.invalidateQueries({ queryKey: groomKeys.marketplace() });
    },
    // NO hook onError on purpose: GroomList shows a refused refresh beside the
    // refresh button (owner ruling q161: errors show next to the button that
    // failed, in plain words). Old contract: a floating toast (Equoria-mljz9).
  });
}

/**
 * What reads who looks after which horse. Read again after an assign or unassign that was
 * done, and after a refused assign: the server holds something else than the page
 * (Equoria-oiwo1). Not when no answer came: reads that fail too would replace the Groom
 * Quarters page, and with it the reason.
 */
function readGroomCareAgain(queryClient: QueryClient) {
  // The assignments, and the groom list with each groom's places.
  void queryClient.invalidateQueries({ queryKey: groomKeys.all });
  // The horse's own page reads its groom from its care status, under ['horses', id]: going
  // straight back must not say "No groom assigned" (Equoria-hxt2t), nor name one who was
  // taken off (Equoria-1uuih). So do the stable list's care counts and every horse's staff
  // familiarity.
  void queryClient.invalidateQueries({ queryKey: ['horses'] });
  void queryClient.invalidateQueries({ queryKey: nextActionsKeys.all });
}

export function useAssignGroom() {
  const queryClient = useQueryClient();

  return useMutation<
    { success: boolean },
    ApiError,
    {
      groomId: number;
      horseId: number;
      replacePrimary?: boolean;
    }
  >({
    mutationFn: (data) => groomsApi.assignGroom(data),
    onSuccess: () => readGroomCareAgain(queryClient),
    // No feedback here (below), only the refresh: a refused assign can mean stale places.
    // 408 is a lost answer, not a refusal.
    onError: (error) => {
      if (isRefusal(error) && !isAnswerLost(error)) readGroomCareAgain(queryClient);
    },
    // Equoria-mljz9 — NO feedback from the hook on purpose. The sole consumer
    // (AssignGroomModal) already surfaces assign failures at the call site via
    // its own onError → inline error, and doctrine §2 mandates exactly ONE
    // feedback per mutation (hook OR call site, not both). Adding a hook toast
    // would double the feedback. (The modal maps the error through userMessageFor,
    // so no server text reaches the player — Equoria-eivq9.)
  });
}

// Equoria-w1vq — the groom's revealed likes and dislikes for one horse (Q-DESK-517 B)
export type SynergyPreview = Awaited<ReturnType<typeof groomsApi.getSynergy>>;

export function useGroomHorseSynergy(groomId: number | null, horseId: number | null) {
  return useQuery<SynergyPreview, ApiError>({
    queryKey: ['groom-horse-synergy', groomId, horseId],
    queryFn: () => groomsApi.getSynergy(groomId as number, horseId as number),
    enabled: Boolean(groomId) && Boolean(horseId),
    staleTime: 5 * 60 * 1000, // 5 minutes — reveals come only with a star level-up
    gcTime: 30 * 60 * 1000,
  });
}

// Equoria-cbkw — GroomAssignmentLog history from
// GET /api/v1/grooms/:id/assignment-logs. Backend wraps in { success, logs }.
export function useGroomAssignmentLogs(
  groomId: number | null,
  options: { enabled?: boolean } = {}
) {
  return useQuery<GroomAssignmentLogEntry[], ApiError>({
    queryKey: groomKeys.assignmentLogs(groomId as number),
    queryFn: async () => {
      const res = await groomsApi.getAssignmentLogs(groomId as number);
      return res.logs ?? [];
    },
    enabled: Boolean(groomId) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000,
  });
}

// Equoria-xlw03 — the groom's profile from GET /grooms/:id/profile, read for its
// growth: level, personality and only the revealed hidden items (owner rulings
// 2026-10-28, q160).
export function useGroomProfile(groomId: number | null, options: { enabled?: boolean } = {}) {
  return useQuery<GroomProfile, ApiError>({
    queryKey: groomKeys.profile(groomId as number),
    queryFn: async () => (await groomsApi.getProfile(groomId as number)).groom,
    enabled: Boolean(groomId) && (options.enabled ?? true),
    staleTime: 2 * 60 * 1000,
  });
}

/**
 * Release one groom to the hiring pool, any time (q285, q299): one click, no
 * confirmation, no receipt. Everything under the groom prefix refreshes (roster,
 * assignments, weekly fees and the pool, where the groom now waits). A refusal is shown
 * on the card.
 */
export function useReleaseGroom() {
  const queryClient = useQueryClient();
  return useMutation<{ groomId: number }, ApiError, number>({
    mutationFn: (groomId) => groomsApi.releaseGroom(groomId),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: groomKeys.all });
    },
  });
}

export function useDeleteAssignment() {
  const queryClient = useQueryClient();

  return useMutation<{ success: boolean }, ApiError, number>({
    mutationFn: (assignmentId) => groomsApi.deleteAssignment(assignmentId),
    onSuccess: () => readGroomCareAgain(queryClient),
    // NO hook onError on purpose: MyGroomsDashboard shows a failed unassign
    // beside the assignment it was for (owner ruling q173: no pop-ups; doctrine
    // §2: one feedback per mutation). Old contract: a floating toast.
  });
}
