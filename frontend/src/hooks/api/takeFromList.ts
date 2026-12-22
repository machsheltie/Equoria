import type { QueryClient } from '@tanstack/react-query';

/**
 * A hired person leaves the lists on screen at once: the reload is not waited for, and
 * their Hire button must not stay, even when the reload fails (Equoria-srgmd,
 * Equoria-pmaaa). A read already on its way is stopped first, so its older answer cannot
 * put them back.
 */
export async function takeFromList<T>(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  without: (_old: T) => T
) {
  await queryClient.cancelQueries({ queryKey });
  queryClient.setQueriesData<T>({ queryKey }, (old) => (old ? without(old) : old));
}
