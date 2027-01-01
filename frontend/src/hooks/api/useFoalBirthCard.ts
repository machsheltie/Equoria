/**
 * The birth card of a new foal (Equoria-c72yq, owner ruling Q-DESK-858 A; split
 * by Equoria-tszxl).
 *
 * GET /api/v1/horses/:id/birth-card returns the card while this player has not
 * dismissed it, and `card: null` after. It writes nothing, so a reload before
 * dismissing shows the card again. POST .../birth-card/dismiss records the
 * dismissal (Continue, Escape or Back); the card then stays away.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import type { HairLine } from '@/lib/api/types';
import type { HorseMarkings } from '@/pages/horse-detail/HorseDetailPageTypes';

/** The items of the card, and nothing else (no odds, no genotype, no hidden trait). */
export interface FoalBirthCardData {
  imageUrl: string | null;
  sex: string;
  colorName: string | null;
  shade?: string | null;
  /** The white pattern that shows on the coat, in words (Q-DESK-1088 A). */
  whitePattern?: string | null;
  markings: HorseMarkings | null;
  /** Mane, tail and feathering in the server's words (Q-DESK-1012 A). */
  hairLines?: HairLine[];
  sire: { name: string } | null;
  dam: { name: string } | null;
  /** Traits already revealed at birth, by their authored names. */
  traits: Array<{ name: string }>;
}

interface BirthCardResponse {
  card: FoalBirthCardData | null;
}

const birthCardKey = (horseId: number) => ['horse', horseId, 'birthCard'] as const;

export function useFoalBirthCard(horseId: number, enabled: boolean) {
  return useQuery<BirthCardResponse, Error>({
    queryKey: birthCardKey(horseId),
    queryFn: () => apiClient.get<BirthCardResponse>(`/api/v1/horses/${horseId}/birth-card`),
    enabled: enabled && horseId > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** Records that the player dismissed the card; the cached answer then reads `card: null`. */
export function useDismissFoalBirthCard(horseId: number) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, void>({
    mutationFn: () => apiClient.post(`/api/v1/horses/${horseId}/birth-card/dismiss`, {}),
    onSuccess: () => {
      queryClient.setQueryData<BirthCardResponse>(birthCardKey(horseId), { card: null });
    },
  });
}
