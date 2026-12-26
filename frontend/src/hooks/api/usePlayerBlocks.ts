/**
 * usePlayerBlocks hooks (Equoria-10fyr, owner ruling BF-09B-10).
 *
 *   - usePlayerBlocks()        → the players I blocked or muted
 *   - useSetPlayerBlock()      → mutation({ userId, kind })
 *   - useClearPlayerBlock()    → mutation(userId)
 *
 * A change refetches the list, the forum (posts by that player appear or vanish),
 * the Community hub's news of new threads, the message boxes, and the friends list (a
 * block ends a friendship and any request, Equoria-korit.1).
 */

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { playerBlocksApi, type PlayerBlockKind } from '@/lib/api/playerBlocks';

export const playerBlocksKey = ['player-blocks'] as const;

export function usePlayerBlocks(enabled = true) {
  return useQuery({
    queryKey: playerBlocksKey,
    queryFn: () => playerBlocksApi.list(),
    enabled,
    staleTime: 60_000,
  });
}

function refreshAfterChange(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: playerBlocksKey });
  queryClient.invalidateQueries({ queryKey: ['forum'] });
  queryClient.invalidateQueries({ queryKey: ['community', 'activity'] });
  queryClient.invalidateQueries({ queryKey: ['messages'] });
  queryClient.invalidateQueries({ queryKey: ['friends'] });
}

export function useSetPlayerBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, kind }: { userId: string; kind: PlayerBlockKind }) =>
      playerBlocksApi.set(userId, kind),
    onSuccess: () => refreshAfterChange(queryClient),
  });
}

export function useClearPlayerBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => playerBlocksApi.clear(userId),
    onSuccess: () => refreshAfterChange(queryClient),
  });
}
