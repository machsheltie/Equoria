/**
 * useOnboarding hook
 *
 * Mutations for the 10-step guided onboarding tour.
 *   - useAdvanceOnboarding()   → mutation() — increments onboardingStep, completes at step 10
 *   - useCompleteOnboarding()  → mutation() — immediately marks onboarding done (skip)
 *   - useMarkWelcomeSeen()     → mutation() — records the one-time welcome note as seen
 */

import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { authApi } from '@/lib/api-client';
import type { User } from '@/hooks/useAuth';
import { commitProfile } from '@/lib/utils/profileCache';

/**
 * Put what the server just confirmed into the cached profile, so the page need not read
 * the whole profile again to learn it (Equoria-gjkrh). It is read again when nothing is
 * cached, or when a read already on its way may be from before the change. The cached
 * user is patched, never replaced.
 */
function noteOnProfile(queryClient: QueryClient, change: Partial<User>) {
  const cached = queryClient.getQueryData<{ user: User }>(['profile']);
  if (queryClient.isFetching({ queryKey: ['profile'], exact: true }) > 0) {
    return commitProfile(queryClient, change);
  }
  if (!cached?.user) return queryClient.invalidateQueries({ queryKey: ['profile'] });
  queryClient.setQueryData(['profile'], { ...cached, user: { ...cached.user, ...change } });
}

/** Advance to the next onboarding step. Sets completedOnboarding: true at step 10. */
export function useAdvanceOnboarding() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.advanceOnboarding(),
    onSuccess: () => {
      // Refresh profile so OnboardingSpotlight re-reads onboardingStep / completedOnboarding
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

/** Immediately mark onboarding as complete (used for "Skip tutorial" action). */
export function useCompleteOnboarding() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.completeOnboarding(),
    onSuccess: async () => {
      await noteOnProfile(queryClient, { completedOnboarding: true });
    },
  });
}

/**
 * Record that the player has seen the one-time welcome note (Equoria-kd2dd).
 *
 * The cached profile is patched with what the server confirmed, so the note cannot flash
 * back, nor a tour start that she ended in another tab. Nothing is patched when the request
 * fails: the note then stays up and says so.
 */
export function useMarkWelcomeSeen() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => authApi.markWelcomeSeen(),
    onSuccess: async (recorded) => {
      await noteOnProfile(queryClient, { ...recorded, welcomeSeen: true });
    },
  });
}
