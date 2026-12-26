/** What the friend line and the friends register say (Equoria-korit.2). */

import type { FriendAction } from '@/lib/api/friends';
import { formatDate } from '@/lib/formatDate';
import { gameDateKey } from '@/lib/gameTime';
import type { ApiError } from '@/lib/http/types';
import { userMessageFor } from '@/lib/http/userMessage';

const dayAndMonth: Intl.DateTimeFormatOptions = { month: 'long', day: 'numeric' };

/** "December 3", with the year when it is not this one. */
export function friendDay(date: string): string {
  const thisYear = gameDateKey(date).slice(0, 4) === gameDateKey(new Date()).slice(0, 4);
  return formatDate(date, thisYear ? dayAndMonth : { ...dayAndMonth, year: 'numeric' });
}

/** What just happened, once it has. */
export const doneWords: Record<FriendAction, (_username: string) => string> = {
  ask: (username) => `You asked ${username} to be friends.`,
  accept: (username) => `You and ${username} are friends.`,
  decline: (username) => `You turned down ${username}’s request.`,
  withdraw: (username) => `You took back your request to ${username}.`,
  remove: (username) => `${username} is no longer on your friends list.`,
};

const refusals: Record<string, string> = {
  friendPlayer: 'That player could not be found.',
  friendSelf: 'You cannot add yourself.',
  friendBlockedByOther: 'This player isn’t taking your friend requests.',
  friendYouBlocked: 'You have blocked this player. Unblock them to ask.',
  friendAlready: 'You are already friends.',
  friendRequestGone: 'That request is no longer waiting.',
  friendAsksFull: 'You have 20 requests waiting. Withdraw one, or wait for an answer.',
  friendListFull: 'Your friends list is full.',
  friendOtherListFull: 'This player’s friends list is full.',
};

/** Why an action failed: the server's refusal in the page's own words, or what went wrong. */
export function refusalWords(error: ApiError): string {
  if (error.code === 'friendAskWait') {
    return error.canAskAt
      ? `You can ask this player again on ${formatDate(error.canAskAt, dayAndMonth)}.`
      : 'It is too soon to ask this player again.';
  }
  return refusals[error.code ?? ''] ?? userMessageFor(error).message;
}

/** Refusals that pressing the same button again cannot change. */
export const finalRefusals = new Set([
  'friendPlayer',
  'friendSelf',
  'friendAlready',
  'friendAskWait',
  'friendRequestGone',
]);
