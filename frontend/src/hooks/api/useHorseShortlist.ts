/**
 * The Sale Catalog's stars (Equoria-aqxv4.6). A star is kept in the rows the catalog has
 * read, so the book, the ring and the shortlist always show the same one.
 */
import { useCallback, useState } from 'react';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { MarketplaceSearchHorse, MarketplaceSearchResult } from '@/lib/api-client';
import { horseShortlistApi } from '@/lib/api/horseShortlist';
import { actionMessageFor, starHorseRefused } from '@/lib/http/actionMessage';
import { answerInTime } from '@/lib/http/answerInTime';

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

/**
 * Stars a horse, or takes its star away: marked at once, and put back with `trouble` if
 * the server refuses. `trouble` names the horse, because the ring may hold another by then.
 */
export function useStarHorse() {
  const client = useQueryClient();
  const [trouble, setTrouble] = useState<string>();
  const { mutate } = useMutation({
    mutationKey: shortlistKeys.star(),
    networkMode: 'always',
    mutationFn: ({ horse, isStarred }: StarPress) =>
      answerInTime((signal) =>
        isStarred
          ? horseShortlistApi.star(horse.id, { signal })
          : horseShortlistApi.unstar(horse.id, { signal })
      ),
    onMutate: (press) => mark(client, press),
    onSuccess: (_answer, press) => {
      mark(client, press);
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
      mutate({ horse: { id: horse.id, name: horse.name }, isStarred });
    },
    [client, mutate]
  );
  return { onStar, trouble };
}
