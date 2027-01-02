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

/** How often each player has been blocked or muted from here, so a late removal spares them. */
const timesSet = new WeakMap<QueryClient, Map<string, number>>();
const setsOf = (queryClient: QueryClient, userId: string) =>
  timesSet.get(queryClient)?.get(userId) ?? 0;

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
    mutationFn: ({ userId, kind }: { userId: string; kind: PlayerBlockKind; username?: string }) =>
      playerBlocksApi.set(userId, kind),
    onSuccess: (_answer, { userId, kind, username }) => {
      const sets = timesSet.get(queryClient) ?? new Map<string, number>();
      timesSet.set(queryClient, sets.set(userId, setsOf(queryClient, userId) + 1));
      // The server has answered, so the list held here says so even if no read does.
      queryClient.setQueryData<{ players: BlockedPlayer[] }>(playerBlocksKey, (list) => {
        if (!list) return list;
        const held = list.players.find((player) => player.userId === userId);
        const name = username ?? held?.username;
        if (name === undefined) return list;
        const since = held?.since ?? new Date().toISOString();
        const now = { userId, username: name, kind, since };
        return {
          players: held
            ? list.players.map((player) => (player === held ? now : player))
            : [...list.players, now],
        };
      });
      void refreshAfterChange(queryClient);
    },
  });
}

export function useClearPlayerBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => playerBlocksApi.clear(userId),
    // Stays pending until the list is read again: until then the row and its button are still
    // there to be pressed (Equoria-r4j5y). A read that never answers is waited for no longer
    // than any other answer.
    onMutate: (userId) => ({ sets: setsOf(queryClient, userId) }),
    onSuccess: async (_answer, userId, pressed) => {
      const [read] = await Promise.allSettled([
        answerInTime(() => refreshAfterChange(queryClient)),
      ]);
      if (read.status === 'fulfilled' || setsOf(queryClient, userId) !== pressed?.sets) return;
      // The server has answered the change, so the list held here no longer names the player.
      queryClient.setQueryData<{ players: BlockedPlayer[] }>(
        playerBlocksKey,
        (list) => list && { players: list.players.filter((player) => player.userId !== userId) }
      );
    },
  });
}
