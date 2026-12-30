/**
 * The seller's side of the Sale Catalog (Equoria-aqxv4.6): a page of My listings, and
 * the changes "Edit listing" makes.
 */
import { useCallback } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { horseMarketplaceApi } from '@/lib/api-client';
import { studsApi, type StudMode } from '@/lib/api/studs';
import { answerInTime } from '@/lib/http/answerInTime';
import { currentPriceOf } from './useMarketplace';
import { studKeys } from './useStuds';

export const saleListingKeys = {
  page: (page: number) => ['marketplace', 'my-listings', { page }] as const,
  change: (horseId: number) => ['change-listing', horseId] as const,
};

export function useSaleListings(page: number) {
  return useQuery({
    queryKey: saleListingKeys.page(page),
    queryFn: () => horseMarketplaceApi.myListingsPage(page),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    // Offline: as in useSaleCatalog.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

/** Reads a page of My listings again now: as useReadCatalogAgain. */
export function useReadListingsAgain(page: number) {
  const client = useQueryClient();
  return useCallback(async () => {
    const book = { queryKey: saleListingKeys.page(page), exact: true };
    await client.cancelQueries(book);
    await client.refetchQueries(book);
  }, [client, page]);
}

/** One change to a horse's listing. Each is a request of its own. */
export type ListingChange =
  | { kind: 'list'; price: number }
  | { kind: 'price'; price: number; expectedPrice: number }
  | { kind: 'offSale' }
  /** `mode` only when the player changed it: without one the server keeps his. */
  | { kind: 'stud'; fee: number; mode?: StudMode }
  | { kind: 'offStud' };

export interface ListingOutcome {
  change: ListingChange;
  /** Why it was not made; undefined when it was. */
  error?: unknown;
}

function send(horseId: number, change: ListingChange, signal: AbortSignal): Promise<unknown> {
  switch (change.kind) {
    case 'list':
      return horseMarketplaceApi.listHorse({ horseId, price: change.price }, { signal });
    case 'price': {
      const { price, expectedPrice } = change;
      return horseMarketplaceApi.changeSalePrice(horseId, { price, expectedPrice }, { signal });
    }
    case 'offSale':
      return horseMarketplaceApi.delistHorse(horseId, { signal });
    case 'stud':
      return studsApi.standAtStud(horseId, change.fee, change.mode, { signal });
    case 'offStud':
      return studsApi.takeOffStud(horseId, { signal });
  }
}

async function make(horseId: number, change: ListingChange): Promise<ListingOutcome> {
  try {
    await answerInTime((signal) => send(horseId, change, signal));
  } catch (error) {
    // An earlier press whose answer was lost had already set this very price.
    const isSetAlready = change.kind === 'price' && currentPriceOf(error) === change.price;
    if (!isSetAlready) return { change, error };
  }
  return { change };
}

/** Makes the changes one after the other and says how each went. It never fails itself. */
export function useChangeListing(horseId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationKey: saleListingKeys.change(horseId),
    networkMode: 'always',
    mutationFn: async (changes: ListingChange[]) => {
      const outcomes: ListingOutcome[] = [];
      for (const change of changes) outcomes.push(await make(horseId, change));
      return outcomes;
    },
    // After a refusal too: the listing is then not what the player was shown.
    onSettled: () => {
      for (const queryKey of [['marketplace'], ['horses'], studKeys.allRequests]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
}
