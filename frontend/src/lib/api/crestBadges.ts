/**
 * Crest badge reads (Equoria-rxkkf; owner ruling Q-DESK-566 A): the small crest beside a
 * player's name on the Hall of Fame, the leaderboards and a settled show's results.
 *
 *   GET /api/v1/crest-badges/players?userIds=a,b   -> { crests: { [userId]: crest | null } }
 *   GET /api/v1/crest-badges/show/:showId          -> { crests: { [resultId]: { entrantName, crest } } }
 *   GET /api/v1/crest-badges/hall-of-fame          -> { crests: { [horseId]: { ownerName, crest } } }
 *
 * A null crest means "draw nothing". The server owns every art path and label.
 */

import { apiClient } from '../http/apiClient.js';
import type { StoredCrest } from './crest';

export interface NamedCrest {
  /** The player's name as the server knew it for that crest; a badge is drawn only beside the same name. */
  entrantName?: string | null;
  ownerName?: string | null;
  crest: StoredCrest | null;
}

export interface PlayerCrests {
  crests: Record<string, StoredCrest | null>;
}

export interface NamedCrests {
  crests: Record<string, NamedCrest>;
}

/** The server refuses a request that is not 1 to 100 canonical lowercase UUIDs. */
const canonicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const maxBadgePlayers = 100;

/** The distinct, well-formed ids for one request (at most 100, sorted so the cache key is stable). */
export function badgeUserIds(ids: ReadonlyArray<string | null | undefined>): string[] {
  const valid = ids.filter((id): id is string => typeof id === 'string' && canonicalUuid.test(id));
  return [...new Set(valid)].sort().slice(0, maxBadgePlayers);
}

export const crestBadgesApi = {
  players: (userIds: string[]) =>
    apiClient.get<PlayerCrests>(`/api/v1/crest-badges/players?userIds=${userIds.join(',')}`),
  show: (showId: number) => apiClient.get<NamedCrests>(`/api/v1/crest-badges/show/${showId}`),
  hallOfFame: () => apiClient.get<NamedCrests>('/api/v1/crest-badges/hall-of-fame'),
};
