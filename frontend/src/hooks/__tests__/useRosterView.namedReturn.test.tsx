/**
 * A replaced arrival from a legacy address carries its history entry's name.
 * Two visits to the same address are not interchangeable (7ho8q.6.9).
 */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { claimRosterPlace, saveRosterPlace, type RosterPlace } from '@/lib/rosterPlace';
import { server } from '@/test/msw/server';
import { useRosterView } from '../useRosterView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';
const old: RosterPlace = {
  entry: 'older',
  search: 'barn=mares',
  page: 2,
  scroll: 120,
  list: { top: 80, left: 15, rows: 40 },
  typed: 'unfinished old words',
  openedHorse: 7,
};
const newer: RosterPlace = {
  ...old,
  entry: 'newer',
  page: 4,
  scroll: 560,
  list: { top: 300, left: 40, rows: 80 },
  typed: 'unfinished new words',
  openedHorse: 9,
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  claimRosterPlace('playerA');
  saveRosterPlace(old);
  saveRosterPlace(newer);
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  server.use(
    http.get(`${base}/api/v1/custom-barns`, () =>
      HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
    ),
    http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
  );
});
afterEach(() => vi.restoreAllMocks());

function open(named?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['profile'], { user: { id: 'playerA' } });
  // The REPLACE boundary used when a legacy POP is redirected. No production
  // route is registered by this test; the real redirect is verified at cutover.
  const state = { rosterReturn: true, rosterOwner: 'playerA', rosterEntry: named };
  const { result } = renderHook(() => useRosterView([]), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/legacy-return']}>
          <Routes>
            <Route
              path="/legacy-return"
              element={<Navigate to="/?barn=mares" replace state={state} />}
            />
            <Route path="/" element={children} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    ),
  });
  return result;
}

describe('a roster-return REPLACE', () => {
  it('restores the named entry, not a newer visit with the same search', async () => {
    const page = open('older');
    await waitFor(() => expect(page.current.search).toBe(old.typed));
    expect(page.current.openedHorse).toBe(old.openedHorse);
    expect(page.current.listPlace.read()).toEqual(old.list);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, old.scroll));
  });

  it('keeps the newest matching place for an unnamed roster return', async () => {
    const page = open();
    await waitFor(() => expect(page.current.search).toBe(newer.typed));
    expect(page.current.openedHorse).toBe(newer.openedHorse);
    expect(page.current.listPlace.read()).toEqual(newer.list);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, newer.scroll));
  });

  it('does not borrow another entry’s saved place if the named one is gone', async () => {
    const page = open('forgotten');
    await waitFor(() => expect(page.current.barn).toBe('mares'));
    expect(page.current.search).toBe('');
    expect(page.current.openedHorse).toBeUndefined();
    expect(page.current.listPlace.read()).toBeUndefined();
    // One frame on, where a saved place would have been put back.
    await act(() => new Promise((done) => window.requestAnimationFrame(() => done(undefined))));
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
