/**
 * Avatar hooks (Equoria-e31ko.1; design draft U-06): the catalog, her own look and
 * wardrobe, and the save. A save refreshes her profile (the top bar reads it) and her
 * own avatar read.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { avatarApi } from '@/lib/api/avatar';
import type { AvatarCatalog, AvatarDocument, OwnAvatar } from '@/lib/api/avatar';
import type { ApiError } from '@/lib/http/types';

export type { AvatarCatalog, AvatarDocument, OwnAvatar };

export const avatarKeys = {
  all: ['avatar'] as const,
  catalog: () => [...avatarKeys.all, 'catalog'] as const,
  own: () => [...avatarKeys.all, 'own'] as const,
};

export function useAvatarCatalog() {
  return useQuery<AvatarCatalog, ApiError>({
    queryKey: avatarKeys.catalog(),
    queryFn: avatarApi.getCatalog,
    staleTime: 10 * 60 * 1000,
  });
}

/** Whether the dressing room is open (the catalog is ready); false while it is unknown. */
export function useAvatarOpen(): boolean {
  const { data } = useAvatarCatalog();
  return data?.ready === true;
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
