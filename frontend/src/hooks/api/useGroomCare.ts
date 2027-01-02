/**
 * Daily groom care hooks (Equoria-j765w.2, Equoria-akwyn; owner ruling q67).
 *
 * The care status key sits under ['horses', horseId] so anything that
 * invalidates the horse refreshes it. Grooming changes the horse's bond and
 * last-groomed date, foal activity and badges and the next actions, so a successful
 * groom invalidates all of them.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchCareStatus, groomHorse, type CareStatus } from '@/lib/api/groomCare';
import { nextActionsKeys } from '@/hooks/api/useNextActions';
import { breedingKeys } from '@/hooks/api/useBreeding';
import { useReadOnceGone } from './useReadOnceGone';
import { isRefusal } from '@/lib/http/conflict';
import type { ApiError } from '@/lib/api-client';

export const groomCareKeys = {
  status: (horseId: number) => ['horses', horseId, 'groom-care'] as const,
};

export const useCareStatus = (horseId: number) =>
  useQuery<CareStatus, ApiError>({
    queryKey: groomCareKeys.status(horseId),
    queryFn: () => fetchCareStatus(horseId),
    enabled: Number.isFinite(horseId) && horseId > 0,
    staleTime: 30 * 1000,
  });

export const useGroomHorse = (horseId: number) => {
  const queryClient = useQueryClient();
  const readOnceGone = useReadOnceGone();
  return useMutation<CareStatus, ApiError, { activity?: string }>({
    mutationFn: ({ activity }) => groomHorse(horseId, activity),
    onSuccess: (status) => {
      // The answer is the horse's care status after grooming: show it at once.
      queryClient.setQueryData(groomCareKeys.status(horseId), status);
      // The horse and the list: the stable page's cards and care counts read the list.
      queryClient.invalidateQueries({ queryKey: ['horses'] });
      queryClient.invalidateQueries({ queryKey: breedingKeys.foal(horseId) });
      queryClient.invalidateQueries({ queryKey: nextActionsKeys.all });
    },
    onError: (error) => {
      // A 409 means the horse's state moved (groomed elsewhere, groom unassigned
      // or unable to work): re-read it so the Care area says why, and the list, whose
      // card may still ask for grooming.
      if (error?.statusCode === 409) {
        queryClient.invalidateQueries({ queryKey: ['horses'] });
      } else if (!isRefusal(error)) {
        // No answer or a 5xx: the groom may have been done. Read once the player has left.
        readOnceGone((refetchType) => {
          void queryClient.invalidateQueries({ queryKey: ['horses'], refetchType });
          void queryClient.invalidateQueries({ queryKey: nextActionsKeys.all, refetchType });
        });
      }
    },
  });
};
