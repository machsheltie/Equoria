/**
 * The Sale Catalog's stars (Equoria-aqxv4.6). A star is kept in the rows the catalog has
 * read, so the book, the ring and the shortlist always show the same one.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryCacheNotifyEvent,
  type QueryClient,
} from '@tanstack/react-query';
import {
  horseMarketplaceApi,
  type MarketplaceSearchHorse,
  type MarketplaceSearchResult,
} from '@/lib/api-client';
import { horseShortlistApi } from '@/lib/api/horseShortlist';
import { actionMessageFor, starHorseRefused } from '@/lib/http/actionMessage';
import { answerInTime, isAnswerLost } from '@/lib/http/answerInTime';

const searches = ['marketplace', 'search'] as const;

export const shortlistKeys = {
  lists: ['marketplace', 'shortlist'] as const,
  star: () => ['shortlist-star'] as const,
};

/** One page of the shortlist, 30 horses, newest star first. */
export function useHorseShortlist(page: number, enabled = true) {
  return useQuery({
    queryKey: [...shortlistKeys.lists, page],
    queryFn: () => horseShortlistApi.list(page),
    placeholderData: keepPreviousData,
    enabled,
    // Offline: as in useSaleCatalog.
    networkMode: 'always',
    refetchOnReconnect: true,
  });
}

type StarHorse = Pick<MarketplaceSearchHorse, 'id' | 'name'>;
interface StarPress {
  horse: StarHorse;
  isStarred: boolean;
}

function mark(client: QueryClient, { horse, isStarred }: StarPress) {
  for (const queryKey of [searches, shortlistKeys.lists]) {
    client.setQueriesData<MarketplaceSearchResult>(
      { queryKey },
      (page) =>
        page && {
          ...page,
          horses: page.horses.map((row) =>
            row.id === horse.id ? { ...row, isShortlisted: isStarred } : row
          ),
        }
    );
  }
}

/** Whether the horse is on the shortlist now, for sale or not. */
async function readStar(horseId: number): Promise<boolean> {
  const { horses } = await answerInTime(() =>
    horseMarketplaceApi.search({ forSale: false, atStud: false, horseId })
  );
  return horses[0]?.isShortlisted === true;
}

/** The rows of a search or a shortlist that has just come from the server. */
function rowsJustRead(event: QueryCacheNotifyEvent): MarketplaceSearchHorse[] | undefined {
  // `manual` is what `mark` writes itself.
  if (event.type !== 'updated' || event.action.type !== 'success' || event.action.manual) {
    return undefined;
  }
  const { queryKey, state } = event.query;
  const isOfStars = [searches, shortlistKeys.lists].some((key) =>
    key.every((part, at) => queryKey[at] === part)
  );
  return isOfStars ? (state.data as MarketplaceSearchResult).horses : undefined;
}

/**
 * Hands `onRows` the rows of each read of the catalog or the shortlist that was asked after
 * this call. A read already under way shows the horses as they were before, so it is passed
 * over.
 */
export function watchReadsAskedFromNow(
  client: QueryClient,
  onRows: (rows: MarketplaceSearchHorse[]) => void
): () => void {
  const cache = client.getQueryCache();
  // How many successes each query must pass before one of them was asked from now on.
  const passed = new Map(
    cache
      .findAll()
      .map((query) => [
        query,
        query.state.dataUpdateCount + (query.state.fetchStatus === 'idle' ? 0 : 1),
      ])
  );
  return cache.subscribe((event) => {
    const rows = rowsJustRead(event);
    if (rows && event.query.state.dataUpdateCount > (passed.get(event.query) ?? 0)) onRows(rows);
  });
}

/** After a lost answer, once the star has been read: nothing to say when it is as asked. */
const lostWords = ({ horse, isStarred }: StarPress, isStarredNow: boolean) =>
  isStarredNow === isStarred
    ? undefined
    : `No answer came back. ${horse.name} is ${isStarred ? 'not' : 'still'} on your shortlist.`;

const notKnownWords = ({ horse }: StarPress) =>
  `No answer came back, so it is not known yet whether ${horse.name} is on your shortlist. Press the star again to be sure.`;

