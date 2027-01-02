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

import {
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { inventoryApi, EquippableResponse, type HorseSummary } from '@/lib/api-client';
import type { EquipResult, InventoryData, InventoryItem, UnequipResult } from '@/lib/api/inventory';
import { competitionKeys } from '@/hooks/api/useCompetitions';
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

/** What a successful answer says about the horses. */
interface TackAnswer {
  /** The slot that changed. */
  slot: InventoryItem['category'];
  /** Every piece and who wears it; none when changes crossed, as no one answer has the last word. */
  pieces: InventoryItem[];
}

function tackAnswer(
  data: EquipResult | UnequipResult | undefined,
  inventoryItemId: string,
  context: TackContext
): TackAnswer | undefined {
  const items = data?.items;
  const piece = items?.find((item) => item.id === inventoryItemId);
  if (!items || !piece) return undefined;
  return { slot: piece.category, pieces: context.press.all.length === 1 ? items : [] };
}

/** The held read with the changed slot emptied, or holding what the answer says is in it. */
function withSlot(horse: HorseSummary, { slot, pieces }: TackAnswer): HorseSummary {
  // Decorations stack in a list of their own, which the Tack tab does not show.
  if (slot === 'decorative') return horse;
  const tack = { ...horse.tack };
  const tackNames = { ...horse.tackNames };
  delete tack[slot];
  delete tackNames[slot];
  const worn = pieces.find((p) => p.category === slot && p.equippedToHorseId === horse.id);
  if (worn) {
    tack[slot] = worn.itemId;
    tackNames[slot] = worn.name;
  }
  return { ...horse, tack, tackNames };
}

/**
 * The Tack tab shows what a horse wears from its own read (Equoria-3ojam). The answer is
 * written into the held reads of the horses the change concerns, which are read again at
 * once. A horse being looked at (the header reads the one being equipped) is read again in
 * place, so its page does not blank. Any other is read when next opened; a held read that
 * lists the piece on a horse not known to wear it is dropped, so that old tack never shows.
 */
function refreshHorseTack(
  queryClient: QueryClient,
  { itemId, horseIds }: TackMove,
  answer?: TackAnswer
) {
  const horses = queryClient.getQueryCache().findAll({
    queryKey: horseQueryKeys.all,
    // A horse's own read, ['horses', id]: not what sits under it, nor ['horses', 'stable-home'].
    predicate: ({ queryKey }) => queryKey.length === 2 && typeof queryKey[1] === 'number',
  });
  for (const query of horses) {
    const { queryKey } = query;
    const exact = { queryKey, exact: true };
    const horseId = queryKey[1] as number;
    const isConcerned = horseIds.includes(horseId);
    const isWatched = query.getObserversCount() > 0;
    // Stopped before the write: stopping a read later would undo it.
    if (!isWatched) void queryClient.cancelQueries(exact);
    if (isConcerned && answer) {
      queryClient.setQueryData<HorseSummary>(queryKey, (held) => held && withSlot(held, answer));
    }
    if (isWatched) {
      readAgain(queryClient, queryKey);
      continue;
    }
    const isWearer = answer?.pieces.some(
      (p) => p.itemId === itemId && p.equippedToHorseId === horseId
    );
    if (!isWearer && mayShow(query.state.data as HorseSummary | undefined, itemId)) {
      queryClient.removeQueries(exact);
    } else {
      void queryClient.invalidateQueries({ ...exact, refetchType: 'none' });
    }
    // A failure stays on the query, and opening the horse reads it once more.
    if (isConcerned) void queryClient.prefetchQuery({ ...query.options, queryKey });
  }
}

/**
 * The other places that show what a horse wears (Equoria-zgkz4): its Discipline Scores, its
 * Training Grounds sheet and any show's entry options. One on screen is read again in place;
 * any other is dropped, so that it is read when next opened and never shows the old tack.
 */
function refreshTackViews(queryClient: QueryClient, horseIds: number[]) {
  const keys: QueryKey[] = [
    ...horseIds.flatMap((id) => [
      horseQueryKeys.disciplineScores(id),
      ['training', 'grounds', 'sheet', id],
    ]),
    [...competitionKeys.all, 'entryOptions'],
  ];
  for (const key of keys) {
    for (const query of queryClient.getQueryCache().findAll({ queryKey: key })) {
      if (query.getObserversCount() > 0) readAgain(queryClient, query.queryKey);
      else queryClient.removeQueries({ queryKey: query.queryKey, exact: true });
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

  return useMutation<EquipResult, Error, { inventoryItemId: string; horseId: number }, TackContext>(
    {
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
      onSettled: (data, error, variables, context) => {
        if (context) {
          const answer = tackAnswer(data, variables.inventoryItemId, context);
          refreshHorseTack(queryClient, context.move, answer);
          refreshTackViews(queryClient, context.move.horseIds);
        }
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
    }
  );
}

export function useUnequipItem() {
  const queryClient = useQueryClient();

  return useMutation<UnequipResult, Error, { inventoryItemId: string }, TackContext>({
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
    onSettled: (data, error, variables, context) => {
      if (context) {
        const answer = tackAnswer(data, variables.inventoryItemId, context);
        refreshHorseTack(queryClient, context.move, answer);
        refreshTackViews(queryClient, context.move.horseIds);
      }
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      readEquippable(queryClient, error, context);
    },
  });
}
