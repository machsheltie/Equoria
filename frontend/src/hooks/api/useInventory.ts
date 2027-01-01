/**
 * useInventory hook
 *
 * Provides inventory data and equip/unequip mutations via React Query.
 *   - useInventory()        → { items, total, isLoading, error, refetch }
 *   - useEquipItem()        → mutation({ inventoryItemId, horseId })
 *   - useUnequipItem()      → mutation({ inventoryItemId })
 *
 * Equip/unequip use optimistic updates (onMutate) so the UI flips the
 * instant the user clicks, before the POST round-trip finishes. On error
 * that item goes back to the horse it was on. This avoids the
 * "click and wait" feel and survives the stale-GET window documented in
 * Equoria-28cj under NODE_ENV=beta + Vite dev proxy.
 */

import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { inventoryApi, EquippableResponse } from '@/lib/api-client';
import { horseQueryKeys } from '@/hooks/api/useHorses';
import { isLastAnswer, pressed, type Press } from './crossingChanges';
import { isBeingRead, readAgain } from './readAgain';

/** Stale for 60 s — items change only when user equips/unequips */
const staleTime = 60_000;

export function useInventory() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => inventoryApi.getInventory(),
    staleTime: staleTime,
  });

  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    isLoading,
    error,
    refetch,
  };
}

function patchEquippableTack(
  prev: EquippableResponse | undefined,
  inventoryItemId: string,
  newHorseId: number | null
): EquippableResponse | undefined {
  if (!prev) return prev;
  return {
    ...prev,
    tack: prev.tack.map((t) =>
      t.id === inventoryItemId ? { ...t, equippedToHorseId: newHorseId } : t
    ),
  };
}

interface EquippableSnapshot {
  queryKey: readonly unknown[];
  data: EquippableResponse | undefined;
}

interface TackContext {
  press: Press;
  snapshots: EquippableSnapshot[];
}

/** One key for all tack: an item put on can take another off. */
const tackChangeKey = ['equippedTack'];

/** Puts back the refused item alone: another change may be waiting (Equoria-kf1bx). */
function putBack(queryClient: QueryClient, inventoryItemId: string, context?: TackContext) {
  for (const { queryKey, data } of context?.snapshots ?? []) {
    const item = data?.tack.find((t) => t.id === inventoryItemId);
    if (!item) continue;
    queryClient.setQueryData<EquippableResponse>(queryKey, (prev) =>
      patchEquippableTack(prev, inventoryItemId, item.equippedToHorseId ?? null)
    );
  }
}

/** Reads the lists after the last answer; one read before it would undo a waiting change. */
function readEquippable(queryClient: QueryClient, error: unknown, context?: TackContext) {
  if (context && !isLastAnswer(context.press, error)) return;
  queryClient.invalidateQueries({ queryKey: ['equippable'] });
}

export function useEquipItem() {
  const queryClient = useQueryClient();

  return useMutation<unknown, Error, { inventoryItemId: string; horseId: number }, TackContext>({
    mutationKey: tackChangeKey,
    mutationFn: (variables) => inventoryApi.equipItem(variables),
    onMutate: async (variables) => {
      const press = pressed(queryClient, tackChangeKey, variables.inventoryItemId);
      await queryClient.cancelQueries({ queryKey: ['equippable', variables.horseId] });
      // Snapshot every cached equippable view (we may need to restore them on error).
      const cache = queryClient.getQueryCache();
      const snapshots: EquippableSnapshot[] = cache
        .findAll({ queryKey: ['equippable'] })
        .map((q) => ({
          queryKey: q.queryKey,
          data: queryClient.getQueryData<EquippableResponse>(q.queryKey),
        }));
      // Optimistically flip the target equippable view.
      queryClient.setQueryData<EquippableResponse>(['equippable', variables.horseId], (prev) =>
        patchEquippableTack(prev, variables.inventoryItemId, variables.horseId)
      );
      return { press, snapshots };
    },
    onError: (_err, { inventoryItemId }, context) => {
      putBack(queryClient, inventoryItemId, context);
    },
    onSettled: (_data, error, variables, context) => {
      // A read of the horse under way may be older than the tack put on (Equoria-kf1bx).
      const horse = horseQueryKeys.detail(variables.horseId);
      if (isBeingRead(queryClient, horse)) readAgain(queryClient, horse);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      readEquippable(queryClient, error, context);
      // Equoria-bvddn.33: the real horse-detail cache key is ['horses', id]
      // (horseQueryKeys.detail) — ['horse', horseId] (singular) matches no
      // cached query, so equipping tack never refreshed the horse detail page.
      queryClient.invalidateQueries({ queryKey: horse });
    },
  });
}

export function useUnequipItem() {
  const queryClient = useQueryClient();

  return useMutation<unknown, Error, { inventoryItemId: string }, TackContext>({
    mutationKey: tackChangeKey,
    mutationFn: (variables) => inventoryApi.unequipItem(variables),
    onMutate: async (variables) => {
      const press = pressed(queryClient, tackChangeKey, variables.inventoryItemId);
      await queryClient.cancelQueries({ queryKey: ['equippable'] });
      const cache = queryClient.getQueryCache();
      const snapshots: EquippableSnapshot[] = cache
        .findAll({ queryKey: ['equippable'] })
        .map((q) => ({
          queryKey: q.queryKey,
          data: queryClient.getQueryData<EquippableResponse>(q.queryKey),
        }));
      // Optimistically clear equippedToHorseId on this item across every cached view.
      for (const snap of snapshots) {
        queryClient.setQueryData<EquippableResponse>(snap.queryKey, (prev) =>
          patchEquippableTack(prev, variables.inventoryItemId, null)
        );
      }
      return { press, snapshots };
    },
    onError: (_err, { inventoryItemId }, context) => {
      putBack(queryClient, inventoryItemId, context);
    },
    onSettled: (_data, error, _variables, context) => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      readEquippable(queryClient, error, context);
    },
  });
}
