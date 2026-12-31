/**
 * What is known of a horse whose purchase or booking was refused, and when that was asked
 * (Equoria-gt5pt). The pages of the catalog and the shortlist, a visit to the horse's page
 * and the ring's own lookup can overlap and be answered in any order. Whatever was asked last
 * decides, and a refusal beats everything asked before it came. A read that fails or is
 * dropped says nothing. Until something is refused or bought, or a booking of him is sent, there
 * is no news of a horse, and the pages show what they read.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  notifyManager,
  skipToken,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { ApiError, MarketplaceSearchHorse, MarketplaceSearchResult } from '@/lib/api-client';

type Said = Partial<MarketplaceSearchHorse>;

/**
 * A refusal and the number of the press it answers. Two are the same one only when the numbers
 * are: the query cache may keep an older object in place of an equal one, or a copy.
 */
interface Refusal {
  press: number;
  error: ApiError;
}

export interface SaleNews {
  /** Its place among everything that was asked or refused. */
  asked: number;
  said: Said;
  /**
   * For the words of a page that shows the horse, so forgotten when the horse leaves it. A
   * purchase and a booking can both be refused, and neither takes the other's words away.
   */
  refusals?: { sale?: Refusal; stud?: Refusal };
  /**
   * Set once a read has said something of the sale since the last refusal, so its price is
   * newer than the one the refusal gave (Equoria-s942n).
   */
  priceRead?: true;
  /**
   * The price that a refusal gave. It stands until a read newer than the refusal, or a refusal
   * that has the horse off sale.
   */
  refusedPrice?: number;
  /**
   * A purchase failed since, without a word that the horse is off sale: what `said` holds of
   * that is not the newest thing heard. Only the Buy button of a window asks for this.
   */
  isOffSaleOutdated?: boolean;
}

/** Everything asked or refused is numbered as it happens. */
let lastNumber = 0;
const nextNumber = () => (lastNumber += 1);

/**
 * The number of a press that buys or books, given when it is made and sent along with it. Its
 * answer is known by it, so that one part of a page tells it, once. Never given twice, also
 * not to another player.
 */
export const nextPress = nextNumber;

const newsKey = (horseId: number) => ['saleNews', horseId] as const;

const change = (
  client: QueryClient,
  horseId: number,
  next: (_was: SaleNews | undefined) => SaleNews | undefined
) => {
  // A page that asks only for the price (useKnownPrice) does not watch the horse, so what
  // nobody watches must not be thrown away after a few minutes.
  client.setQueryDefaults(['saleNews'], { gcTime: Infinity });
  return client.setQueryData<SaleNews>(newsKey(horseId), next);
};

const learn = (client: QueryClient, horseId: number, asked: number, said: Said) =>
  change(client, horseId, (was) =>
    was && was.asked < asked
      ? { ...was, asked, said, priceRead: true, isOffSaleOutdated: false }
      : undefined
  );

/** Makes a read and takes down what it says of each horse, as of when it was asked. */
export async function takeDown<T>(
  client: QueryClient,
  read: () => Promise<T>,
  says: (_answer: T) => [horseId: number, said: Said][]
): Promise<T> {
  const asked = nextNumber();
  const answer = await read();
  for (const [horseId, said] of says(answer)) learn(client, horseId, asked, said);
  return answer;
}

export const rowsSay = ({ horses }: MarketplaceSearchResult): [number, Said][] =>
  horses.map((row) => [row.id, row]);

/** The price the listing says now, when a purchase was refused as `priceChanged`. */
export function currentPriceOf(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, currentPrice } = error as { code?: unknown; currentPrice?: unknown };
  return code === 'priceChanged' && typeof currentPrice === 'number' ? currentPrice : undefined;
}

/** What a refusal says by itself, before anything is read again. */
function saidBy({ code, statusCode }: ApiError): Said {
  if (code === 'alreadyYours') return { sale: null, isOwnHorse: true };
  return code === 'notForSale' || statusCode === 404 ? { sale: null } : {};
}

/**
 * Whether a refusal proves the horse is for sale at the price that was sent: the server looks at
 * the sale and the price before the color and the EQ (buyHorseController.mjs).
 */
const provesSale = ({ code }: ApiError) => code === 'colorChanged' || code === 'insufficientFunds';

/**
 * Whether the horse is known to be off sale. The page then says why, where Buy stood; the
 * button, which can be drawn once more before it goes, must not say it too.
 */
export const isKnownGone = (client: QueryClient, horseId: number) =>
  client.getQueryData<SaleNews>(newsKey(horseId))?.said.sale === null;

/** The press whose refusal is the last known of the horse's sale, also before it is drawn. */
export const pressRefused = (client: QueryClient, horseId: number) =>
  client.getQueryData<SaleNews>(newsKey(horseId))?.refusals?.sale?.press;

/** How many parts of a page show the horse now. */
const shownBy = (client: QueryClient, horseId: number) =>
  client
    .getQueryCache()
    .find({ queryKey: newsKey(horseId) })
    ?.getObserversCount() ?? 0;

