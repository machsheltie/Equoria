/**
 * useMarketplace hooks (Epic 21)
 *
 * React Query hooks for the horse marketplace system.
 *   - useMarketplaceSearch(filters)    → the all-horses search (for sale and/or at stud)
 *   - useSaleCatalog(filters)          → the same search, a Sale Catalog page at a time
 *   - useReadCatalogAgain(filters)     → reads that page again now, for Try again
 *   - useCoatColors()                  → every coat color in the game (color dropdown)
 *   - useMyListings()                  → seller's active listings
 *   - useSaleHistory()                 → user's buy + sell history, a page at a time
 *   - useListHorse()                   → mutation: list a horse for sale
 *   - useDelistHorse()                 → mutation: remove a listing
 *   - useBuyHorse()                    → mutation: purchase a horse atomically
 */

import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  keepPreviousData,
  notifyManager,
  useInfiniteQuery,
  useQuery,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  horseMarketplaceApi,
  ApiError,
  MarketplaceSearchFilters,
  MarketplaceSearchHorse,
} from '@/lib/api-client';
import {
  currentPriceOf,
  noteBought,
  nextPress,
  noteRefusal,
  noteUnanswered,
  readSinceRefusal,
  rowsSay,
  takeDown,
  useNewsForBuy,
} from './saleNews';
import { useIsMutatingNow } from './useMutatingNow';
import { isNotHersRead } from './useStuds';
import { refreshWhoCanTrain } from './useTraining';
import { isRefusal } from '@/lib/http/conflict';

export function useMarketplaceSearch(filters: MarketplaceSearchFilters, enabled = true) {
  return useQuery({
    queryKey: ['marketplace', 'search', filters],
    queryFn: ({ client }) => takeDown(client, () => horseMarketplaceApi.search(filters), rowsSay),
    // Owner ruling 2026-12-04 (Equoria-h3b6u / BF-02): unticking both For sale
    // and At stud searches ALL horses in Equoria, so every combination is valid.
    enabled,
    staleTime: 60_000,
  });
}

/** How many horses a page of the Sale Catalog holds (Q-DESK-1251 A). */
export const catalogPageSize = 30;

const catalogKey = (filters: MarketplaceSearchFilters) => [
  'marketplace',
  'search',
  filters,
  { limit: catalogPageSize },
];

/**
 * One page of the Sale Catalog (Equoria-aqxv4.5). The page before stays in the book,
 * as `isPlaceholderData`, until the next one is read.
 */
