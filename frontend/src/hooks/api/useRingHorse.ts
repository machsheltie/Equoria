/**
 * Which horse stands in the sale ring, so which horse Buy is for (Equoria-aqxv4.7).
 *
 * The page's place holds only his number (useCatalogPlace). His row is the one of the book that
 * is open, or once he has left it, the last one it had. Those last rows are kept among the
 * searches of the query cache, so a star is marked on them too, and gone at sign-out. The ring
 * gets the very row that was read, never a copy: a copy would count as newer than a refusal
 * (noteRowGiven).
 *
 * Only a press on a row brings another horse in. An empty ring takes the first horse of the
 * open book, and keeps him by his number when the book is read again. The ring empties when a
 * new search of the player's finds nothing, not when horses were sold from the one they had.
 */
import { useCallback, useLayoutEffect, useState } from 'react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  MarketplaceSearchFilters,
  MarketplaceSearchHorse,
  MarketplaceSearchResult,
} from '@/lib/api-client';
import { searchOf } from '@/lib/utils/saleCatalogFilters';

type Kept = Pick<MarketplaceSearchResult, 'horses'>;

/** Under the searches, for the star (`mark`) and the names (`nameOf`) that look there. */
const ringKey = ['marketplace', 'search', 'ring'] as const;

/** What a book's read answered: `useSaleCatalog` or `useHorseShortlist`. */
interface Answer {
  data: MarketplaceSearchResult | undefined;
  isPlaceholderData: boolean;
}

interface RingHorseProps {
  /** From `useCatalogPlace`. */
  place: {
    chosenId: number | undefined;
    choose: (horseId: number | undefined) => void;
    visit: string;
  };
  filters: MarketplaceSearchFilters;
  catalog: Answer;
  /** The book that is open: the catalog, or the shortlist over it. */
  open: Answer;
}

export function useRingHorse({
  place: { chosenId, choose, visit },
  filters,
  catalog,
  open,
}: RingHorseProps): {
  horse: MarketplaceSearchHorse | undefined;
  /** The player pressed his row. */
  onChoose: (horse: MarketplaceSearchHorse) => void;
} {
  const client = useQueryClient();
  const { data: kept } = useQuery<Kept>({
    queryKey: ringKey,
    queryFn: skipToken,
    gcTime: Infinity,
    // The row itself, not one put together from it and the one before.
    structuralSharing: false,
  });
  const isHim = ({ id }: MarketplaceSearchHorse) => id === chosenId;
  const live = open.data?.horses.find(isHim);
  const horse = live ?? kept?.horses.find(isHim);

  const keep = useCallback(
    (row: MarketplaceSearchHorse) =>
      client.setQueryData<Kept>(ringKey, (was) => {
        const rows = was?.horses ?? [];
        // Back can return to a horse chosen before this one, so those stay.
        return rows.includes(row)
          ? undefined
          : { horses: [row, ...rows.filter(({ id }) => id !== row.id)] };
      }),
    [client]
  );
  const onChoose = useCallback(
    (row: MarketplaceSearchHorse) => {
      keep(row);
      choose(row.id);
    },
    [keep, choose]
  );
  useLayoutEffect(() => {
    if (live) keep(live);
  }, [live, keep]);

  // The search whose own answer was last seen. A visit that begins with a horse in the ring,
  // by Back, begins with his search: if that finds nothing by now, he was sold, not searched away.
  const search = searchOf(filters);
  const [seen, setSeen] = useState(chosenId === undefined ? undefined : { visit, search });
  const total = catalog.isPlaceholderData ? undefined : catalog.data?.pagination.total;
  useLayoutEffect(() => {
    if (total === undefined || (seen?.visit === visit && seen.search === search)) return;
    setSeen({ visit, search });
    if (total === 0 && seen?.visit === visit) choose(undefined);
  }, [total, seen, search, visit, choose]);

  const first = open.isPlaceholderData ? undefined : open.data?.horses[0];
  useLayoutEffect(() => {
    if (chosenId === undefined && first) onChoose(first);
  }, [chosenId, first, onChoose]);

  return { horse, onChoose };
}
