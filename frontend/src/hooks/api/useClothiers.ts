/**
 * Bridleway Clothiers hooks (Equoria-e31ko.4): the storefront, and buying one piece in
 * one color. A purchase moves coins (the profile's balance) and fills the wardrobe (her
 * own avatar read), so both are refreshed.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clothiersApi } from '@/lib/api/clothiers';
import type { ClothiersPurchaseResult, ClothiersStorefront } from '@/lib/api/clothiers';
import type { ApiError } from '@/lib/http/types';
import { avatarKeys } from './useAvatar';

export type { ClothiersPurchaseResult, ClothiersStorefront };

export const clothiersKeys = {
  all: ['bridleway-clothiers'] as const,
  storefront: () => [...clothiersKeys.all, 'storefront'] as const,
};

export function useClothiersStorefront() {
  return useQuery<ClothiersStorefront, ApiError>({
    queryKey: clothiersKeys.storefront(),
    queryFn: clothiersApi.getStorefront,
    staleTime: 10 * 60 * 1000,
  });
}

export function usePurchaseClothiersPiece() {
  const queryClient = useQueryClient();
  return useMutation<ClothiersPurchaseResult, ApiError, { item: string; color: string }>({
    mutationFn: (data) => clothiersApi.purchase(data),
    onSuccess: (result) => {
      queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
        old?.user ? { ...old, user: { ...old.user, money: result.remainingMoney } } : old
      );
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: avatarKeys.own() });
    },
  });
}
