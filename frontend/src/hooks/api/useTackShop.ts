/**
 * Tack Shop API Hooks (Epic 10)
 *
 * Centralized hooks for tack shop API calls:
 * - Get inventory (saddles + bridles)
 * - Purchase a tack item into the inventory (no horse involved)
 * - Unequip a decorative item
 *
 * Tack does not degrade with use — the previous repair flow was removed
 * 2026-05-05 (Equoria-045l).
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  tackShopApi,
  ApiError,
  TackItem,
  TackInventoryData,
  TackPurchaseResult,
  TackUnequipDecorationResult,
} from '@/lib/api-client';
import { useShopPurchase } from './useShopPurchase';

export type { TackItem, TackInventoryData, TackPurchaseResult, TackUnequipDecorationResult };

export const tackShopKeys = {
  all: ['tack-shop'] as const,
  inventory: () => [...tackShopKeys.all, 'inventory'] as const,
  purchase: () => [...tackShopKeys.all, 'purchase'] as const,
};

export function useTackInventory() {
  return useQuery<TackInventoryData, ApiError>({
    queryKey: tackShopKeys.inventory(),
    queryFn: tackShopApi.getInventory,
    staleTime: 10 * 60 * 1000, // 10 minutes — catalog rarely changes
  });
}

const pressOf = ({ itemId }: { itemId: string }) => `tack-purchase:${itemId}`;

/**
 * Each press carries a key, as at the Horse Trader (Equoria-vnu9z). `shows` says whether the
 * page draws the ordered item's card, where "already bought" is said.
 */
export function usePurchaseTackItem(shows?: (_order: { itemId: string }) => boolean) {
  const queryClient = useQueryClient();

  return useShopPurchase<TackPurchaseResult, { itemId: string }>({
    mutationKey: tackShopKeys.purchase(),
    pressOf,
    send: (order, requestKey) => tackShopApi.purchaseItem(order, requestKey),
    shows,
    onSuccess: (result) => {
      queryClient.setQueryData(
        ['profile'],
        (old: { user: Record<string, unknown> } | undefined) => {
          if (!old?.user) return old;
          return { ...old, user: { ...old.user, money: result.remainingMoney } };
        }
      );
      // The bought item lands in the inventory.
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      // Background sync after instant balance update
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}

export function useUnequipDecoration() {
  const queryClient = useQueryClient();

  return useMutation<TackUnequipDecorationResult, ApiError, { horseId: number; itemId: string }>({
    mutationFn: (data) => tackShopApi.unequipDecoration(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['horses'] });
    },
  });
}
