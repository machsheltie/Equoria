/**
 * Friends API client (Equoria-korit.2).
 *
 *   GET    /api/v1/friends                     → my friends and my requests, both ways
 *   POST   /api/v1/friends/:username/ask       → { username, askedAt }, or { username, since }
 *                                                when they had asked me already
 *   POST   /api/v1/friends/:username/accept    → { username, since }
 *   POST   /api/v1/friends/:username/decline   → { username }
 *   POST   /api/v1/friends/:username/withdraw  → { username }
 *   DELETE /api/v1/friends/:username           → { username }
 *
 * `sent` holds every request of mine that has had no yes. The server never says that one was
 * turned down, so nothing here may claim to know.
 */

import { apiClient } from '../http/apiClient.js';

export interface Friend {
  username: string;
  since: string;
}

export interface FriendRequest {
  username: string;
  askedAt: string;
}

export interface FriendLists {
  /** By name. */
  friends: Friend[];
  /** Waiting for my answer, newest first. */
  received: FriendRequest[];
  /** Made by me, newest first. */
  sent: FriendRequest[];
}

export type FriendAction = 'ask' | 'accept' | 'decline' | 'withdraw' | 'remove';

/** What an action answers: `since` when we are friends now, `askedAt` when my request waits. */
export interface FriendAnswer {
  username: string;
  since?: string;
  askedAt?: string;
}

const friendsPath = '/api/v1/friends';

export const friendsApi = {
  list: () => apiClient.get<FriendLists>(friendsPath),

  act: (action: FriendAction, username: string) => {
    const player = `${friendsPath}/${encodeURIComponent(username)}`;
    return action === 'remove'
      ? apiClient.delete<FriendAnswer>(player)
      : apiClient.post<FriendAnswer>(`${player}/${action}`);
  },
};
