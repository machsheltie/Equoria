/**
 * Bridleway Clothiers hooks (Equoria-e31ko.4): the storefront, and buying one piece in
 * one color. A purchase moves EQ (the profile's balance) and fills the wardrobe (her
 * own avatar read), so both are refreshed.
 *
 * They are refreshed after a failed purchase too (Equoria-e31ko.7). An answer can be lost
 * after the server saved the purchase, and the server sells a second copy on request
 * (X-02b), so a retry would charge again. The purchase therefore stays pending until the
 * wardrobe has been read again, and nothing can be bought while one is pending.
 */

import { useIsMutating, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { avatarApi } from '@/lib/api/avatar';
import { clothiersApi } from '@/lib/api/clothiers';
import type { ClothiersPurchaseResult, ClothiersStorefront } from '@/lib/api/clothiers';
import type { ApiError } from '@/lib/http/types';
import { avatarKeys } from './useAvatar';

export type { ClothiersPurchaseResult, ClothiersStorefront };

export const clothiersKeys = {
  all: ['bridleway-clothiers'] as const,
  storefront: () => [...clothiersKeys.all, 'storefront'] as const,
  purchase: () => [...clothiersKeys.all, 'purchase'] as const,
};

export function useClothiersStorefront() {
  return useQuery<ClothiersStorefront, ApiError>({
    queryKey: clothiersKeys.storefront(),
    queryFn: clothiersApi.getStorefront,
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * Whether a purchase is still running, wherever it was started: it outlives the page, so
 * a player who leaves the shop and returns must not be sold to before it is settled.
 */
export function useClothiersBusy(): boolean {
  return useIsMutating({ mutationKey: clothiersKeys.purchase() }) > 0;
}

export function usePurchaseClothiersPiece() {
  const queryClient = useQueryClient();
  return useMutation<ClothiersPurchaseResult, ApiError, { item: string; color: string }>({
    mutationKey: clothiersKeys.purchase(),
    mutationFn: (data) => clothiersApi.purchase(data),
    onSuccess: (result) => {
      queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
        old?.user ? { ...old, user: { ...old.user, money: result.remainingMoney } } : old
      );
    },
    // Awaited: the purchase is settled only once the wardrobe is known again.
    onSettled: async (_result, error) => {
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      const storefront = error
        ? queryClient.invalidateQueries({ queryKey: clothiersKeys.storefront() })
        : undefined;
      // Drops any read that began before the purchase and starts a new one...
      void queryClient.invalidateQueries({ queryKey: avatarKeys.own() });
      // ...which this joins. Unlike the line above it also waits while the device is
      // offline, and it reads even if she has left the shop. A failed read is not thrown:
      // the page shows that her wardrobe didn't load, and sells nothing.
      const wardrobe = queryClient.prefetchQuery({
        queryKey: avatarKeys.own(),
        queryFn: avatarApi.getOwn,
      });
      await Promise.all([storefront, wardrobe]);
    },
  });
}
