/**
 * useOwnHorseStandings (Equoria-yaagy.4): where the signed-in player's own horses stand on a
 * horse board. A player or club board has no such list, so nothing is asked there.
 */
import { useQuery } from '@tanstack/react-query';
import {
  fetchOwnHorseStandings,
  isHorseBoard,
  type FetchOwnHorseStandingsParams,
} from '@/lib/api/leaderboards';
import { useGameMonth } from '@/hooks/useGameMonth';
import type { ApiError } from '@/lib/api-client';
import type { OwnHorseStandings } from '@/types/leaderboard';

export interface UseOwnHorseStandingsParams extends FetchOwnHorseStandingsParams {
  enabled?: boolean;
}

export function useOwnHorseStandings({ enabled = true, ...params }: UseOwnHorseStandingsParams) {
  const { category, period, scope, discipline, skip, take } = params;
  // As the boards do: among friends the list is under ['friends'], which every friend change
  // reads again.
  // A monthly answer belongs to its month, as a board's turn does.
  const month = useGameMonth();
  const monthKey = period === 'monthly' ? [month] : [];
  const root = scope === 'friends' ? ['friends', 'board'] : ['leaderboards'];

  return useQuery<OwnHorseStandings, ApiError>({
    queryKey: [...root, 'myHorses', category, period, discipline, skip, take, ...monthKey],
    queryFn: () => fetchOwnHorseStandings(params),
    // The player's own answer is read again each time the board is opened, so a horse just
    // sold or bought shows.
    staleTime: 0,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    // Offline this read fails instead of pausing for ever: see useLeaderboard.
    networkMode: 'always',
    refetchOnReconnect: true,
    enabled: enabled && isHorseBoard(category),
  });
}
