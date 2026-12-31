/**
 * Purchases of horses, found by what they say they saw: the buy hook, shared by the Sale
 * Catalog and the horse page, has no key of its own (Equoria-aqxv4.6).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiError, MarketplaceSearchHorse, MarketplaceSearchResult } from '@/lib/api-client';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import { isRefusal } from '@/lib/http/conflict';
import { useSaleNews } from './saleNews';

type Sent = { state: { variables: unknown } };

/** The horse a purchase is for and the number of its press; undefined for any other change. */
function purchaseIn({ state }: Sent): { horseId: number; press: number } | undefined {
  const { variables } = state;
  return typeof variables === 'object' &&
    variables !== null &&
    'color' in variables &&
    'price' in variables &&
    'press' in variables &&
    'horseId' in variables
    ? (variables as { horseId: number; press: number })
    : undefined;
}

/** Whether this horse is being bought now, wherever the press was made. */
export function isBuying(client: QueryClient, horseId: number): boolean {
  return client.isMutating({ predicate: (each) => purchaseIn(each)?.horseId === horseId }) > 0;
}

function nameOf(client: QueryClient, horseId: number): string {
  const pages = client.getQueriesData<MarketplaceSearchResult>({
    queryKey: ['marketplace', 'search'],
  });
  for (const [, page] of pages) {
    const row = page?.horses.find(({ id }) => id === horseId);
    if (row) return row.name;
  }
  return `Horse #${horseId}`;
}

/** The words for a purchase that did not go through, where no Buy button stands. */
export function wordsFor(name: string, error: ApiError): string {
  if (!isRefusal(error)) {
    return `No answer came about ${name}. If the purchase went through, the horse is in your stable.`;
  }
  if (error.code === 'alreadyYours') return `${name} is already yours. Nothing more was charged.`;
  const why = actionMessageFor(error, buyHorseRefused, {
    ...buyHorseRefusalCodes,
    priceChanged: 'The price changed.',
  });
  return `${name} was not bought. ${why}`;
}

/**
 * The horse's name for each press whose panel is gone and whose answer nobody was told. A panel
 * tells the answers to its own presses, and the page tells these.
 */
const untold = new Map<number, string>();

/**
 * Leaves what still runs to the page: every purchase, or those of one horse whose panel goes,
 * also when a new panel of the same horse comes in its place.
 */
export function leavePurchases(client: QueryClient, ofHorse?: number) {
  for (const each of client.getMutationCache().findAll({ status: 'pending' })) {
    const purchase = purchaseIn(each);
    if (!purchase || (ofHorse ?? purchase.horseId) !== purchase.horseId) continue;
    if (!untold.has(purchase.press)) untold.set(purchase.press, nameOf(client, purchase.horseId));
  }
}

/**
 * What became of a purchase whose horse left the ring before the answer came. The panel that
 * was pressed is gone by then, so the page asks here: a success goes to `onPurchased`, and
 * the words for anything else come back, those of every such purchase, to be shown until the
 * next press of Buy. An answer that came while the player was on another page is told once, on
 * the way back.
 */
export function useLeftPurchase(
  inRing: number | undefined,
  onPurchased: (horseName: string) => void
): string | undefined {
  const client = useQueryClient();
  /** One line for each purchase: more than one can be left behind. */
  const [troubles, setTroubles] = useState<string[]>([]);
  const report = useRef(onPurchased);
  useEffect(() => {
    report.current = onPurchased;
  }, [onPurchased]);

  // Another horse in the ring, or the page opened or left just now: whatever is still running
  // was pressed in a panel that is gone, also when its horse is the one in the ring again.
  useEffect(() => {
    leavePurchases(client);
    return () => leavePurchases(client);
  }, [client, inRing]);

  useEffect(() => {
    const purchases = client.getMutationCache();
    const all = purchases.getAll();
    /** The words for a purchase that did not go through; a success is reported. */
    const tell = (sent: (typeof all)[number]): string | undefined => {
      const { status, data, error } = sent.state;
      const press = purchaseIn(sent)?.press;
      const name = press === undefined ? undefined : untold.get(press);
      if (status === 'pending' || press === undefined || name === undefined) return undefined;
      untold.delete(press);
      if (status === 'success') {
        report.current((data as { horseName: string }).horseName);
        return undefined;
      }
      for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
        void client.invalidateQueries({ queryKey });
      }
      // The cache does not say what a change fails with; a purchase, by the API client, with this.
      return wordsFor(name, error as unknown as ApiError);
    };

    const cameWhileAway = all.flatMap((each) => tell(each) ?? []);
    if (cameWhileAway.length > 0) setTroubles((before) => [...before, ...cameWhileAway]);

    return purchases.subscribe((event) => {
      if (event.type !== 'updated') return;
      const { mutation, action } = event;
      const press = purchaseIn(mutation)?.press;
      if (press === undefined) return;
      // Sent before a sign-out: its answer is not for whoever plays now.
      if (!purchases.getAll().some((each) => purchaseIn(each)?.press === press)) return;
      // The press itself, not a purchase that goes on when the connection is back.
      if (action.type === 'pending') setTroubles([]);
      const words = tell(mutation);
      if (words) setTroubles((before) => [...before, words]);
    });
  }, [client]);
  return troubles.join(' ') || undefined;
}

/**
 * Another player's horse page (Equoria-gt5pt): the sale as it is known now, undefined while
 * the visit is all that is known, and the words that stand where Buy was. The page asks here,
 * and not its tab, so the words stay through its loading skeleton.
 */
export function useSaleNow(horseId: number): {
  sale?: MarketplaceSearchHorse['sale'];
  gone?: string;
} {
  const news = useSaleNews(horseId);
  if (!news) return {};
  const { said, refusals } = news;
  const refusal = refusals?.sale?.error;
  if (!refusal) return { sale: said.sale };
  if (said.isOwnHorse) return { sale: null, gone: buyHorseRefusalCodes.alreadyYours };
  if (said.sale !== null) return { sale: said.sale };
  return {
    sale: null,
    gone:
      refusal.statusCode === 404
        ? actionMessageFor(refusal, buyHorseRefused, buyHorseRefusalCodes)
        : buyHorseRefusalCodes.notForSale,
  };
}
