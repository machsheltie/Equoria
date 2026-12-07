/**
 * Player blocks and mutes API client (Equoria-10fyr, owner ruling BF-09B-10).
 *
 *   GET    /api/v1/player-blocks          → { players: BlockedPlayer[] }
 *   PUT    /api/v1/player-blocks/:userId  { kind } → { userId, kind }
 *   DELETE /api/v1/player-blocks/:userId  → { userId, kind: null }
 *
 * Mute hides a player's forum threads and posts from you. Block does that too and
 * stops their new messages reaching you. They are never told.
 */

import { apiClient } from '../http/apiClient.js';

/**
 * Stored values; players see the words in components/community/PlayerSafetyControls.tsx
 * and pages/settings/BlockedPlayersSection.tsx.
 */
export type PlayerBlockKind = 'block' | 'mute';

export interface BlockedPlayer {
  userId: string;
  username: string;
  kind: PlayerBlockKind;
  since: string;
}

export const playerBlocksApi = {
  list: () => apiClient.get<{ players: BlockedPlayer[] }>('/api/v1/player-blocks'),

  set: (userId: string, kind: PlayerBlockKind) =>
    apiClient.put<{ userId: string; kind: PlayerBlockKind }>(
      `/api/v1/player-blocks/${encodeURIComponent(userId)}`,
      { kind }
    ),

  clear: (userId: string) =>
    apiClient.delete<{ userId: string; kind: null }>(
      `/api/v1/player-blocks/${encodeURIComponent(userId)}`
    ),
};
