/**
 * Avatar hooks (Equoria-e31ko.1; design draft U-06): the catalog, her own look and
 * wardrobe, and the save. A save refreshes her profile (the top bar reads it) and her
 * own avatar read.
 */

import { useCallback, useSyncExternalStore } from 'react';
import { notifyManager, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { avatarApi } from '@/lib/api/avatar';
import type { AvatarCatalog, AvatarDocument, OwnAvatar } from '@/lib/api/avatar';
import type { ApiError } from '@/lib/http/types';
import type { User } from '@/hooks/useAuth';

export type { AvatarCatalog, AvatarDocument, OwnAvatar };

export const avatarKeys = {
  all: ['avatar'] as const,
  catalog: () => [...avatarKeys.all, 'catalog'] as const,
  own: () => [...avatarKeys.all, 'own'] as const,
};

export function useAvatarCatalog(enabled = true) {
  return useQuery<AvatarCatalog, ApiError>({
    queryKey: avatarKeys.catalog(),
    queryFn: avatarApi.getCatalog,
    enabled,
    staleTime: 10 * 60 * 1000,
  });
}

/**
 * What the profile answer says about the dressing room (Equoria-gjkrh), read from the cache:
 * it asks for no profile and needs no AuthProvider. `said` is its yes or no; `toCome` is true
 * while a profile on its way may still say it.
 */
export function useRoomOnProfile(): { said: boolean | undefined; toCome: boolean } {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (changed: () => void) =>
      queryClient.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
    [queryClient]
  );
  const said = useSyncExternalStore(
    subscribe,
    () => queryClient.getQueryData<{ user: User }>(['profile'])?.user?.avatarRoomOpen
  );
  // 'pending' also covers the first render, before the read the provider is about to start.
  const toCome = useSyncExternalStore(subscribe, () => {
    const read = queryClient.getQueryState(['profile']);
    return !!read && (read.status === 'pending' || read.fetchStatus !== 'idle');
  });
  return { said, toCome: said === undefined && toCome };
}

/**
 * Whether the dressing room is open; false while it is unknown. The catalog is asked only
 * when no profile says so and none is on its way.
 */
export function useAvatarOpen(): boolean {
  const { said, toCome } = useRoomOnProfile();
  const { data } = useAvatarCatalog(said === undefined && !toCome);
  return said ?? data?.ready === true;
}

export function useOwnAvatar(enabled = true) {
  return useQuery<OwnAvatar, ApiError>({
    queryKey: avatarKeys.own(),
    queryFn: avatarApi.getOwn,
    enabled,
  });
}

export function useSaveAvatar() {
  const queryClient = useQueryClient();
  return useMutation<{ avatar: AvatarDocument }, ApiError, AvatarDocument>({
    mutationFn: (document) => avatarApi.save(document),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: avatarKeys.own() });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}