/**
 * Stars a horse, or takes its star away: marked at once, and put back with `trouble` if
 * the server refuses. When its answer is lost the star is read again; when that fails too,
 * the next read of the catalog that works settles it. `trouble` names the horse, because the
 * ring may hold another by then.
 */
export function useStarHorse() {
  const client = useQueryClient();
  const [trouble, setTrouble] = useState<string>();
  /** The press of which nobody knows yet what became. */
  const [open, setOpen] = useState<StarPress>();

  useEffect(() => {
    if (!open) return undefined;
    let isOver = false;
    const settle = (isStarred: boolean) => {
      if (isOver) return;
      mark(client, { ...open, isStarred });
      // The words may be about another horse by now.
      setTrouble((before) =>
        before === notKnownWords(open) ? lostWords(open, isStarred) : before
      );
      setOpen(undefined);
    };
    const stopListening = client.getQueryCache().subscribe((event) => {
      const rows = rowsJustRead(event);
      if (!rows) return;
      const row = rows.find(({ id }) => id === open.horse.id);
      if (row) settle(row.isShortlisted === true);
      // The server answers again, so the horse can be asked for by itself. When that fails
      // the press stays open, and `trouble` goes on saying so.
      else void readStar(open.horse.id).then(settle, () => undefined);
    });
    return () => {
      isOver = true;
      stopListening();
    };
  }, [client, open]);

  const { mutate } = useMutation({
    mutationKey: shortlistKeys.star(),
    networkMode: 'always',
    /** Answers whether the horse has its star now. */
    mutationFn: async ({ horse, isStarred }: StarPress) => {
      try {
        await answerInTime((signal) =>
          isStarred
            ? horseShortlistApi.star(horse.id, { signal })
            : horseShortlistApi.unstar(horse.id, { signal })
        );
        return isStarred;
      } catch (error) {
        if (!isAnswerLost(error)) throw error;
        setTrouble(`No answer came back. Looking for ${horse.name} on your shortlist…`);
        // A check that fails, for whatever reason, refuses nothing: the first answer stays lost.
        const isStarredNow = await readStar(horse.id).catch(() => {
          throw error;
        });
        setTrouble(lostWords({ horse, isStarred }, isStarredNow));
        return isStarredNow;
      }
    },
    onMutate: (press) => mark(client, press),
    onSuccess: (isStarred, press) => {
      mark(client, { ...press, isStarred });
      // A search that was being read meanwhile may still answer with the star of before.
      void client.invalidateQueries({
        queryKey: searches,
        predicate: ({ state }) => state.fetchStatus === 'fetching',
      });
      void client.invalidateQueries({ queryKey: shortlistKeys.lists });
    },
    onError: (error, press) => {
      mark(client, { ...press, isStarred: !press.isStarred });
      const { horse, isStarred } = press;
      if (isAnswerLost(error)) {
        setOpen(press);
        // `mark` made the rows look new. The next look at them must read them again, and a
        // read that began before the press must not be taken for the truth.
        for (const queryKey of [searches, shortlistKeys.lists]) {
          void client.invalidateQueries({ queryKey, refetchType: 'none' });
          void client.invalidateQueries({
            queryKey,
            predicate: ({ state }) => state.fetchStatus === 'fetching',
          });
        }
        // Pressed again it asks the same, which does no harm if it was kept.
        setTrouble(notKnownWords(press));
        return;
      }
      setTrouble(
        `${horse.name} was not ${isStarred ? 'added to' : 'removed from'} your shortlist. ${actionMessageFor(error, starHorseRefused)}`
      );
    },
  });
  const onStar = useCallback(
    (horse: StarHorse, isStarred: boolean) => {
      // One press at a time for a horse, so putting its star back is always right.
      const isRunning = client.isMutating({
        mutationKey: shortlistKeys.star(),
        predicate: ({ state }) => (state.variables as StarPress | undefined)?.horse.id === horse.id,
      });
      if (isRunning > 0) return;
      setTrouble(undefined);
      setOpen((before) => (before?.horse.id === horse.id ? undefined : before));
      mutate({ horse: { id: horse.id, name: horse.name }, isStarred });
    },
    [client, mutate]
  );
  return { onStar, trouble };
}
