/**
 * The first Championship wins a player has still to see (Equoria-km1aw), earliest first.
 *
 * The profile, which every page load reads, says whether one is waiting. Without one the list
 * starts empty and nothing is asked: the browser suite counts every request, and so does a player's
 * allowance.
 *
 * What is shown is always the server's newest word: a list, or the answer to a save, which names
 * the scenes that remain. The player may have seen a scene on another computer, so the next horse
 * is never taken from a list read before the save, and an answer that something newer has
 * overtaken is asked for again instead of shown.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  notifyManager,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { User } from '@/hooks/useAuth';
import type { ApiError } from '@/lib/api-client';
import {
  championshipScenesApi,
  type ChampionshipSceneSeen,
  type ChampionshipSceneView,
} from '@/lib/api/championshipScenes';

type Scenes = {
  scenes: ChampionshipSceneView[];
  /** How many profile answers there had been when this list was asked for. */
  profileAnswers?: number;
};
const scenesKey = (userId: string | undefined) => ['championship-scenes', userId];

const countProfileAnswers = (queryClient: QueryClient) =>
  queryClient.getQueryState(['profile'])?.dataUpdateCount;

/** Drawn again at every profile answer, one that says the same as the last one too. */
function useProfileAnswers(queryClient: QueryClient) {
  const subscribe = useCallback(
    (onChange: () => void) =>
      queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    [queryClient]
  );
  return useSyncExternalStore(subscribe, () => countProfileAnswers(queryClient));
}

/**
 * Whether the profile has answered since this list was asked for. A horse in the list may then
 * have been seen elsewhere, and a win may have settled that is not in it, however late the list
 * itself came. Only when the list is empty and the profile says that nothing waits do both say
 * the same.
 */
function isOvertaken(queryClient: QueryClient, userId: string | undefined, list: Scenes) {
  const user = queryClient.getQueryData<{ user: User }>(['profile'])?.user;
  // Just signed in the profile does not say yet, and its answer has the list looked at again.
  if (user?.id !== userId || user?.championshipSceneWaiting === undefined) return false;
  if (countProfileAnswers(queryClient) === list.profileAnswers) return false;
  return user.championshipSceneWaiting || list.scenes.length > 0;
}

/**
 * Asked when the profile says that a scene is waiting, and whenever the player returns to the tab:
 * another tab may have shown the scene, or a win may have been settled since. While the player
 * stays on a page, the live event sent when the show has settled has the profile read again.
 */
export function useChampionshipScenes(user: User | null, enabled: boolean) {
  const queryClient = useQueryClient();
  const userId = user?.id;
  // Not known (undefined) before the profile's answer, also just after signing in: then there is
  // no list at all, because an empty one means a page in use with nothing waiting.
  const waiting = user?.championshipSceneWaiting;
  const isOn = enabled && waiting !== undefined;
  const query = useQuery<Scenes, ApiError>({
    queryKey: scenesKey(userId),
    queryFn: async ({ signal }) => {
      // Asks again only after a profile answer that came during the last ask, and nothing here
      // has the profile read, so this ends with the first list that no answer overtakes. Nobody
      // takes the list of a read that a save or the end of the sign-in has stopped.
      let list: Scenes;
      do {
        const profileAnswers = countProfileAnswers(queryClient);
        list = { ...(await championshipScenesApi.get()), profileAnswers };
      } while (!signal.aborted && isOvertaken(queryClient, userId, list));
      return list;
    },
    enabled: isOn,
    initialData: waiting === false ? { scenes: [] } : undefined,
    staleTime: waiting === false ? Infinity : 0,
    refetchOnWindowFocus: 'always',
  });

  // Every profile answer is compared with what is open, and the list asked for when the two
  // disagree. A further win while a scene is open needs no asking: the save's answer names it.
  // When the query above is asking already, this joins it.
  const profileAnswers = useProfileAnswers(queryClient);
  const { refetch } = query;
  useEffect(() => {
    if (!isOn) return;
    const list = queryClient.getQueryData<Scenes>(scenesKey(userId));
    const isOpen = list !== undefined && list.scenes.length > 0;
    if (isOpen === waiting || (list && !isOvertaken(queryClient, userId, list))) return;
    void refetch({ cancelRefetch: false });
  }, [isOn, waiting, profileAnswers, refetch, queryClient, userId]);
  return query;
}

/** What the page knew when a save was sent. */
type AtTheSave = { list?: Scenes; profileAnswers?: number; stoppedRead: boolean };

/** The scene leaves the list only once the server has saved that it was seen. */
export function useMarkChampionshipSceneSeen(userId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = scenesKey(userId);
  const isAsking = () => (queryClient.getQueryState(queryKey)?.fetchStatus ?? 'idle') !== 'idle';
  return useMutation<ChampionshipSceneSeen, ApiError, number, AtTheSave>({
    mutationFn: championshipScenesApi.markSeen,
    // Offline, fail at once and say so; a paused save leaves a dead button and no word.
    networkMode: 'always',
    onMutate: async () => {
      const atTheSave = {
        list: queryClient.getQueryData<Scenes>(queryKey),
        profileAnswers: countProfileAnswers(queryClient),
        stoppedRead: isAsking(),
      };
      // Its answer may be from before the save and would bring the scene back.
      await queryClient.cancelQueries({ queryKey });
      return atTheSave;
    },
    onSuccess: async ({ scenes }, _horseId, atTheSave) => {
      const wasAsking = isAsking();
      await queryClient.cancelQueries({ queryKey });
      const list = queryClient.getQueryData<Scenes>(queryKey);
      const answer = { scenes, profileAnswers: atTheSave.profileAnswers };
      // Something else was asked or heard while the save ran, and which is newer is not known.
      const askAgain =
        atTheSave.stoppedRead ||
        wasAsking ||
        list !== atTheSave.list ||
        isOvertaken(queryClient, userId, answer);
      queryClient.setQueryData<Scenes>(queryKey, askAgain ? { ...answer, scenes: [] } : answer);
      if (askAgain) void queryClient.invalidateQueries({ queryKey });
    },
    onError: (error, _horseId, atTheSave) => {
      // On a 404 the horse is gone, so its scene is too: never hold the player on it.
      if (error.statusCode === 404 || atTheSave?.stoppedRead) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
