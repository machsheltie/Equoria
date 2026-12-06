/**
 * Breeding / Foal API client (Equoria-jog8w, Equoria-aodym slice 2).
 *
 * Path registry:
 *   POST /api/v1/horses/foals                  → BreedResponse
 *   GET  /api/v1/foals/:foalId                  → Foal
 *   GET  /api/v1/foals/:foalId/development      → FoalDevelopment | null
 *   GET  /api/v1/foals/:foalId/activities       → FoalActivity[]
 *
 * No player-run enrichment, activity or graduation calls (Equoria-fr2kg;
 * owner ruling 2026-10-14/15: foal enrichment is the groom's job), and no
 * trait reveal call (Equoria-gu8jk; owner ruling 2026-10-20: players never
 * reveal traits).
 */

import { apiClient } from '../http/apiClient.js';
import type { BreedRequest, BreedResponse, Foal, FoalActivity, FoalDevelopment } from './types.js';

export const breedingApi = {
  breedFoal: (payload: BreedRequest) => {
    return apiClient.post<BreedResponse>('/api/v1/horses/foals', payload);
  },
  getFoal: (foalId: number) => {
    return apiClient.get<Foal>(`/api/v1/foals/${foalId}`);
  },
  getFoalDevelopment: async (foalId: number): Promise<FoalDevelopment | null> => {
    const data = await apiClient.get<FoalDevelopment | null>(`/api/v1/foals/${foalId}/development`);
    return data ?? null;
  },
  getFoalActivities: (foalId: number) => {
    return apiClient.get<FoalActivity[]>(`/api/v1/foals/${foalId}/activities`);
  },
};
