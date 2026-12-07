/**
 * Groom API client (Equoria-jog8w, Equoria-aodym slice 2).
 *
 * Path registry:
 *   GET    /api/v1/grooms/user/:userId                       → Groom[]
 *   GET    /api/v1/groom-assignments                          → GroomAssignment[]
 *   GET    /api/v1/groom-salaries/cost                        → SalarySummary
 *   GET    /api/v1/groom-marketplace                          → MarketplaceData
 *   GET    /api/v1/groom-marketplace/stats                    → MarketplaceStats
 *   POST   /api/v1/groom-marketplace/hire                     → hire result
 *   POST   /api/v1/groom-marketplace/refresh                  → MarketplaceData
 *   POST   /api/v1/groom-assignments                          → { success }
 *   DELETE /api/v1/groom-assignments/:id                      → { success }
 *   GET    /api/v1/grooms/:groomId/horses/:horseId/synergy    → synergy preview
 *   GET    /api/v1/grooms/:groomId/profile                    → { success, groom }
 *   GET    /api/v1/grooms/:groomId/assignment-logs            → { success, logs }
 *   GET    /api/v1/groom-marketplace/free-agents              → PoolGroomList (grooms back for hire)
 *   POST   /api/v1/groom-marketplace/free-agents/hire         → { groom, cost, remainingMoney }
 *   POST   /api/v1/grooms/:groomId/release                    → { groomId } (q285)
 */

import type { GroomPersonality } from '../../types/groomPersonality.js';
import { apiClient } from '../http/apiClient.js';

import type {
  Groom,
  GroomAssignment,
  GroomAssignmentLogEntry,
  GroomProfile,
  MarketplaceData,
  MarketplaceStats,
  SalarySummary,
} from './types.js';
import { staffPoolPageSize, type PoolGroomList } from './staffPoolTypes.js';

export const groomsApi = {
  // The groom roster comes in an envelope without a top-level data key.
  getUserGrooms: async (userId: string | number): Promise<Groom[]> => {
    const response = await apiClient.get<Groom[] | { grooms: Groom[] }>(
      `/api/v1/grooms/user/${userId}`
    );
    return Array.isArray(response) ? response : response.grooms;
  },
  // Equoria-j2a51: GET /groom-assignments returns { data: { assignments: [...] } };
  // apiClient unwraps .data → { assignments, ... }, so extract the array here.
  getAssignments: async (): Promise<GroomAssignment[]> => {
    const res = await apiClient.get<unknown>('/api/v1/groom-assignments');
    return Array.isArray(res)
      ? (res as GroomAssignment[])
      : ((res as { assignments?: GroomAssignment[] } | null | undefined)?.assignments ?? []);
  },
  // Equoria-1bv3i: `SalarySummary` is the shape of GET /groom-salaries/cost
  // (see its docblock in groomStaffTypes.ts and calculateUserSalaryCost in
  // groomSalaryReadService.mjs): { totalWeeklyCost, groomCount,
  // maxHorsesPerGroom, breakdown }. (GET /groom-salaries/summary, a different
  // envelope, was removed with the duplicate lookups, Equoria-a7f1p.)
  getSalaryCost: () => apiClient.get<SalarySummary>('/api/v1/groom-salaries/cost'),
  getMarketplace: () => apiClient.get<MarketplaceData>('/api/v1/groom-marketplace'),
  getMarketplaceStats: () => apiClient.get<MarketplaceStats>('/api/v1/groom-marketplace/stats'),
  hireGroom: (marketplaceId: string) =>
    apiClient.post<{ groom: Groom; cost: number; remainingMoney: number }>(
      '/api/v1/groom-marketplace/hire',
      { marketplaceId }
    ),
  refreshMarketplace: (force: boolean = false) =>
    apiClient.post<MarketplaceData>('/api/v1/groom-marketplace/refresh', { force }),
  // Equoria-266h7: grooms other players let go, back for hire (owner rulings q153/q177).
  getFreeAgents: () =>
    apiClient.get<PoolGroomList>(
      `/api/v1/groom-marketplace/free-agents?limit=${staffPoolPageSize}`
    ),
  hireFreeAgent: (groomId: number) =>
    apiClient.post<{ groom: Groom; cost: number; remainingMoney: number }>(
      '/api/v1/groom-marketplace/free-agents/hire',
      { groomId }
    ),
  // Owner rulings 2026-10-29 (q285, q299, Equoria-hwboq): one click releases the groom
  // to the hiring pool, any time; no confirmation, no receipt.
  releaseGroom: (groomId: number) =>
    apiClient.post<{ groomId: number }>(`/api/v1/grooms/${groomId}/release`),
  assignGroom: (data: { groomId: number; horseId: number; replacePrimary?: boolean }) =>
    apiClient.post<{ success: boolean }>('/api/v1/groom-assignments', data),
  deleteAssignment: (assignmentId: number) =>
    apiClient.delete<{ success: boolean }>(`/api/v1/groom-assignments/${assignmentId}`),
  // Equoria-w1vq — temperament x personality synergy preview for a groom/horse pair
  getSynergy: (groomId: number, horseId: number) =>
    apiClient.get<{
      synergyModifier: number;
      temperament: string | null;
      personality: GroomPersonality | null;
      message: string;
    }>(`/api/v1/grooms/${groomId}/horses/${horseId}/synergy`),
  // Equoria-cbkw — backend returns { success, groom: profile }; no .data key
  // so apiClient.get returns the whole body. Caller reads `.groom`.
  getProfile: (groomId: number) =>
    apiClient.get<{ success: boolean; groom: GroomProfile }>(`/api/v1/grooms/${groomId}/profile`),
  // Equoria-cbkw — backend returns { success, logs }; no .data key.
  getAssignmentLogs: (groomId: number) =>
    apiClient.get<{ success: boolean; logs: GroomAssignmentLogEntry[] }>(
      `/api/v1/grooms/${groomId}/assignment-logs`
    ),
};
