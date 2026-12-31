/**
 * Seasonal Events "Coming up" API client (Equoria-y82j8, Q-DESK-906 A).
 *
 * Path registry:
 *   GET /api/v1/seasonal-coming-up → SeasonalComingUpView
 */

import { apiClient } from '../http/apiClient.js';

/** Every date is an Eastern calendar date, 'YYYY-MM-DD', worked out by the server. */
export interface SeasonalComingUpView {
  /** The game's own date: the player's device is never asked what day it is. */
  today: string;
  /** This month's theme and its last day; null until the theme is published. */
  themeName: string | null;
  themeEndsOn: string | null;
  /** This month's crafting material, while a Parade that gives it takes entries. */
  materialName?: string | null;
  /** The next Parade nights of the season, at most two, today's included. */
  showDays: string[];
  /** The Sunday this week's tasks end; null when there are none to see. */
  weekEndsOn: string | null;
  /** The 15th, while theme shows wait to open then. */
  nextShowDay?: string | null;
  /** Crafts from a week before their first day through their last. */
  crafts?: { name: string; details: string; startsOn: string; endsOn: string }[];
}

export const seasonalComingUpApi = {
  get: () => apiClient.get<SeasonalComingUpView>('/api/v1/seasonal-coming-up'),
};
