/**
 * The seller's side of the Sale Catalog (Equoria-aqxv4.6): a page of My listings, and
 * the changes "Edit listing" makes.
 */
import { useCallback, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { horseMarketplaceApi, type ApiError, type SaleListing } from '@/lib/api-client';
import { studsApi, type StudChange } from '@/lib/api/studs';
import { answerInTime, isAnswerLost } from '@/lib/http/answerInTime';
import { standingOf } from '@/lib/utils/horseListing';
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
  | ({ kind: 'stud' } & StudChange)
  | { kind: 'offStud' };

/** The horse's terms, for sale and at stud. */
export type ListingTerms = Pick<SaleListing, 'sale' | 'stud'>;

export interface ListingOutcome {
  change: ListingChange;
  /** Why it was not made; undefined when it was. */
  error?: unknown;
  /** The stud listing as the server wrote it. */
  stud?: ListingTerms['stud'];
  /** As it was read again, after an answer that was lost or told of another standing. */
  now?: ListingTerms;
}

/** The answer was lost and the listing could not be read since: it may have been made. */
export const isNotKnown = ({ error, now }: ListingOutcome) => isAnswerLost(error) && !now;

export const isNotAtStud = ({ error }: ListingOutcome) =>
  (error as Partial<ApiError> | undefined)?.code === 'notAtStud';

export const isAtStudAlready = ({ error }: ListingOutcome) =>
  (error as Partial<ApiError> | undefined)?.code === 'alreadyAtStud';

/** As every change here is answered for a horse that is another player's now. */
const notTheirs: ApiError = { message: 'Horse not found', status: 'fail', statusCode: 404 };

type OtherChange = Exclude<ListingChange, { kind: 'stud' }>;

function send(horseId: number, change: OtherChange, signal: AbortSignal): Promise<unknown> {
  switch (change.kind) {
    case 'list':
      return horseMarketplaceApi.listHorse({ horseId, price: change.price }, { signal });
    case 'price': {
      const { price, expectedPrice } = change;
      return horseMarketplaceApi.changeSalePrice(horseId, { price, expectedPrice }, { signal });
    }
    case 'offSale':
      return horseMarketplaceApi.delistHorse(horseId, { signal });
    case 'offStud':
      return studsApi.takeOffStud(horseId, { signal });
  }
}

async function make(horseId: number, change: ListingChange): Promise<ListingOutcome> {
  try {
    if (change.kind === 'stud') {
      const { studStatus, studFee } = await answerInTime((signal) =>
        studsApi.saveStudListing(horseId, change, { signal })
      );
      const mode = standingOf(studStatus);
      return { change, stud: mode === 'none' ? null : { mode, fee: studFee } };
    }
    await answerInTime((signal) => send(horseId, change, signal));
  } catch (error) {
    // An earlier press whose answer was lost had already set this very price.
    const isSetAlready = change.kind === 'price' && currentPriceOf(error) === change.price;
    if (!isSetAlready) return { change, error };
  }
  return { change };
}

function isMade(change: ListingChange, { sale, stud }: ListingTerms): boolean {
  switch (change.kind) {
    case 'list':
    case 'price':
      return sale?.price === change.price;
    case 'offSale':
      return sale === null;
    case 'stud': {
      const mode = change.mode ?? (change.isNew ? 'public' : stud?.mode);
      const isFeeMade = change.fee === undefined || stud?.fee === change.fee;
      return stud !== null && stud.mode === mode && isFeeMade;
    }
    case 'offStud':
      return stud === null;
  }
}

const isToRead = (each: ListingOutcome) =>
  isNotKnown(each) || isNotAtStud(each) || isAtStudAlready(each);

/** Reads the horse again when an answer left open what became of the listing. */
async function withTruth(horseId: number, outcomes: ListingOutcome[]): Promise<ListingOutcome[]> {
  try {
    const horse = await answerInTime((signal) => studsApi.visit(horseId, { signal }));
    const { isOwn, forSale, salePrice, stud } = horse;
    const now = { sale: forSale && salePrice !== null ? { price: salePrice } : null, stud };
    return outcomes.map((each) => {
      if (!isToRead(each)) return each;
      if (!isOwn) return { change: each.change, error: notTheirs };
      const isLostButMade = isNotKnown(each) && isMade(each.change, now);
      return { change: each.change, error: isLostButMade ? undefined : each.error, now };
    });
  } catch {
    // swallowed-catch: listing-read-again - the outcomes stay open, and the window says so
    return outcomes;
  }
}

interface ListingAsk {
  changes?: ListingChange[];
  /** What an earlier press left open: it is only read again, nothing is sent twice. */
  earlier?: ListingOutcome[];
}

/** Makes the changes one after the other and says how each went. It never fails itself. */
export function useChangeListing(horseId: number) {
  const client = useQueryClient();
  /** An answer was lost, and the listing is being read again. */
  const [isReadingAgain, setIsReadingAgain] = useState(false);
  const save = useMutation({
    mutationKey: saleListingKeys.change(horseId),
    networkMode: 'always',
    mutationFn: async ({ changes = [], earlier = [] }: ListingAsk) => {
      const outcomes = [...earlier];
      for (const change of changes) outcomes.push(await make(horseId, change));
      if (!outcomes.some(isToRead)) return outcomes;
      setIsReadingAgain(outcomes.some(isNotKnown));
      const known = await withTruth(horseId, outcomes);
      setIsReadingAgain(false);
      return known;
    },
    // After a refusal too: the listing is then not what the player was shown.
    onSettled: () => {
      // A first read asked before the change would bring the old listing back.
      void client.cancelQueries({ queryKey: ['marketplace'] });
      for (const queryKey of [['marketplace'], ['horses'], studKeys.allRequests]) {
        void client.invalidateQueries({ queryKey });
      }
    },
  });
  return { save, isReadingAgain };
}
