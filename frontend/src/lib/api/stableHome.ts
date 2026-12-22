/**
 * Stable Home API client (Equoria-7ho8q.4; the read is Equoria-7ho8q.3).
 *
 * Path registry:
 *   GET /api/v1/stable-home → StableHome
 */

import { apiClient } from '../http/apiClient.js';

/** One stall opening: a standout from last night, or a resident with no rank. */
export interface StableHomeOpening {
  id: number;
  name: string;
  sex: string | null;
  age: number;
  breed: string | null;
  imageUrl: string | null;
  rank: number | null;
  points: number | null;
}

export interface StableHome {
  openings: StableHomeOpening[];
  /** The player's mares that can be bred tonight: the slate's Breedable Mares. */
  breedableMareIds: number[];
}

export const stableHomeApi = {
  get: () => apiClient.get<StableHome>('/api/v1/stable-home'),
};
