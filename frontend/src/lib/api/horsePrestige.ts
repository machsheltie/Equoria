/**
 * A horse's Prestige record (Equoria-2eylq, owner ruling Q-DESK-850 A):
 * GET /api/v1/horses/:horseId/prestige, read from the Prestige Event Ledger.
 * Open to visitors (Q-DESK-918 B), with its titles (Equoria-jyf8c.9) and ranks (Equoria-jyf8c.6).
 */

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export interface HorsePrestigeType {
  showType: string;
  discipline: string;
  prestige: number;
}

export interface HorsePrestigeShow {
  showId: number;
  showName: string | null;
  showType: string;
  discipline: string;
  placement: number;
  prestigeAwarded: number;
  settledAt: string;
}

/** A title the horse won: its Prestige comes on top of the placing points of its show. */
export interface HorsePrestigeTitle {
  showId: number;
  showName: string | null;
  eventClass: string;
  showType: string;
  discipline: string;
  prestigeAwarded: number;
  awardedAt: string;
}

/** The highest rank the horse holds in one kind of competition; both null for overall. */
export interface HorsePrestigeRank {
  showType: string | null;
  discipline: string | null;
  rank: string;
}

export interface HorsePrestigeRecord {
  horseId: number;
  total: number;
  byType: HorsePrestigeType[];
  shows: HorsePrestigeShow[];
  /** Newest first. Left out for a horse without titles. */
  titles?: HorsePrestigeTitle[];
  /** Left out for a horse without a rank. */
  ranks?: HorsePrestigeRank[];
}

export function fetchHorsePrestige(horseId: number): Promise<HorsePrestigeRecord> {
  return apiClient.get<HorsePrestigeRecord>(`/api/v1/horses/${horseId}/prestige`);
}

export function useHorsePrestige(horseId: number) {
  return useQuery({
    queryKey: ['horsePrestige', horseId],
    queryFn: () => fetchHorsePrestige(horseId),
    enabled: Number.isInteger(horseId) && horseId > 0,
  });
}
