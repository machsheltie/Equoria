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
 * No wait lasts longer than `longestWaitMs`, so a connection that goes silent cannot keep the
 * shop shut. A refusal is an answer: it is shown at once and waits for nothing.
 */

import { useIsMutating, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import { avatarApi } from '@/lib/api/avatar';
import { clothiersApi } from '@/lib/api/clothiers';
import type { ClothiersPurchaseResult, ClothiersStorefront } from '@/lib/api/clothiers';
import type { ApiError } from '@/lib/http/types';
import { avatarKeys, type OwnAvatar } from './useAvatar';

export type { ClothiersPurchaseResult, ClothiersStorefront };

export const clothiersKeys = {
  all: ['bridleway-clothiers'] as const,
  storefront: () => [...clothiersKeys.all, 'storefront'] as const,
  purchase: () => [...clothiersKeys.all, 'purchase'] as const,
};

const longestWaitMs = 20_000;

/** The error for an answer that did not come in time: to the player, a lost connection. */
const noAnswer: ApiError = { message: 'No answer in time', status: 'error', statusCode: 0 };

/**
 * The answer to `ask`, or `noAnswer` once the longest wait is over. It covers everything the
 * request waits for (its security token, a sign-in renewal), and `signal` stops a request
 * that had not been sent by then from going out later.
 */
async function answerInTime<T>(ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(noAnswer);
      stop.abort();
    }, longestWaitMs);
  });
  try {
    return await Promise.race([ask(stop.signal), tooLate]);
  } finally {
    clearTimeout(timer);
  }
}

/** The server said no, so this purchase was not saved. Any other failure leaves that open. */
const isRefusal = ({ statusCode }: ApiError) =>
  statusCode >= 400 && statusCode < 500 && statusCode !== 408;

/**
 * Reads the wardrobe anew. Never throws: after a failed read the page shows that her wardrobe
 * didn't load, and sells nothing. While the device is offline it waits, uncounted, and it
 * reads even if she has left the shop.
 */
function readWardrobeAgain(queryClient: QueryClient): Promise<void> {
  const queryKey = avatarKeys.own();
  const { retry = false } = queryClient.defaultQueryOptions<OwnAvatar, ApiError>({ queryKey });
  let giveUpAt: number | undefined;
  // Drops any read that began before the purchase; the next line starts a new one.
  void queryClient.cancelQueries({ queryKey });
  return queryClient.prefetchQuery<OwnAvatar, ApiError>({
    queryKey,
    queryFn: () => {
      giveUpAt ??= Date.now() + longestWaitMs;
      return answerInTime(avatarApi.getOwn);
    },
    // The client's usual retries, but none after a silent connection or a long wait.
    retry: (failures, error) =>
      error !== noAnswer &&
      Date.now() < (giveUpAt ?? 0) &&
      (typeof retry === 'function' ? retry(failures, error) : failures < Number(retry)),
  });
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
  return useIsMutating({ mutationKey: clothiersKeys.purchase() }) > 0;
}

export function usePurchaseClothiersPiece() {
  const queryClient = useQueryClient();
  return useMutation<ClothiersPurchaseResult, ApiError, { item: string; color: string }>({
    mutationKey: clothiersKeys.purchase(),
    mutationFn: (data) => answerInTime((signal) => clothiersApi.purchase(data, signal)),
    onSuccess: (result) => {
      queryClient.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) =>
        old?.user ? { ...old, user: { ...old.user, money: result.remainingMoney } } : old
      );
    },
    onSettled: async (_result, error) => {
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      // Too few coins says nothing about the rack; any other failure may mean it has changed.
      if (error && error.statusCode !== 400) {
        void queryClient.invalidateQueries({ queryKey: clothiersKeys.storefront() });
      }
      if (error && isRefusal(error)) return;
      // Awaited: the purchase is settled only once the wardrobe is known again.
      await readWardrobeAgain(queryClient);
    },
  });
}
