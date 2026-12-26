/**
 * Friends hooks (Equoria-korit.2).
 *
 *   - useFriends()                    → my friends and my requests, both ways
 *   - useFriendAction(username, done) → mutation(action) on one player
 *
 * An action puts the server's answer into the lists at once and then reads them again.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  friendsApi,
  type FriendAction,
  type FriendAnswer,
  type FriendLists,
} from '@/lib/api/friends';
import type { ApiError } from '@/lib/http/types';

export const friendsKey = ['friends'] as const;

export function useFriends() {
  return useQuery({
    queryKey: friendsKey,
    queryFn: () => friendsApi.list(),
    staleTime: 60_000,
  });
}

/** The lists once the server has answered: the player is on the one list the answer names. */
function withAnswer(lists: FriendLists, { username, since, askedAt }: FriendAnswer): FriendLists {
  const isOther = (entry: { username: string }) => entry.username !== username;
  const friends = lists.friends.filter(isOther);
  const sent = lists.sent.filter(isOther);
  return {
    friends: since
      ? [...friends, { username, since }].sort((one, other) =>
          one.username.localeCompare(other.username, 'en')
        )
      : friends,
    received: lists.received.filter(isOther),
    sent: askedAt ? [{ username, askedAt }, ...sent] : sent,
  };
}

/** `onDone` runs before the lists change, while the player's line is still on the page. */
export function useFriendAction(username: string, onDone: (_action: FriendAction) => void) {
  const queryClient = useQueryClient();
  return useMutation<FriendAnswer, ApiError, FriendAction>({
    mutationFn: (action) => friendsApi.act(action, username),
    onSuccess: (answer, action) => {
      onDone(action);
      queryClient.setQueryData<FriendLists>(
        friendsKey,
        (lists) => lists && withAnswer(lists, answer)
      );
      void queryClient.invalidateQueries({ queryKey: friendsKey });
    },
  });
}
