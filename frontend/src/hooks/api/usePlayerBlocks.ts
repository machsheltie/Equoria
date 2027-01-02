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
import { playerBlocksApi, type BlockedPlayer, type PlayerBlockKind } from '@/lib/api/playerBlocks';
import { answerInTime } from '@/lib/http/answerInTime';

export const playerBlocksKey = ['player-blocks'] as const;

export function usePlayerBlocks(enabled = true) {
  return useQuery({
    queryKey: playerBlocksKey,
    queryFn: () => playerBlocksApi.list(),
    enabled,
    staleTime: 60_000,
  });
}

/** Returns the new read of the list itself. */
function refreshAfterChange(queryClient: QueryClient) {
  const list = queryClient.invalidateQueries({ queryKey: playerBlocksKey });
  queryClient.invalidateQueries({ queryKey: ['forum'] });
  queryClient.invalidateQueries({ queryKey: ['community', 'activity'] });
  queryClient.invalidateQueries({ queryKey: ['messages'] });
  queryClient.invalidateQueries({ queryKey: ['friends'] });
  return list;
}

export function useSetPlayerBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, kind }: { userId: string; kind: PlayerBlockKind }) =>
      playerBlocksApi.set(userId, kind),
    onSuccess: () => void refreshAfterChange(queryClient),
  });
}

export function useClearPlayerBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => playerBlocksApi.clear(userId),
    // Stays pending until the list is read again: until then the row and its button are still
    // there to be pressed (Equoria-r4j5y). A read that never answers is waited for no longer
    // than any other answer.
    onSuccess: async (_answer, userId) => {
      const [read] = await Promise.allSettled([
        answerInTime(() => refreshAfterChange(queryClient)),
      ]);
      if (read.status === 'fulfilled') return;
      // The server has answered the change, so the list held here no longer names the player.
      queryClient.setQueryData<{ players: BlockedPlayer[] }>(
        playerBlocksKey,
        (list) => list && { players: list.players.filter((player) => player.userId !== userId) }
      );
    },
  });
}
