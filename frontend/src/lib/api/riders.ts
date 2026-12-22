/**
 * Rider API client (Equoria-jog8w, Equoria-aodym slice 2, Epic 9C).
 *
 * Path registry:
 *   GET  /api/v1/riders/user/:userId        → Rider[]
 *   GET  /api/v1/riders/roster-cap          → RiderRosterLimit
 *   GET  /api/v1/riders/assignments         → RiderAssignment[]
 *   POST /api/v1/riders/assignments         → { success }
 *   DELETE /api/v1/riders/assignments/:id   → { success }
 *   DELETE /api/v1/riders/:id/dismiss       → { success }
 *   GET  /api/v1/riders/:id/discovery       → RiderDiscoveryData
 *   GET  /api/v1/riders/free-agents         → PoolRiderList (every rider for hire)
 *   POST /api/v1/riders/free-agents/hire    → { rider, cost, remainingMoney }
 */

import { apiClient } from '../http/apiClient.js';
import type { Rider, RiderAssignment, RiderDiscoveryData } from './types.js';
import { staffPoolPageSize, type PoolRiderFilters, type PoolRiderList } from './staffPoolTypes.js';

/** GET /api/v1/riders/roster-cap — the limit the hire path enforces (2-6 by stable level). */
export interface RiderRosterLimit {
  rosterCap: number;
  stableLevel: number;
  activeRiders: number;
}

export const ridersApi = {
  getRosterLimit: () => apiClient.get<RiderRosterLimit>('/api/v1/riders/roster-cap'),
  getUserRiders: (userId: string | number) =>
    apiClient.get<Rider[]>(`/api/v1/riders/user/${userId}`),
  getAssignments: () => apiClient.get<RiderAssignment[]>('/api/v1/riders/assignments'),
  assignRider: (data: { riderId: number; horseId: number; notes?: string }) =>
    apiClient.post<{ success: boolean }>('/api/v1/riders/assignments', data),
  deleteAssignment: (assignmentId: number) =>
    apiClient.delete<{ success: boolean }>(`/api/v1/riders/assignments/${assignmentId}`),
  dismissRider: (riderId: number) =>
    apiClient.delete<{ success: boolean }>(`/api/v1/riders/${riderId}/dismiss`),
  getDiscovery: (riderId: number) =>
    apiClient.get<RiderDiscoveryData>(`/api/v1/riders/${riderId}/discovery`),
  // The one list of riders for hire, the same for every player (Q-DESK-873), Expert first.
  getFreeAgents: ({ level, personality }: PoolRiderFilters = {}, offset = 0) => {
    const query = new URLSearchParams({
      limit: String(staffPoolPageSize),
      offset: String(offset),
    });
    if (level) query.set('level', level);
    if (personality) query.set('personality', personality);
    return apiClient.get<PoolRiderList>(`/api/v1/riders/free-agents?${query}`);
  },
  hireFreeAgent: (riderId: number) =>
    apiClient.post<{
      rider: { id: number; name: string; starLevel: string };
      cost: number;
      remainingMoney: number;
    }>('/api/v1/riders/free-agents/hire', { riderId }),
};
