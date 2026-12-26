import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { customBarnsApi, type CustomBarnRoster } from '@/lib/api/customBarns';
import type { ApiError } from '@/lib/api-client';
import { competitionKeys } from './useCompetitions';

export const customBarnKeys = { all: ['custom-barns'] as const };

export function useCustomBarns() {
  return useQuery<CustomBarnRoster, ApiError>({
    queryKey: customBarnKeys.all,
    queryFn: customBarnsApi.list,
    staleTime: 60_000,
  });
}

function useBarnMutation<TVariables>(mutationFn: (variables: TVariables) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation<unknown, ApiError, TVariables>({
    mutationFn,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: customBarnKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['horses'] }),
        // The Active barn decides which horses show entry offers.
        queryClient.invalidateQueries({ queryKey: competitionKeys.all }),
      ]);
    },
  });
}

export const useCreateCustomBarn = () => useBarnMutation<string>(customBarnsApi.create);
export const useRenameCustomBarn = () =>
  useBarnMutation<{ barnId: number; name: string }>(({ barnId, name }) =>
    customBarnsApi.rename(barnId, name)
  );
export const useDeleteCustomBarn = () => useBarnMutation<number>(customBarnsApi.remove);
export const useSetActiveCustomBarn = () =>
  useBarnMutation<number | null>(customBarnsApi.setActive);
export const useAssignCustomBarnHorse = () =>
  useBarnMutation<{ barnId: number; horseId: number }>(({ barnId, horseId }) =>
    customBarnsApi.assignHorse(barnId, horseId)
  );
export const useUnassignCustomBarnHorse = () =>
  useBarnMutation<number>(customBarnsApi.unassignHorse);
