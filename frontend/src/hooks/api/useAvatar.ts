/**
 * Avatar hooks (Equoria-e31ko.1; design draft U-06): the catalog, her own look and
 * wardrobe, and the save. A save refreshes her profile (the top bar reads it) and her
 * own avatar read.
 */

import { useQuery, useMutation, useQueryClient, useIsFetching } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { avatarApi } from '@/lib/api/avatar';
import type { AvatarCatalog, AvatarDocument, OwnAvatar } from '@/lib/api/avatar';
import type { ApiError } from '@/lib/http/types';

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
 * Whether the dressing room is open; false while it is unknown. The profile answer says so
 * (Equoria-gjkrh): the catalog is asked only when a profile that has arrived does not.
 */
export function useAvatarOpen(): boolean {
  const { user } = useAuth();
  const said = user?.avatarRoomOpen;
  const profileOnItsWay = useIsFetching({ queryKey: ['profile'] }) > 0;
  const { data } = useAvatarCatalog(said === undefined && !profileOnItsWay);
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
