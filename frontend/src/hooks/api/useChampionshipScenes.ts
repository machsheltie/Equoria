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
 * Whether the profile says that a scene waits, in an answer that came after the list was asked
 * for. A win can settle between the two questions, so such a list cannot say that none waits,
 * however late its own answer comes: ask again.
 */
function mayMissAWin(
  queryClient: QueryClient,
  userId: string | undefined,
  { profileAnswers }: Scenes
) {
  const user = queryClient.getQueryData<{ user: User }>(['profile'])?.user;
  return (
    user?.id === userId &&
    user?.championshipSceneWaiting === true &&
    countProfileAnswers(queryClient) !== profileAnswers
  );
}

/**
 * The list is empty now, so the kept profile must not go on saying that a scene waits: the next
 * win is noticed by its answer turning from no to yes. Not for a list that mayMissAWin.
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
    queryFn: async () => {
      for (;;) {
        const profileAnswers = countProfileAnswers(queryClient);
        const list = { ...(await championshipScenesApi.get()), profileAnswers };
        if (list.scenes.length > 0) return list;
        if (mayMissAWin(queryClient, userId, list)) continue;
        noteNoneWaiting(queryClient, userId);
        return list;
      }
    },
    enabled: isOn,
    initialData: waiting === false ? { scenes: [] } : undefined,
    staleTime: waiting === false ? Infinity : 0,
    refetchOnWindowFocus: 'always',
  });

  // The profile turned to yes while the player is on a page. When the query above is asking
  // already, this joins it. A list asked for after that yes, and here by now, is not asked again.
  const { refetch } = query;
  useEffect(() => {
    if (!isOn || !waiting) return;
    const list = queryClient.getQueryData<Scenes>(scenesKey(userId));
    if (list && !mayMissAWin(queryClient, userId, list)) return;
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
      queryClient.setQueryData<Scenes>(
        queryKey,
        (now) => now && { ...now, scenes: now.scenes.filter((scene) => scene.horseId !== horseId) }
      );
      const now = queryClient.getQueryData<Scenes>(queryKey);
      const isEmpty = now?.scenes.length === 0;
      if (wasAsking || (isEmpty && mayMissAWin(queryClient, userId, now))) {
        void queryClient.invalidateQueries({ queryKey });
      } else if (isEmpty) {
        noteNoneWaiting(queryClient, userId);
      }
    },
    onError: (error) => {
      // The horse is gone, so its scene is too: never hold the player on it.
      if (error.statusCode === 404) void queryClient.invalidateQueries({ queryKey });
    },
  });
}