export const noteRefusal = (
  client: QueryClient,
  horseId: number,
  of: 'sale' | 'stud',
  error: ApiError,
  /** The horse as the page shows it: a read asked before the refusal can still change that. */
  shown?: Said,
  /** The press it answers; a number of its own when nobody asks whose it is. */
  press = nextPress(),
  /** The price a refused purchase was sent at. */
  sentPrice?: number
) =>
  change(client, horseId, (was) => {
    // The button that was pressed says the new price itself.
    const isToldHere = error.code !== 'priceChanged' && shownBy(client, horseId) > 0;
    const refusals = { ...was?.refusals, [of]: isToldHere ? { press, error } : undefined };
    const asked = nextNumber();
    // A booking's refusal says nothing of the sale, and its 404 can be about the mare. So all
    // that is known stays, and what the page shows only fills in what is not.
    if (of === 'stud') return { ...was, asked, said: { ...shown, ...was?.said }, refusals };
    const now = saidBy(error);
    // A read asked before can have the horse off sale: this is newer, so Buy comes back, at the
    // price its button had (Equoria-aqxv4.7).
    if (sentPrice !== undefined && provesSale(error) && !was?.said.sale) {
      now.sale = { price: sentPrice };
    }
    const isPriceOver = was?.priceRead || now.sale === null;
    return {
      asked,
      said: { ...was?.said, ...shown, ...now },
      isOffSaleOutdated: now.sale !== null,
      refusedPrice: currentPriceOf(error) ?? (isPriceOver ? undefined : was?.refusedPrice),
      refusals,
    };
  });

/**
 * A purchase that failed before the server looked at the horse, or without a clear answer. It
 * changes nothing that is known, but the next press may ask again, unless a read has the horse
 * as the player's own: then the purchase went through.
 */
export const noteUnanswered = (client: QueryClient, horseId: number) =>
  change(client, horseId, (was) =>
    was && !was.said.isOwnHorse ? { ...was, isOffSaleOutdated: true } : undefined
  );

/**
 * A booking is sent. Its refusal can come long after, and even before the page is drawn again,
 * so from now on every read of him is taken down: what the page shows then only fills in what
 * no read has said (Equoria-aqxv4.7).
 */
export const noteBookingSent = (client: QueryClient, horseId: number) =>
  change(client, horseId, (was) => was ?? { asked: 0, said: {} });

export const noteBought = (client: QueryClient, horseId: number) =>
  change(client, horseId, (was) => ({
    asked: nextNumber(),
    said: { ...was?.said, sale: null, isOwnHorse: true },
  }));

const saysTheSame = (one: MarketplaceSearchHorse, other: MarketplaceSearchHorse) =>
  one.id === other.id &&
  one.color === other.color &&
  one.sale === other.sale &&
  one.stud === other.stud &&
  one.isOwnHorse === other.isOwnHorse;

/**
 * A row put into the ring in place of another. One that a page holds was taken down when it
 * was read, and may be old by now. One that no read brought is told now.
 */
export function noteRowGiven(client: QueryClient, row: MarketplaceSearchHorse) {
  const isRead = client
    .getQueriesData<Partial<MarketplaceSearchResult>>({ queryKey: ['marketplace'] })
    .some(([, page]) => page?.horses?.some((each) => saysTheSame(each, row)));
  if (!isRead) learn(client, row.id, nextNumber(), row);
}

/**
 * What the last read of the horse says, unless it was refused since: then no read, however late
 * its answer comes, knows it as it is now (Equoria-s942n).
 */
export function readSinceRefusal(client: QueryClient, horseId: number): Said | undefined {
  const news = client.getQueryData<SaleNews>(newsKey(horseId));
  return news?.priceRead && news.said;
}

/**
 * The news of a horse for its Buy button, whose own listing can be older (Equoria-s942n).
 * Unlike useSaleNews, it does not mark the horse as shown, so it keeps no refusal's words for
 * a page that shows it.
 */
export function useNewsForBuy(horseId: number | undefined): SaleNews | undefined {
  const client = useQueryClient();
  const subscribe = useCallback(
    (changed: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
    [client]
  );
  return useSyncExternalStore(subscribe, () =>
    horseId === undefined ? undefined : client.getQueryData<SaleNews>(newsKey(horseId))
  );
}

/** The news of the horse this page shows. */
export function useSaleNews(horseId: number): SaleNews | undefined {
  const client = useQueryClient();
  useEffect(
    () => () => {
      // Another ring still shows the horse, and its words with him.
      if (shownBy(client, horseId) > 1) return;
      change(client, horseId, (was) =>
        was?.refusals ? { ...was, refusals: undefined } : undefined
      );
    },
    [client, horseId]
  );
  return useQuery<SaleNews>({
    queryKey: newsKey(horseId),
    queryFn: skipToken,
    gcTime: Infinity,
  }).data;
}
