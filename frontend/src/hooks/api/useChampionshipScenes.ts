/**
 * The first Championship wins a player has still to see (Equoria-km1aw), earliest first.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/lib/api-client';
import { championshipScenesApi, type ChampionshipSceneView } from '@/lib/api/championshipScenes';

type Scenes = { scenes: ChampionshipSceneView[] };
const scenesKey = (userId: string | number | undefined) => ['championship-scenes', userId];

/** Asked again whenever the player returns to the tab: another tab may have shown the scene. */
export const useChampionshipScenes = (userId: string | number | undefined, enabled: boolean) =>
  useQuery<Scenes, ApiError>({
    queryKey: scenesKey(userId),
    queryFn: championshipScenesApi.get,
    enabled: enabled && userId !== undefined,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

/** The scene leaves the list only once the server has saved that it was seen. */
export function useMarkChampionshipSceneSeen(userId: string | number | undefined) {
  const queryClient = useQueryClient();
  const queryKey = scenesKey(userId);
  return useMutation<{ horseId: number }, ApiError, number>({
    mutationFn: championshipScenesApi.markSeen,
    // Offline, fail at once and say so; a paused save leaves a dead button and no word.
    networkMode: 'always',
    onSuccess: async (_data, horseId) => {
      // An answer asked for before the save would bring the scene back.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<Scenes>(
        queryKey,
        (now) => now && { scenes: now.scenes.filter((scene) => scene.horseId !== horseId) }
      );
    },
    onError: (error) => {
      // The horse is gone, so its scene is too: never hold the player on it.
      if (error.statusCode === 404) void queryClient.invalidateQueries({ queryKey });
    },
  });
}
