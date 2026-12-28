/**
 * The scene of a horse's first Championship win (Equoria-km1aw).
 *
 * Path registry:
 *   GET  /api/v1/championship-scenes                → { scenes: ChampionshipSceneView[] }
 *   POST /api/v1/championship-scenes/:horseId/seen  → the player has seen that horse's scene
 */

import { apiClient } from '../http/apiClient.js';

export interface ChampionshipSceneView {
  horseId: number;
  horseName: string;
  breed: string | null;
  imageUrl: string | null;
  championshipName: string;
}

export const championshipScenesApi = {
  get: () => apiClient.get<{ scenes: ChampionshipSceneView[] }>('/api/v1/championship-scenes'),
  markSeen: (horseId: number) =>
    apiClient.post<{ horseId: number }>(`/api/v1/championship-scenes/${horseId}/seen`),
};
