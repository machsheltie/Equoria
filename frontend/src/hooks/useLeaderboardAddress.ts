/**
 * The Leaderboards' choices, kept in the address: category, period, discipline, view and `from`,
 * the first place on the board (Equoria-yaagy.5). Links from before the redesign keep working;
 * their `page` counts for nothing and goes with the next choice.
 */
import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { firstTurnFrom } from '@/lib/leaderboardTurns';
import type { LeaderboardCategory, LeaderboardScope, TimePeriod } from '@/types/leaderboard';

function readFrom(value: string | null): number {
  const from = Number(value);
  return Number.isSafeInteger(from) && from > firstTurnFrom ? from : firstTurnFrom;
}

export function useLeaderboardAddress() {
  const [params, setParams] = useSearchParams();

  const category = (params.get('category') as LeaderboardCategory) || 'player-xp';
  const period = (params.get('period') as TimePeriod) || 'overall';
  const discipline = params.get('discipline') || undefined;
  const from = readFrom(params.get('from'));
  // The club board has no Friends view; the address keeps the choice for the next board.
  const scope: LeaderboardScope =
    params.get('view') === 'friends' && category !== 'club-wins' ? 'friends' : 'everyone';

  /** Writes choices; undefined takes one out. Without `from` the board starts at its top. */
  const change = useCallback(
    (choices: Record<string, string | undefined>, options?: { replace: boolean }) => {
      const next = new URLSearchParams(params);
      for (const [name, value] of Object.entries({
        page: undefined,
        from: undefined,
        ...choices,
      })) {
        if (value === undefined) next.delete(name);
        else next.set(name, value);
      }
      setParams(next, options);
    },
    [params, setParams]
  );

  const openCategory = useCallback(
    (next: LeaderboardCategory, nextDiscipline?: string) =>
      change({
        category: next,
        discipline: next === 'discipline' ? nextDiscipline : undefined,
      }),
    [change]
  );
  const turnTo = useCallback(
    (place: number, options?: { replace: boolean }) =>
      change({ from: place > firstTurnFrom ? String(place) : undefined }, options),
    [change]
  );

  return { category, period, discipline, scope, from, change, openCategory, turnTo };
}
