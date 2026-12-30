/**
 * Purchases of horses, found by what they say they saw: the buy hook, shared by the Sale
 * Catalog and the horse page, has no key of its own (Equoria-aqxv4.6).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type Mutation, type QueryClient } from '@tanstack/react-query';
import type { ApiError, MarketplaceSearchResult } from '@/lib/api-client';
import type { HorseVisit } from '@/lib/api/studs';
import { studKeys } from './useStuds';
import { actionMessageFor, buyHorseRefused, buyHorseRefusalCodes } from '@/lib/http/actionMessage';
import { isRefusal } from '@/lib/http/conflict';

/** The horse a purchase is for; undefined for any other change. */
function horseBought({ state }: { state: { variables: unknown } }): number | undefined {
  const { variables } = state;
  return typeof variables === 'object' &&
    variables !== null &&
    'color' in variables &&
    'price' in variables &&
    'horseId' in variables
    ? (variables.horseId as number)
    : undefined;
}

/** Whether this horse is being bought now, wherever the press was made. */
export function isBuying(client: QueryClient, horseId: number): boolean {
  return client.isMutating({ predicate: (each) => horseBought(each) === horseId }) > 0;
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

function wordsFor(name: string, error: ApiError): string {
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

/** Purchases whose panel is gone and whose answer nobody was told, with the horse's name. */
const untold = new WeakMap<object, string>();

/**
 * What became of a purchase whose horse left the ring before the answer came. The panel that
 * was pressed is gone by then, so the page asks here: a success goes to `onPurchased`, and
 * the words for anything else come back, to be shown until the next purchase. An answer that
 * came while the player was on another page is told once, on the way back.
 */
export function useLeftPurchase(
  inRing: number | undefined,
  onPurchased: (horseName: string) => void
): string | undefined {
  const client = useQueryClient();
  const [trouble, setTrouble] = useState<string>();
  const report = useRef(onPurchased);
  useEffect(() => {
    report.current = onPurchased;
  }, [onPurchased]);

  // Another horse in the ring, or the page opened or left just now: whatever is still running
  // was pressed in a panel that is gone, also when its horse is the one in the ring again.
  useEffect(() => {
    const leaveRunning = () => {
      for (const each of client.getMutationCache().findAll({ status: 'pending' })) {
        const horseId = horseBought(each);
        if (horseId !== undefined && !untold.has(each)) untold.set(each, nameOf(client, horseId));
      }
    };
    leaveRunning();
    return leaveRunning;
  }, [client, inRing]);

  useEffect(() => {
    const purchases = client.getMutationCache();
    /** The words for a purchase that did not go through; a success is reported. */
    const tell = (purchase: Mutation<unknown, unknown, unknown>): string | undefined => {
      const { status, data, error } = purchase.state;
      const name = untold.get(purchase);
      if (status === 'pending' || name === undefined) return undefined;
      untold.delete(purchase);
      if (status === 'success') {
        report.current((data as { horseName: string }).horseName);
        return undefined;
      }
      for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
        void client.invalidateQueries({ queryKey });
      }
      return wordsFor(name, error as ApiError);
    };

    const cameWhileAway = purchases.getAll().flatMap((each) => tell(each) ?? []);
    if (cameWhileAway.length > 0) setTrouble(cameWhileAway.join(' '));

    return purchases.subscribe(({ mutation, type }) => {
      if (!mutation || type !== 'updated' || horseBought(mutation) === undefined) return;
      if (mutation.state.status === 'pending') setTrouble(undefined);
      const words = tell(mutation);
      if (words) setTrouble(words);
    });
  }, [client]);
  return trouble;
}

/** The horse's read as a visitor; `dataUpdatedAt` is when it last succeeded. */
interface VisitRead {
  data?: HorseVisit;
  dataUpdatedAt: number;
}

/** Why there is nothing to buy after this refusal, or undefined while the horse may be bought. */
function whyGone(error: ApiError, isReadSince: boolean, visit: HorseVisit | undefined) {
  if (error.code === 'alreadyYours' || visit?.isOwn) return buyHorseRefusalCodes.alreadyYours;
  if (isReadSince) return visit?.forSale ? undefined : buyHorseRefusalCodes.notForSale;
  // Nothing newer is known yet: only these two say by themselves that the horse is gone.
  return error.code === 'notForSale' || error.statusCode === 404
    ? actionMessageFor(error, buyHorseRefused, buyHorseRefusalCodes)
    : undefined;
}

/**
 * Another player's horse page (Equoria-gt5pt): the words that stand where Buy was. The
 * refusal is heard from the cache, so also when the button that was pressed is gone, and
 * the page keeps it, which stays where its tabs do not: through its loading skeleton.
 */
export function useSaleGone(horseId: number, visit: VisitRead): string | undefined {
  const client = useQueryClient();
  const [refused, setRefused] = useState<{
    horseId: number;
    error: ApiError;
    /** When the last read before the refusal succeeded. A newer success was asked after it. */
    readAt: number | undefined;
  }>();
  if (refused && refused.horseId !== horseId) setRefused(undefined);

  useEffect(
    () =>
      client.getMutationCache().subscribe(({ mutation, type }) => {
        if (type !== 'updated' || !mutation || horseBought(mutation) !== horseId) return;
        const { status } = mutation.state;
        const error = mutation.state.error as ApiError;
        if (status === 'pending') setRefused(undefined);
        else if (status === 'error' && isRefusal(error)) {
          if (error.statusCode === 401 || error.statusCode === 429) return;
          // The buy hook has just dropped the reads under way, so a success newer than this
          // one was asked after the refusal.
          const readAt = client.getQueryState(studKeys.visit(horseId))?.dataUpdatedAt;
          setRefused({ horseId, error, readAt });
        }
      }),
    [client, horseId]
  );

  if (refused?.horseId !== horseId) return undefined;
  return whyGone(refused.error, visit.dataUpdatedAt !== refused.readAt, visit.data);
}
