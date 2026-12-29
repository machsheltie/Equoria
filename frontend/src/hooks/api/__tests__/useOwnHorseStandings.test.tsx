/**
 * useOwnHorseStandings (Equoria-yaagy.4). The network is MSW; the real api client and
 * React Query run.
 */
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { useOwnHorseStandings, type UseOwnHorseStandingsParams } from '../useOwnHorseStandings';
import { server } from '../../../test/msw/server';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const list = { horses: [], total: 0, notRanked: 1 };

function run(params: UseOwnHorseStandingsParams) {
  const asked: string[] = [];
  server.use(
    http.get(`${base}/api/v1/leaderboards/boards/:board/myHorses`, ({ request, params: path }) => {
      asked.push(`${String(path.board)}${new URL(request.url).search}`);
      return HttpResponse.json({ success: true, data: list });
    })
  );
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useOwnHorseStandings(params), { wrapper });
  const keys = () =>
    client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
  return { result, asked, keys };
}

describe('useOwnHorseStandings', () => {
  it('asks where the own horses stand on a horse board', async () => {
    const { result, asked, keys } = run({ category: 'horse-wins', period: 'monthly' });

    await waitFor(() => expect(result.current.data).toEqual(list));
    expect(asked).toEqual(['horseWins?period=monthly']);
    expect(keys()[0].slice(0, 2)).toEqual(['leaderboards', 'myHorses']);
  });

  it('keeps the Friends list under the friends key, so a friend change reads it again', async () => {
    const { result, asked, keys } = run({
      category: 'discipline',
      period: 'overall',
      scope: 'friends',
      discipline: 'Dressage',
    });

    await waitFor(() => expect(result.current.data).toEqual(list));
    expect(asked).toEqual(['discipline?period=overall&discipline=Dressage&scope=friends']);
    expect(keys()[0].slice(0, 3)).toEqual(['friends', 'board', 'myHorses']);
  });

  it('never asks for a board that ranks players or clubs', () => {
    for (const category of ['player-xp', 'player-win-rate', 'club-wins'] as const) {
      const { result, asked } = run({ category, period: 'overall' });

      expect(result.current.fetchStatus).toBe('idle');
      expect(asked).toEqual([]);
    }
  });
});
