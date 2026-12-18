/**
 * The birth card of a new foal (Equoria-c72yq, owner ruling Q-DESK-858 A).
 *
 * POST /api/v1/horses/:id/birth-card answers the card the first time this
 * player opens the foal and `card: null` every time after, so asking is what
 * uses the one showing up. The ask is made once per opening: the result is kept
 * for as long as the page holds the foal (a React remount in development shares
 * the same request) and dropped as soon as nothing is looking at it, so leaving
 * the page and coming back never re-shows a card that was already shown.
 */

import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { HorseMarkings } from '@/pages/horse-detail/HorseDetailPageTypes';

/** The five items of the card, and nothing else (no odds, no genotype, no hidden trait). */
export interface FoalBirthCardData {
  imageUrl: string | null;
  sex: string;
  colorName: string | null;
  markings: HorseMarkings | null;
  sire: { name: string } | null;
  dam: { name: string } | null;
  /** Traits already revealed at birth, by their authored names. */
  traits: Array<{ name: string }>;
}

interface BirthCardResponse {
  card: FoalBirthCardData | null;
}

export function useFoalBirthCard(horseId: number, enabled: boolean) {
  return useQuery<BirthCardResponse, Error>({
    queryKey: ['horse', horseId, 'birthCard'],
    queryFn: () => apiClient.post<BirthCardResponse>(`/api/v1/horses/${horseId}/birth-card`, {}),
    enabled: enabled && horseId > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
