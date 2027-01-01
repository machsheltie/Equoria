/**
 * Trainer API client (Equoria-rfsml, Epic 13-5).
 *
 * Path registry:
 *   GET  /api/v1/trainers/user/:userId        → TrainerEntry[]
 *   GET  /api/v1/trainers/assignments         → TrainerAssignmentEntry[]
 *   GET  /api/v1/trainers/marketplace         → TrainerMarketplaceData
 *   POST /api/v1/trainers/marketplace/hire    → { success, data: { trainer, cost } }
 *   POST /api/v1/trainers/marketplace/refresh → TrainerMarketplaceData
 *   POST /api/v1/trainers/assignments         → { success }
 *   DELETE /api/v1/trainers/assignments/:id   → { success }
 *   DELETE /api/v1/trainers/:id/dismiss       → { success }
 */

import { apiClient } from '../http/apiClient.js';

export interface TrainerEntry {
  id: number;
  firstName: string;
  lastName: string;
  name: string;
  /** Equoria-nawn5: star level (rookie..expert); shown through StaffLevelStars, never raw.
   *  Owner ruling 2026-10-28 (q229): the only level a trainer has (the old skill word
   *  is retired, owner ruling 2026-12-03 #1, Equoria-2yb2b.2). */
  starLevel: string;
  personality: string; // focused | encouraging | technical | competitive | patient
  /** Sent only for an Expert: below Expert the speciality is a secret (owner ruling
   *  2026-10-29, q278); the server leaves it out. */
  speciality?: string;
  sessionRate: number;
  careerWeeks: number;
  retired: boolean;
  bio?: string;
  assignedHorseId?: number | null;
}

export interface MarketplaceTrainer {
  marketplaceId: string;
  firstName: string;
  lastName: string;
  /** Equoria-nawn5: star level (rookie..expert); shown through StaffLevelStars, never raw. */
  starLevel?: string;
  personality: string;
  /** Sent only for an Expert: below Expert the speciality is a secret (owner ruling
   *  2026-10-29, q278); the server leaves it out. */
  speciality?: string;
  sessionRate: number;
  bio: string;
  availability: boolean;
}

export interface TrainerMarketplaceData {
  trainers: MarketplaceTrainer[];
  lastRefresh: string;
  nextFreeRefresh: string;
  refreshCost: number;
  canRefreshFree: boolean;
}

export interface TrainerAssignmentEntry {
  id: number;
  trainerId: number;
  horseId: number;
  horseName: string;
  trainerName: string;
  /** Equoria-r8a6h: the trainer's personality and per-session fee. */
  trainerPersonality: string;
  trainerSessionRate: number;
  /** Equoria-nawn5: the trainer's star level. */
  trainerStarLevel?: string;
  startDate: string;
  isActive: boolean;
}

/** GET /api/v1/trainers/roster-cap — the limit the hire path enforces (q222). */
export interface TrainerRosterLimit {
  rosterCap: number;
  /** The player's level (User.level), which the limit follows (q245). */
  playerLevel: number;
  activeTrainers: number;
}

export const trainersApi = {
  getRosterLimit: () => apiClient.get<TrainerRosterLimit>('/api/v1/trainers/roster-cap'),
  getUserTrainers: (userId: string | number) =>
    apiClient.get<TrainerEntry[]>(`/api/v1/trainers/user/${userId}`),
  getAssignments: () => apiClient.get<TrainerAssignmentEntry[]>('/api/v1/trainers/assignments'),
  getMarketplace: () => apiClient.get<TrainerMarketplaceData>('/api/v1/trainers/marketplace'),
  hireTrainer: (marketplaceId: string, horseId?: number) =>
    // Hiring is free (owner ruling 2026-10-22, Equoria-3kegj): cost is 0. With a horseId
    // the server hires and assigns in one transaction (Equoria-1poxi).
    apiClient.post<{ trainer: TrainerEntry; cost: number }>('/api/v1/trainers/marketplace/hire', {
      marketplaceId,
      ...(horseId === undefined ? {} : { horseId }),
    }),
  // A paid refresh sends the fee its button shows (Equoria-6ylxn.4); a free one sends none.
  refreshMarketplace: (price?: number) =>
    apiClient.post<TrainerMarketplaceData>(
      '/api/v1/trainers/marketplace/refresh',
      price === undefined ? { force: false } : { force: true, price }
    ),
  assignTrainer: (data: { trainerId: number; horseId: number; notes?: string }) =>
    apiClient.post<{ success: boolean }>('/api/v1/trainers/assignments', data),
  deleteAssignment: (assignmentId: number) =>
    apiClient.delete<{ success: boolean }>(`/api/v1/trainers/assignments/${assignmentId}`),
  dismissTrainer: (trainerId: number) =>
    apiClient.delete<{ success: boolean }>(`/api/v1/trainers/${trainerId}/dismiss`),
};
