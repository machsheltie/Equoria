/**
 * The Owner's Premium memberships in the Steward's Office (Equoria-hoawb.3).
 */

import { apiClient } from '../http/apiClient.js';

const base = '/api/v1/admin/premium-memberships';

/**
 * The membership as the page was given it. Every change sends it back, and the server refuses when
 * any of it is no longer true.
 */
export interface SeenPremium {
  level: number;
  startsAt: string;
  endsAt: string;
  /** The newest change made to this membership in the office, or null. */
  lastChangeId: number | null;
}

export interface PlayerPremium {
  userId: string;
  username: string;
  /** False for a staff account, which cannot be given Premium. */
  isPlayer: boolean;
  /** Null for a player who never had Premium. */
  membership: (SeenPremium & { active: boolean }) | null;
}

export interface PremiumLevel {
  level: number;
  weeklyShows: number;
  monthlyTokens: number;
  weeklyPay: number;
}

export interface PremiumMember {
  userId: string;
  username: string;
  level: number;
  endsAt: string;
}

export type PremiumChange =
  | { action: 'give'; level: number; months: number }
  | { action: 'add-months'; months: number }
  | { action: 'level'; level: number }
  | { action: 'end' };

const pathOf = (userId: string) => `${base}/${encodeURIComponent(userId)}`;

export const staffPremiumApi = {
  /** The levels, and everyone with Premium now, soonest end first. */
  members: () => apiClient.get<{ levels: PremiumLevel[]; members: PremiumMember[] }>(base),
  player: (userId: string) => apiClient.get<PlayerPremium>(pathOf(userId)),
  change: (
    userId: string,
    { action, ...what }: PremiumChange,
    seen: SeenPremium | null
  ): Promise<PlayerPremium> =>
    apiClient.post<PlayerPremium>(`${pathOf(userId)}/${action}`, { ...what, seen }),
};
