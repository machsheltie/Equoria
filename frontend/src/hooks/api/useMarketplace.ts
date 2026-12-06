/**
 * useMarketplace hooks (Epic 21)
 *
 * React Query hooks for the horse marketplace system.
 *   - useMarketplaceSearch(filters)    → the all-horses search (for sale and/or at stud)
 *   - useCoatColors()                  → every coat color in the game (color dropdown)
 *   - useMyListings()                  → seller's active listings
 *   - useSaleHistory()                 → user's buy + sell history
 *   - useListHorse()                   → mutation: list a horse for sale
 *   - useDelistHorse()                 → mutation: remove a listing
 *   - useBuyHorse()                    → mutation: purchase a horse atomically
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { horseMarketplaceApi, MarketplaceSearchFilters } from '@/lib/api-client';
import { refreshOnConflict } from '@/lib/http/conflict';

export function useMarketplaceSearch(filters: MarketplaceSearchFilters, enabled = true) {
  return useQuery({
    queryKey: ['marketplace', 'search', filters],
    queryFn: () => horseMarketplaceApi.search(filters),
    // Owner ruling 2026-12-04 (Equoria-h3b6u / BF-02): unticking both For sale
    // and At stud searches ALL horses in Equoria, so every combination is valid.
    enabled,
    staleTime: 60_000,
  });
}

/** Every coat color in the game, for the search's color dropdown (Equoria-merxy). */
export function useCoatColors() {
  return useQuery({
    // Not under ['marketplace']: buying or listing a horse never changes the colors.
    queryKey: ['coat-colors'],
    queryFn: () => horseMarketplaceApi.coatColors(),
    staleTime: Infinity,
  });
}

export function useMyListings() {
  return useQuery({
    queryKey: ['marketplace', 'my-listings'],
    queryFn: () => horseMarketplaceApi.myListings(),
    staleTime: 30_000,
  });
}

export function useSaleHistory() {
  return useQuery({
    queryKey: ['marketplace', 'history'],
    queryFn: () => horseMarketplaceApi.saleHistory(),
    staleTime: 60_000,
  });
}

export function useListHorse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { horseId: number; price: number }) => horseMarketplaceApi.listHorse(data),
    // q173: success is the page changing (the horse shows as for sale); no pop-up.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      qc.invalidateQueries({ queryKey: ['horses'] });
    },
  });
}

export function useDelistHorse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (horseId: number) => horseMarketplaceApi.delistHorse(horseId),
    // q173: success is the page changing (the listing goes); no pop-up.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      qc.invalidateQueries({ queryKey: ['horses'] });
    },
  });
}

export function useBuyHorse() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (horseId: number) => horseMarketplaceApi.buyHorse(horseId),
    onSuccess: (result) => {
      qc.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) => {
        if (!old?.user) return old;
        return { ...old, user: { ...old.user, money: result.newBalance } };
      });
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      qc.invalidateQueries({ queryKey: ['horses'] });
      qc.invalidateQueries({ queryKey: ['profile'] }); // background sync after instant update
      qc.invalidateQueries({ queryKey: ['game-notifications'] });
    },
    onError: (err: Error) => {
      // 409: the listing is no longer purchasable (Equoria-6p398.13).
      // The refusal itself is shown at the Buy button by the surface that owns it
      // (owner ruling 2026-10-28, q161), never the server's own message.
      refreshOnConflict(qc, err, [['marketplace'], ['horses']]);
    },
  });
}
