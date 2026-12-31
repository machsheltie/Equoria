/**
 * Purchases of horses, found by what they say they saw: the buy hook, shared by the Sale
 * Catalog and the horse page, has no key of its own (Equoria-aqxv4.6).
 */
import { useLayoutEffect, useReducer, useRef, useState } from 'react';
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

/** The horse's name, from any page of the catalog that has him. */
export function nameOf(client: QueryClient, horseId: number): string {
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

/** A press of Buy whose answer nobody has told yet, running or answered. */
interface Untold {
  horseId: number;
  name: string;
  /** The ring it was pressed in is there, and tells it. Without that ring the page does. */
  isInRing: boolean;
}

/**
 * The presses of Buy that somebody still has to tell the player about, by their number. An
 * answer is told once its words are drawn, and not before: it can come just before the player
 * turns to another horse or page, and the ring is then gone without a word.
 */
const untold = new Map<number, Untold>();

/** What makes the pages that are open look again for answers that are theirs to tell. */
const pages = new Set<() => void>();

/**
 * The words of this press are drawn, or its success is passed on: nobody else tells it. Called
 * in a layout effect, because React may draw a part and throw it away. False if it was told.
 */
export const markTold = (press: number | undefined) => press !== undefined && untold.delete(press);

/**
 * Buy is pressed again for this horse, here or on his own page. Words about a purchase stand
 * until the next press, so those not drawn yet are over too.
 */
export function endUntold(horseId: number) {
  for (const [press, left] of untold) if (left.horseId === horseId) untold.delete(press);
}

/** The words that are drawn with this tell what became of the press, if there is one. */
export function useTold(press: number | undefined) {
  useLayoutEffect(() => {
    markTold(press);
  }, [press]);
}

/**
 * For a ring, which tells what comes of its own presses of Buy as long as it is there. Gives
 * what notes a press. What is not told when the ring goes is left to the page, also when a new
 * ring of the same horse comes in its place, and another ring of him leaves it alone.
 */
export function useNotePress({ id, name }: Pick<MarketplaceSearchHorse, 'id' | 'name'>) {
  const last = useRef<number>(undefined);
  useLayoutEffect(() => {
    const pressedHere = () => (last.current === undefined ? undefined : untold.get(last.current));
    // The ring can be hidden and shown again without being made anew.
    const back = pressedHere();
    if (back) back.isInRing = true;
    return () => {
      const left = pressedHere();
      if (!left) return;
      left.isInRing = false;
      pages.forEach((look) => look());
    };
  }, []);
  return (press: number) => {
    last.current = press;
    untold.set(press, { horseId: id, name, isInRing: true });
  };
}

/** Leaves to the page every purchase that still runs and was pressed in no ring that is there. */
function leaveRunning(client: QueryClient) {
  for (const each of client.getMutationCache().findAll({ status: 'pending' })) {
    const purchase = purchaseIn(each);
    if (!purchase || untold.has(purchase.press)) continue;
    const { horseId, press } = purchase;
    untold.set(press, { horseId, name: nameOf(client, horseId), isInRing: false });
  }
}

/**
 * Takes the answers that are the page's to tell. A success goes to `report`; the words for the
 * others come back. A purchase from before a sign-out is no longer in the cache: its answer is
 * not for whoever plays now.
 */
function takeLeft(client: QueryClient, report: (_horseName: string) => void): string[] {
  const words = client
    .getMutationCache()
    .getAll()
    .flatMap((sent) => {
      const { status, data, error } = sent.state;
      const press = purchaseIn(sent)?.press;
      const left = press === undefined ? undefined : untold.get(press);
      if (!left || left.isInRing || status === 'pending') return [];
      markTold(press);
      if (status === 'success') {
        report((data as { horseName: string }).horseName);
        return [];
      }
      // The cache does not say what a change fails with; a purchase, by the API client, with this.
      return [wordsFor(left.name, error as unknown as ApiError)];
    });
  if (words.length > 0) {
    for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
      void client.invalidateQueries({ queryKey });
    }
  }
  return words;
}

/**
 * What became of a purchase whose ring went before it told the answer. The page asks here: a
 * success goes to `onPurchased`, and the words for anything else come back, those of every such
 * purchase, to be shown until the next press of Buy. An answer that came while the player was
 * on another page, or was not drawn before they left this one, is told once, on the way back.
 */
export function useLeftPurchase(
  inRing: number | undefined,
  onPurchased: (horseName: string) => void
): string | undefined {
  const client = useQueryClient();
  /** One line for each purchase: more than one can be left behind. */
  const [troubles, setTroubles] = useState<string[]>([]);
  const [looks, lookAgain] = useReducer((times: number) => times + 1, 0);
  const report = useRef(onPurchased);
  useLayoutEffect(() => {
    report.current = onPurchased;
  }, [onPurchased]);

  // Another horse in the ring, or the page opened or left just now.
  useLayoutEffect(() => {
    leaveRunning(client);
    return () => leaveRunning(client);
  }, [client, inRing]);

  useLayoutEffect(() => {
    pages.add(lookAgain);
    const stop = client.getMutationCache().subscribe((event) => {
      if (event.type !== 'updated' || !purchaseIn(event.mutation)) return;
      // The press itself, not a purchase that goes on when the connection is back.
      if (event.action.type === 'pending') setTroubles([]);
      else if (event.mutation.state.status !== 'pending') lookAgain();
    });
    return () => {
      pages.delete(lookAgain);
      stop();
    };
  }, [client]);

  // Taken only here, where the page is there to draw them, and drawn before anything else
  // happens: an answer taken as it comes would be lost with a page that is left just then.
  useLayoutEffect(() => {
    const words = takeLeft(client, (name) => report.current(name));
    if (words.length > 0) setTroubles((before) => [...before, ...words]);
  }, [client, looks]);
  return troubles.join(' ') || undefined;
}

/**
 * Another player's horse page (Equoria-gt5pt): the sale as it is known now, undefined while
 * the visit is all that is known, and the words that stand where Buy was. The page asks here,
 * and not its tab, so the words stay through its loading skeleton. `gonePress` is the press they
 * answer: the tab that draws them has told it (useTold).
 */
export function useSaleNow(horseId: number): {
  sale?: MarketplaceSearchHorse['sale'];
  gone?: string;
  gonePress?: number;
} {
  const news = useSaleNews(horseId);
  if (!news) return {};
  const { said, refusals } = news;
  if (!refusals?.sale) return { sale: said.sale };
  const { error: refusal, press: gonePress } = refusals.sale;
  if (said.isOwnHorse) return { sale: null, gone: buyHorseRefusalCodes.alreadyYours, gonePress };
  if (said.sale !== null) return { sale: said.sale };
  return {
    sale: null,
    gonePress,
    gone:
      refusal.statusCode === 404
        ? actionMessageFor(refusal, buyHorseRefused, buyHorseRefusalCodes)
        : buyHorseRefusalCodes.notForSale,
  };
}
