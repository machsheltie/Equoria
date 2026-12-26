/**
 * The friend line under another player's name on their profile (Equoria-korit.2): what is between
 * the two of you, and the one or two things you can do about it. The only place to ask.
 *
 * A request the other player turned down is not told apart from one still waiting: the server
 * does not say, and this line must not hint (Q-DESK-1030 A).
 */

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { friendsKey, useFriends } from '@/hooks/api/useFriends';
import type { FriendAction, FriendLists } from '@/lib/api/friends';
import { FriendActions, focusIsLoose } from './FriendActions';
import { doneWords, friendDay } from './friendWords';
import '@/styles/friends.css';

/** What stands between you and this player, in words, and what you can do. */
function standing(
  { friends, received, sent }: FriendLists,
  username: string
): { words: string; offers: FriendAction[] } | null {
  const isThem = (entry: { username: string }) => entry.username === username;
  const friend = friends.find(isThem);
  if (friend) return { words: `Friends since ${friendDay(friend.since)}.`, offers: ['remove'] };
  if (received.some(isThem)) {
    return { words: `${username} asked to be friends.`, offers: ['accept', 'decline'] };
  }
  const mine = sent.find(isThem);
  if (mine) {
    return {
      words: `You asked ${username} on ${friendDay(mine.askedAt)}.`,
      offers: ['withdraw'],
    };
  }
  return null;
}

export function FriendLine({ username }: { username: string }) {
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useFriends();
  const [done, setDone] = useState<FriendAction | null>(null);
  const line = useRef<HTMLDivElement>(null);
  const changedAt = useRef(-Infinity);
  const failed = data === undefined && isError;
  const between = data ? standing(data, username) : null;

  // The button just pressed is going: keep a keyboard player on the line. Once, at the press,
  // and without scrolling: a later change to the lists must not pull the page back here.
  const settle = (action: FriendAction) => {
    if (focusIsLoose() || line.current?.contains(document.activeElement)) {
      line.current?.focus({ preventScroll: true });
    }
    setDone(action);
  };

  let words = '';
  if (failed) words = 'Friends are unavailable right now.';
  else if (between) words = between.words;
  // A yes or an ask has its own words above, as soon as the lists have it.
  else if (done && done !== 'ask' && done !== 'accept') words = doneWords[done](username);

  return (
    <div
      ref={line}
      className="friend-line"
      role="group"
      aria-label={`You and ${username}`}
      tabIndex={-1}
    >
      <p className="friend-line__words" role="status">
        {words}
      </p>
      {failed && (
        <div className="friend-actions">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              line.current?.focus();
              void refetch();
            }}
          >
            Try Again
          </Button>
        </div>
      )}
      {data && (
        <FriendActions
          username={username}
          offers={between?.offers ?? ['ask']}
          changedAt={changedAt}
          onDone={settle}
          onRefused={() => void queryClient.invalidateQueries({ queryKey: friendsKey })}
          fallback={line}
        />
      )}
    </div>
  );
}
