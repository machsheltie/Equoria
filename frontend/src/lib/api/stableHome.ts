/**
 * Stable Home API client (Equoria-7ho8q.4; the read is Equoria-7ho8q.3, its entered shows
 * Equoria-7ho8q.6.2).
 *
 * Path registry:
 *   GET /api/v1/stable-home → StableHome
 */

import { apiClient } from '../http/apiClient.js';

/** A show still to run that the player has entered. */
export interface StableHomeEnteredShow {
  showId: number;
  name: string;
  /** As the player reads it: the discipline, or "Conformation Show" or "Parade". */
  discipline: string;
  showType: 'ridden' | 'conformation' | 'parade';
  /** When entries close, an ISO instant. The show runs at the next 3:00 AM Eastern
   *  (scheduledRunDayIndex in pages/stable/almanac.ts). */
  runDate: string;
  /** How many horses the player entered. */
  horseCount: number;
}

export interface StableHome {
  /** The player's mares that can be bred tonight, for the old Breedable Mares links. */
  breedableMareIds: number[];
  /** Soonest first. */
  enteredShows: StableHomeEnteredShow[];
}

export const stableHomeApi = {
  get: () => apiClient.get<StableHome>('/api/v1/stable-home'),
};