export function useSaleCatalog(filters: MarketplaceSearchFilters) {
  return useQuery({
    queryKey: catalogKey(filters),
    queryFn: ({ client }) =>
      takeDown(client, () => horseMarketplaceApi.search(filters, catalogPageSize), rowsSay),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    // Offline this read fails, so the catalog can say so with Try again. The default
    // networkMode 'online' pauses it instead: no data, no error. With 'always' the read
    // is made again by itself only when asked: once the connection is back.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

/**
 * Reads a page of the Sale Catalog again now. While a failed read waits to try again by
 * itself, `refetch` only hands back that wait, so the waiting read is ended first.
 */
export function useReadCatalogAgain(filters: MarketplaceSearchFilters) {
  const qc = useQueryClient();
  return useCallback(async () => {
    const page = { queryKey: catalogKey(filters), exact: true };
    await qc.cancelQueries(page);
    await qc.refetchQueries(page);
  }, [qc, filters]);
}

/** Every coat color in the game, for the search's color dropdown (Equoria-merxy). */
export function useCoatColors() {
  return useQuery({
    // Not under ['marketplace']: buying or listing a horse never changes the colors.
    queryKey: ['coat-colors'],
    queryFn: () => horseMarketplaceApi.coatColors(),
    staleTime: Infinity,
    // Offline: as in useSaleCatalog.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

export function useMyListings() {
  return useQuery({
    queryKey: ['marketplace', 'my-listings'],
    queryFn: () => horseMarketplaceApi.myListings(),
    staleTime: 30_000,
  });
}

/**
 * Sale history, newest first, a server page at a time (Equoria-r8uzh). `data`
 * is every loaded page as one list; `fetchNextPage` loads the next older one.
 */
export function useSaleHistory() {
  return useInfiniteQuery({
    queryKey: ['marketplace', 'history'],
    queryFn: ({ pageParam }) => horseMarketplaceApi.saleHistory(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.pageInfo?.nextCursor ?? undefined,
    select: (history) => history.pages.flatMap((page) => page.data),
    staleTime: 60_000,
  });
}

/** Puts one horse up for sale. Another horse is free to be listed meanwhile. */
export function useListHorse(horseId: number) {
  const qc = useQueryClient();
  const mutationKey = ['marketplace', 'list', horseId];
  // From the cache, so a page left and opened again still shows it (Equoria-r4j5y).
  const isListing = useIsMutatingNow(mutationKey);
  const mutation = useMutation({
    mutationKey,
    mutationFn: (price: number) => horseMarketplaceApi.listHorse({ horseId, price }),
    // q173: success is the page changing (the horse shows as for sale); no pop-up.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      qc.invalidateQueries({ queryKey: ['horses'] });
    },
  });
  /** As of now: a second press can come before `isPending` has been drawn. */
  return { ...mutation, isListing, isRunning: () => qc.isMutating({ mutationKey }) > 0 };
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

export { currentPriceOf };

/** True when a purchase was refused because the horse no longer has the color it was shown in. */
const isColorChanged = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as { code?: unknown }).code === 'colorChanged';

/** What a purchase says it saw. */
interface HorsePurchase {
  horseId: number;
  price: number;
  color: string | null;
}

/** A purchase as it is sent, with the number of its press. */
type PressedPurchase = HorsePurchase & { press: number };

/**
 * Drops the reads of the catalog and of this horse that are under way. An invalidation alone
 * waits for a first read, asked before the refusal, and asks nothing after it.
 */
function dropReadsUnderWay(qc: QueryClient, horseId: number) {
  void qc.cancelQueries({ queryKey: ['marketplace'] });
  void qc.cancelQueries({
    queryKey: ['horses', horseId],
    predicate: (query) => !isNotHersRead(query),
  });
}

export function useBuyHorse() {
  const qc = useQueryClient();
  const buy = useMutation({
    mutationFn: ({ horseId, price, color }: PressedPurchase) =>
      horseMarketplaceApi.buyHorse(horseId, price, color),
    onSuccess: (result, { horseId }) => {
      noteBought(qc, horseId);
      qc.setQueryData(['profile'], (old: { user: Record<string, unknown> } | undefined) => {
        if (!old?.user) return old;
        return { ...old, user: { ...old.user, money: result.newBalance } };
      });
      qc.invalidateQueries({ queryKey: ['marketplace'] });
      qc.invalidateQueries({ queryKey: ['horses'] });
      refreshWhoCanTrain(qc);
      qc.invalidateQueries({ queryKey: ['profile'] }); // background sync after instant update
      qc.invalidateQueries({ queryKey: ['game-notifications'] });
    },
    // A refusal says that the listing or the balance is not what the page showed
    // (Equoria-6p398.13, Equoria-gt5pt); without an answer nothing is known. The refusal
    // itself is said by the surface that owns the button (owner ruling 2026-10-28, q161),
    // never in the server's own words.
    onError: (err: Error, { horseId, press }) => {
      const error = err as unknown as ApiError;
      if (!isRefusal(error) || error.statusCode === 401 || error.statusCode === 429) {
        noteUnanswered(qc, horseId);
        return;
      }
      // Drawn in one go: the words must not come on a page that is just being replaced.
      notifyManager.batch(() => {
        // Before anything is asked again below, which then counts as newer.
        noteRefusal(qc, horseId, 'sale', error, undefined, press);
        dropReadsUnderWay(qc, horseId);
        qc.invalidateQueries({ queryKey: ['marketplace'] });
        qc.invalidateQueries({ queryKey: ['horses'], predicate: (query) => !isNotHersRead(query) });
        // A horse that is the player's by now is shown by her own read of it, so that one is read.
        if (error.code === 'alreadyYours') {
          qc.invalidateQueries({ queryKey: ['horses', horseId], exact: true });
        }
        qc.invalidateQueries({ queryKey: ['profile'] });
      });
    },
    // An answer that comes while the player is on another page waits for the way back to the
    // Sale Catalog, however long that takes (useLeftPurchase).
    gcTime: Infinity,
  });
  return {
    ...buy,
    /** Gives back the number of the press. */
    mutate: (purchase: HorsePurchase, options?: Parameters<typeof buy.mutate>[1]) => {
      const press = nextPress();
      buy.mutate({ ...purchase, press }, options);
      return press;
    },
    mutateAsync: (purchase: HorsePurchase, options?: Parameters<typeof buy.mutateAsync>[1]) =>
      buy.mutateAsync({ ...purchase, press: nextPress() }, options),
  };
}

/**
 * Reads one horse for sale again by its number: a search with a color in it may no longer hold
 * it (Equoria-li9s4.5). If the read fails, the buyer's next press is refused again and reads again.
 * The same when a refusal came after it was asked; after a newer read, what that one says is
 * passed on (Equoria-s942n).
 */
export function useReadListingAgain(onRead: (_horse: MarketplaceSearchHorse) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (horseId: number) =>
      takeDown(
        client,
        () => horseMarketplaceApi.search({ forSale: true, atStud: false, horseId }),
        rowsSay
      ),
    onSuccess: ({ horses: [now] }) => {
      const said = now && readSinceRefusal(client, now.id);
      if (said?.sale) onRead({ ...now, ...said });
    },
  });
}

/**
 * Reads one horse as it is now, for sale or not: after a refusal the ring shows what is true
 * (Equoria-aqxv4.6). The answer goes to the horse's news (saleNews), where a newer one stands.
 */
export function useReadHorseNow() {
  const client = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: (horseId: number) =>
      takeDown(
        client,
        () => horseMarketplaceApi.search({ forSale: false, atStud: false, horseId }),
        // No such horse any more: nothing to buy, and nobody at stud.
        ({ horses: [now] }) => [[horseId, now ?? { sale: null, stud: null }]]
      ),
  });
}

/**
 * Buy a horse at the price on its button. When the seller has changed the
 * price, the refusal carries the new one and the button shows it; the next
 * click buys at that price. No confirm page (owner ruling 2026-10-26).
 *
 * `horseId` lets a price read since the last refusal, lower than the one it gave, bring the
 * button back down again, and `isGone` say that the horse is known to be off sale
 * (Equoria-s942n); the sale ring asks for none, so its own price stays as the refusal left it
 * until the next one.
 *
 * `onColorChanged` runs when the horse got another color after it was shown
 * (Equoria-li9s4.5): the caller reads the listing again.
 */
export function useBuyAtShownPrice(listedPrice: number, horseId?: number) {
  const buy = useBuyHorse();
  const [seen, setSeen] = useState<{ listed: number; price: number } | null>(null);
  // A read can renew the listing while a purchase is under way; its refusal is newer still.
  const listedNow = useRef(listedPrice);
  useLayoutEffect(() => {
    listedNow.current = listedPrice;
  }, [listedPrice]);
  const news = useNewsForBuy(horseId);
  // Without a read since the refusal, any listing is older than the price it gave.
  const refused = news?.priceRead ? undefined : news?.refusedPrice;
  // Off sale only while that is the newest thing heard: any later failure but "off sale" ends it.
  const isGone = news?.said.sale === null && !news.isOffSaleOutdated;
  const known = news?.priceRead ? news.said.sale?.price : refused;
  const kept = refused ?? (seen && seen.listed === listedPrice ? seen.price : listedPrice);
  const price = known === undefined ? kept : Math.min(kept, known);
  if (known !== undefined && (seen?.listed !== listedPrice || seen?.price !== price)) {
    setSeen({ listed: listedPrice, price });
  }
  const mutate = (
    { horseId, color }: Omit<HorsePurchase, 'price'>,
    {
      onSuccess,
      onColorChanged,
      onSettled,
    }: { onSuccess?: () => void; onColorChanged?: () => void; onSettled?: () => void } = {}
  ) =>
    buy.mutate(
      { horseId, price, color },
      {
        onSuccess,
        onSettled,
        onError: (error) => {
          const current = currentPriceOf(error);
          if (current !== undefined) setSeen({ listed: listedNow.current, price: current });
          if (isColorChanged(error)) onColorChanged?.();
        },
      }
    );
  const { isPending, isError, isSuccess, error, variables } = buy;
  const press = variables?.press;
  return { price, isGone, mutate, isPending, isError, isSuccess, error, press };
}
