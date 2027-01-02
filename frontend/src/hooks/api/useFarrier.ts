/**
 * Farrier API Hooks (Epic 10; one weekly action since Equoria-zmqzf)
 *
 * - List the shoe types (data) and the horses the farrier may see
 * - Shoe a horse (once a week)
 *
 * Follows useVet.ts / useGrooms.ts pattern.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useReadOnceGone } from './useReadOnceGone';
import { isRefusalToReadNow } from '@/lib/http/conflict';
import { answerInTime, lostOn408 } from '@/lib/http/answerInTime';
import {
  farrierApi,
  ApiError,
  FarrierService,
  FarrierHorse,
  FarrierShoeingResult,
} from '@/lib/api-client';

export type { FarrierService, FarrierHorse, FarrierShoeingResult };

export const farrierKeys = {
  all: ['farrier'] as const,
  services: () => [...farrierKeys.all, 'services'] as const,
  horses: () => [...farrierKeys.all, 'horses'] as const,
  shoe: () => [...farrierKeys.all, 'shoe'] as const,
};

export function useFarrierServices() {
  return useQuery<FarrierService[], ApiError>({
    queryKey: farrierKeys.services(),
    queryFn: farrierApi.getServices,
    staleTime: 10 * 60 * 1000,
  });
}

export function useFarrierHorses() {
  return useQuery<FarrierHorse[], ApiError>({
    queryKey: farrierKeys.horses(),
    queryFn: farrierApi.getHorses,
  });
}

export function useShoeHorse() {
  const queryClient = useQueryClient();
  const readOnceGone = useReadOnceGone();

  return useMutation<FarrierShoeingResult, ApiError, { horseId: number; serviceId: string }>({
    mutationKey: farrierKeys.shoe(),
    mutationFn: (data) =>
      answerInTime((signal) => farrierApi.shoeHorse(data, signal).catch(lostOn408)),
    onSuccess: () => {
      // The shod state of the dropdown changed
      queryClient.invalidateQueries({ queryKey: farrierKeys.horses() });
      // Invalidate horse data so lastShod and the stat that rose refresh
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      // Shoeing spends EQ: refresh the live balance (nav + Bank) — Equoria-z3yv3
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error) => {
      // The server refused: the page may be behind (shod or 21 by now, or fewer coins
      // than it shows), so the dropdown, the list's card and the balance are read again.
      if (!isRefusalToReadNow(error)) return;
      for (const queryKey of [farrierKeys.horses(), ['horses'], ['profile']]) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
    // No answer or a 5xx: the horse may have been shod. A 429 limits a read too. Read once
    // the player has left.
    onSettled: (_result, error) => {
      if (!error || isRefusalToReadNow(error)) return;
      readOnceGone((refetchType) => {
        for (const queryKey of [farrierKeys.horses(), ['horses'], ['profile']]) {
          void queryClient.invalidateQueries({ queryKey, refetchType });
        }
      });
    },
  });
}
