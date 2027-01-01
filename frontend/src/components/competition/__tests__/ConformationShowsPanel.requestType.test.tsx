/**
 * The Conformation tab asks the server only for Conformation shows
 * (Equoria-1zcp8), on every page of the walk, and offers what it offered when it
 * downloaded every open show and filtered them itself.
 *
 * Real panel, hook and api-client; only the HTTP boundary is stubbed (MSW). The
 * stub does what GET /api/v1/competition does with showType, limit and page
 * (the server's own filter: competitionBrowseFilters.integration.test.mjs).
 */

import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '@/test/msw/server';
import { MockAuthProvider } from '@/test/utils';
import ConformationShowsPanel from '../ConformationShowsPanel';

const base = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const show = (id: number, showType: string) => ({
  id,
  name: `Show ${id}`,
  discipline: showType === 'conformation' ? 'Conformation' : 'Dressage',
  date: '2026-10-12T00:00:00Z',
  entryFee: 250,
  prizePool: 0,
  status: 'open',
  showType,
});

// More Conformation shows than one page holds, among the other kinds.
const conformationShows = Array.from({ length: 101 }, (_, i) => show(i + 1, 'conformation'));
const openShows = [show(500, 'ridden'), ...conformationShows, show(501, 'parade')];

const ok = (data: unknown) => HttpResponse.json({ success: true, data });

describe('Conformation tab show request (Equoria-1zcp8)', () => {
  it('asks for Conformation shows on every page and offers all of them', async () => {
    const asked: Array<{ showType: string | null; page: string | null }> = [];
    server.use(
      http.get(`${base}/api/v1/competition`, ({ request }) => {
        const query = new URL(request.url).searchParams;
        const showType = query.get('showType');
        const page = Number(query.get('page') ?? '1');
        const limit = Number(query.get('limit') ?? '20');
        asked.push({ showType, page: query.get('page') });
        const matching = openShows.filter((s) => showType === null || s.showType === showType);
        return ok(matching.slice((page - 1) * limit, page * limit));
      }),
      http.get(`${base}/api/v1/horses`, () => ok([])),
      http.get(`${base}/api/v1/custom-barns`, () => ok({ slots: 3, horses: [], barns: [] }))
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MockAuthProvider>
          <ConformationShowsPanel />
        </MockAuthProvider>
      </QueryClientProvider>
    );

    await screen.findByRole('option', { name: /Show 101\b/ });
    const offered = within(screen.getByRole('combobox', { name: /show/i }))
      .getAllByRole<HTMLOptionElement>('option')
      .map((option) => option.value)
      .filter((value) => value !== '');
    expect(offered).toEqual(conformationShows.map((s) => String(s.id)));
    expect(asked).toEqual([
      { showType: 'conformation', page: '1' },
      { showType: 'conformation', page: '2' },
    ]);
    client.clear();
  });
});
