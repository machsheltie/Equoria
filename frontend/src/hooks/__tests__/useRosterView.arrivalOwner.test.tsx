/**
 * A foreign entry's arrival view must not reach even the first committed roster
 * drawing, before its address is normalized (7ho8q.6.9 release review).
 */
import { useLayoutEffect, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate, type InitialEntry } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { stableHomeQueryKey } from '@/hooks/api/useStableHome';
import { trainingQueryKeys } from '@/hooks/api/useTraining';
import type { HorseListItemDto } from '@/lib/api-client';
import { claimRosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import { useRosterView } from '../useRosterView';

type ArrivalView = ReturnType<typeof useRosterView>['arrival']['view'];

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const horses: HorseListItemDto[] = [];
const shows = ['needs-care', 'can-train', 'breedable-mares'] as const;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  claimRosterPlace('playerB');
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
});

function open(entries: InitialEntry[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // The player and the normal server answers are known before the first drawing.
  client.setQueryData(['profile'], { user: { id: 'playerB' } });
  client.setQueryData(trainingQueryKeys.trainable('playerB'), []);
  client.setQueryData(stableHomeQueryKey, { enteredShows: [], openings: [], breedableMareIds: [] });
  const drawings: { search: string; view: ArrivalView; all: boolean }[] = [];

  const { result } = renderHook(
    () => {
      const roster = useRosterView(horses);
      const { search } = useLocation();
      const navigate = useNavigate();
      // Capture committed drawings before the passive effect rewrites the foreign address.
      useLayoutEffect(() => {
        drawings.push({ search, view: roster.arrival.view, all: roster.arrival.horses === horses });
      });
      return { roster, search, navigate };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={entries}>{children}</MemoryRouter>
        </QueryClientProvider>
      ),
    }
  );
  return { client, result, drawings };
}

const entry = (search: string, owner: string) => ({
  pathname: '/',
  search,
  state: { rosterOwner: owner, rosterEntry: `${owner}-entry` },
});

describe('arrival views use only this player’s history choices', () => {
  it.each(shows)('never draws the foreign %s view on a canonical address', async (show) => {
    const foreign = `?show=${show}`;
    const { result, drawings } = open([entry(foreign, 'playerA')]);
    await waitFor(() => expect(result.current.search).toBe(''));
    // The foreign URL was really present in a committed drawing, not merely removed first.
    expect(drawings.some(({ search }) => search === foreign)).toBe(true);
    expect(drawings.every(({ view, all }) => view === null && all)).toBe(true);
  });

  it('never draws a foreign arrival when Back reaches another player’s entry', async () => {
    const foreign = '?show=breedable-mares';
    const { result, drawings } = open([entry(foreign, 'playerA'), entry('', 'playerB')]);
    await act(async () => void result.current.navigate(-1));
    await waitFor(() => expect(result.current.search).toBe(''));
    expect(drawings.some(({ search }) => search === foreign)).toBe(true);
    expect(drawings.every(({ view, all }) => view === null && all)).toBe(true);
  });

  it('keeps this player’s own marked arrival link', async () => {
    const search = '?show=needs-care';
    const { result, drawings } = open([entry(search, 'playerB')]);
    await waitFor(() => expect(result.current.roster.arrival.view).toBe('needs-care'));
    expect(result.current.search).toBe(search);
    expect(drawings.some(({ view, all }) => view === 'needs-care' && !all)).toBe(true);
  });
});
