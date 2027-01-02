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
import { inventoryApi, EquippableResponse, type HorseSummary } from '@/lib/api-client';
import type { InventoryData } from '@/lib/api/inventory';
import { horseQueryKeys } from '@/hooks/api/useHorses';
import { isLastAnswer, pressed, type Press } from './crossingChanges';
import { readAgain } from './readAgain';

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

/** What a tack change concerns, as far as the lists held at the press say. */
interface TackMove {
  /** The piece's catalogue id, which is what a horse's read lists. */
  itemId?: string;
  /** The horse it came off and the one it went on. */
  horseIds: number[];
}

interface TackContext {
  press: Press;
  snapshots: EquippableSnapshot[];
  move: TackMove;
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

/** Call before the optimistic patch, which forgets where the piece was. */
function tackMove(queryClient: QueryClient, inventoryItemId: string, wentOn?: number): TackMove {
  const inventories = queryClient.getQueriesData<InventoryData>({ queryKey: ['inventory'] });
  const equippables = queryClient.getQueriesData<EquippableResponse>({ queryKey: ['equippable'] });
  const listed = [
    ...inventories.flatMap(([, data]) => data?.items ?? []),
    ...equippables.flatMap(([, data]) => data?.tack ?? []),
  ].filter((piece) => piece.id === inventoryItemId);
  const horseIds = [...listed.map((piece) => piece.equippedToHorseId), wentOn].filter(
    (id): id is number => typeof id === 'number'
  );
  return { itemId: listed[0]?.itemId, horseIds };
}

/** True when a horse's held read lists the piece, or when which piece it is is not known. */
function mayShow(horse: HorseSummary | undefined, itemId?: string) {
  return (
    !itemId ||
    Object.values(horse?.tack ?? {})
      .flat()
      .includes(itemId)
  );
}

/**
 * The Tack tab shows what a horse wears from its own read (Equoria-3ojam). A horse being
 * looked at, or one the change concerns, is read again now, in place of any read under way.
 * Any other is read when next opened; if its held read lists the piece, that read is
 * dropped, so that the old tack never shows.
 */
function refreshHorseTack(queryClient: QueryClient, { itemId, horseIds }: TackMove) {
  const horses = queryClient.getQueryCache().findAll({
    queryKey: horseQueryKeys.all,
    // A horse's own read, ['horses', id]: not what sits under it, nor ['horses', 'stable-home'].
    predicate: ({ queryKey }) => queryKey.length === 2 && typeof queryKey[1] === 'number',
  });
  for (const query of horses) {
    const { queryKey } = query;
    const exact = { queryKey, exact: true };
    if (query.getObserversCount() > 0) {
      readAgain(queryClient, queryKey);
    } else if (horseIds.includes(queryKey[1] as number)) {
      query.reset();
      // A failure stays on the query, and opening the horse reads it once more.
      void queryClient.prefetchQuery({ ...query.options, queryKey });
    } else if (mayShow(query.state.data as HorseSummary | undefined, itemId)) {
      queryClient.removeQueries(exact);
    } else {
      // Stopping a first read this way leaves it ready to be asked again.
      void queryClient.cancelQueries(exact);
      void queryClient.invalidateQueries({ ...exact, refetchType: 'none' });
    }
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
      const move = tackMove(queryClient, variables.inventoryItemId, variables.horseId);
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
      return { press, snapshots, move };
    },
    onError: (_err, { inventoryItemId }, context) => {
      putBack(queryClient, inventoryItemId, context);
    },
    onSettled: (_data, error, variables, context) => {
      if (context) refreshHorseTack(queryClient, context.move);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      readEquippable(queryClient, error, context);
      // Equoria-bvddn.33: the real horse-detail cache key is ['horses', id]
      // (horseQueryKeys.detail) — ['horse', horseId] (singular) matches no
      // cached query, so equipping tack never refreshed the horse detail page.
      // This marks the horse and what sits under its key; the horse itself is seen to above.
      queryClient.invalidateQueries({
        queryKey: horseQueryKeys.detail(variables.horseId),
        refetchType: 'none',
      });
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
      const move = tackMove(queryClient, variables.inventoryItemId);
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
      return { press, snapshots, move };
    },
    onError: (_err, { inventoryItemId }, context) => {
      putBack(queryClient, inventoryItemId, context);
    },
    onSettled: (_data, error, _variables, context) => {
      if (context) refreshHorseTack(queryClient, context.move);
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      readEquippable(queryClient, error, context);
    },
  });
}
