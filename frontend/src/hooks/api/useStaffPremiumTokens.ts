/**
 * The Owner's Premium Token gifts (Equoria-li9s4.2). Keys sit under ['staff'] like every Steward's
 * Office hook, so a fresh check-in refreshes them too.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { staffPremiumTokensApi, type NewTokenGift } from '@/lib/api/staffPremiumTokens';
import type { ApiError } from '@/lib/http/types';
import { pressKeyFor, settlePressKey } from '@/lib/utils/pressKey';
import { staffKeys } from './useStaff';

export const premiumTokensKey = (userId: string) =>
  [...staffKeys.all, 'premium-tokens', userId] as const;

/** Read again whenever the tab is looked at, so a gift made in another tab is on the list. */
export function usePlayerPremiumTokens(userId: string) {
  return useQuery({
    queryKey: premiumTokensKey(userId),
    queryFn: () => staffPremiumTokensApi.player(userId),
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
}

/** After every answer, also a lost one: the change stays pending until the list is read again. */
function useReadAgain(userId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: staffKeys.log });
    return queryClient.invalidateQueries({ queryKey: premiumTokensKey(userId) });
  };
}

/**
 * One gift keeps one request id until the server is known to have done it, also when the amount is
 * edited after a lost answer. `operationKeyReused` says that it was done.
 */
export function useGivePremiumTokens(userId: string) {
  const press = `giftTokens:${userId}`;
  return useMutation({
    mutationKey: [...staffKeys.all, 'premium-tokens', 'give'],
    mutationFn: async (gift: NewTokenGift) => {
      const requestKey = pressKeyFor(press);
      try {
        const given = await staffPremiumTokensApi.give(userId, gift, requestKey);
        settlePressKey(press, null, requestKey);
        return given;
      } catch (error) {
        if ((error as Partial<ApiError>).code === 'operationKeyReused') {
          settlePressKey(press, null, requestKey);
        }
        throw error;
      }
    },
    onSettled: useReadAgain(userId),
  });
}

export function useTakeBackPremiumTokens(userId: string) {
  return useMutation({
    mutationKey: [...staffKeys.all, 'premium-tokens', 'take-back'],
    mutationFn: (giftId: number) => staffPremiumTokensApi.takeBack(userId, giftId),
    onSettled: useReadAgain(userId),
  });
}
