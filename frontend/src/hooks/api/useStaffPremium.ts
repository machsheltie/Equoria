/**
 * The Owner's Premium memberships (Equoria-hoawb.3). Keys sit under ['staff'] like every Steward's
 * Office hook, so a fresh check-in refreshes them too.
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { staffPremiumApi, type PremiumChange, type SeenPremium } from '@/lib/api/staffPremium';
import { staffKeys } from './useStaff';
import { premiumTokensKey } from './useStaffPremiumTokens';

const membersKey = [...staffKeys.all, 'premium', 'members'] as const;
const playerKey = (userId: string) => [...staffKeys.all, 'premium', 'player', userId] as const;

/** Read again whenever the tab is looked at, so a change made in another tab shows. */
const alwaysFresh = { staleTime: 0, refetchOnWindowFocus: 'always' } as const;

export function usePremiumMembers() {
  return useQuery({ queryKey: membersKey, queryFn: staffPremiumApi.members, ...alwaysFresh });
}

export function usePlayerPremium(userId: string) {
  return useQuery({
    queryKey: playerKey(userId),
    queryFn: () => staffPremiumApi.player(userId),
    ...alwaysFresh,
  });
}

/**
 * One change to one player's Premium. After every answer, also a lost one, everything it can move is
 * read again, and the change stays pending until the player is. Giving Premium pays its first
 * tokens at once, so the player's tokens are among them.
 */
export function useChangePremium(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...staffKeys.all, 'premium', 'change'],
    mutationFn: ({ change, seen }: { change: PremiumChange; seen: SeenPremium | null }) =>
      staffPremiumApi.change(userId, change, seen),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: membersKey });
      void queryClient.invalidateQueries({ queryKey: staffKeys.log });
      void queryClient.invalidateQueries({ queryKey: premiumTokensKey(userId) });
      return queryClient.invalidateQueries({ queryKey: playerKey(userId) });
    },
  });
}
