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

/**
 * Stars a horse, or takes its star away: marked at once, and put back with `trouble` if
 * the server refuses. When its answer is lost the star is read again. `trouble` names the horse, because the ring may hold another by then.
 */
export function useStarHorse() {
  const client = useQueryClient();
  const [trouble, setTrouble] = useState<string>();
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
        const isStarredNow = await readStar(horse.id);
        setTrouble(
          isStarredNow === isStarred
            ? undefined
            : `No answer came back. ${horse.name} is ${isStarred ? 'not' : 'still'} on your shortlist.`
        );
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
        // Pressed again it asks the same, which does no harm if it was kept.
        setTrouble(
          `No answer came back, so it is not known yet whether ${horse.name} is on your shortlist. Press the star again to be sure.`
        );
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
      mutate({ horse: { id: horse.id, name: horse.name }, isStarred });
    },
    [client, mutate]
  );
  return { onStar, trouble };
}
