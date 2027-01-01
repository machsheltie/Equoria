/**
 * A read under way may have been asked before a change, and its late answer would put
 * the earlier state back (Equoria-xrbw9, Equoria-kf1bx).
 */

import type { QueryClient, QueryKey } from '@tanstack/react-query';

export function isBeingRead(queryClient: QueryClient, queryKey: QueryKey) {
  return (queryClient.getQueryState(queryKey)?.fetchStatus ?? 'idle') !== 'idle';
}

/**
 * Reads again now, in place of any read under way, whose late answer is dropped. Stopped
 * here because a refetch alone waits for a first read. Silent, so that what the page holds
 * stays as it is, a 404 included, until the new read answers.
 */
export function readAgain(queryClient: QueryClient, queryKey: QueryKey) {
  const query = { queryKey, exact: true };
  void queryClient.cancelQueries(query, { revert: false, silent: true });
  void queryClient.refetchQueries(query);
}
