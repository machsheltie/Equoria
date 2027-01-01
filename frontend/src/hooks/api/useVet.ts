/**
 * Vet Clinic API Hooks (Epic 10; two services since Equoria-7dmzp)
 *
 * - List the two vet services
 * - List the horses the vet may see, with their vetted / tested state
 * - Book a service for a horse
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { refreshWhoCanTrain } from './useTraining';
import { useReadOnceGone } from './useReadOnceGone';
import { isRefusal } from '@/lib/http/conflict';
import { answerInTime, lostOn408 } from '@/lib/http/answerInTime';
import { currentPriceOf } from './useMarketplace';
import {
  vetApi,
  ApiError,
  VetService,
  VetHorse,
  VetAppointmentResult,
  VetBooking,
} from '@/lib/api-client';

export type { VetService, VetHorse, VetAppointmentResult };

export const vetKeys = {
  all: ['vet'] as const,
  services: () => [...vetKeys.all, 'services'] as const,
  horses: () => [...vetKeys.all, 'horses'] as const,
  book: () => [...vetKeys.all, 'book'] as const,
};

export function useVetServices() {
  return useQuery<VetService[], ApiError>({
    queryKey: vetKeys.services(),
    queryFn: vetApi.getServices,
    staleTime: 10 * 60 * 1000, // 10 minutes: the catalogue rarely changes
  });
}

export function useVetHorses() {
  return useQuery<VetHorse[], ApiError>({
    queryKey: vetKeys.horses(),
    queryFn: vetApi.getHorses,
  });
}

export function useBookVetAppointment() {
  const queryClient = useQueryClient();
  const readOnceGone = useReadOnceGone();

  return useMutation<VetAppointmentResult, ApiError, VetBooking>({
    mutationKey: vetKeys.book(),
    mutationFn: (data) =>
      answerInTime((signal) => vetApi.bookAppointment(data, signal).catch(lostOn408)),
    onSuccess: () => {
      // The vetted / tested state of the dropdowns changed
      queryClient.invalidateQueries({ queryKey: vetKeys.horses() });
      // Invalidate horse data so health / genetics refresh
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      // Bad health stops training
      refreshWhoCanTrain(queryClient);
      // Invalidate profile so nav EQ balance updates after payment
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
    onError: (error, { horseId, serviceId }) => {
      // A refusal may mean the purse is not what the page shows (short, or spent on this visit
      // elsewhere, or paid into by the horse's sale): the balance is read again.
      if (![400, 404, 409].includes(error.statusCode)) return;
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      // A 404 says the horse is gone, a 409 that she has moved on (vetted elsewhere, 21 by
      // now, or her health and so the fee): the dropdowns, the list's card and who can train
      // may be out of date. A short purse (400) says nothing about her.
      if (error.statusCode === 400) return;
      void queryClient.invalidateQueries({ queryKey: ['horses'] });
      refreshWhoCanTrain(queryClient);
      const currentPrice = currentPriceOf(error);
      // A changed price comes with the fee now: put it on the button at once, then re-read.
      if (currentPrice !== undefined && serviceId === 'genetic-testing') {
        queryClient.setQueryData<VetService[]>(vetKeys.services(), (services) =>
          services?.map((s) => (s.id === serviceId ? { ...s, cost: currentPrice } : s))
        );
      } else if (currentPrice !== undefined) {
        // Her health word went with the old fee: show none until the re-read brings hers.
        queryClient.setQueryData<VetHorse[]>(vetKeys.horses(), (horses) =>
          horses?.map((h) =>
            h.id === horseId ? { ...h, healthCheckFee: currentPrice, vetHealth: '' } : h
          )
        );
      }
      // Once, and not awaited: a re-read that hangs never keeps the button disabled.
      void queryClient.invalidateQueries({ queryKey: vetKeys.all });
    },
    // No answer or a 5xx: the visit may have been made. Read once the player has left.
    onSettled: (_result, error) => {
      if (!error || isRefusal(error)) return;
      readOnceGone((refetchType) => {
        for (const queryKey of [vetKeys.horses(), ['horses'], ['profile']]) {
          void queryClient.invalidateQueries({ queryKey, refetchType });
        }
        refreshWhoCanTrain(queryClient, refetchType);
      });
    },
  });
}
