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
import { isRefusal } from '@/lib/http/conflict';
import { answerInTime } from '@/lib/http/answerInTime';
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
    mutationFn: (data) => answerInTime((signal) => farrierApi.shoeHorse(data, signal)),
    onSuccess: () => {
      // The shod state of the dropdown changed
      queryClient.invalidateQueries({ queryKey: farrierKeys.horses() });
      // Invalidate horse data so lastShod and the stat that rose refresh
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      // Shoeing spends EQ: refresh the live balance (nav + Bank) — Equoria-z3yv3
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error) => {
      // A 409 says she has been shod already, or is 21: the dropdown and the list's
      // card may still offer it.
      if (error.statusCode === 409) {
        void queryClient.invalidateQueries({ queryKey: farrierKeys.horses() });
        void queryClient.invalidateQueries({ queryKey: ['horses'] });
      }
    },
    // No answer or a 5xx: the horse may have been shod. Read once the player has left.
    onSettled: (_result, error) => {
      if (!error || isRefusal(error)) return;
      readOnceGone((refetchType) => {
        for (const queryKey of [farrierKeys.horses(), ['horses'], ['profile']]) {
          void queryClient.invalidateQueries({ queryKey, refetchType });
        }
      });
    },
  });
}
