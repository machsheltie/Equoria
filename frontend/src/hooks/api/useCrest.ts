/**
 * Crest hooks (Equoria-e31ko.2; design draft CU-08): the catalog, her own crest, and the
 * save. Her own crest is only asked for once the catalog says the workshop is open. A
 * save refreshes her profile and her own crest read.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { crestApi } from '@/lib/api/crest';
import type { CrestCatalog, CrestDocument, OwnCrest, StoredCrest } from '@/lib/api/crest';
import type { ApiError } from '@/lib/http/types';

export type { CrestCatalog, CrestDocument, OwnCrest, StoredCrest };

export const crestKeys = {
  all: ['crest'] as const,
  catalog: () => [...crestKeys.all, 'catalog'] as const,
  own: () => [...crestKeys.all, 'own'] as const,
};

export function useCrestCatalog() {
  return useQuery<CrestCatalog, ApiError>({
    queryKey: crestKeys.catalog(),
    queryFn: crestApi.getCatalog,
    staleTime: 10 * 60 * 1000,
  });
}

export function useOwnCrest(enabled = true) {
  return useQuery<OwnCrest, ApiError>({
    queryKey: crestKeys.own(),
    queryFn: crestApi.getOwn,
    enabled,
  });
}

export function useSaveCrest() {
  const queryClient = useQueryClient();
  return useMutation<{ crest: StoredCrest }, ApiError, CrestDocument>({
    mutationFn: (document) => crestApi.save(document),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: crestKeys.own() });
      queryClient.invalidateQueries({ queryKey: ['profile'] });
    },
  });
}
