/**
 * What is running now, read from the mutation cache itself (Equoria-pwx0m).
 *
 * TanStack's useIsMutating and useMutationState count once at the first render and count
 * again only on a later change to the cache. An action that settles after that render and
 * before the component starts listening is never counted out, so a page left and opened
 * again kept its buttons waiting. Here the answer is read on every look, the way TanStack's
 * own useIsFetching does it.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import type { MutationKey, QueryClient } from '@tanstack/react-query';

/** `read` must give a string or a boolean, so that an unchanged answer compares as equal. */
export function useMutationCacheNow<T extends string | boolean>(
  read: (client: QueryClient) => T
): T {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) =>
      queryClient.getMutationCache().subscribe(notifyManager.batchCalls(onChange)),
    [queryClient]
  );
  return useSyncExternalStore(subscribe, () => read(queryClient));
}

/** Whether anything under `mutationKey` is still running, wherever it was started. */
export function useIsMutatingNow(mutationKey: MutationKey): boolean {
  return useMutationCacheNow((client) => client.isMutating({ mutationKey }) > 0);
}
