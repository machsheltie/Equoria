/**
 * Bridleway Clothiers hooks (Equoria-e31ko.4): the storefront, and buying one piece in
 * one color. A purchase moves EQ (the profile's balance) and fills the wardrobe (her
 * own avatar read), so both are refreshed.
 *
 * An answer can be lost after the server saved the purchase (Equoria-e31ko.7). The purchase
 * then stays pending until the wardrobe has been read again, and nothing can be bought while
 * one is pending. A retry is safe even if that read came before the save: it carries the same
 * key, and the server does not charge for it again (Equoria-e31ko.18).
 *
 * Neither wait, for the purchase or then for the wardrobe, lasts longer than `longestWaitMs`,
 * so a connection that goes silent cannot keep the shop shut. A refusal is an answer: it is
 * shown at once and waits for nothing. When the price has changed, the refusal carries the new
 * one, and the button shows it at once (Equoria-dhwh1).
 */

import { onlineManager, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { avatarApi } from '@/lib/api/avatar';
import { clothiersApi } from '@/lib/api/clothiers';
import type {
  ClothiersPurchase,
  ClothiersPurchaseResult,
  ClothiersStorefront,
} from '@/lib/api/clothiers';
import { answerInTime, longestWaitMs, noAnswer } from '@/lib/http/answerInTime';
import type { ApiError } from '@/lib/http/types';
import { avatarKeys, type OwnAvatar } from './useAvatar';
import { currentPriceOf } from './useMarketplace';
import { useIsMutatingNow } from '@/hooks/api/useMutatingNow';

export type { ClothiersPurchaseResult, ClothiersStorefront };

export const clothiersKeys = {
  all: ['bridleway-clothiers'] as const,
  storefront: () => [...clothiersKeys.all, 'storefront'] as const,
  purchase: () => [...clothiersKeys.all, 'purchase'] as const,
  wardrobeAfterRefusal: () => [...clothiersKeys.all, 'wardrobeAfterRefusal'] as const,
};

/** The server said no, so this request saved nothing. Any other failure leaves that open. */
const isRefusal = ({ statusCode }: ApiError) =>
  statusCode >= 400 && statusCode < 500 && statusCode !== 408;

/**
 * Reads the wardrobe anew. Never throws: after a failed read the page shows that her wardrobe
 * didn't load, and sells nothing. It reads even if she has left the shop.
 *
 * One limit covers the whole wait, retries included. It stands outside the query, because a
 * page that redraws or mounts gives the query its own read function in place of this one. It
 * starts once the device is online; until then the wait is uncounted.
 */
async function readWardrobeAgain(queryClient: QueryClient): Promise<void> {
  const queryKey = avatarKeys.own();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gaveUp = false;
  const startLimit = () => {
    if (!onlineManager.isOnline()) return;
    timer ??= setTimeout(() => {
      gaveUp = true;
      // Not reverted: the read ends as failed, whatever attempt it had reached.
      void queryClient.cancelQueries({ queryKey }, { revert: false });
    }, longestWaitMs);
  };
  const stopListening = onlineManager.subscribe(startLimit);
  startLimit();
  // Drops any read that began before the purchase; the next line starts a new one.
  void queryClient.cancelQueries({ queryKey });
  await queryClient.prefetchQuery<OwnAvatar, ApiError>({ queryKey, queryFn: avatarApi.getOwn });
  stopListening();
  clearTimeout(timer);
  if (gaveUp) {
    const query = queryClient.getQueryCache().find<OwnAvatar, ApiError>({ queryKey });
    query?.setState({ error: noAnswer });
  }
}

/**
 * After a refusal: an earlier press may have been saved after all, so the wardrobe is read
 * behind the scenes. Nothing waits for it. It is a query of its own, so a failure leaves the
 * rack and the refusal in view. The answer is dropped if the wardrobe was read, or began to
 * be, in the meantime.
 */
async function refreshWardrobeQuietly(queryClient: QueryClient): Promise<void> {
  const wardrobe = avatarKeys.own();
  const queryKey = clothiersKeys.wardrobeAfterRefusal();
  // Drops any read that began before the refusal.
  void queryClient.cancelQueries({ queryKey: wardrobe });
  void queryClient.cancelQueries({ queryKey });
  const before = queryClient.getQueryState(wardrobe);
  await queryClient.prefetchQuery<OwnAvatar, ApiError>({
    queryKey,
    queryFn: avatarApi.getOwn,
    gcTime: 0,
  });
  const own = queryClient.getQueryData<OwnAvatar>(queryKey);
  if (own && before && queryClient.getQueryState(wardrobe) === before) {
    queryClient.setQueryData<OwnAvatar>(wardrobe, own);
  }
}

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
  return useIsMutatingNow(clothiersKeys.purchase());
}

export function usePurchaseClothiersPiece() {
  const queryClient = useQueryClient();
  return useMutation<ClothiersPurchaseResult, ApiError, ClothiersPurchase>({
    mutationKey: clothiersKeys.purchase(),
    mutationFn: (data) => answerInTime((signal) => clothiersApi.purchase(data, signal)),
    onSuccess: (result) => {
      queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
        old?.user ? { ...old, user: { ...old.user, money: result.remainingMoney } } : old
      );
    },
    onError: (error) => {
      const price = currentPriceOf(error);
      if (price === undefined) return;
      // onSettled reads the list again too, but the button does not wait for that.
      queryClient.setQueryData<ClothiersStorefront>(clothiersKeys.storefront(), (shop) =>
        shop ? { ...shop, price } : shop
      );
    },
    onSettled: async (_result, error) => {
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      // Too few coins says nothing about the rack; any other failure may mean it has changed.
      if (error && error.statusCode !== 400) {
        void queryClient.invalidateQueries({ queryKey: clothiersKeys.storefront() });
      }
      if (error && isRefusal(error)) {
        void refreshWardrobeQuietly(queryClient);
        return;
      }
      // Awaited: the purchase is settled only once the wardrobe is known again.
      await readWardrobeAgain(queryClient);
    },
  });
}
