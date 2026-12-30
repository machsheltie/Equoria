/**
 * The first Championship wins a player has still to see (Equoria-km1aw), earliest first.
 *
 * The profile, which every page load reads, says whether one is waiting. Without one the list
 * starts empty and nothing is asked: the browser suite counts every request, and so does a player's
 * allowance.
 */
import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { User } from '@/hooks/useAuth';
import type { ApiError } from '@/lib/api-client';
import { championshipScenesApi, type ChampionshipSceneView } from '@/lib/api/championshipScenes';

type Scenes = {
  scenes: ChampionshipSceneView[];
  /** How many profile answers there had been when this list was asked for. */
  profileAnswers?: number;
};
const scenesKey = (userId: string | undefined) => ['championship-scenes', userId];

const countProfileAnswers = (queryClient: QueryClient) =>
  queryClient.getQueryState(['profile'])?.dataUpdateCount;

/**
 * Whether the profile has answered since this list was asked for. A horse in the list may then
 * have been seen in another tab, and a win may have settled that is not in it, however late the
 * list itself came: it must be asked for again before anything in it is shown. Only when the
 * list is empty and the profile says that nothing waits do both say the same.
 */
function isOvertaken(queryClient: QueryClient, userId: string | undefined, list: Scenes) {
  const user = queryClient.getQueryData<{ user: User }>(['profile'])?.user;
  // Just signed in the profile does not say yet, and its answer has the list looked at again.
  if (user?.id !== userId || user?.championshipSceneWaiting === undefined) return false;
  if (countProfileAnswers(queryClient) === list.profileAnswers) return false;
  return user.championshipSceneWaiting || list.scenes.length > 0;
}

/**
 * The list is empty now, so the kept profile must not go on saying that a scene waits: the next
 * win is noticed by its answer turning from no to yes. Not for a list that isOvertaken.
 */
function noteNoneWaiting(queryClient: QueryClient, userId: string | undefined) {
  const profile = queryClient.getQueryState<{ user: User }>(['profile']);
  const user = profile?.data?.user;
  if (!user?.championshipSceneWaiting || user.id !== userId) return;
  queryClient.setQueryData<{ user: User }>(
    ['profile'],
    { ...profile?.data, user: { ...user, championshipSceneWaiting: false } },
    // Not read again just now: the rest of the profile is as old as it was.
    { updatedAt: profile?.dataUpdatedAt }
  );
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
    queryFn: async (read) => {
      // Asks again only after a profile answer that came during the last ask, and nothing here
      // has the profile read, so this ends with the first list that no answer overtakes.
      for (;;) {
        const profileAnswers = countProfileAnswers(queryClient);
        const list = { ...(await championshipScenesApi.get()), profileAnswers };
        // Stopped by a save or by the end of the sign-in: nobody takes this list any more.
        if (read.signal.aborted) return list;
        if (isOvertaken(queryClient, userId, list)) continue;
        if (list.scenes.length === 0) noteNoneWaiting(queryClient, userId);
        return list;
      }
    },
    enabled: isOn,
    initialData: waiting === false ? { scenes: [] } : undefined,
    staleTime: waiting === false ? Infinity : 0,
    refetchOnWindowFocus: 'always',
  });

  // The profile turned to yes or to no while the player is on a page. When the query above is
  // asking already, this joins it. A list asked for after that answer is not asked for again.
  const { refetch } = query;
  useEffect(() => {
    if (!isOn) return;
    const list = queryClient.getQueryData<Scenes>(scenesKey(userId));
    if (list ? !isOvertaken(queryClient, userId, list) : !waiting) return;
    void refetch({ cancelRefetch: false });
  }, [isOn, waiting, refetch, queryClient, userId]);
  return query;
}

/** The scene leaves the list only once the server has saved that it was seen. */
export function useMarkChampionshipSceneSeen(userId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = scenesKey(userId);
  return useMutation<{ horseId: number }, ApiError, number>({
    mutationFn: championshipScenesApi.markSeen,
    // Offline, fail at once and say so; a paused save leaves a dead button and no word.
    networkMode: 'always',
    onSuccess: async (_data, horseId) => {
      // An answer asked for before the save would bring the scene back. It may also have told of
      // another win, so a read that is stopped here is asked again.
      const wasAsking = (queryClient.getQueryState(queryKey)?.fetchStatus ?? 'idle') !== 'idle';
      await queryClient.cancelQueries({ queryKey });
      const now = queryClient.getQueryData<Scenes>(queryKey);
      const rest = now && {
        ...now,
        scenes: now.scenes.filter((scene) => scene.horseId !== horseId),
      };
      // The next horse of a list that is asked for again may have been seen in another tab: it
      // is shown once the new list names it.
      const askAgain = wasAsking || (rest && isOvertaken(queryClient, userId, rest));
      queryClient.setQueryData<Scenes>(queryKey, rest && askAgain ? { ...rest, scenes: [] } : rest);
      if (askAgain) {
        void queryClient.invalidateQueries({ queryKey });
      } else if (rest?.scenes.length === 0) {
        noteNoneWaiting(queryClient, userId);
      }
    },
    onError: (error) => {
      // The horse is gone, so its scene is too: never hold the player on it.
      if (error.statusCode === 404) void queryClient.invalidateQueries({ queryKey });
    },
  });
}
