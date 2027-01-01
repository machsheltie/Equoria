/**
 * useHorseTrader hooks — Epic 21 extension (Horse Trader Store)
 *
 * Provides React Query hooks for the Horse Trader store page:
 *   - useBreeds()         → fetch all breeds (sorted A–Z) for the breed selector
 *   - useBuyStoreHorse()  → mutation to purchase a 3-year-old store horse
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { refreshWhoCanTrain } from './useTraining';
import { horseMarketplaceApi, breedsApi, type Breed } from '@/lib/api-client';
import { paidPurchaseWasShown, pressKeyOf, sendPress } from '@/lib/utils/sendPress';

export type { Breed };

export const horseTraderKeys = {
  buy: () => ['horse-trader', 'buy'] as const,
};

/** Fetch all breeds from the game DB. Breed list is stable — 10-min stale time. */
export function useBreeds() {
  return useQuery<Breed[]>({
    queryKey: ['breeds'],
    queryFn: breedsApi.list,
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * Purchase a 3-year-old store horse. Invalidates stable and profile (balance) on success.
 * Each press carries a key, kept until the horse is known to be bought: after a lost answer,
 * pressing again is not charged again (Equoria-vnu9z).
 */
export function useBuyStoreHorse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: horseTraderKeys.buy(),
    mutationFn: ({ breedId, sex }: { breedId: number; sex: 'Mare' | 'Stallion' }) => {
      const wasShown = paidPurchaseWasShown(queryClient);
      return sendPress({
        key: pressKeyOf(`store-horse:${breedId}:${sex}`),
        send: (requestKey) => horseMarketplaceApi.buyStoreHorse(breedId, sex, requestKey),
        wasInView: ({ repeated, newBalance }) => wasShown(repeated, newBalance),
      });
    },
    onSuccess: (result) => {
      queryClient.setQueryData(
        ['profile'],
        (old: { user: Record<string, unknown> } | undefined) => {
          if (!old?.user) return old;
          return { ...old, user: { ...old.user, money: result.newBalance } };
        }
      );
      queryClient.invalidateQueries({ queryKey: ['horses'] }); // refresh My Stable
      queryClient.invalidateQueries({ queryKey: ['profile'] }); // background sync after instant update
      refreshWhoCanTrain(queryClient);
    },
  });
}
