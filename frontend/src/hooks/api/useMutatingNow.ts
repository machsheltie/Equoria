/**
 * What is running now, read from the mutation cache itself (Equoria-pwx0m).
 *
 * TanStack's useIsMutating and useMutationState count once at the first render and count
 * again only on a later change to the cache. An action that settles after that render and
 * before the component starts listening is never counted out, so a page left and opened
 * again kept its buttons waiting. Here the answer is read on every look, the way TanStack's
 * own useIsFetching does it.
 *
 * The cache tells its listeners on a later tick. An action can start and be gone by then,
 * and the answer looks unchanged although what the page shows is not: a sign-in that ended
 * meanwhile emptied the cache, and a query reads anew only when its component is drawn. So
 * every change of the answer also draws the component once more, as TanStack's hooks do.
 */

import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from 'react';
import { notifyManager, useQueryClient } from '@tanstack/react-query';
import type { MutationKey, QueryClient } from '@tanstack/react-query';

/** `read` must give a string or a boolean, so that an unchanged answer compares as equal. */
export function useMutationCacheNow<T extends string | boolean>(
  read: (client: QueryClient) => T
): T {
  const queryClient = useQueryClient();
  const [, drawAgain] = useReducer((times: number) => times + 1, 0);
  const latestRead = useRef(read);
  useEffect(() => {
    latestRead.current = read;
  });
  const subscribe = useCallback(
    (onChange: () => void) => {
      let heard = latestRead.current(queryClient);
      return queryClient.getMutationCache().subscribe(() => {
        const now = latestRead.current(queryClient);
        if (now !== heard) {
          heard = now;
          notifyManager.schedule(drawAgain);
        }
        notifyManager.schedule(onChange);
      });
    },
    [queryClient]
  );
  return useSyncExternalStore(subscribe, () => read(queryClient));
}

/** Whether anything under `mutationKey` is still running, wherever it was started. */
export function useIsMutatingNow(mutationKey: MutationKey): boolean {
  return useMutationCacheNow((client) => client.isMutating({ mutationKey }) > 0);
}
