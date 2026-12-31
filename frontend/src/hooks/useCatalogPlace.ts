/**
 * Where the player left the Sale Catalog (Equoria-aqxv4.7): the horse in the ring, and how
 * far the book and the page were scrolled. The search and the pages are in the address.
 *
 * It is kept for each history entry, so Back finds it and a new visit starts afresh, and in
 * the query cache, so it is gone when the player signs out. Every change of the search
 * replaces the entry, which gives it a new key: the place then moves to that one.
 */
import { useCallback, useLayoutEffect, useState } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocation, useNavigationType } from 'react-router';
import type { BookSpot } from '@/hooks/useCatalogBook';
import type { MarketplaceSearchFilters } from '@/lib/api-client';
import { paramsFromFilters } from '@/lib/utils/marketplaceSearchParams';

/** A spot means something only in the page of horses it was in. */
type SpotOf = BookSpot & { of: string };

interface CatalogPlace {
  chosenId?: number;
  catalog?: SpotOf;
  shortlist?: SpotOf;
}

const places = ['saleCatalogPlace'] as const;
const placeKey = (entry: string) => [...places, entry] as const;

const readPlace = (client: QueryClient, entry: string | undefined) =>
  entry === undefined ? undefined : client.getQueryData<CatalogPlace>(placeKey(entry));

function savePlace(client: QueryClient, entry: string, change: CatalogPlace) {
  // Nothing watches a place, so by default it would be dropped after five minutes.
  client.setQueryDefaults(places, { gcTime: Infinity });
  client.setQueryData<CatalogPlace>(placeKey(entry), (was) => ({ ...was, ...change }));
}

interface ShownEntry {
  key: string;
  /** The entry it replaced, whose place it takes over. */
  replaced?: string;
  /** Changes with each visit, not with each change of the search. */
  visit: string;
  chosenId: number | undefined;
}

export function useCatalogPlace({
  filters,
  shortlistPage,
}: {
  filters: MarketplaceSearchFilters;
  shortlistPage: number | undefined;
}) {
  const client = useQueryClient();
  const { key } = useLocation();
  const navigationType = useNavigationType();
  const [entry, setEntry] = useState<ShownEntry>(() => ({
    key,
    visit: key,
    chosenId: readPlace(client, key)?.chosenId,
  }));
  let shown = entry;
  if (entry.key !== key) {
    shown =
      navigationType === 'REPLACE'
        ? { ...entry, key, replaced: entry.key }
        : { key, visit: key, chosenId: readPlace(client, key)?.chosenId };
    setEntry(shown);
  }

  const { replaced } = shown;
  useLayoutEffect(() => {
    const was = readPlace(client, replaced);
    if (replaced === undefined || !was) return;
    savePlace(client, key, { ...was, ...readPlace(client, key) });
    client.removeQueries({ queryKey: placeKey(replaced), exact: true });
  }, [client, key, replaced]);

  const book = shortlistPage === undefined ? 'catalog' : 'shortlist';
  const of =
    shortlistPage === undefined ? paramsFromFilters(filters).toString() : `${shortlistPage}`;
  const spot = (readPlace(client, key) ?? readPlace(client, replaced))?.[book];

  const choose = useCallback(
    (chosenId: number | undefined) => {
      setEntry((before) => ({ ...before, chosenId }));
      savePlace(client, key, { chosenId });
    },
    [client, key]
  );
  const onPlace = useCallback(
    (at: BookSpot) =>
      savePlace(client, key, {
        [book]: { ...at, of },
        // Closed: opened again it starts at its top.
        ...(book === 'catalog' && { shortlist: undefined }),
      }),
    [client, key, book, of]
  );

  return {
    /** The horse in the ring. */
    chosenId: shown.chosenId,
    choose,
    /** Give it to the open book as its `key`: another visit is another book. */
    visit: shown.visit,
    /** Both for the book that is open. */
    startAt: spot?.of === of ? spot : undefined,
    onPlace,
  };
}
