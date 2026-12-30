/**
 * Purchases in the Sale Catalog, found by what they say they saw: the buy hook, shared with
 * the horse page, has no key of its own (Equoria-aqxv4.6).
 */
import { useEffect, useRef, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { ApiError, MarketplaceSearchResult } from '@/lib/api-client';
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

/**
 * What became of a purchase whose horse left the ring before the answer came. The panel that
 * was pressed is gone by then, so the page asks here: a success goes to `onPurchased`, and
 * the words for anything else come back, to be shown until the next purchase.
 */
export function useLeftPurchase(
  inRing: number | undefined,
  onPurchased: (horseName: string) => void
): string | undefined {
  const client = useQueryClient();
  const [trouble, setTrouble] = useState<string>();
  const left = useRef(new Set<object>());
  const report = useRef(onPurchased);
  useEffect(() => {
    report.current = onPurchased;
  }, [onPurchased]);

  // Another horse in the ring, or the page opened just now: whatever is still running was
  // pressed in a panel that is gone, also when its horse is the one in the ring again.
  useEffect(() => {
    for (const each of client.getMutationCache().findAll({ status: 'pending' })) {
      if (horseBought(each) !== undefined) left.current.add(each);
    }
  }, [client, inRing]);

  useEffect(
    () =>
      client.getMutationCache().subscribe(({ mutation, type }) => {
        if (!mutation || type !== 'updated') return;
        const horseId = horseBought(mutation);
        if (horseId === undefined) return;
        const { status, data, error } = mutation.state;
        if (status === 'pending') setTrouble(undefined);
        if (status === 'pending' || !left.current.delete(mutation)) return;
        if (status === 'success') {
          report.current((data as { horseName: string }).horseName);
          return;
        }
        setTrouble(wordsFor(nameOf(client, horseId), error as ApiError));
        for (const queryKey of [['marketplace'], ['horses'], ['profile']]) {
          void client.invalidateQueries({ queryKey });
        }
      }),
    [client]
  );
  return trouble;
}
