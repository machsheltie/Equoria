/**
 * The Ledger's order and Portrait's order never touch each other, and changes
 * made in one handler all reach the page link (Equoria-1sx3d.5).
 */
import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router';
import { server } from '@/test/msw/server';
import { useRosterView } from '../useRosterView';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

function open(link: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderHook(() => ({ view: useRosterView([]), link: useLocation().search }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[link]}>{children}</MemoryRouter>
      </QueryClientProvider>
    ),
  }).result;
}

describe('useRosterView (Equoria-1sx3d.5)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    server.use(
      http.get(`${base}/api/v1/custom-barns`, () =>
        HttpResponse.json({ success: true, data: { slots: 0, horses: [], barns: [] } })
      ),
      http.get(`${base}/api/v1/riders/assignments`, () => HttpResponse.json([]))
    );
  });

  it('Ledger order leaves Portrait order alone, and the other way round', () => {
    const page = open('/stable?order=oldest');
    act(() => page.current.view.setLedgerOrder({ column: 'speed', direction: 'ascending' }));
    expect(page.current.view.portraitOrder).toBe('oldest');
    expect(page.current.link).toBe('?order=oldest&column=speed&direction=ascending');

    act(() => page.current.view.setPortraitOrder('youngest'));
    expect(page.current.view.ledgerOrder).toEqual({ column: 'speed', direction: 'ascending' });

    act(() => page.current.view.setLedgerOrder({ column: 'horse', direction: 'ascending' }));
    act(() => page.current.view.setPortraitOrder('roster'));
    expect(page.current.link).toBe('');
  });

  it('keeps every change made in one handler', () => {
    const page = open('/stable');
    act(() => {
      page.current.view.setBarn('mares');
      page.current.view.setPortraitOrder('oldest');
      page.current.view.setMode('ledger');
    });
    expect(page.current.link).toBe('?barn=mares&order=oldest&mode=ledger');
  });

  it('keeps a very long search on the page but out of the link', () => {
    const page = open('/stable?barn=mares');
    act(() => page.current.view.setSearch('x'.repeat(5000)));
    act(() => page.current.view.setPortraitOrder('oldest'));
    expect(page.current.view.search).toHaveLength(5000);
    expect(page.current.link).toBe('?barn=mares&order=oldest');
  });
});
