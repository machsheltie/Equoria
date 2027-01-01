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
import { sendPurchase } from '@/lib/utils/sendPress';
import { usePressOnPage } from './usePressOnPage';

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

interface HorseOrder {
  breedId: number;
  sex: 'Mare' | 'Stallion';
}

const pressOf = ({ breedId, sex }: HorseOrder) => `store-horse:${breedId}:${sex}`;

/**
 * Purchase a 3-year-old store horse. Invalidates stable and profile (balance) on success.
 * Each press carries a key: pressing again after a lost answer is not charged again
 * (sendPurchase, Equoria-vnu9z).
 */
export function useBuyStoreHorse() {
  const queryClient = useQueryClient();
  const purchase = useMutation({
    mutationKey: horseTraderKeys.buy(),
    mutationFn: (order: HorseOrder) =>
      sendPurchase({
        queryClient,
        press: pressOf(order),
        send: (requestKey) =>
          horseMarketplaceApi.buyStoreHorse(order.breedId, order.sex, requestKey),
        moneyLeft: ({ newBalance }) => newBalance,
      }),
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
  usePressOnPage(purchase.variables && pressOf(purchase.variables));
  return purchase;
}
