/**
 * The signed-in player's own Premium (Equoria-hoawb.3).
 */

import { apiClient } from '../http/apiClient.js';

export interface OwnPremium {
  /** Null for a player without Premium. */
  premium: {
    levelName: string;
    endsAt: string;
    /** Null when no more tokens come before Premium ends. */
    nextTokens: { day: string; tokens: number } | null;
  } | null;
}

export const premiumApi = {
  own: () => apiClient.get<OwnPremium>('/api/v1/premium'),
};
