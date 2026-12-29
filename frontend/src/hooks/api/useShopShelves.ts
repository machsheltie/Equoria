/**
 * The players' shelf in the Tack Shop (Equoria-8o83w.3): reading it, and buying, listing or
 * taking back one piece.
 *
 * An action has not settled until the shelf, the inventory and the player's EQ have been read
 * again, after a refusal or a lost answer too, and nothing else can be pressed meanwhile: the
 * next piece on the same button may cost more. Sending a request twice is harmless in itself.
 * It names one piece, and the server moves that piece once.
 */

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { shopShelvesApi, type ShopShelves } from '@/lib/api/shopShelves';
import { answerInTime } from '@/lib/http/answerInTime';
import type { ApiError } from '@/lib/http/types';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

export const shelfKeys = {
  all: ['shop-shelves'] as const,
  tackShop: () => [...shelfKeys.all, 'tackShop'] as const,
  action: () => [...shelfKeys.all, 'action'] as const,
};

/** One press at the shelf. `goodId` says which row it was, for the page only. */
export type ShelfAction = { goodId: string } & (
  | { kind: 'buy' | 'takeBack'; pieceId: string }
  | { kind: 'list'; inventoryItemId: string; price: number }
);

const readTackShop = () => answerInTime((signal) => shopShelvesApi.getTackShop(signal));

function send(action: ShelfAction, signal: AbortSignal): Promise<unknown> {
  if (action.kind === 'list') {
    const { inventoryItemId, price } = action;
    return shopShelvesApi.list({ inventoryItemId, price }, signal);
  }
  const { kind, pieceId } = action;
  return shopShelvesApi[kind]({ pieceId }, signal);
}

/**
 * Reads all three again and waits. Never throws: a failed shelf read leaves its error on the
 * query, and the page then shows that and sells nothing. The other two are not waited for
 * longer than one answer may take, so a silent connection cannot keep the shelf shut.
 */
async function readAgain(queryClient: QueryClient): Promise<void> {
  const others = Promise.all([
    queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    queryClient.invalidateQueries({ queryKey: ['profile'] }),
  ]);
  // Drops a shelf read that began earlier; the next line joins the new one, or starts it when
  // the player has left the page. Unlike `invalidateQueries` it also waits while offline.
  void queryClient.invalidateQueries({ queryKey: shelfKeys.tackShop() });
  await queryClient.prefetchQuery({ queryKey: shelfKeys.tackShop(), queryFn: readTackShop });
  // Settled either way: those reads keep their own errors, and this only ends the wait.
  await Promise.allSettled([answerInTime(() => others)]);
}

/** Read anew each time the page opens: other players buy and sell from it. */
export function useShopShelves() {
  return useQuery<ShopShelves, ApiError>({
    queryKey: shelfKeys.tackShop(),
    queryFn: readTackShop,
    staleTime: 0,
  });
}

/** Whether an action is still running, wherever it was started: it outlives the page. */
export function useShelfBusy(): boolean {
  return useIsMutatingNow(shelfKeys.action());
}

export function useShelfAction() {
  const queryClient = useQueryClient();
  return useMutation<unknown, ApiError, ShelfAction>({
    mutationKey: shelfKeys.action(),
    mutationFn: (action) => answerInTime((signal) => send(action, signal)),
    onSettled: () => readAgain(queryClient),
  });
}
